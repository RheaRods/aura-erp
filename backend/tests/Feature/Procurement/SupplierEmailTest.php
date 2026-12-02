<?php

namespace Tests\Feature\Procurement;

use App\Modules\Procurement\Models\PoDispatchAttempt;
use App\Modules\Procurement\Models\PoLine;
use App\Modules\Procurement\Models\ProcurementRequest;
use App\Modules\Procurement\Models\PurchaseOrder;
use App\Modules\Procurement\Models\Supplier;
use App\Modules\Procurement\Services\ReplyMonitor;
use App\Modules\Procurement\Services\SupplierMailer;
use App\Modules\Procurement\Support\ActingUser;
use App\Modules\Procurement\Support\ProcurementException;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\Mail;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/** Who gets an email, what is in it, and when a reply is due. No DB. */
class SupplierEmailTest extends TestCase
{
    private const ATTEMPT = '01a235df-8e3e-7ac4-9dbf-96809eea3f82';

    protected function setUp(): void
    {
        parent::setUp();
        config([
            'mail.default' => 'array',
            'procurement.mail' => ['redirect_to' => 'test@store.example', 'to_suppliers' => false, 'link_base_url' => 'https://erp.example/'],
            'procurement.business_hours' => ['timezone' => 'Asia/Kolkata', 'start' => '09:00', 'end' => '20:00', 'days' => [1, 2, 3, 4, 5, 6]],
        ]);
    }

    private function order(): PurchaseOrder
    {
        $po = (new PurchaseOrder)->forceFill(['po_number' => 'PO-2026-0099', 'total_amount' => 500, 'expected_delivery' => '2026-12-10']);
        $line = (new PoLine)->forceFill(['line_number' => 1, 'item_description' => 'Butter <b>500g</b>', 'quantity' => 10, 'unit_price' => 50]);
        $line->setRelation('product', null);

        return $po->setRelation('lines', $po->newCollection([$line]))
            ->setRelation('supplier', (new Supplier)->forceFill(['name' => 'Goa Foods', 'email' => 'orders@goa.example']))
            ->setRelation('request', (new ProcurementRequest)->forceFill(['unit_of_measure' => 'pcs']));
    }

    private function attempt(array $change = []): PoDispatchAttempt
    {
        return (new PoDispatchAttempt)->forceFill($change + ['id' => self::ATTEMPT]);
    }

    private function sent(): array
    {
        return Mail::mailer('array')->getSymfonyTransport()->messages()->map->getOriginalMessage()->all();
    }

    public function test_the_test_inbox_always_wins_over_the_supplier(): void
    {
        config(['procurement.mail.to_suppliers' => true]);
        $d = (new SupplierMailer)->delivery('orders@goa.example');
        $this->assertSame(['test', 'test@store.example', true], [$d['mode'], $d['to'], $d['ready']]);
    }

    public function test_suppliers_are_only_emailed_when_switched_on(): void
    {
        config(['procurement.mail.redirect_to' => '']);
        $this->assertFalse((new SupplierMailer)->delivery('orders@goa.example')['ready']);

        config(['procurement.mail.to_suppliers' => true]);
        $this->assertSame('orders@goa.example', (new SupplierMailer)->delivery('orders@goa.example')['to']);
        $this->assertFalse((new SupplierMailer)->delivery('not an address')['ready']);
    }

    public function test_a_broken_test_inbox_never_falls_through_to_the_supplier(): void
    {
        config(['procurement.mail.redirect_to' => 'oops', 'procurement.mail.to_suppliers' => true]);
        $this->expectException(ProcurementException::class);
        (new SupplierMailer)->sendOrder($this->order(), $this->attempt(), 'Order', 'Hello');
    }

    public function test_the_standard_email_has_the_facts_and_real_links(): void
    {
        $mailer = new SupplierMailer;
        $email = $mailer->standardEmail($this->order());
        $this->assertStringContainsString('10 pcs at ₹50.00 each = ₹500.00', $email['body']);

        $mailer->sendOrder($this->order(), $this->attempt(), "Order\r\nBcc: x@evil.example", $email['body']);
        [$message] = $this->sent();
        $this->assertSame(['test@store.example'], array_map(fn ($a) => $a->getAddress(), $message->getTo()));
        $this->assertSame([], $message->getBcc());
        $this->assertStringStartsWith('[TEST] ', $message->getSubject());
        foreach ([$message->getHtmlBody(), $message->getTextBody()] as $body) {
            $this->assertStringContainsString('https://erp.example/supplier-reply/'.self::ATTEMPT.'/confirm?', $body);
            $this->assertStringContainsString('/decline?', $body);
            $this->assertStringNotContainsString('links will be added', $body);
        }
        $this->assertStringNotContainsString('<b>500g</b>', $message->getHtmlBody());
    }

    public function test_a_changed_or_unsigned_link_is_refused(): void
    {
        $link = (new SupplierMailer)->link($this->attempt(), 'decline');
        $path = substr($link, strlen('https://erp.example'));
        foreach ([str_replace('/decline', '/confirm', $path), strtok($path, '?'), $path.'0'] as $bad) {
            $this->get($bad)->assertForbidden();
            $this->post($bad)->assertForbidden();
        }
        $this->travel(31)->days();
        $this->get($path)->assertForbidden();
    }

    public function test_an_automatic_step_has_no_staff_rights(): void
    {
        $system = ActingUser::system();
        $this->assertFalse($system->isConfigured());
        $this->assertFalse($system->hasRole('buyer', 'manager', 'admin'));
    }

    /** Sent Friday 6 PM, medium = 3 business hours: halfway 7:30 PM, deadline Saturday 10 AM. */
    #[DataProvider('moments')]
    public function test_what_is_due(string $now, bool $reminded, ?string $expected): void
    {
        $ist = fn (string $t) => CarbonImmutable::parse($t, 'Asia/Kolkata');
        $attempt = $this->attempt([
            'sent_at' => $ist('2026-12-04 18:00')->utc(), 'deadline_at' => $ist('2026-12-05 10:00')->utc(),
            'reminder_sent_at' => $reminded ? $ist('2026-12-04 19:30')->utc() : null,
        ]);
        $this->assertSame($expected, ReplyMonitor::due($attempt, 'medium', $ist($now)));
    }

    public static function moments(): array
    {
        return [
            'before halfway' => ['2026-12-04 19:29', false, null],
            'halfway' => ['2026-12-04 19:30', false, 'reminder'],
            'only one reminder' => ['2026-12-04 19:45', true, null],
            'just before the deadline' => ['2026-12-05 09:59', true, null],
            'deadline' => ['2026-12-05 10:00', true, 'timeout'],
            'deadline without a reminder' => ['2026-12-05 12:00', false, 'timeout'],
        ];
    }
}
