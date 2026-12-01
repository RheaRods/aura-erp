<?php

namespace App\Modules\Procurement\Models\Concerns;

use Illuminate\Database\Eloquent\Builder;
use LogicException;

/** Eloquent builder for read-only models: every write method throws. */
class ReadOnlyBuilder extends Builder
{
    private function blocked(string $operation): LogicException
    {
        return new LogicException(sprintf(
            'Table "%s" is read-only for the Procurement module; %s is not allowed.',
            $this->getModel()->getTable(),
            $operation,
        ));
    }

    public function insert(array $values) { throw $this->blocked('insert'); }

    public function insertGetId(array $values, $sequence = null) { throw $this->blocked('insertGetId'); }

    public function insertOrIgnore(array $values) { throw $this->blocked('insertOrIgnore'); }

    public function insertUsing(array $columns, $query) { throw $this->blocked('insertUsing'); }

    public function update(array $values) { throw $this->blocked('update'); }

    public function upsert(array $values, $uniqueBy, $update = null) { throw $this->blocked('upsert'); }

    public function updateOrInsert(array $attributes, $values = []) { throw $this->blocked('updateOrInsert'); }

    public function increment($column, $amount = 1, array $extra = []) { throw $this->blocked('increment'); }

    public function decrement($column, $amount = 1, array $extra = []) { throw $this->blocked('decrement'); }

    public function delete() { throw $this->blocked('delete'); }

    public function forceDelete() { throw $this->blocked('forceDelete'); }

    public function truncate() { throw $this->blocked('truncate'); }
}
