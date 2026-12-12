<?php

namespace App\Modules\Owner\Services;

use Illuminate\Support\Facades\DB;

/**
 * One read-only timeline made of the two logs the database has:
 *   audit_log     who did what to which record (procurement entity types today), with before/after values
 *   activity_log  short system events (event_type, description); has no user column
 * Nothing in this class writes, and no route offers an edit or a delete.
 *
 * Times are returned as UTC ISO-8601. activity_log.created_at is "timestamp without time zone"; it is read as UTC,
 * which is what the database's now() gives.
 */
final class ActivityFeed
{
    private const FEED = "WITH feed AS (
            SELECT a.id::text AS id, a.created_at AS at, 'audit_log' AS source, a.user_id::text AS user_id, u.full_name AS user_name,
                   a.action AS action, a.entity_type AS module, a.entity_id::text AS record_id,
                   a.old_values AS old_values, a.new_values AS new_values, CAST(NULL AS text) AS description
            FROM audit_log a
            LEFT JOIN user_profiles u ON u.id = a.user_id
            UNION ALL
            SELECT 'activity-' || l.log_id::text, l.created_at AT TIME ZONE 'UTC', 'activity_log', CAST(NULL AS text), CAST(NULL AS text),
                   l.event_type, COALESCE(l.reference_table, 'activity_log'), l.reference_id::text,
                   CAST(NULL AS jsonb), CAST(NULL AS jsonb), l.description
            FROM activity_log l
        )";

    /**
     * @param  array{module?:?string,action?:?string,source?:?string,user_id?:?string,q?:?string,from?:?string,to?:?string,page?:int,per_page?:int}  $f
     */
    public function list(array $f): array
    {
        $where = [];
        $bind = [];
        if (! empty($f['module'])) {
            $where[] = 'f.module = :module';
            $bind['module'] = $f['module'];
        }
        if (! empty($f['action'])) {
            $where[] = 'UPPER(f.action) = UPPER(:action)';
            $bind['action'] = $f['action'];
        }
        if (! empty($f['source']) && in_array($f['source'], ['audit_log', 'activity_log'], true)) {
            $where[] = 'f.source = :source';
            $bind['source'] = $f['source'];
        }
        if (! empty($f['user_id'])) {
            $where[] = 'f.user_id = :user_id';
            $bind['user_id'] = $f['user_id'];
        }
        if (isset($f['q']) && trim((string) $f['q']) !== '') {
            $where[] = "CONCAT_WS(' ', f.action, f.module, f.user_name, f.description, CAST(f.new_values AS text)) ILIKE :q";
            $bind['q'] = '%'.addcslashes(trim((string) $f['q']), '%_\\').'%';
        }
        if (! empty($f['from'])) {
            $where[] = "(f.at AT TIME ZONE 'UTC') >= CAST(:from AS timestamp)";
            $bind['from'] = $f['from'];
        }
        if (! empty($f['to'])) {
            $where[] = "(f.at AT TIME ZONE 'UTC') < CAST(:to AS date) + 1";
            $bind['to'] = $f['to'];
        }
        $w = $where ? 'WHERE '.implode(' AND ', $where) : '';

        $perPage = max(1, min(100, (int) ($f['per_page'] ?? 25)));
        $page = max(1, (int) ($f['page'] ?? 1));
        $offset = ($page - 1) * $perPage;

        $count = (array) (DB::select(self::FEED." SELECT COUNT(*) AS n FROM feed f {$w}", $bind)[0] ?? ['n' => 0]);
        $rows = DB::select(self::FEED."
            SELECT f.id, to_char(f.at AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"') AS at, f.source, f.user_id, f.user_name,
                   f.action, f.module, f.record_id, f.old_values, f.new_values, f.description
            FROM feed f {$w}
            ORDER BY f.at DESC, f.id
            LIMIT {$perPage} OFFSET {$offset}", $bind);
        $total = (int) ($count['n'] ?? 0);

        return [
            'data' => array_map(fn ($r) => $this->row((array) $r), array_values($rows)),
            'meta' => ['current_page' => $page, 'last_page' => max(1, (int) ceil($total / $perPage)), 'per_page' => $perPage, 'total' => $total],
        ];
    }

    private function row(array $r): array
    {
        $new = $this->json($r['new_values'] ?? null);

        return [
            'id' => $r['id'], 'at' => $r['at'], 'source' => $r['source'],
            'user' => $r['user_id'] ? ['id' => $r['user_id'], 'name' => $r['user_name']] : null,
            'action' => $r['action'], 'module' => $r['module'], 'record_id' => $r['record_id'],
            'summary' => $r['description'] ?: $this->summary($new),
            'old_values' => $this->json($r['old_values'] ?? null), 'new_values' => $new,
        ];
    }

    /** "status: approved · po_number: PO-2041": the first few plain values of what the action wrote. */
    private function summary(mixed $new): ?string
    {
        if (! is_array($new)) {
            return null;
        }
        $parts = [];
        foreach ($new as $k => $v) {
            if (is_scalar($v) && $v !== '' && ! in_array($k, ['id', 'created_at', 'updated_at'], true)) {
                $parts[] = $k.': '.mb_substr((string) $v, 0, 40);
            }
            if (count($parts) === 3) {
                break;
            }
        }

        return $parts ? implode(' · ', $parts) : null;
    }

    private function json(mixed $v): mixed
    {
        if (is_string($v) && $v !== '') {
            $d = json_decode($v, true);

            return json_last_error() === JSON_ERROR_NONE ? $d : $v;
        }

        return $v === '' ? null : $v;
    }
}
