<?php

namespace App\Console\Commands;

use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Throwable;

/**
 * Read-only dump of the live Postgres schema to Markdown.
 *
 * Reads information_schema and pg_catalog only, inside a READ ONLY
 * transaction that is always rolled back, so it cannot write to the
 * shared Supabase database even by accident.
 */
class DumpSchemaDocs extends Command
{
    protected $signature = 'schema:dump-docs
        {--output= : Output file (default: ../docs/schema/live_schema.md)}
        {--schema=public : Postgres schema to document}';

    protected $description = 'Read-only: document tables, columns, defaults, constraints, enums and functions to docs/schema/live_schema.md';

    public function handle(): int
    {
        $connection = DB::connection();

        if ($connection->getDriverName() !== 'pgsql') {
            $this->error('schema:dump-docs only works on a pgsql connection (DB_CONNECTION=pgsql). Current: '.$connection->getDriverName());

            return self::FAILURE;
        }

        $schema = (string) $this->option('schema');
        $output = $this->option('output') ?: base_path('../docs/schema/live_schema.md');

        $connection->beginTransaction();
        try {
            // Any write attempted in this transaction fails at the database.
            $connection->statement('SET TRANSACTION READ ONLY');

            $columns = $connection->select(<<<'SQL'
                SELECT c.table_name, c.column_name, c.data_type, c.udt_name,
                       c.is_nullable, c.column_default, c.ordinal_position,
                       c.is_generated, c.generation_expression
                FROM information_schema.columns c
                JOIN information_schema.tables t
                  ON t.table_schema = c.table_schema AND t.table_name = c.table_name
                WHERE c.table_schema = ? AND t.table_type = 'BASE TABLE'
                ORDER BY c.table_name, c.ordinal_position
            SQL, [$schema]);

            $constraints = $connection->select(<<<'SQL'
                SELECT cl.relname AS table_name, con.conname AS name, con.contype AS type,
                       pg_get_constraintdef(con.oid, true) AS definition
                FROM pg_constraint con
                JOIN pg_class cl ON cl.oid = con.conrelid
                JOIN pg_namespace n ON n.oid = cl.relnamespace
                WHERE n.nspname = ?
                ORDER BY cl.relname, con.contype, con.conname
            SQL, [$schema]);

            $enums = $connection->select(<<<'SQL'
                SELECT t.typname AS enum_name, e.enumlabel AS label
                FROM pg_type t
                JOIN pg_enum e ON e.enumtypid = t.oid
                JOIN pg_namespace n ON n.oid = t.typnamespace
                WHERE n.nspname = ?
                ORDER BY t.typname, e.enumsortorder
            SQL, [$schema]);

            // Exclude functions that belong to extensions.
            $functions = $connection->select(<<<'SQL'
                SELECT p.proname AS name,
                       pg_get_function_identity_arguments(p.oid) AS arguments,
                       pg_get_function_result(p.oid) AS returns,
                       l.lanname AS language,
                       p.prosecdef AS security_definer
                FROM pg_proc p
                JOIN pg_namespace n ON n.oid = p.pronamespace
                JOIN pg_language l ON l.oid = p.prolang
                WHERE n.nspname = ? AND p.prokind = 'f'
                  AND NOT EXISTS (
                      SELECT 1 FROM pg_depend d
                      WHERE d.objid = p.oid AND d.deptype = 'e'
                  )
                ORDER BY p.proname
            SQL, [$schema]);
        } catch (Throwable $e) {
            $this->error('Schema read failed: '.$e->getMessage());

            return self::FAILURE;
        } finally {
            $connection->rollBack();
        }

        $markdown = $this->render($schema, $columns, $constraints, $enums, $functions);

        if (! is_dir(dirname($output))) {
            mkdir(dirname($output), 0775, true);
        }
        file_put_contents($output, $markdown);

        $tables = count(array_unique(array_map(fn ($c) => $c->table_name, $columns)));
        $this->info("Wrote {$output}");
        $this->line("  {$tables} tables, ".count($constraints).' constraints, '
            .count(array_unique(array_map(fn ($e) => $e->enum_name, $enums))).' enums, '
            .count($functions).' functions');

        return self::SUCCESS;
    }

    private function render(string $schema, array $columns, array $constraints, array $enums, array $functions): string
    {
        $esc = fn ($v) => $v === null ? '' : str_replace(['|', "\n"], ['\|', ' '], (string) $v);
        $types = ['p' => 'PRIMARY KEY', 'f' => 'FOREIGN KEY', 'u' => 'UNIQUE', 'c' => 'CHECK', 'x' => 'EXCLUDE', 't' => 'TRIGGER'];

        $out = [];
        $out[] = '# Live schema: `'.$schema.'`';
        $out[] = '';
        $out[] = 'Generated by `php artisan schema:dump-docs` on '.now()->toDateTimeString().' (read-only). Do not edit by hand.';
        $out[] = '';

        $out[] = '## Enums';
        $out[] = '';
        $grouped = [];
        foreach ($enums as $e) {
            $grouped[$e->enum_name][] = $e->label;
        }
        if (! $grouped) {
            $out[] = '_None._';
        } else {
            $out[] = '| Enum | Values (in order) |';
            $out[] = '|---|---|';
            foreach ($grouped as $name => $labels) {
                $out[] = '| `'.$name.'` | '.$esc(implode(', ', array_map(fn ($l) => "`{$l}`", $labels))).' |';
            }
        }
        $out[] = '';

        $byTable = [];
        foreach ($columns as $c) {
            $byTable[$c->table_name][] = $c;
        }
        $consByTable = [];
        foreach ($constraints as $c) {
            $consByTable[$c->table_name][] = $c;
        }

        $out[] = '## Tables';
        $out[] = '';
        foreach ($byTable as $table => $cols) {
            $out[] = '### `'.$table.'`';
            $out[] = '';
            $out[] = '| Column | Type | Nullable | Default |';
            $out[] = '|---|---|---|---|';
            foreach ($cols as $c) {
                $type = $c->data_type === 'USER-DEFINED' ? 'enum `'.$c->udt_name.'`' : $c->data_type;
                // Generated columns can't be written; show their expression instead of a default.
                $default = $c->is_generated === 'ALWAYS'
                    ? 'GENERATED ALWAYS AS `'.$esc($c->generation_expression).'`'
                    : ($c->column_default === null ? '' : '`'.$esc($c->column_default).'`');
                $out[] = '| `'.$c->column_name.'` | '.$esc($type).' | '.($c->is_nullable === 'YES' ? 'yes' : 'no')
                    .' | '.$default.' |';
            }
            if (! empty($consByTable[$table])) {
                $out[] = '';
                $out[] = '| Constraint | Kind | Definition |';
                $out[] = '|---|---|---|';
                foreach ($consByTable[$table] as $con) {
                    $out[] = '| `'.$con->name.'` | '.($types[$con->type] ?? $con->type).' | `'.$esc($con->definition).'` |';
                }
            }
            $out[] = '';
        }

        $out[] = '## Functions';
        $out[] = '';
        if (! $functions) {
            $out[] = '_None._';
        } else {
            $out[] = '| Function | Arguments | Returns | Language | Security definer |';
            $out[] = '|---|---|---|---|---|';
            foreach ($functions as $f) {
                $out[] = '| `'.$f->name.'` | `'.$esc($f->arguments).'` | `'.$esc($f->returns).'` | '.$f->language.' | '.($f->security_definer ? 'yes' : 'no').' |';
            }
        }
        $out[] = '';

        return implode("\n", $out);
    }
}
