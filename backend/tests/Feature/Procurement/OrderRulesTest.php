<?php

namespace Tests\Feature\Procurement;

use App\Modules\Procurement\Models\ApprovalThreshold;
use App\Modules\Procurement\Models\AuditLog;
use App\Modules\Procurement\Models\PoDispatchAttempt;
use App\Modules\Procurement\Models\ProcurementRequest;
use App\Modules\Procurement\Models\ProcurementShortlist;
use App\Modules\Procurement\Models\PurchaseOrder;
use App\Modules\Procurement\Models\VendorResponse;
use App\Modules\Procurement\Services\InvoiceLookup;
use App\Modules\Procurement\Services\PurchaseOrderService;
use App\Modules\Procurement\Services\RequestService;
use App\Modules\Procurement\Support\ActingUser;
use App\Modules\Procurement\Support\ApprovalRules;
use App\Modules\Procurement\Support\BusinessHours;
use App\Modules\Procurement\Support\NumberGenerator;
use App\Modules\Procurement\Support\ProcurementException;
use Carbon\CarbonImmutable;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/**
 * Approval limits, the 10% fallback rule, rediscovery, business hours and
 * reading invoices. Uses an in-memory SQLite database with only the columns
 * these rules need, never the shared one.
 */
class OrderRulesTest extends TestCase
{
    private const MANAGER = '11111111-1111-4111-8111-111111111111';
    private const BUYER = '22222222-2222-4222-8222-222222222222';

    protected function setUp(): void
    {
        parent::setUp();
        $this->assertSame('sqlite', DB::connection()->getDriverName(), 'These tests must never run on the shared database.');
        $this->assertSame(':memory:', DB::connection()->getDatabaseName());

        config(['procurement.po_status_check' => 'v2', 'procurement.fallback_max_increase_pct' => 10,
            'procurement.allow_self_approval' => false, 'procurement.automation' => false]);
        $this->createTables();
        $this->actAs(self::MANAGER, 'manager');
        DB::table('user_profiles')->insert([
            ['id' => self::MANAGER, 'full_name' => 'Manager', 'role' => 'manager'],
            ['id' => self::BUYER, 'full_name' => 'Buyer', 'role' => 'buyer'],
        ]);
        ApprovalThreshold::create(['role' => 'manager', 'max_amount' => 5000, 'is_active' => true]);

        // PO numbers use Postgres functions, so count here instead.
        $this->app->instance(NumberGenerator::class, new class extends NumberGenerator
        {
            public function poNumber(): string
            {
                return 'PO-TEST-'.(PurchaseOrder::query()->count() + 1);
            }
        });
    }

    private function actAs(string $id, string $role): void
    {
        config(['procurement.acting_user' => ['id' => $id, 'role' => $role]]);
        $this->app->instance(ActingUser::class, ActingUser::fromConfig());
    }

    private function createTables(): void
    {
        $tables = [
            'user_profiles' => ['full_name', 'role'],
            'approval_thresholds' => ['role', 'max_amount:decimal', 'is_active:boolean'],
            'audit_log' => ['user_id', 'action', 'entity_type', 'entity_id', 'old_values', 'new_values'],
            'procurement_requests' => ['request_number', 'title', 'requested_by', 'status', 'total_estimate:decimal', 'required_date', 'product_name', 'quantity:decimal', 'priority', 'product_id:integer', 'supplier_id:integer', 'request_type'],
            'procurement_shortlists' => ['request_id', 'supplier_id:integer', 'rank:integer', 'scores', 'source', 'status', 'created_by', 'approved_by', 'approved_at', 'decision_comment'],
            'purchase_orders' => ['po_number', 'procurement_request_id', 'vendor_id', 'supplier_id:integer', 'status', 'total_amount:decimal', 'order_date', 'expected_delivery', 'created_by', 'approved_by', 'approved_at', 'vendor_confirmed_at', 'vendor_confirmation_status', 'cancellation_reason', 'created_via'],
            'po_lines' => ['po_id', 'line_number:integer', 'item_description', 'product_id:integer', 'quantity:decimal', 'unit_price:decimal', 'received_quantity:decimal', 'procurement_request_id'],
            'po_dispatch_attempts' => ['po_id', 'supplier_id:integer', 'rank:integer', 'sent_at', 'deadline_at', 'reminder_sent_at', 'outcome'],
            'vendor_responses' => ['po_id', 'supplier_id:integer', 'channel', 'raw_text', 'intent', 'counter_price:decimal', 'counter_qty:decimal', 'confidence:decimal', 'handled_by', 'handled_at', 'received_at'],
            'goods_receipts' => ['po_id', 'po_line_id', 'quantity_received:decimal', 'quantity_accepted:decimal', 'damaged_qty:decimal', 'is_over_receipt:boolean', 'received_by', 'received_date', 'notes', 'condition', 'wrong_brand:boolean', 'rating:integer', 'review_comments'],
            'invoices' => ['invoice_id:integer', 'purchase_order_id', 'invoice_number', 'invoice_date', 'due_date', 'grand_total:decimal', 'total_amount:decimal', 'match_status', 'match_note', 'payment_status', 'matched_at', 'sent_for_approval_at', 'approved_at', 'approved_by'],
            'delivery_cases' => ['case_id:integer', 'case_number', 'status', 'po_id', 'po_line_id'],
            'delivery_case_commitments' => ['commitment_id:integer', 'case_id:integer', 'kind', 'status', 'quantity_promised:decimal', 'quantity_fulfilled:decimal', 'promised_date'],
            'invoice_line_items' => ['line_id:integer', 'invoice_id:integer', 'line_number:integer', 'item_name', 'quantity:decimal', 'unit_cost:decimal', 'po_line_id', 'po_quantity:decimal', 'received_quantity:decimal', 'po_rate:decimal', 'match_status', 'match_note', 'needs_review:boolean', 'product_id:integer'],
        ];
        foreach ($tables as $name => $columns) {
            Schema::create($name, function (Blueprint $t) use ($columns) {
                $t->string('id')->nullable();
                foreach ($columns as $column) {
                    [$column, $type] = explode(':', $column) + [1 => 'text'];
                    $t->{$type}($column)->nullable();
                }
                $t->timestamps();
            });
        }
    }

    /**
     * A request for 10 units whose rank #1 order (₹100 each) was sent and waits for a reply.
     *
     * @param  float[]  $prices  unit price per rank
     */
    private function sentOrder(array $prices = [100, 105, 108]): PurchaseOrder
    {
        $request = ProcurementRequest::create([
            'request_number' => 'PR-1', 'title' => 'Butter', 'product_name' => 'Butter', 'requested_by' => self::BUYER, 'status' => 'approved',
            'quantity' => 10, 'total_estimate' => $prices[0] * 10, 'priority' => 'medium', 'required_date' => '2026-12-20', 'supplier_id' => 1,
        ]);
        foreach ($prices as $i => $price) {
            ProcurementShortlist::create(['request_id' => $request->id, 'supplier_id' => $i + 1, 'rank' => $i + 1, 'status' => 'approved',
                'source' => 'manual', 'scores' => ['unit_price' => $price], 'approved_by' => self::MANAGER, 'approved_at' => now()]);
        }
        $first = ProcurementShortlist::query()->where('rank', 1)->firstOrFail();
        $po = $this->orders()->createDraftForRank($request, $first, self::MANAGER, now(), autoApproved: false);
        $this->orders()->markSent($po);

        return $po->fresh();
    }

    /** Nobody answered, and the deadline has passed. */
    private function timeOut(PurchaseOrder $po): array
    {
        PoDispatchAttempt::query()->where('po_id', $po->id)->update(['deadline_at' => now()->subMinute()]);

        return $this->orders()->markTimedOut($po);
    }

    private function orders(): PurchaseOrderService
    {
        return app(PurchaseOrderService::class);
    }

    // ------------------------------------------------------------------ limits

    public function test_a_manager_can_approve_up_to_the_limit_but_not_above(): void
    {
        ApprovalThreshold::create(['role' => 'manager', 'max_amount' => 9000, 'is_active' => false]); // switched off: ignored
        $rules = app(ApprovalRules::class);
        $rules->assertCanApprove(5000, self::BUYER, 'order');

        $this->expectException(ProcurementException::class);
        $this->expectExceptionMessage('above your approval limit');
        $rules->assertCanApprove(5000.01, self::BUYER, 'order');
    }

    public function test_the_highest_active_limit_counts(): void
    {
        ApprovalThreshold::create(['role' => 'manager', 'max_amount' => 1000000, 'is_active' => true]);
        $this->assertSame(1000000.0, app(ApprovalRules::class)->limitForRole('manager'));
        $this->assertNull(app(ApprovalRules::class)->limitForRole('admin'));
    }

    public function test_nobody_approves_their_own_request_unless_testing_allows_it(): void
    {
        $rules = app(ApprovalRules::class);
        try {
            $rules->assertCanApprove(100, self::MANAGER, 'order');
            $this->fail('Approved their own request.');
        } catch (ProcurementException $e) {
            $this->assertStringContainsString('someone else has to approve', $e->getMessage());
        }
        config(['procurement.allow_self_approval' => true]);
        $rules->assertCanApprove(100, self::MANAGER, 'order');
    }

    public function test_a_buyer_cannot_approve(): void
    {
        $this->actAs(self::BUYER, 'buyer');
        $this->expectException(AuthorizationException::class);
        app(ApprovalRules::class)->assertCanApprove(1, self::MANAGER, 'order');
    }

    // ---------------------------------------------------------------- fallback

    /** @return array<string, array{float[], float, string}> */
    public static function fallbacks(): array
    {
        return [
            'exactly 10% more: approved automatically' => [[100, 110], 5000, 'draft'],
            'just over 10% more: a manager decides' => [[100, 110.01], 5000, 'pending_approval'],
            'cheaper: approved automatically' => [[100, 90], 5000, 'draft'],
            'within 10% but over the approver\'s limit' => [[100, 105], 1040, 'pending_approval'],
            'no price known' => [[100, 0], 5000, 'pending_approval'],
        ];
    }

    #[DataProvider('fallbacks')]
    public function test_the_next_supplier_is_only_approved_automatically_within_the_rules(array $prices, float $limit, string $expected): void
    {
        $po = $this->sentOrder($prices);
        ApprovalThreshold::query()->update(['max_amount' => $limit]);

        $next = $this->timeOut($po)['fallback_po'];

        $this->assertSame(['declined', $expected, 2], [$po->fresh()->status, $next->status, $next->supplier_id]);
        $this->assertSame($expected === 'draft' ? self::MANAGER : null, $next->approved_by);
        $this->assertSame('timeout', PoDispatchAttempt::query()->where('po_id', $po->id)->value('outcome'));
    }

    public function test_an_unapproved_fallback_cannot_be_sent(): void
    {
        $next = $this->timeOut($this->sentOrder([100, 200]))['fallback_po'];
        $this->expectException(ProcurementException::class);
        $this->orders()->markSent($next);
    }

    public function test_raising_an_order_past_its_approval_needs_a_new_approval(): void
    {
        $next = $this->timeOut($this->sentOrder())['fallback_po'];
        $line = $next->lines()->first();

        $same = $this->orders()->update($next, ['lines' => [['id' => $line->id, 'unit_price' => 110]]]);
        $this->assertSame(['draft', self::MANAGER], [$same->status, $same->approved_by]);
        $more = $this->orders()->update($next, ['lines' => [['id' => $line->id, 'unit_price' => 111]]]);
        $this->assertSame(['pending_approval', null], [$more->status, $more->approved_by]);
    }

    public function test_when_all_three_fail_the_request_goes_back_without_them(): void
    {
        $po = $this->sentOrder();
        $request = $po->request;
        for ($rank = 1; $rank <= 3; $rank++) {
            $this->assertSame($rank, $po->supplier_id);
            $next = $this->timeOut($po)['fallback_po'];
            if ($next) {
                $this->orders()->markSent($next);
                $po = $next->fresh();
            }
        }

        $this->assertNull($next);
        $this->assertSame(['pending', null], [$request->fresh()->status, $request->fresh()->supplier_id]);
        $this->assertEqualsCanonicalizing([1, 2, 3], app(RequestService::class)->excludedSupplierIds($request));
        $this->assertSame(0, ProcurementShortlist::query()->where('status', 'approved')->count());
        $this->assertSame(1, AuditLog::query()->where('action', 'REDISCOVERY_REQUIRED')->count());
    }

    // ------------------------------------------------- is the reply really true?

    private function typeIn(PurchaseOrder $po, string $intent): VendorResponse
    {
        return $this->orders()->recordResponse($po, ['intent' => $intent, 'notes' => 'They said nothing'])['response'];
    }

    private function check(VendorResponse $r): string
    {
        VendorResponse::attachChecks($r->newCollection([$r = $r->fresh()]));

        return $r->check;
    }

    private function supplierClicks(PurchaseOrder $po, string $intent): void
    {
        $this->orders()->supplierReplied(PoDispatchAttempt::query()->where('po_id', $po->id)->firstOrFail(), $intent, null);
    }

    public function test_a_typed_in_yes_or_no_does_not_change_the_order(): void
    {
        foreach (['confirm', 'decline'] as $intent) {
            $po = $this->sentOrder();
            $typed = $this->typeIn($po, $intent);
            $this->assertSame(['sent', 'waiting'], [$po->fresh()->status, $this->check($typed)]);
            $this->assertSame('pending', PoDispatchAttempt::query()->where('po_id', $po->id)->value('outcome'));
            $this->assertSame(1, PurchaseOrder::query()->where('procurement_request_id', $po->procurement_request_id)->count(), 'no next supplier yet');
            ProcurementShortlist::query()->delete();
        }
    }

    public function test_the_supplier_s_own_click_decides(): void
    {
        $po = $this->sentOrder();
        $typed = $this->typeIn($po, 'confirm');
        $this->supplierClicks($po, 'confirm');
        $this->assertSame(['confirmed', 'supplier'], [$po->fresh()->status, $this->check($typed)]);

        ProcurementShortlist::query()->delete();
        $po = $this->sentOrder();
        $typed = $this->typeIn($po, 'confirm');
        $this->supplierClicks($po, 'decline');
        $this->assertSame(['declined', 'mismatch'], [$po->fresh()->status, $this->check($typed)]);
    }

    public function test_a_manager_can_check_it_but_not_their_own_and_not_without_saying_how(): void
    {
        $po = $this->sentOrder();
        $typed = $this->typeIn($po, 'confirm');
        $refused = function (?string $comment, string $why) use ($typed) {
            try {
                $this->orders()->decideResponse($typed, 'accept', $comment);
                $this->fail($why);
            } catch (ProcurementException) {
                $this->assertNull($typed->fresh()->handled_at);
            }
        };
        $refused('Called them', 'checked their own answer');
        config(['procurement.allow_self_approval' => true]);
        $refused(null, 'no reason given');

        $this->orders()->decideResponse($typed, 'accept', 'Called them');
        $this->assertSame(['confirmed', 'manager'], [$po->fresh()->status, $this->check($typed)]);
    }

    public function test_a_buyer_cannot_check_an_answer(): void
    {
        $typed = $this->typeIn($this->sentOrder(), 'confirm');
        $this->actAs(self::BUYER, 'buyer');
        $this->expectException(AuthorizationException::class);
        $this->orders()->decideResponse($typed, 'accept', 'Called them');
    }

    public function test_a_wrong_answer_leaves_the_order_waiting(): void
    {
        $po = $this->sentOrder();
        $typed = $this->typeIn($po, 'decline');
        $this->orders()->decideResponse($typed, 'reject', 'They never answered');
        $this->assertSame(['sent', 'wrong'], [$po->fresh()->status, $this->check($typed)]);
        $this->supplierClicks($po, 'confirm');
        $this->assertSame(['confirmed', 'wrong'], [$po->fresh()->status, $this->check($typed)]);
    }

    public function test_an_order_confirmed_by_a_wrong_answer_can_be_reopened_but_not_the_supplier_s_own(): void
    {
        config(['procurement.allow_self_approval' => true]);
        $po = $this->sentOrder();
        $typed = $this->typeIn($po, 'confirm');
        $this->orders()->decideResponse($typed, 'accept', 'Called them');
        $this->orders()->reopen($po, 'It was another supplier');
        $this->assertSame(['sent', 'pending', 'wrong'], [$po->fresh()->status, $po->fresh()->vendor_confirmation_status, $this->check($typed)]);

        $this->supplierClicks($po, 'confirm');
        $this->expectException(ProcurementException::class);
        $this->orders()->reopen($po, 'Try again');
    }

    public function test_an_order_cannot_time_out_early(): void
    {
        $po = $this->sentOrder();
        $this->expectException(ProcurementException::class);
        $this->orders()->markTimedOut($po);
    }

    // ---------------------------------------------------------- business hours

    /** @return array<string, array{string, float, string}> India time, Mon–Sat 9:00–20:00. 2026-12-04 is a Friday. */
    public static function deadlines(): array
    {
        return [
            'same day' => ['2026-12-04 10:00', 3, '2026-12-04 13:00'],
            'carries over to the next morning' => ['2026-12-04 18:00', 3, '2026-12-05 10:00'],
            'ends exactly at closing time' => ['2026-12-04 17:00', 3, '2026-12-04 20:00'],
            'sent before opening' => ['2026-12-04 06:00', 1, '2026-12-04 10:00'],
            'sent after closing' => ['2026-12-04 22:00', 1, '2026-12-05 10:00'],
            'skips Sunday' => ['2026-12-05 19:30', 1, '2026-12-07 09:30'],
            'longer than one day' => ['2026-12-04 10:00', 12, '2026-12-05 11:00'],
        ];
    }

    #[DataProvider('deadlines')]
    public function test_reply_time_only_runs_in_business_hours(string $from, float $hours, string $expected): void
    {
        $clock = new BusinessHours(['timezone' => 'Asia/Kolkata', 'start' => '09:00', 'end' => '20:00', 'days' => [1, 2, 3, 4, 5, 6]]);
        $end = $clock->addHours(CarbonImmutable::parse($from, 'Asia/Kolkata'), $hours);
        $this->assertSame($expected, $end->setTimezone('Asia/Kolkata')->format('Y-m-d H:i'));
    }

    // ---------------------------------------------------------------- receipts

    /** @return array<string, array{array<string, mixed>, float|string}> accepted quantity, or the field that is wrong */
    public static function receipts(): array
    {
        return [
            'blank accepted, 2 damaged' => [['damaged_qty' => 2, 'condition' => 'partially_damaged'], 8.0],
            'blank accepted, all good' => [['condition' => 'good'], 10.0],
            'all damaged' => [['damaged_qty' => 10, 'condition' => 'damaged'], 0.0],
            'accepted fewer for another reason' => [['quantity_accepted' => 5, 'damaged_qty' => 2, 'condition' => 'partially_damaged'], 5.0],
            'damaged counted as accepted too' => [['quantity_accepted' => 10, 'damaged_qty' => 2, 'condition' => 'partially_damaged'], 'quantity_accepted'],
            'damaged, but how many?' => [['damaged_qty' => 0, 'condition' => 'damaged'], 'damaged_qty'],
        ];
    }

    #[DataProvider('receipts')]
    public function test_damaged_goods_never_count_as_accepted(array $data, float|string $expected): void
    {
        $po = $this->sentOrder();
        $po->update(['status' => 'confirmed']);
        $response = $this->postJson("/api/procurement/purchase-orders/{$po->id}/receipts", $data + ['po_line_id' => $po->lines()->first()->id, 'quantity_received' => 10]);

        if (is_string($expected)) {
            $response->assertStatus(422)->assertJsonValidationErrors($expected);
            $this->assertSame(0, DB::table('goods_receipts')->count());
        } else {
            $response->assertSuccessful();
            $this->assertSame($expected, (float) DB::table('goods_receipts')->value('quantity_accepted'));
        }
    }

    // --------------------------------------------------- goods that never came

    private function confirmedOrder(): PurchaseOrder
    {
        $po = $this->sentOrder();
        $po->update(['status' => 'confirmed']);
        PoDispatchAttempt::query()->where('po_id', $po->id)->update(['outcome' => 'confirmed']);

        return $po;
    }

    private function receive(PurchaseOrder $po, float $quantity)
    {
        return $this->postJson("/api/procurement/purchase-orders/{$po->id}/receipts", ['po_line_id' => $po->lines()->first()->id, 'quantity_received' => $quantity, 'condition' => 'good']);
    }

    private function cancelRest(PurchaseOrder $po, string $comment = 'Out of stock')
    {
        return $this->postJson("/api/procurement/purchase-orders/{$po->id}/cancel-rest", ['comment' => $comment]);
    }

    public function test_an_order_is_delivered_only_by_counting_what_arrived(): void
    {
        $po = $this->confirmedOrder();

        $this->postJson("/api/procurement/purchase-orders/{$po->id}/delivery-status", ['status' => 'delivered'])->assertStatus(422);
        $this->postJson("/api/procurement/purchase-orders/{$po->id}/delivery-status", ['status' => 'dispatched'])->assertOk();
        $this->assertSame('dispatched', $po->fresh()->status);

        $this->receive($po, (float) $po->lines()->first()->quantity)->assertCreated();
        $this->assertSame('delivered', $po->fresh()->status);
    }

    public function test_a_bill_saved_before_the_goods_is_checked_again_when_they_are_counted(): void
    {
        $po = $this->confirmedOrder();
        $line = $po->lines()->first();
        DB::table('invoices')->insert(['invoice_id' => 7, 'purchase_order_id' => $po->id, 'invoice_number' => 'B-1', 'match_status' => 'mismatch', 'payment_status' => 'processing']);
        DB::table('invoice_line_items')->insert(['line_id' => 1, 'invoice_id' => 7, 'line_number' => 1, 'item_name' => 'Butter',
            'quantity' => $line->quantity, 'unit_cost' => $line->unit_price, 'po_line_id' => $line->id, 'received_quantity' => 0, 'match_status' => 'not_received']);

        $this->receive($po, (float) $line->quantity)->assertCreated();

        $this->assertEquals((float) $line->quantity, (float) DB::table('invoice_line_items')->where('line_id', 1)->value('received_quantity'));
        $this->assertSame('matched', DB::table('invoices')->where('invoice_id', 7)->value('match_status'));
    }

    public function test_the_order_shows_what_the_supplier_promised_to_send_for_free(): void
    {
        $po = $this->confirmedOrder();
        $line = $po->lines()->first();
        DB::table('delivery_cases')->insert([
            ['case_id' => 1, 'case_number' => 'DC-1', 'status' => 'in_progress', 'po_id' => $po->id, 'po_line_id' => $line->id],
            ['case_id' => 2, 'case_number' => 'DC-2', 'status' => 'awaiting_supplier', 'po_id' => $po->id, 'po_line_id' => $line->id],
            ['case_id' => 3, 'case_number' => 'DC-3', 'status' => 'closed', 'po_id' => $po->id, 'po_line_id' => $line->id],
        ]);
        DB::table('delivery_case_commitments')->insert([
            ['commitment_id' => 1, 'case_id' => 1, 'kind' => 'replacement', 'status' => 'accepted', 'quantity_promised' => 5, 'quantity_fulfilled' => 2, 'promised_date' => '2026-12-15'],
            ['commitment_id' => 2, 'case_id' => 1, 'kind' => 'collection', 'status' => 'accepted', 'quantity_promised' => 5, 'quantity_fulfilled' => 0, 'promised_date' => null],
            ['commitment_id' => 3, 'case_id' => 1, 'kind' => 'replacement', 'status' => 'cancelled', 'quantity_promised' => 9, 'quantity_fulfilled' => 0, 'promised_date' => null],
        ]);

        // 5 promised, 2 already came: 3 still on the way. Collections, cancelled promises and closed cases don't count.
        $this->assertEquals(
            [$line->id => ['promised' => 3.0, 'dates' => ['2026-12-15'], 'cases' => ['DC-1'], 'asking' => ['DC-2']]],
            app(\App\Modules\Procurement\Services\SupplierPromises::class)->forOrder($po),
        );
    }

    // ------------------------------------------------------- one order, many items

    /**
     * A request for 10 units with its approved top 3: supplier id => unit price, in rank order.
     *
     * @param  array<int, float>  $ranks
     */
    private function approvedRequest(string $item, array $ranks): ProcurementRequest
    {
        $request = ProcurementRequest::create([
            'request_number' => 'PR-'.$item, 'title' => $item, 'product_name' => $item, 'requested_by' => self::BUYER, 'status' => 'approved',
            'quantity' => 10, 'total_estimate' => reset($ranks) * 10, 'priority' => 'medium', 'required_date' => '2026-12-20', 'supplier_id' => array_key_first($ranks),
        ]);
        $rank = 0;
        foreach ($ranks as $supplier => $price) {
            ProcurementShortlist::create(['request_id' => $request->id, 'supplier_id' => $supplier, 'rank' => ++$rank, 'status' => 'approved',
                'source' => 'manual', 'scores' => ['unit_price' => $price], 'approved_by' => self::MANAGER, 'approved_at' => now()]);
        }

        return $request;
    }

    private function orderRank1(ProcurementRequest $request, ?string $approvedBy = self::MANAGER): PurchaseOrder
    {
        $top = ProcurementShortlist::query()->where('request_id', $request->id)->where('rank', 1)->firstOrFail();

        return $this->orders()->createDraftForRank($request, $top, $approvedBy, now(), autoApproved: false);
    }

    public function test_items_for_the_same_supplier_join_one_unsent_order(): void
    {
        $butter = $this->approvedRequest('Butter', [1 => 100, 2 => 105]);
        $salt = $this->approvedRequest('Salt', [1 => 20, 3 => 21]);

        $first = $this->orderRank1($butter);
        $second = $this->orderRank1($salt);

        $this->assertSame($first->id, $second->id);
        $lines = $first->fresh()->lines;
        $this->assertSame([[1, 'Butter', $butter->id], [2, 'Salt', $salt->id]], $lines->map(fn ($l) => [$l->line_number, $l->item_description, $l->procurement_request_id])->all());
        $this->assertEquals(1200, (float) $first->fresh()->total_amount);
        $this->assertSame('draft', $first->fresh()->status); // both approved, and 1200 is within what was approved for the two

        // Once it is sent, the next item starts a new order.
        $this->orders()->markSent($first->fresh());
        $oil = $this->approvedRequest('Oil', [1 => 50]);
        $this->assertNotSame($first->id, $this->orderRank1($oil)->id);
    }

    public function test_an_item_not_approved_yet_sends_the_whole_order_back_for_approval(): void
    {
        $po = $this->orderRank1($this->approvedRequest('Butter', [1 => 100]));
        $this->orderRank1($this->approvedRequest('Salt', [1 => 20]), approvedBy: null);

        $this->assertSame(['pending_approval', null], [$po->fresh()->status, $po->fresh()->approved_by]);
    }

    public function test_when_the_supplier_declines_each_item_goes_to_its_own_next_supplier(): void
    {
        $butter = $this->approvedRequest('Butter', [1 => 100, 2 => 105]);
        $salt = $this->approvedRequest('Salt', [1 => 20, 3 => 21]);
        $po = $this->orderRank1($butter);
        $this->orderRank1($salt);
        $this->orders()->markSent($po->fresh());

        $this->timeOut($po->fresh());

        $this->assertSame('declined', $po->fresh()->status);
        $next = PurchaseOrder::query()->where('status', '!=', 'declined')->with('lines')->get()->keyBy('supplier_id');
        $this->assertSame([2, 3], $next->keys()->sort()->values()->all());
        $this->assertSame($butter->id, $next[2]->lines->sole()->procurement_request_id);
        $this->assertSame($salt->id, $next[3]->lines->sole()->procurement_request_id);
    }

    public function test_an_item_that_never_came_goes_to_the_next_supplier_and_the_rest_is_done(): void
    {
        $butter = $this->approvedRequest('Butter', [1 => 100, 2 => 105]);
        $salt = $this->approvedRequest('Salt', [1 => 20, 3 => 21]);
        $po = $this->orderRank1($butter);
        $this->orderRank1($salt);
        $this->orders()->markSent($po->fresh());
        $po->fresh()->update(['status' => 'confirmed']);
        PoDispatchAttempt::query()->where('po_id', $po->id)->update(['outcome' => 'confirmed']);
        $butterLine = $po->lines()->where('line_number', 1)->firstOrFail();

        $this->postJson("/api/procurement/purchase-orders/{$po->id}/receipts", ['po_line_id' => $butterLine->id, 'quantity_received' => 10, 'condition' => 'good'])->assertCreated();
        $this->assertSame('fulfilled', $butter->fresh()->status); // its own goods came, though salt is still due
        $this->assertSame('out_for_delivery', $po->fresh()->status);

        $this->cancelRest($po->fresh())->assertOk()->assertJsonPath('purchase_order.status', 'closed');

        $this->assertSame(['fulfilled', 'approved'], [$butter->fresh()->status, $salt->fresh()->status]);
        $retry = PurchaseOrder::query()->where('supplier_id', 3)->with('lines')->sole();
        $this->assertSame($salt->id, $retry->lines->sole()->procurement_request_id);
    }

    public function test_a_new_price_is_not_recorded_for_an_order_with_several_items(): void
    {
        $po = $this->orderRank1($this->approvedRequest('Butter', [1 => 100]));
        $this->orderRank1($this->approvedRequest('Salt', [1 => 20]));
        $this->orders()->markSent($po->fresh());

        $this->expectException(ProcurementException::class);
        $this->expectExceptionMessage('has 2 items');
        $this->orders()->recordResponse($po->fresh(), ['intent' => 'counter', 'counter_price' => 90]);
    }

    public function test_cancelling_the_rest_closes_a_partly_received_order(): void
    {
        $po = $this->confirmedOrder();
        $this->receive($po, 6)->assertSuccessful();

        $this->cancelRest($po)->assertOk()->assertJsonPath('purchase_order.status', 'closed')->assertJsonPath('fallback_po', null);

        $this->assertSame(['closed', 'Out of stock'], [$po->fresh()->status, $po->fresh()->cancellation_reason]);
        $this->assertSame('fulfilled', $po->request->fresh()->status);
        $this->assertSame(4, (int) AuditLog::query()->where('action', 'PO_REST_CANCELLED')->firstOrFail()->new_values['missing_quantity']);
        $this->receive($po, 4)->assertStatus(422); // closed: nothing more is expected
        $this->cancelRest($po)->assertStatus(422);
    }

    public function test_an_order_that_never_arrived_goes_to_the_next_supplier(): void
    {
        $po = $this->confirmedOrder();

        $this->cancelRest($po)->assertOk()->assertJsonPath('purchase_order.status', 'cancelled')->assertJsonPath('fallback_po.supplier_id', 2);

        $this->assertSame('approved', $po->request->fresh()->status);
        $this->assertSame([1], app(RequestService::class)->excludedSupplierIds($po->request));
    }

    public function test_nothing_is_cancelled_when_all_of_it_arrived_or_without_a_reason(): void
    {
        $po = $this->confirmedOrder();
        $this->cancelRest($po, '')->assertJsonValidationErrors('comment');
        $this->receive($po, 10)->assertSuccessful();
        $this->cancelRest($po)->assertStatus(422);
        $this->assertSame('delivered', $po->fresh()->status);
    }

    public function test_a_buyer_cannot_cancel_the_rest(): void
    {
        $po = $this->confirmedOrder();
        $this->actAs(self::BUYER, 'buyer');
        $this->cancelRest($po)->assertForbidden();
        $this->assertSame('confirmed', $po->fresh()->status);
    }

    public function test_an_unconfirmed_order_cannot_be_cancelled_this_way(): void
    {
        $this->cancelRest($this->sentOrder())->assertStatus(422);
    }

    // ---------------------------------------------------------------- invoices

    public function test_invoices_are_shown_as_accounts_matched_them_worst_first(): void
    {
        $po = $this->sentOrder();
        $line = $po->lines()->first();
        $invoice = ['purchase_order_id' => $po->id, 'payment_status' => 'processing'];
        DB::table('invoices')->insert([
            $invoice + ['invoice_id' => 1, 'invoice_number' => 'A', 'grand_total' => 500, 'match_status' => 'matched'],
            $invoice + ['invoice_id' => 2, 'invoice_number' => 'B', 'grand_total' => 600, 'match_status' => 'mismatch'],
            ['purchase_order_id' => 'another-order', 'invoice_id' => 3, 'invoice_number' => 'C', 'grand_total' => 1, 'match_status' => 'mismatch', 'payment_status' => 'paid'],
        ]);
        $billed = ['invoice_id' => 2, 'unit_cost' => 120, 'quantity' => 5, 'po_line_id' => $line->id];
        DB::table('invoice_line_items')->insert([
            $billed + ['line_id' => 1, 'line_number' => 1, 'item_name' => 'Butter', 'po_quantity' => 8, 'received_quantity' => 4, 'po_rate' => 99, 'match_status' => 'rate_mismatch'],
            $billed + ['line_id' => 2, 'line_number' => 2, 'item_name' => null, 'po_quantity' => null, 'received_quantity' => null, 'po_rate' => null, 'match_status' => 'not_matched'],
        ]);

        $found = app(InvoiceLookup::class)->forOrder($po->load('lines'));

        $this->assertSame(['B', 'A'], array_column($found, 'number'));
        $this->assertSame([], $found[1]['lines']);
        [$matched, $unmatched] = $found[0]['lines'];
        $this->assertSame([8.0, 4.0, 99.0, 'rate_mismatch'], [$matched['ordered_quantity'], $matched['received_quantity'], $matched['ordered_rate'], $matched['match_status']]);
        // not matched yet: the order's own figures
        $this->assertSame(['Butter', 10.0, 0.0, 100.0], [$unmatched['item'], $unmatched['ordered_quantity'], $unmatched['received_quantity'], $unmatched['ordered_rate']]);

        $this->assertSame('mismatch', PurchaseOrder::query()->select('id')->addSelect(['invoice_status' => InvoiceLookup::worstStatus()])->first()->invoice_status);
    }

    public function test_a_rejected_invoice_no_longer_warns_and_comes_last(): void
    {
        $po = $this->sentOrder();
        $status = fn () => PurchaseOrder::query()->select('id')->addSelect(['invoice_status' => InvoiceLookup::worstStatus()])->first()->invoice_status;
        DB::table('invoices')->insert(['purchase_order_id' => $po->id, 'invoice_id' => 1, 'invoice_number' => 'WRONG', 'match_status' => 'mismatch', 'payment_status' => 'rejected']);
        $this->assertNull($status());

        DB::table('invoices')->insert(['purchase_order_id' => $po->id, 'invoice_id' => 2, 'invoice_number' => 'RIGHT', 'match_status' => 'matched', 'payment_status' => null]);
        $this->assertSame('matched', $status());
        $this->assertSame(['RIGHT', 'WRONG'], array_column(app(InvoiceLookup::class)->forOrder($po->load('lines')), 'number'));
    }
}
