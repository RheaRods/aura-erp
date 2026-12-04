<?php

namespace App\Modules\Procurement\Models\Concerns;

use App\Modules\Procurement\Models\Concerns\ReadOnlyBuilder;
use LogicException;

/**
 * For teammates' tables that procurement only reads (suppliers, item_master,
 * ...). Blocks every write path: model save/create/update/delete events,
 * direct save()/delete() calls, and query-builder insert/update/delete.
 */
trait ReadOnlyModel
{
    public static function bootReadOnlyModel(): void
    {
        foreach (['creating', 'updating', 'saving', 'deleting', 'restoring', 'forceDeleting'] as $event) {
            static::registerModelEvent($event, function ($model) use ($event) {
                throw static::readOnlyViolation($event);
            });
        }
    }

    public function save(array $options = []): bool
    {
        throw static::readOnlyViolation('save');
    }

    public function delete(): ?bool
    {
        throw static::readOnlyViolation('delete');
    }

    public function forceDelete(): ?bool
    {
        throw static::readOnlyViolation('forceDelete');
    }

    public function newEloquentBuilder($query): ReadOnlyBuilder
    {
        return new ReadOnlyBuilder($query);
    }

    public static function readOnlyViolation(string $operation): LogicException
    {
        return new LogicException(sprintf(
            '%s is read-only (table "%s" belongs to another module); %s is not allowed.',
            static::class,
            (new static)->getTable(),
            $operation,
        ));
    }
}
