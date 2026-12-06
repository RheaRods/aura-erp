<?php

namespace Tests\Unit\Owner;

use App\Modules\Owner\Support\StockStatus;
use PHPUnit\Framework\TestCase;

/** healthy / low / out / unknown. The SQL CASE in StockStatus::SQL_CASE is checked against this on a real PostgreSQL. */
class StockStatusTest extends TestCase
{
    public function test_a_product_with_no_stock_record_is_unknown_not_out_of_stock(): void
    {
        $this->assertSame('unknown', StockStatus::classify(null, 20));
        $this->assertSame('unknown', StockStatus::classify(null, null));
    }

    public function test_zero_or_negative_stock_is_out(): void
    {
        $this->assertSame('out', StockStatus::classify(0, 20));
        $this->assertSame('out', StockStatus::classify(-3, 20));
        $this->assertSame('out', StockStatus::classify(0, null));
    }

    public function test_at_or_below_the_reorder_level_is_low(): void
    {
        $this->assertSame('low', StockStatus::classify(1, 20));
        $this->assertSame('low', StockStatus::classify(20, 20));
    }

    public function test_above_the_reorder_level_is_in_stock(): void
    {
        $this->assertSame('in_stock', StockStatus::classify(21, 20));
        $this->assertSame('in_stock', StockStatus::classify(500, 20));
    }

    public function test_without_a_reorder_level_any_positive_stock_is_in_stock(): void
    {
        $this->assertSame('in_stock', StockStatus::classify(1, null));
    }
}
