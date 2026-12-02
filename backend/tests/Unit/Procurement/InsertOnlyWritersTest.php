<?php

namespace Tests\Unit\Procurement;

use App\Modules\Procurement\Services\ItemMasterWriter;
use App\Modules\Procurement\Services\SupplierOrderHistoryWriter;
use PHPUnit\Framework\TestCase;

/** The writers for teammates' tables expose one insert and nothing else. */
class InsertOnlyWritersTest extends TestCase
{
    public function test_each_writer_has_only_its_insert_method(): void
    {
        foreach ([ItemMasterWriter::class => 'insertNewItem', SupplierOrderHistoryWriter::class => 'insertDelivery'] as $class => $method) {
            $this->assertSame([$method], get_class_methods($class));
            $this->assertTrue((new \ReflectionClass($class))->isFinal());
        }
    }
}
