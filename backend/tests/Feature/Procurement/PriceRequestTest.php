<?php

namespace Tests\Feature\Procurement;

use App\Modules\Procurement\Models\ProcurementRequest;
use App\Modules\Procurement\Models\ProcurementShortlist;
use App\Modules\Procurement\Models\PurchaseOrder;
use App\Modules\Procurement\Models\Supplier;
use App\Modules\Procurement\Services\PurchaseOrderService;
use App\Modules\Procurement\Services\Scoring\CandidateFactsRepository;
use App\Modules\Procurement\Services\SupplierMailer;
use App\Modules\Procurement\Support\ActingUser;
use App\Modules\Procurement\Support\NumberGenerator;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Schema;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/** Asking suppliers for a price before ordering. In-memory SQLite and no real email. */
class PriceRequestTest extends TestCase
{
    private const MANAGER = '11111111-1111-4111-8111-111111111111';

    private ProcurementRequest $request;

    protected function setUp(): void
    {
        parent::setUp();
        $this->assertSame('sqlite', DB::connection()->getDriverName(), 'These tests must never run on the shared database.');
        $this->assertSame(':memory:', DB::connection()->getDatabaseName());
        $this->travelTo('2026-12-04 10:00:00');

        config([
            'mail.default' => 'array', 'procurement.access_code' => null, 'procurement.po_status_check' => 'v2',
            'procurement.mail' => ['redirect_to' => 'test@store.example', 'to_suppliers' => false, 'link_base_url' => 'https://erp.example/'],
        ]);
        $tables = [
            'user_profiles' => ['full_name', 'role'],
            'item_master' => ['product_id:integer', 'product_name', 'unit_of_measure', 'category'],
            'suppliers' => ['supplier_id:integer', 'name', 'email', 'city', 'latitude:decimal', 'longitude:decimal', 'source', 'is_previous_supplier:boolean'],
            'supplier_products' => ['supplier_id:integer', 'product_id:integer', 'product_name_raw', 'quoted_price:decimal', 'product_match_score'],
            'supplier_order_history' => ['supplier_id:integer', 'product_id:integer', 'order_date', 'promised_delivery_date', 'actual_delivery_date', 'delay_days:integer', 'on_time:boolean', 'quality_issue:boolean'],
            'audit_log' => ['user_id', 'action', 'entity_type', 'entity_id', 'old_values', 'new_values'],
            'procurement_requests' => ['request_number', 'title', 'requested_by', 'status', 'required_date', 'product_name', 'quantity:decimal', 'priority', 'product_id:integer', 'request_type', 'category', 'unit_of_measure'],
            'procurement_shortlists' => ['request_id', 'supplier_id:integer', 'rank:integer', 'scores', 'source', 'status', 'notes'],
            'purchase_orders' => ['po_number', 'procurement_request_id', 'vendor_id', 'supplier_id:integer', 'status', 'total_amount:decimal', 'order_date', 'expected_delivery', 'created_by', 'approved_by', 'approved_at', 'vendor_confirmation_status', 'created_via'],
            'po_lines' => ['po_id', 'line_number:integer', 'item_description', 'product_id:integer', 'quantity:decimal', 'unit_price:decimal', 'received_quantity:decimal'],
            'po_dispatch_attempts' => ['po_id', 'supplier_id:integer', 'outcome'],
            'goods_receipts' => ['po_id', 'po_line_id', 'condition', 'damaged_qty:decimal', 'quantity_received:decimal', 'wrong_brand:boolean', 'rating:integer', 'received_date', 'review_comments'],
            'vendor_quotes' => ['request_id', 'vendor_id', 'supplier_id:integer', 'quoted_price:decimal', 'quoted_by', 'quoted_at'],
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
        foreach (['Colva Agencies', 'Goa Foods', 'Margao Traders'] as $i => $name) {
            DB::table('suppliers')->insert(['supplier_id' => $i + 1, 'name' => $name, 'email' => "orders{$i}@supplier.example", 'source' => 'existing']);
        }
        DB::table('item_master')->insert(['product_id' => 7, 'product_name' => 'Butter 500g', 'unit_of_measure' => 'pcs']);
        $this->request = ProcurementRequest::create([
            'request_number' => 'PR-2026-0099', 'title' => 'Butter', 'product_id' => 7, 'requested_by' => self::MANAGER,
            'status' => 'pending', 'quantity' => 20, 'priority' => 'medium', 'required_date' => '2026-12-10', 'request_type' => 'reorder',
        ]);
        config(['procurement.acting_user' => ['id' => self::MANAGER, 'role' => 'manager']]);
        $this->app->instance(ActingUser::class, ActingUser::fromConfig());
    }

    private function url(): string
    {
        return "/api/procurement/requests/{$this->request->id}/prices";
    }

    private function ask(array $ids = [1, 2], array $change = [])
    {
        return $this->postJson($this->url(), $change + ['supplier_ids' => $ids, 'reply_by' => '2026-12-06']);
    }

    private function link(int $supplierId): string
    {
        return substr((new SupplierMailer)->priceLink($this->request, Supplier::query()->findOrFail($supplierId)), strlen('https://erp.example'));
    }

    private function answer(int $supplierId, array $change = [])
    {
        return $this->post($this->link($supplierId), $change + ['answer' => 'yes', 'unit_price' => '50', 'discount_pct' => '10', 'delivery_date' => '2026-12-08', 'note' => '']);
    }

    private function quotes(): array
    {
        return DB::table('vendor_quotes')->orderBy('supplier_id')->pluck('quoted_price', 'supplier_id')->map(fn ($p) => (float) $p)->all();
    }

    private function messages(): array
    {
        return Mail::mailer('array')->getSymfonyTransport()->messages()->map->getOriginalMessage()->all();
    }

    public function test_each_supplier_gets_their_own_link_and_only_the_test_inbox_is_emailed(): void
    {
        $this->ask([1, 2], ['note' => 'Can you bring it <b>cold</b>?'])->assertOk()->assertJson(['sent' => ['Colva Agencies', 'Goa Foods'], 'failed' => []]);

        $messages = $this->messages();
        $this->assertCount(2, $messages);
        foreach ($messages as $i => $m) {
            $this->assertSame(['test@store.example'], array_map(fn ($a) => $a->getAddress(), $m->getTo()));
            $this->assertStringStartsWith('[TEST] Your price for Butter 500g?', $m->getSubject());
            foreach ([$m->getHtmlBody(), $m->getTextBody()] as $body) {
                $this->assertStringContainsString("https://erp.example/supplier-reply/price/{$this->request->id}/".($i + 1).'?', $body);
                $this->assertStringNotContainsString("/{$this->request->id}/".(2 - $i).'?', $body);
                $this->assertStringContainsString('20 pcs', $body);
            }
            $this->assertStringNotContainsString('<b>cold</b>', $m->getHtmlBody());
        }
        $this->getJson($this->url())->assertOk()->assertJsonCount(2, 'data')
            ->assertJsonPath('data.0.status', 'waiting')->assertJsonPath('data.0.reply_by', '2026-12-06')->assertJsonPath('mail.mode', 'test');
        $this->assertSame([], $this->quotes());
    }

    public function test_the_price_after_discount_goes_into_the_ranking(): void
    {
        $this->ask();
        $this->get($this->link(1))->assertOk()->assertSee('Butter 500g')->assertSee('Send my price')->assertDontSee('Goa Foods');
        $this->assertSame([], $this->quotes(), 'Opening the link changes nothing.');

        $this->answer(1)->assertOk()->assertSee('We have your price')->assertSee('₹45.00')->assertSee('₹900.00');
        $this->assertSame([1 => 45.0], $this->quotes());
        $this->getJson($this->url())
            ->assertJsonPath('data.0.status', 'answered')->assertJsonPath('data.0.net_price', 45)
            ->assertJsonPath('data.0.delivery_date', '2026-12-08')->assertJsonPath('data.1.status', 'waiting')->assertJsonPath('data.1.net_price', null);

        $log = DB::table('audit_log')->where('action', 'PRICE_RECEIVED')->first();
        $this->assertNull($log->user_id, 'The supplier did this, not the manager.');

        $facts = array_column(app(CandidateFactsRepository::class)->forRequest($this->request, []), null, 'supplierId');
        $this->assertSame([45.0, 'vendor_quote'], [$facts[1]->quotedPrice, $facts[1]->priceSource]);
        $this->assertNull($facts[2]->quotedPrice);
    }

    public function test_an_answer_can_be_changed_until_the_top_3_is_approved(): void
    {
        $this->ask();
        $this->answer(1);
        $this->answer(1); // double click
        $this->assertSame(1, DB::table('audit_log')->where('action', 'PRICE_RECEIVED')->count());

        $this->answer(1, ['unit_price' => '48', 'discount_pct' => '']);
        $this->assertSame([1 => 48.0], $this->quotes());

        $this->post($this->link(1), ['answer' => 'no', 'note' => 'Out of stock'])->assertOk()->assertSee("you can't supply this", false);
        $this->assertSame([], $this->quotes());
        $this->getJson($this->url())->assertJsonPath('data.0.status', 'declined')->assertJsonPath('data.0.net_price', null)->assertJsonPath('data.0.note', 'Out of stock');

        $this->answer(1);
        $this->request->update(['status' => 'approved']);
        $this->answer(1, ['unit_price' => '10'])->assertOk()->assertSee('no longer collecting prices')->assertDontSee('Send my price');
        $this->assertSame([1 => 45.0], $this->quotes());
    }

    public static function wrongAnswers(): array
    {
        return [
            'no price' => [['unit_price' => ''], 'enter your price'],
            'free' => [['unit_price' => '0'], 'enter your price'],
            'not a number' => [['unit_price' => 'fifty'], 'enter your price'],
            'too much discount' => [['discount_pct' => '100'], 'between 0 and 90'],
            'in the past' => [['delivery_date' => '2026-12-03'], 'first day you can deliver'],
            'no date' => [['delivery_date' => ''], 'first day you can deliver'],
            'a list instead of text' => [['unit_price' => ['5']], 'enter your price'],
        ];
    }

    #[DataProvider('wrongAnswers')]
    public function test_a_wrong_answer_is_explained_and_not_saved(array $change, string $message): void
    {
        $this->ask();
        $this->answer(1, $change)->assertUnprocessable()->assertSee($message)->assertSee('Send my price');
        $this->assertSame([], $this->quotes());
    }

    public function test_links_cannot_be_guessed_or_used_for_someone_else(): void
    {
        $this->ask([1]);
        $link = $this->link(1);
        foreach ([str_replace("{$this->request->id}/1", "{$this->request->id}/2", $link), strtok($link, '?'), $link.'0'] as $bad) {
            $this->get($bad)->assertForbidden();
            $this->post($bad, ['answer' => 'no'])->assertForbidden();
        }
        $this->get($this->link(3))->assertNotFound(); // signed, but never asked
        $this->answer(3)->assertNotFound();
        $this->assertSame([], $this->quotes());
    }

    public function test_who_can_still_be_asked(): void
    {
        $this->ask([1]);
        $this->ask([1])->assertOk(); // not answered yet: a reminder is fine
        $this->answer(1);
        $this->ask([1, 2])->assertOk()->assertJson(['sent' => ['Goa Foods'], 'failed' => [['supplier' => 'Colva Agencies', 'message' => 'Already sent a price.']]]);
        $this->ask([1])->assertUnprocessable();
        $this->ask([])->assertUnprocessable()->assertJsonValidationErrors('supplier_ids');
        $this->ask([2], ['reply_by' => '2026-12-03'])->assertUnprocessable()->assertJsonValidationErrors('reply_by');
        $this->request->update(['status' => 'approved']);
        $this->ask([3])->assertUnprocessable();
    }

    public function test_nobody_counts_as_asked_when_the_email_could_not_go_out(): void
    {
        config(['procurement.mail.redirect_to' => '']); // emailing suppliers is off
        $this->ask([1, 2])->assertUnprocessable()->assertJsonFragment(['message' => 'Nobody was asked. Colva Agencies: Emailing suppliers is off. Set PROCUREMENT_MAIL_REDIRECT_TO to a test inbox.']);
        $this->assertSame(0, DB::table('audit_log')->count());
        $this->assertSame([], $this->messages());
    }

    #[DataProvider('deliveryDays')]
    public function test_the_order_never_asks_for_an_earlier_day_than_they_offered(?string $offered, string $expected): void
    {
        $this->app->instance(NumberGenerator::class, new class extends NumberGenerator
        {
            public function poNumber(): string
            {
                return 'PO-TEST-1';
            }
        });
        if ($offered) {
            $this->ask([1]);
            $this->answer(1, ['delivery_date' => $offered]);
            $this->app->instance(ActingUser::class, ActingUser::fromConfig());
        }
        $row = ProcurementShortlist::create(['request_id' => $this->request->id, 'supplier_id' => 1, 'rank' => 1, 'status' => 'approved', 'source' => 'manual', 'scores' => ['unit_price' => 45]]);
        app(PurchaseOrderService::class)->createDraftForRank($this->request, $row, self::MANAGER, now(), false);

        $this->assertSame($expected, PurchaseOrder::query()->first()->expected_delivery->toDateString());
    }

    public static function deliveryDays(): array
    {
        return ['never asked' => [null, '2026-12-10'], 'in time' => ['2026-12-08', '2026-12-10'], 'later than needed' => ['2026-12-12', '2026-12-12']];
    }
}
