<?php

namespace App\Modules\Trends\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Trends\Services\ApprovedQueue;
use App\Modules\Trends\Services\DecisionRules;
use DomainException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;
use Symfony\Component\HttpFoundation\StreamedResponse;

class TrendDecisionController extends Controller
{
    private const COMMON = [
        'quantity' => ['sometimes', 'nullable', 'integer', 'min:1', 'max:100000'],
        'note' => ['sometimes', 'nullable', 'string', 'max:500'],
        'decided_by' => ['sometimes', 'nullable', 'string', 'max:100'],
    ];

    /** POST /api/trends/recommendations/{id}/approve  {quantity?, note?, decided_by?} */
    public function approve(Request $request, int $id): JsonResponse
    {
        return $this->decide('approve', $id, $request->validate(self::COMMON));
    }

    /** POST /api/trends/recommendations/{id}/reject  {reason, note?, decided_by?} */
    public function reject(Request $request, int $id): JsonResponse
    {
        return $this->decide('reject', $id, $request->validate(self::COMMON + ['reason' => ['required', 'string', 'max:500']]));
    }

    /** POST /api/trends/recommendations/{id}/ignore  {note?, decided_by?} */
    public function ignore(Request $request, int $id): JsonResponse
    {
        return $this->decide('ignore', $id, $request->validate(self::COMMON));
    }

    /** PATCH /api/trends/recommendations/{id}  {quantity, note?, decided_by?} : change the quantity, stay pending */
    public function edit(Request $request, int $id): JsonResponse
    {
        return $this->decide('edit', $id, $request->validate(['quantity' => ['required', 'integer', 'min:1', 'max:100000']] + self::COMMON));
    }

    /** GET /api/trends/approved : approved items waiting for Procurement. */
    public function approved(): JsonResponse
    {
        return response()->json($this->approvedRecords());
    }

    /** GET /api/trends/approved/export : the same list as a CSV download. */
    public function export(): StreamedResponse
    {
        $records = $this->approvedRecords();
        $name = 'approved_trend_recommendations_'.now()->utc()->format('Ymd_His').'.csv';

        return response()->streamDownload(function () use ($records) {
            $out = fopen('php://output', 'w');
            fputcsv($out, ApprovedQueue::CSV_HEADER);
            foreach ($records as $record) {
                fputcsv($out, ApprovedQueue::csvLine($record));
            }
            fclose($out);
        }, $name, ['Content-Type' => 'text/csv; charset=UTF-8']);
    }

    private function approvedRecords(): array
    {
        return DB::table('ai_recommendations')
            ->where('status', 'approved')
            ->orderBy('recommend_id')
            ->get()
            ->map(function ($row) {
                $arr = (array) $row;
                $arr['payload_json'] = json_decode((string) $row->payload_json, true) ?: [];

                return ApprovedQueue::toRecord($arr);
            })->all();
    }

    private function decide(string $action, int $id, array $input): JsonResponse
    {
        try {
            $updated = DB::transaction(function () use ($action, $id, $input) {
                // Lock the row so two people (or a double click) cannot both decide it.
                $row = DB::table('ai_recommendations')->where('recommend_id', $id)->lockForUpdate()->first();
                if (! $row) {
                    abort(404, 'Recommendation not found.');
                }

                $new = DecisionRules::apply($action, [
                    'status' => (string) $row->status,
                    'recommend_qty' => $row->recommend_qty !== null ? (int) $row->recommend_qty : null,
                    'edited' => (bool) $row->edited,
                    'payload' => json_decode((string) $row->payload_json, true) ?: [],
                ], $input, now()->utc()->format('Y-m-d H:i:s'));

                $changes = [
                    'status' => $new['status'],
                    'recommend_qty' => $new['recommend_qty'],
                    'edited' => $new['edited'],
                    'rejection_reason' => $new['rejection_reason'],
                    'payload_json' => json_encode($new['payload'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
                ];
                DB::table('ai_recommendations')->where('recommend_id', $id)->update($changes);

                // Answer from what we just wrote: saves one round trip to the remote database.
                foreach ($changes as $column => $value) {
                    $row->{$column} = $value;
                }

                return $row;
            });
        } catch (InvalidArgumentException $e) {
            return response()->json(['message' => $e->getMessage()], 422);
        } catch (DomainException $e) {
            return response()->json(['message' => $e->getMessage()], 409);
        }

        $updated->payload_json = json_decode((string) $updated->payload_json, true);
        $updated->original_payload_json = json_decode((string) $updated->original_payload_json, true);

        return response()->json($updated);
    }
}






