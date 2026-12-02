<?php

namespace App\Modules\Procurement\Services\Agents;

use App\Modules\Procurement\Models\AuditLog;
use App\Modules\Procurement\Models\ProcurementRequest;
use App\Modules\Procurement\Models\VendorAiScore;
use App\Modules\Procurement\Services\AuditLogger;
use App\Modules\Procurement\Services\Scoring\ScoringService;
use App\Modules\Procurement\Support\AgentsUnavailable;
use App\Modules\Procurement\Support\ApprovalRules;
use App\Modules\Procurement\Support\ProcurementException;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * AI analysis of a request's scored candidates: supplier flags, then a
 * recommended top 3. It only advises: the manager edits, saves and approves.
 *
 * Saved as one vendor_ai_scores row per candidate (code scores in the columns;
 * inputs, outputs and model in evidence), so a page load never calls the LLM.
 */
class AiAnalysisService
{
    /** After a failure, don't try again by itself for this long ("Re-run AI" always does). */
    private const FAILURE_PAUSE_MINUTES = 10;

    public function __construct(
        private readonly AgentsClient $agents,
        private readonly ScoringService $scoring,
        private readonly ApprovalRules $rules,
        private readonly AuditLogger $audit,
    ) {}

    /** The saved analysis for the UI, or null. stale = the scores or facts changed since. */
    public function latest(ProcurementRequest $request, array $ranking): ?array
    {
        $rows = VendorAiScore::query()->where('request_id', $request->id)->whereNotNull('supplier_id')->orderByDesc('evaluated_at')->limit(20)->get();
        $run = $rows->first()?->evidence;
        if (! isset($run['run_id'])) {
            return null;
        }
        $rows = $rows->filter(fn ($r) => ($r->evidence['run_id'] ?? null) === $run['run_id'])->sortBy('rank');
        $of = fn (string $key) => $rows->filter(fn ($r) => isset($r->evidence[$key]))->map(fn ($r) => ['supplier_id' => $r->supplier_id] + $r->evidence[$key]);

        return [
            'run_id' => $run['run_id'],
            'generated_at' => $run['decided']['selection']['generated_at'],
            'model' => $run['decided']['selection']['model'],
            'fake' => $run['decided']['selection']['fake'],
            'stale' => $run['input_hash'] !== AgentPayloads::hash(AgentPayloads::ranking($request, $ranking)),
            'analysis' => $of('analysis')->values()->all(),
            'picks' => $of('pick')->sortBy('rank')->values()->all(),
            'left_out' => $of('left_out')->values()->all(),
            'difference_reason' => $run['difference_reason'],
        ];
    }

    /**
     * Make sure there is an up-to-date analysis. Reuses the saved one unless
     * $force. Throws AgentsUnavailable when the agents can't help.
     */
    public function run(ProcurementRequest $request, bool $force): array
    {
        $this->rules->requireRole('buyer', 'manager', 'admin');
        if ($request->status !== 'pending') {
            throw new ProcurementException("Request {$request->request_number} is {$request->status}; suppliers are only analysed while it is pending.");
        }

        $request->loadMissing('product');
        $ranking = $this->scoring->rank($request);
        $saved = $this->latest($request, $ranking);
        if (! $force && $saved && ! $saved['stale']) {
            return $saved;
        }
        $failedKey = "procurement:ai-failed:{$request->id}";
        if (! $force && ($reason = Cache::get($failedKey))) {
            throw new AgentsUnavailable($reason);
        }

        $payload = AgentPayloads::ranking($request, $ranking);
        if ($payload['candidates'] === []) {
            throw new ProcurementException('There are no suppliers to analyse for this request yet.');
        }

        // Two calls of up to 30 s each. One run per request at a time.
        $lock = Cache::lock("procurement:ai-run:{$request->id}", 90);
        if (! $lock->get()) {
            throw new ProcurementException('The AI is already analysing this request. Try again in a minute.', 409);
        }
        try {
            set_time_limit(120);
            $input = ['request' => $payload['request'], 'candidates' => $payload['candidates']];
            $performance = $this->agents->supplierPerformance($input);
            $selection = $this->agents->vendorSelection($input + ['analysis' => array_values($performance['result']), 'code_top3' => $payload['code_top3']]);
            $this->save($request, $ranking, $payload, $performance, $selection);
            Cache::forget($failedKey);
        } catch (AgentsUnavailable $e) {
            Cache::put($failedKey, $e->reason, now()->addMinutes(self::FAILURE_PAUSE_MINUTES));
            $this->audit->log('AI_UNAVAILABLE', 'procurement_request', $request->id, null, ['step' => 'supplier_analysis', 'reason' => $e->reason]);
            throw $e;
        } finally {
            $lock->release();
        }

        return $this->latest($request, $ranking);
    }

    /** "Code scored the candidates" in the decision trail; once per set of scores. */
    public function logCodeScores(ProcurementRequest $request, array $ranking): void
    {
        $scores = array_map(fn ($c) => array_intersect_key($c, array_flip(['supplier_id', 'name', 'rank', 'composite', 'confidence'])),
            array_slice(array_values(array_filter($ranking['candidates'], fn ($c) => ! $c['excluded'] && $c['composite'] !== null)), 0, 10));
        $hash = AgentPayloads::hash($scores);
        $last = AuditLog::query()->where('entity_id', $request->id)->where('action', 'CODE_SCORED')->orderByDesc('created_at')->orderByDesc('id')->first();
        if (($last?->new_values['hash'] ?? null) === $hash) {
            return;
        }
        $this->audit->log('CODE_SCORED', 'procurement_request', $request->id, null, [
            'decided_by' => 'code', 'hash' => $hash, 'scores' => $scores, 'code_top3' => array_column($ranking['suggested_top3'], 'supplier_id'),
        ]);
    }

    private function save(ProcurementRequest $request, array $ranking, array $payload, array $performance, array $selection): void
    {
        $runId = (string) Str::uuid7();
        $hash = AgentPayloads::hash($payload);
        $names = array_column($payload['candidates'], 'name', 'supplier_id');
        $picks = array_column($selection['result']['picks'], null, 'supplier_id');
        $leftOut = array_column($selection['result']['left_out'], null, 'supplier_id');
        $without = fn (array $row) => array_diff_key($row, ['supplier_id' => 1]);

        DB::transaction(function () use ($request, $ranking, $payload, $performance, $selection, $runId, $hash, $names, $picks, $leftOut, $without) {
            $locked = ProcurementRequest::query()->lockForUpdate()->findOrFail($request->id);
            if ($locked->status !== 'pending') {
                throw new ProcurementException("Request {$locked->request_number} was decided while the AI was working.");
            }
            $now = now();
            foreach ($payload['candidates'] as $c) {
                $id = $c['supplier_id'];
                $sub = $c['sub_scores'];
                VendorAiScore::create([
                    'request_id' => $request->id,
                    'supplier_id' => $id,
                    // Code values only (0..1). risk = 1 - quality; 0.5 when nothing is known.
                    'price_score' => $sub['price'],
                    'delivery_score' => $sub['lead_time'],
                    'reliability_score' => $sub['on_time'],
                    'performance_score' => $sub['quality'],
                    'risk_score' => $sub['quality'] === null ? 0.5 : round(1 - $sub['quality'], 3),
                    'dimensions_scored' => count(array_filter($sub, fn ($v) => $v !== null)),
                    'composite_score' => round($c['composite'] / 100, 3),
                    'confidence' => $c['confidence'],
                    'rank' => $c['code_rank'],
                    'evaluated_at' => $now,
                    'evidence' => array_filter([
                        'run_id' => $runId,
                        'input_hash' => $hash,
                        'decided' => ['scores' => 'code', 'performance' => $performance['meta'], 'selection' => $selection['meta']],
                        'request' => $payload['request'],
                        'code_top3' => $payload['code_top3'],
                        'input' => $c,
                        'analysis' => $without($performance['result'][$id]),
                        'pick' => isset($picks[$id]) ? $without($picks[$id]) : null,
                        'left_out' => isset($leftOut[$id]) ? $without($leftOut[$id]) : null,
                    ], fn ($v) => $v !== null) + ['difference_reason' => $selection['result']['difference_reason']],
                ]);
            }

            $this->logCodeScores($request, $ranking);
            $by = fn (array $meta) => ['decided_by' => 'ai', 'run_id' => $runId, 'input_hash' => $hash] + $meta;
            $this->audit->log('AI_FLAGS', 'procurement_request', $request->id, null, $by($performance['meta']) + [
                'flags' => array_map(fn ($a) => ['supplier_id' => $a['supplier_id'], 'name' => $names[$a['supplier_id']], 'flag' => $a['flag'], 'reasons' => $a['reasons']], array_values($performance['result'])),
            ]);
            $this->audit->log('AI_PICK', 'procurement_request', $request->id, null, $by($selection['meta']) + [
                'code_top3' => $payload['code_top3'],
                'picks' => array_map(fn ($p) => ['name' => $names[$p['supplier_id']]] + $p, $selection['result']['picks']),
                'left_out' => $selection['result']['left_out'],
                'difference_reason' => $selection['result']['difference_reason'],
            ]);
        });
    }
}
