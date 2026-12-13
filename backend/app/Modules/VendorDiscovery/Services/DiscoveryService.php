<?php

namespace App\Modules\VendorDiscovery\Services;

use App\Modules\Procurement\Models\ProcurementRequest;
use App\Modules\Procurement\Services\AuditLogger;
use App\Modules\Procurement\Services\RequestService;
use App\Modules\Procurement\Support\ActingUser;
use App\Modules\Procurement\Support\ApprovalRules;
use App\Modules\Procurement\Support\ProcurementException;
use App\Modules\VendorDiscovery\Support\GoaTowns;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;
use Throwable;

/**
 * Web vendor discovery with a human in the loop.
 *
 *  search():  asks the agents service, then QUEUES results in
 *             vendor_discovery_candidates (pending_review). No supplier is created.
 *  approve(): a manager/admin copies ONE candidate into suppliers (source
 *             'discovered') and supplier_products, in one transaction.
 *  reject():  marks it rejected; it is excluded from the next search.
 *
 * Vendors that declined or timed out (po_dispatch_attempts) and vendors rejected
 * here are sent to the agent as the exclusion list.
 */
class DiscoveryService
{
    private const TABLE = 'vendor_discovery_candidates';
    private const MATCH = ['high', 'medium', 'low'];
    private const NEAR = ['local' => 0, 'goa' => 1, 'nearby' => 2, 'india' => 3];

    public function __construct(
        private readonly ActingUser $actingUser,
        private readonly AuditLogger $audit,
        private readonly RequestService $requests,
    ) {}

    public function candidates(string $requestId): array
    {
        $rows = DB::table(self::TABLE)->where('request_id', $requestId)
            ->orderBy('search_round')->orderBy('created_at')->get()
            ->map(fn ($r) => $this->present($r))->all();
        // Nearest vendors first (home town, rest of Goa, nearby places, then the rest of India); unknown last.
        usort($rows, fn ($a, $b) => [$this->nearRank($a), $a['search_round']] <=> [$this->nearRank($b), $b['search_round']]);

        return $rows;
    }

    public function search(ProcurementRequest $request, bool $wider = false): array
    {
        // Don't spend search credits while vendors are already waiting for review.
        $waiting = DB::table(self::TABLE)->where('request_id', $request->id)->where('status', 'pending_review')->count();
        if ($waiting > 0) {
            return $this->result('pending_review', null, $request->id, 0, 'Vendors from an earlier search are waiting for manager review.');
        }

        // A search can be started at any time (nobody sells the item, every vendor said no, or a vendor stopped supplying).
        $excludedIds = $this->requests->excludedSupplierIds($request);

        $productName = trim((string) ($request->product_name ?: $request->title));
        if (mb_strlen($productName) < 2) {
            throw new ProcurementException('The request needs a product name before vendors can be searched.');
        }

        $round = ((int) DB::table(self::TABLE)->where('request_id', $request->id)->max('search_round')) + 1;
        $data = $this->callAgent([
            'request_id' => $request->id,
            'product_name' => $productName,
            'brand' => $request->brand,
            'category' => $request->category,
            'city' => $request->location,
            'quantity' => $request->quantity,
            'search_round' => $round,
            'wider' => $wider,
            'max_results' => $wider ? 10 : 5,
            'exclude' => $this->exclusionList($request->id, $excludedIds),
        ]);

        if (($data['status'] ?? null) === 'not_configured') {
            return $this->result('not_configured', $data['source'] ?? null, $request->id, 0, $data['message'] ?? 'Search is not set up yet.');
        }

        // Never queue a vendor we already have as a supplier (same website, name or phone).
        $known = DB::table('suppliers')->get(['website', 'name', 'phone']);
        $knownDomains = $known->map(fn ($s) => VendorKey::domain($s->website))->filter(fn ($d) => $d && ! VendorKey::isMarketplace($d))->all();
        $knownNames = $known->map(fn ($s) => VendorKey::name($s->name))->filter()->all();
        $knownPhones = $known->map(fn ($s) => VendorKey::phone($s->phone))->filter()->all();
        // ...and never queue the same company twice for this request (name + phone).
        $seen = DB::table(self::TABLE)->where('request_id', $request->id)->get(['name', 'phone'])
            ->map(fn ($r) => VendorKey::name($r->name).'|'.VendorKey::phone($r->phone))->all();

        $staged = 0;
        $alreadyKnown = 0;
        foreach ($data['candidates'] as $c) {
            // A marketplace company page has no domain of its own: the page link goes in `website`.
            $domain = VendorKey::domain($c['domain'] ?? null);
            $name = trim((string) ($c['name'] ?? ''));
            if ($name === '' || ($domain === null && empty($c['website']))) {
                continue;
            }
            $phone = VendorKey::phone($c['phone'] ?? null);
            if (($domain !== null && in_array($domain, $knownDomains, true))
                || in_array(VendorKey::name($name), $knownNames, true)
                || ($phone !== '' && in_array($phone, $knownPhones, true))) {
                $alreadyKnown++;

                continue;
            }
            $key = VendorKey::name($name).'|'.$phone;
            if (in_array($key, $seen, true)) {
                continue;
            }
            $seen[] = $key;
            $ev = is_array($c['evidence'] ?? null) ? $c['evidence'] : [];
            $score = in_array($c['product_match_score'] ?? null, self::MATCH, true) ? $c['product_match_score'] : null;

            $staged += DB::table(self::TABLE)->insertOrIgnore([
                'id' => (string) Str::uuid(),
                'request_id' => $request->id,
                'search_round' => $round,
                'name' => mb_substr($name, 0, 200),
                'domain' => $domain,
                'website' => $c['website'] ?? null,
                'phone' => $c['phone'] ?? null,
                'email' => $c['email'] ?? null,
                'address' => $c['address'] ?? null,
                'city' => $c['city'] ?? null,
                'product_name_raw' => isset($c['product_name_raw']) ? mb_substr((string) $c['product_name_raw'], 0, 200) : null,
                'quoted_price' => isset($c['quoted_price']) && is_numeric($c['quoted_price']) ? $c['quoted_price'] : null,
                'product_match_score' => $this->enum('product_match_score', $score),
                'evidence' => json_encode($ev),
                'is_sample' => (bool) ($c['is_sample'] ?? false),
                'status' => 'pending_review',
            ]);
        }

        $this->audit->log('VENDOR_DISCOVERY_SEARCHED', 'procurement_request', $request->id, null, [
            'round' => $round, 'source' => $data['source'] ?? null, 'queued' => $staged,
            'excluded_by_agent' => (int) ($data['filtered_out'] ?? 0), 'already_suppliers' => $alreadyKnown,
        ]);

        if ($staged === 0) {
            return $this->result('none_eligible', $data['source'] ?? null, $request->id, $alreadyKnown + (int) ($data['filtered_out'] ?? 0),
                'No new vendors found. Try "Search wider" or add a vendor manually.');
        }

        return $this->result('ok', $data['source'] ?? null, $request->id, $alreadyKnown + (int) ($data['filtered_out'] ?? 0));
    }

    public function approve(string $candidateId, ?string $comment): array
    {
        $this->requireReviewer();

        return DB::transaction(function () use ($candidateId, $comment) {
            $c = $this->lockPending($candidateId);
            if ($c->is_sample) {
                throw new ProcurementException('Sample data cannot become a supplier.');
            }
            $duplicate = DB::table('suppliers')->get(['website', 'name', 'phone'])->contains(
                fn ($s) => ($c->domain !== null && VendorKey::domain($s->website) === $c->domain)
                    || VendorKey::name($s->name) === VendorKey::name($c->name)
                    || (VendorKey::phone($c->phone) !== '' && VendorKey::phone($s->phone) === VendorKey::phone($c->phone)),
            );
            if ($duplicate) {
                throw new ProcurementException("{$c->name} is already a supplier. Reject this candidate instead.");
            }

            $ev = json_decode((string) $c->evidence, true) ?: [];
            $request = DB::table('procurement_requests')->where('id', $c->request_id)->first(['id', 'product_id']);

            // Approximate location from the city, only when the town is in our small list; otherwise left empty.
            $where = GoaTowns::coordinates($c->city);
            $geo = $where !== null && Schema::hasColumn('suppliers', 'latitude') && Schema::hasColumn('suppliers', 'longitude')
                ? ['latitude' => $where[0], 'longitude' => $where[1]] : [];

            $supplierId = DB::table('suppliers')->insertGetId([
                'name' => $c->name,
                'phone' => $c->phone,
                'email' => $c->email,
                'address' => $c->address,
                'city' => $c->city,
                'website' => $c->website,
                'source' => $this->enum('supplier_source', 'discovered'),
                'rating' => isset($ev['rating']) && is_numeric($ev['rating']) ? $ev['rating'] : null,
                'is_previous_supplier' => false,
            ] + $geo, 'supplier_id');

            DB::table('supplier_products')->insert([
                'supplier_id' => $supplierId,
                'product_id' => $request->product_id ?? null,
                'product_name_raw' => $c->product_name_raw,
                'quoted_price' => $c->quoted_price,
                'product_match_score' => $this->enum('product_match_score', $c->product_match_score),
                'source' => 'web',
                'fetched_at' => now(),
            ]);

            $this->review($c->id, 'approved', $comment, $supplierId);
            $this->audit->log('VENDOR_DISCOVERY_APPROVED', 'procurement_request', $c->request_id, null,
                ['candidate_id' => $c->id, 'supplier_id' => $supplierId, 'name' => $c->name, 'comment' => $comment]);

            return ['status' => 'approved', 'supplier_id' => $supplierId];
        });
    }

    public function reject(string $candidateId, ?string $comment): array
    {
        $this->requireReviewer();

        return DB::transaction(function () use ($candidateId, $comment) {
            $c = $this->lockPending($candidateId);
            $this->review($c->id, 'rejected', $comment, null);
            $this->audit->log('VENDOR_DISCOVERY_REJECTED', 'procurement_request', $c->request_id, null,
                ['candidate_id' => $c->id, 'name' => $c->name, 'comment' => $comment]);

            return ['status' => 'rejected'];
        });
    }

    // ---------------------------------------------------------------- helpers

    private function requireReviewer(): void
    {
        if (! $this->actingUser->hasRole(...ApprovalRules::APPROVER_ROLES)) {
            throw new ProcurementException('Only a manager or admin can approve or reject discovered vendors.', 403);
        }
    }

    private function lockPending(string $id): object
    {
        $c = DB::table(self::TABLE)->where('id', $id)->lockForUpdate()->first();
        if (! $c) {
            throw new ProcurementException('Candidate not found.', 404);
        }
        if ($c->status !== 'pending_review') {
            throw new ProcurementException("This vendor was already {$c->status}.");
        }

        return $c;
    }

    private function review(string $id, string $status, ?string $comment, ?int $supplierId): void
    {
        DB::table(self::TABLE)->where('id', $id)->update([
            'status' => $status,
            'reviewed_by' => $this->actingUser->id(),
            'reviewed_at' => now(),
            'review_comment' => $comment,
            'supplier_id' => $supplierId,
        ]);
    }

    /** Suppliers that declined / timed out, plus vendors a manager already rejected for this request. */
    private function exclusionList(string $requestId, array $excludedSupplierIds): array
    {
        $out = [];
        if ($excludedSupplierIds !== []) {
            foreach (DB::table('suppliers')->whereIn('supplier_id', $excludedSupplierIds)->get(['supplier_id', 'name', 'website']) as $s) {
                $out[] = ['supplier_id' => (int) $s->supplier_id, 'name' => $s->name, 'website' => $s->website];
            }
        }
        foreach (DB::table(self::TABLE)->where('request_id', $requestId)->where('status', 'rejected')->get(['name', 'website', 'domain']) as $r) {
            $out[] = ['name' => $r->name, 'website' => $r->website ?: $r->domain];
        }

        return $out;
    }

    private function callAgent(array $payload): array
    {
        $url = config('procurement.agents.url');
        if (! $url) {
            throw new ProcurementException('Vendor search is not configured (AGENTS_URL). Add a vendor manually.', 503);
        }
        try {
            $response = Http::acceptJson()
                ->withToken((string) config('procurement.agents.token'))
                ->connectTimeout(3)
                ->timeout((int) config('procurement.agents.call_timeout_seconds', 30))
                ->post(rtrim($url, '/').'/vendor-discovery/search', $payload);
        } catch (Throwable $e) {
            throw new ProcurementException('Vendor search is unavailable right now. Add a vendor manually.', 503);
        }
        if ($response->failed()) {
            throw new ProcurementException('Vendor search failed (HTTP '.$response->status().'). Try again later or add a vendor manually.', 502);
        }
        $data = $response->json();
        if (! is_array($data) || ! is_array($data['candidates'] ?? null)) {
            throw new ProcurementException('Vendor search returned an unexpected answer. Add a vendor manually.', 502);
        }

        return $data;
    }

    /**
     * Postgres enum columns need an explicit cast; SQLite (tests) has no enums.
     * The value is checked against a fixed list first, so it can't inject SQL.
     */
    private function enum(string $type, ?string $value)
    {
        $allowed = ['product_match_score' => self::MATCH, 'supplier_source' => ['existing', 'discovered']];
        if ($value === null || ! in_array($value, $allowed[$type] ?? [], true)) {
            return null;
        }

        return DB::getDriverName() === 'pgsql' ? DB::raw("'{$value}'::{$type}") : $value;
    }

    private function present(object $r): array
    {
        return [
            'id' => $r->id, 'request_id' => $r->request_id, 'search_round' => (int) $r->search_round,
            'name' => $r->name, 'domain' => $r->domain, 'website' => $r->website,
            'phone' => $r->phone, 'email' => $r->email, 'city' => $r->city,
            'product_name_raw' => $r->product_name_raw,
            'quoted_price' => $r->quoted_price !== null ? (float) $r->quoted_price : null,
            'product_match_score' => $r->product_match_score,
            'evidence' => json_decode((string) $r->evidence, true) ?: new \stdClass,
            'is_sample' => (bool) $r->is_sample,
            'nearness' => (json_decode((string) $r->evidence, true) ?: [])['nearness'] ?? null,
            'status' => $r->status, 'review_comment' => $r->review_comment,
            'reviewed_at' => $r->reviewed_at, 'supplier_id' => $r->supplier_id !== null ? (int) $r->supplier_id : null,
        ];
    }

    private function nearRank(array $c): int
    {
        return self::NEAR[$c['nearness'] ?? ''] ?? 4;
    }

    private function result(string $status, ?string $source, string $requestId, int $filteredOut, ?string $message = null): array
    {
        return [
            'status' => $status,
            'source' => $source,
            'filtered_out' => $filteredOut,
            'message' => $message,
            'candidates' => array_values(array_filter(
                $this->candidates($requestId), fn ($c) => $c['status'] === 'pending_review',
            )),
        ];
    }
}
