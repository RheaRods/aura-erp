<?php

namespace App\Modules\Procurement\Services\Scoring;

use App\Modules\Procurement\Models\ProcurementRequest;
use App\Modules\Procurement\Services\RequestService;

/**
 * Ranks candidate suppliers for a request (P3, code only):
 * read-only facts -> pure SupplierScorer -> sorted candidates with evidence.
 */
class ScoringService
{
    public function __construct(
        private readonly CandidateFactsRepository $facts,
        private readonly RequestService $requests,
    ) {}

    public function rank(ProcurementRequest $request): array
    {
        $type = CandidateFactsRepository::requestType($request);
        $excluded = $this->requests->excludedSupplierIds($request);
        $facts = $this->facts->forRequest($request, $excluded);
        $candidates = SupplierScorer::fromConfig()->score(
            $facts,
            $type,
            $request->product_id,
        );

        $cfg = config('procurement.scoring.suggest');

        return [
            'request_type' => $type,
            'excluded_supplier_ids' => $excluded,
            'candidates' => $candidates,
            'facts' => array_column($facts, null, 'supplierId'), // raw history, for the AI agents
            'suggested_top3' => SupplierScorer::suggest($candidates, (float) $cfg['min_confidence'], (int) $cfg['size']),
            'needs_discovery' => $type === 'new_item' && $candidates === [],
        ];
    }
}
