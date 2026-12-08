<?php

namespace App\Modules\Procurement\Services;

use App\Modules\Procurement\Models\PoDispatchAttempt;
use App\Modules\Procurement\Models\ProcurementRequest;
use App\Modules\Procurement\Models\PurchaseOrder;
use App\Modules\Procurement\Models\Supplier;
use App\Modules\Procurement\Services\Agents\AgentPayloads;
use App\Modules\Procurement\Support\ProcurementException;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\URL;
use Symfony\Component\Mailer\Exception\TransportExceptionInterface;

/**
 * The only place that emails suppliers. Where an email goes:
 *  - MAIL_MAILER=log: nowhere, it is written to the Laravel log ("log")
 *  - PROCUREMENT_MAIL_REDIRECT_TO set: always that test inbox ("test")
 *  - otherwise the supplier, only if PROCUREMENT_MAIL_TO_SUPPLIERS=true ("live")
 */
class SupplierMailer
{
    /** Line in the drafts that is replaced by the real links. */
    private const LINKS_LINE = '/\[Confirm \/ Decline links[^\]]*\]/i';

    private const LINK_DAYS = 30;

    /** Can we email this supplier, and who would really get it? */
    public function delivery(?string $supplierEmail): array
    {
        $supplierEmail = trim((string) $supplierEmail);
        $redirect = trim((string) config('procurement.mail.redirect_to'));
        $answer = fn (string $mode, ?string $to, ?string $problem = null) => ['ready' => $problem === null, 'mode' => $mode, 'to' => $to, 'problem' => $problem];

        if (config('mail.default') === 'log') {
            return $answer('log', $redirect ?: ($supplierEmail ?: 'nobody@example.com'));
        }
        if ($redirect !== '') {
            return filter_var($redirect, FILTER_VALIDATE_EMAIL)
                ? $answer('test', $redirect)
                : $answer('test', null, 'PROCUREMENT_MAIL_REDIRECT_TO is not a valid email address.');
        }
        if (! config('procurement.mail.to_suppliers')) {
            return $answer('off', null, 'Emailing suppliers is off. Set PROCUREMENT_MAIL_REDIRECT_TO to a test inbox.');
        }

        return filter_var($supplierEmail, FILTER_VALIDATE_EMAIL)
            ? $answer('live', $supplierEmail)
            : $answer('live', null, 'This supplier has no valid email address.');
    }

    /** Plain order email, for when neither the AI nor a person wrote one. */
    public function standardEmail(PurchaseOrder $po): array
    {
        $facts = AgentPayloads::po($po);
        $store = config('procurement.email.store_name');
        $inr = fn (float $x) => '₹'.number_format($x, 2);
        $qty = fn (float $x) => rtrim(rtrim(number_format($x, 2, '.', ''), '0'), '.');
        $items = implode("\n", array_map(
            fn ($l, $i) => ($i + 1).". {$l['description']}: {$qty($l['quantity'])}".($l['unit'] ? " {$l['unit']}" : '')." at {$inr($l['unit_price'])} each = {$inr($l['line_total'])}",
            $facts['lines'], array_keys($facts['lines']),
        ));

        return [
            'subject' => "Purchase Order {$po->po_number} from {$store}",
            'body' => "Dear {$facts['supplier_name']} team,\n\nPlease find our purchase order below.\n\n"
                ."Purchase order: {$po->po_number}\n{$items}\nTotal: {$inr($facts['total_amount'])}\n\n"
                .'Delivery date: '.($po->expected_delivery?->format('j F Y') ?? 'to be agreed')."\n"
                ."Deliver to: {$store}, ".config('procurement.email.store_address')."\n\n"
                ."[Confirm / Decline links will be added here when the email is sent.]\n\n"
                ."If you can only supply part of it, or at another price or date, please reply to this email.\n\n"
                ."Warm regards,\nProcurement Team\n{$store}",
        ];
    }

    /** @throws ProcurementException if it could not be handed over for delivery */
    public function sendOrder(PurchaseOrder $po, PoDispatchAttempt $attempt, string $subject, string $body): array
    {
        return $this->send($po, $attempt, $subject, $body);
    }

    /** @throws ProcurementException */
    public function sendReminder(PurchaseOrder $po, PoDispatchAttempt $attempt): array
    {
        $po->loadMissing('supplier');
        $by = $attempt->deadline_at->copy()->setTimezone(config('procurement.business_hours.timezone'))->format('j F Y, g:i A');

        return $this->send($po, $attempt, "Reminder: Purchase Order {$po->po_number}",
            "Dear {$po->supplier?->name} team,\n\nWe haven't had your answer yet to purchase order {$po->po_number}. Please let us know by {$by}.\n\n"
            ."[Confirm / Decline links]\n\nWarm regards,\nProcurement Team\n".config('procurement.email.store_name'));
    }

    /**
     * Staff noted a yes or no outside the system: ask the supplier to press the button too.
     *
     * @throws ProcurementException
     */
    public function sendCheck(PurchaseOrder $po, PoDispatchAttempt $attempt, string $intent): array
    {
        $po->loadMissing('supplier');
        $noted = $intent === 'confirm' ? 'you will supply' : "you can't supply";

        return $this->send($po, $attempt, "Please check: Purchase Order {$po->po_number}",
            "Dear {$po->supplier?->name} team,\n\nWe noted that {$noted} purchase order {$po->po_number}. Please press the right button below, so we know we understood you correctly.\n\n"
            ."[Confirm / Decline links]\n\nWarm regards,\nProcurement Team\n".config('procurement.email.store_name'));
    }

    /**
     * Asks for a price, a discount and the first delivery day. Not an order.
     *
     * @throws ProcurementException
     */
    public function sendPriceRequest(ProcurementRequest $request, Supplier $supplier, string $replyBy, ?string $note): array
    {
        $store = config('procurement.email.store_name');
        $product = $request->product?->product_name ?? $request->product_name ?? $request->title;
        $quantity = rtrim(rtrim(number_format((float) $request->quantity, 2, '.', ''), '0'), '.');
        $unit = $request->product?->unit_of_measure ?? $request->unit_of_measure;

        return $this->deliver($supplier, "Your price for {$product}? ({$request->request_number}, {$store})", 'price', [
            'before' => "Dear {$supplier->name} team,\n\nWe want to buy the product below. What is your best price, and how soon can you deliver?\n\n"
                ."Product: {$product}\nQuantity: ".trim("{$quantity} {$unit}")."\n"
                .($request->required_date ? "Needed by: {$request->required_date->format('j F Y')}\n" : '')
                ."Deliver to: {$store}, ".config('procurement.email.store_address')."\n\n"
                .($note ? "{$note}\n\n" : '')
                .'Please press the button and fill in your price by '.Carbon::parse($replyBy)->format('j F Y').'. It takes a minute.',
            'after' => "This is a question, not an order. We may ask other suppliers too, and will email you an order if we choose your offer.\n\nWarm regards,\nProcurement Team\n{$store}",
            'priceUrl' => $this->priceLink($request, $supplier),
        ], $request->request_number);
    }

    public function priceLink(ProcurementRequest $request, Supplier $supplier): string
    {
        return $this->signed('procurement.supplier-price.show', ['procurementRequest' => $request->id, 'supplier' => $supplier->supplier_id]);
    }

    /** Signed, so it can't be guessed or changed. It opens a page; only the button there answers. */
    public function link(PoDispatchAttempt $attempt, string $intent): string
    {
        return $this->signed('procurement.supplier-reply.show', ['attempt' => $attempt->id, 'intent' => $intent]);
    }

    private function signed(string $route, array $parameters): string
    {
        // Signed without the host, so it also works behind a tunnel or proxy.
        $path = URL::temporarySignedRoute($route, now()->addDays(self::LINK_DAYS), $parameters, absolute: false);

        return rtrim((string) config('procurement.mail.link_base_url'), '/').$path;
    }

    private function send(PurchaseOrder $po, PoDispatchAttempt $attempt, string $subject, string $body): array
    {
        $po->loadMissing('supplier');
        $parts = preg_split(self::LINKS_LINE, $body, 2);

        return $this->deliver($po->supplier, $subject, 'order', [
            'before' => trim($parts[0]),
            'after' => trim($parts[1] ?? ''),
            'confirmUrl' => $this->link($attempt, 'confirm'),
            'declineUrl' => $this->link($attempt, 'decline'),
        ], $po->po_number);
    }

    /** Every email leaves through here, so the test inbox rule can't be missed. */
    private function deliver(?Supplier $supplier, string $subject, string $view, array $data, string $about): array
    {
        $delivery = $this->delivery($supplier?->email);
        if (! $delivery['ready']) {
            throw new ProcurementException($delivery['problem']);
        }
        $data['testFor'] = $delivery['mode'] === 'live' ? null : trim("{$supplier?->name} <{$supplier?->email}>");
        $subject = ($data['testFor'] ? '[TEST] ' : '').trim(preg_replace('/\s+/u', ' ', $subject));

        try {
            Mail::send(['html' => "procurement::mail.{$view}", 'text' => "procurement::mail.{$view}-text"], $data,
                fn ($m) => $m->to($delivery['to'])->subject($subject));
        } catch (TransportExceptionInterface $e) {
            Log::warning('Procurement email failed', ['about' => $about, 'error' => $e->getMessage()]);
            throw new ProcurementException('The email could not be sent, so nothing was changed. Check the MAIL_ settings in backend/.env and the internet connection, then try again.', 502);
        }

        return $delivery;
    }
}
