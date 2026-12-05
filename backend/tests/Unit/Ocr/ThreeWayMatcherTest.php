<?php

namespace Tests\Unit\Ocr;

use App\Modules\Ocr\Services\DuplicateService;
use App\Modules\Ocr\Services\ThreeWayMatcher;
use PHPUnit\Framework\TestCase;

/** The 3-way match rules and the bill-number helpers: plain PHP, no database. */
class ThreeWayMatcherTest extends TestCase
{
    private function line(array $o = []): array
    {
        return array_merge([
            'id' => 'L1', 'line_number' => 1, 'item_description' => 'Sugar 1 Kg', 'quantity' => 13.0, 'unit_price' => 40.0,
            'product_id' => 501, 'received' => 10.0, 'delivered' => 10.0, 'damaged' => 0.0, 'billed' => 0.0,
        ], $o);
    }

    private function row(array $item, array $line): array
    {
        return (new ThreeWayMatcher)->compareRow($item + ['rate' => 40.0], $line, true);
    }

    public function test_partial_bill_within_what_was_received_matches(): void
    {
        $r = $this->row(['quantity' => 6.0], $this->line());
        $this->assertSame('matched', $r['status']);
        $this->assertNull($r['note']);
        $this->assertSame('Billed 6 of 13 ordered · 7 still to come', $r['progress']);
    }

    public function test_billing_more_than_received_is_a_quantity_mismatch_with_rupee_excess(): void
    {
        $r = $this->row(['quantity' => 12.0], $this->line());
        $this->assertSame('qty_mismatch', $r['status']);
        $this->assertSame(80.0, $r['excess_amount']);
        $this->assertStringContainsString('2 extra × ₹40.00 = ₹80.00', $r['note']);
    }

    public function test_earlier_invoices_are_counted(): void
    {
        $r = $this->row(['quantity' => 6.0], $this->line(['billed' => 6.0]));
        $this->assertSame('qty_mismatch', $r['status']);
        $this->assertStringContainsString('only 4 left to bill', $r['note']);
    }

    public function test_damaged_goods_are_not_billable(): void
    {
        $r = $this->row(['quantity' => 4.0], $this->line(['quantity' => 4.0, 'received' => 3.0, 'delivered' => 4.0, 'damaged' => 1.0]));
        $this->assertSame('qty_mismatch', $r['status']);
        $this->assertStringContainsString('1 damaged', $r['note']);
    }

    public function test_rate_must_match_the_po_rate(): void
    {
        $r = (new ThreeWayMatcher)->compareRow(['quantity' => 1.0, 'rate' => 45.0], $this->line(), true);
        $this->assertSame('rate_mismatch', $r['status']);
        $this->assertSame(5.0, $r['excess_amount']);
    }

    public function test_item_not_on_po_and_nothing_received(): void
    {
        $m = new ThreeWayMatcher;
        $this->assertSame('not_on_po', $m->compareRow(['quantity' => 1.0, 'rate' => 1.0], null, true)['status']);
        $this->assertSame('not_received', $this->row(['quantity' => 1.0], $this->line(['received' => 0.0, 'delivered' => 0.0]))['status']);
    }

    public function test_two_rows_on_the_same_po_line_are_counted_together(): void
    {
        $items = [
            ['quantity' => 6.0, 'rate' => 40.0, 'po_line_id' => 'L1'],
            ['quantity' => 6.0, 'rate' => 40.0, 'po_line_id' => 'L1'],
        ];
        $rows = (new ThreeWayMatcher)->compareAll($items, [$this->line()], true);
        $this->assertSame('matched', $rows[0]['status']);
        $this->assertSame('qty_mismatch', $rows[1]['status']);
    }

    public function test_invoice_status(): void
    {
        $m = new ThreeWayMatcher;
        $ok = [['status' => 'matched']];
        $this->assertSame('matched', $m->invoiceStatus($ok, true, false));
        $this->assertSame('needs_review', $m->invoiceStatus($ok, true, true));
        $this->assertSame('mismatch', $m->invoiceStatus([['status' => 'qty_mismatch']], true, false));
        $this->assertSame('not_matched', $m->invoiceStatus($ok, false, false));
    }

    public function test_money_rounds_like_the_screen(): void
    {
        $this->assertSame('₹149.97', ThreeWayMatcher::money(149.975));
    }

    public function test_bill_numbers_ignore_spaces_dashes_and_capitals(): void
    {
        $this->assertSame('INV001', DuplicateService::normalize('inv / 001'));
        $this->assertSame(DuplicateService::normalize('INV-001'), DuplicateService::normalize('Inv 001'));
    }

    public function test_financial_year_runs_april_to_march(): void
    {
        $this->assertSame(2026, DuplicateService::financialYear('2026-05-10'));
        $this->assertSame(2026, DuplicateService::financialYear('2027-02-01'));
        $this->assertSame(2025, DuplicateService::financialYear('2026-03-31'));
        $this->assertNull(DuplicateService::financialYear(null));
    }
}
