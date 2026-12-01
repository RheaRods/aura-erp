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
        $candidates = SupplierScorer::fromConfig()->score(
            $this->facts->forRequest($request, $excluded),
            $type,
            $request->product_id,
        );

        $suggested = array_values(array_slice(array_filter($candidates, fn ($c) => ! $c['excluded'] && $c['composite'] !== null), 0, 3));

        return [
            'request_type' => $type,
            'excluded_supplier_ids' => $excluded,
            'candidates' => $candidates,
            'suggested_top3' => array_map(fn ($c) => [
                'supplier_id' => $c['supplier_id'],
                'rank' => $c['rank'],
                'composite' => $c['composite'],
                'confidence' => $c['confidence'],
                'unit_price' => $c['quoted_price'],
            ], $suggested),
            'needs_discovery' => $type === 'new_item' && $candidates === [],
        ];
    }
}
