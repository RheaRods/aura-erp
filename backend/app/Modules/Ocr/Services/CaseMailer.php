<?php

namespace App\Modules\Ocr\Services;

use App\Modules\Ocr\Exceptions\OcrException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;
use Throwable;

/**
 * The emails AURA sends to a supplier about a delivery problem.
 *
 * Plain email, nothing else. The supplier reads it in their own inbox and replies in their own words; the
 * MANAGER then types that reply into AURA. There is no supplier page, no supplier login and no link for them
 * to click, so nothing of AURA is ever shown to a supplier.
 *
 * It uses Laravel's own mail configuration (MAIL_* in .env). No SMTP details are written in the code.
 * An email counts as sent only when the mail server actually accepted it; otherwise the row is kept as
 * 'failed' with the reason, so nobody is told a message went out when it did not.
 */
class CaseMailer
{
    public function enabled(): bool
    {
        return (bool) config('ocr.mail_enabled');
    }

    /** The wording AURA suggests. The manager reads it, changes it if needed, and only then sends it. */
    public function draft(array $case, string $purpose = 'enquiry'): array
    {
        $po = $case['po_number'];
        $item = $case['item_name'];
        $damaged = $case['case_type'] === 'damaged';

        if ($purpose === 'cancellation') {
            return [
                'purpose' => 'cancellation',
                'subject' => 'Cancellation of the agreed arrangement - '.$po,
                'body' => "We are writing about purchase order {$po} ({$item}).\n\n"
                    ."We are unable to proceed with the arrangement agreed earlier.\n\n"
                    ."[Give the reason here.]\n\n"
                    ."Please confirm how you would like to settle this, and treat the earlier arrangement as cancelled.",
            ];
        }
        if ($purpose === 'follow_up') {
            $due = $case['next_due_date'] ?? null;
            return [
                'purpose' => 'follow_up',
                'subject' => 'Follow-up: outstanding commitment - '.$po,
                'body' => "We are following up on purchase order {$po} ({$item}).\n\n"
                    .($due ? "The date agreed was {$due}, and we have not received the goods.\n\n" : "We have not had an update from you.\n\n")
                    ."Please confirm a revised date in reply to this email.",
            ];
        }

        if ($damaged) {
            $qty = self::n($case['quantity_damaged']);
            $reason = trim((string) ($case['inspection_note'] ?? ''));

            // The quantities and the three ways out are built by wrap() into a table and reply buttons, so
            // this is only the wording the manager may want to change.
            return [
                'purpose' => 'enquiry',
                'subject' => 'Damaged goods - '.$po,
                'body' => "We inspected the delivery against purchase order {$po} and {$qty} units of {$item} "
                    ."did not pass inspection.\n\n"
                    ."The {$qty} rejected units are being held separately and have not been taken into stock.\n"
                    .($reason !== '' ? "\nInspection note: {$reason}\n" : ''),
            ];
        }

        $out = self::n($case['quantity_outstanding']);

        return [
            'purpose' => 'enquiry',
            'subject' => 'Short delivery - '.$po,
            'body' => "We received the delivery against purchase order {$po} and {$out} units of {$item} "
                ."are still outstanding.\n\n"
                ."The missing units have not been taken into stock and the invoice for this delivery is on hold.\n",
        ];
    }

    /**
     * Sends the wording the manager approved and writes one row in delivery_case_emails.
     * Throws when nothing could be sent, so the screen never shows a message as delivered by mistake.
     */
    public function send(array $case, string $subject, string $body, string $purpose, ?string $approvedBy): array
    {
        $row = $this->prepare($case, $subject, $body, $purpose, $approvedBy);

        return $this->deliver($row, $case);
    }

    /**
     * Writes the message down and works out where it is really going, without contacting anybody.
     *
     * Splitting this from the sending is what lets the screen answer the manager straight away: the email
     * is recorded and visible in the history the moment they press send, and the conversation with Gmail -
     * connect, handshake, sign in, deliver, a second or two on somebody else's server - happens after the
     * reply has already gone back to the browser. The row stays 'draft' until that actually succeeds, so
     * nothing is ever shown as sent when it was not.
     */
    public function prepare(array $case, string $subject, string $body, string $purpose, ?string $approvedBy): array
    {
        $supplierAddress = trim((string) ($case['supplier_email'] ?? ''));
        if ($supplierAddress === '' || ! filter_var($supplierAddress, FILTER_VALIDATE_EMAIL)) {
            throw new OcrException('This supplier has no email address saved, so nothing can be sent. '
                .'Add one to the supplier first.');
        }

        // While testing, OCR_MAIL_REDIRECT_TO sends every supplier email to one inbox instead, so a real
        // supplier is never written to by accident. The real address is kept in the body and in the row,
        // so the history still shows who the message was meant for.
        $redirect = trim((string) config('ocr.mail_redirect_to', ''));
        $diverted = $redirect !== '' && filter_var($redirect, FILTER_VALIDATE_EMAIL) && $redirect !== $supplierAddress;
        $to = $diverted ? $redirect : $supplierAddress;
        // The marker keeps a diverted email from being mistaken for a real one. Turn it off with
        // OCR_MAIL_TEST_MARKER=false only to show the email as a supplier would really receive it; the
        // diversion still happens either way, so nothing reaches the supplier.
        if ($diverted && config('ocr.mail_test_marker', true)) {
            $body = "[TEST - this message was meant for {$supplierAddress} and was sent here instead.]\n\n".$body;
            $subject = '[TEST] '.$subject;
        }

        $id = (int) DB::table('delivery_case_emails')->insertGetId([
            'case_id' => $case['case_id'], 'purpose' => $purpose, 'to_address' => $to,
            'subject' => $subject, 'body' => $body, 'status' => 'draft',
            'approved_by' => $approvedBy, 'created_at' => now()->toDateTimeString(),
        ], 'email_id');

        if (! $this->enabled()) {
            $error = 'Email sending is switched off (OCR_MAIL_ENABLED is not true), so nothing was sent.';
            DB::table('delivery_case_emails')->where('email_id', $id)->update(['status' => 'failed', 'error' => $error]);
            Log::info("[ocr] email NOT sent, sending is off. To: {$to} | {$subject}");
            throw new OcrException($error.' Switch it on in backend/.env when the mailbox is ready.');
        }

        // Our own Message-ID, set rather than left to the mail server, so it is known here without reading
        // the message back. A reply carries it in In-Reply-To, which is how SupplierReplyMonitor matches a
        // reply to this case - by the mail system's own threading, not by reading subject lines that
        // suppliers edit, forward or translate.
        return ['email_id' => $id, 'to' => $to, 'subject' => $subject, 'body' => $body,
            'purpose' => $purpose, 'message_id' => $this->newMessageId($id)];
    }

    /** Hands the prepared message to the mail server. Throws if it is refused, and marks the row either way. */
    public function deliver(array $row, array $case): array
    {
        [$id, $to, $subject, $body, $purpose, $messageId] =
            [$row['email_id'], $row['to'], $row['subject'], $row['body'], $row['purpose'], $row['message_id']];

        try {
            Mail::html($this->wrap($case, $body, $purpose, $subject), function ($m) use ($to, $subject, $case, $messageId) {
                $m->to($to)->subject($subject);
                if ($from = config('ocr.mail_from')) {
                    $m->from($from, (string) config('ocr.mail_from_name'));
                }
                if ($reply = config('ocr.mail_reply_to')) {
                    $m->replyTo($reply);          // where the supplier's own reply should land
                }
                $h = $m->getHeaders();
                $h->remove('Message-ID');
                $h->addIdHeader('Message-ID', $messageId);
                $h->addTextHeader('X-AURA-Case', (string) $case['case_number']);
            });
        } catch (Throwable $e) {
            DB::table('delivery_case_emails')->where('email_id', $id)
                ->update(['status' => 'failed', 'error' => substr($e->getMessage(), 0, 2000)]);
            Log::error('[ocr] supplier email failed: '.$e->getMessage());
            throw new OcrException('The email could not be sent, so nothing has gone to the supplier. '
                .$e->getMessage());
        }

        DB::table('delivery_case_emails')->where('email_id', $id)
            ->update(['status' => 'sent', 'sent_at' => now()->toDateTimeString(), 'message_id' => $messageId]);

        return ['email_id' => $id, 'to' => $to, 'subject' => $subject, 'status' => 'sent'];
    }

    /** Every email of a case, for the history on the case screen. */
    public function forCase(int $caseId): array
    {
        return DB::table('delivery_case_emails')->where('case_id', $caseId)->orderBy('email_id')
            ->get()->map(fn ($r) => [
                'email_id' => (int) $r->email_id, 'purpose' => $r->purpose, 'to_address' => $r->to_address,
                'subject' => $r->subject, 'body' => $r->body, 'status' => $r->status, 'error' => $r->error,
                'approved_by' => $r->approved_by, 'sent_at' => $r->sent_at, 'created_at' => $r->created_at,
            ])->all();
    }

    /** One plain, email-safe layout. Inline styles only, because email clients drop stylesheets. */
    /**
     * The email the supplier actually sees: the shop's letterhead, the manager's wording, the figures, and
     * on an enquiry the ways out as reply buttons.
     *
     * Every button is a mailto: link. It opens the SUPPLIER'S OWN email program with their answer already
     * started, so they add a date and send. Nothing points at AURA: no page, no login, no token, no tracking
     * link. That is the rule this whole feature is built on, and mailto is what makes a tidy set of choices
     * possible without breaking it.
     *
     * Built with tables and inline styles because that is what email programs render reliably. Outlook
     * ignores flexbox, grid and stylesheets. Nothing here needs images or scripts, which keeps it out of the
     * spam folder and means it still reads correctly when a client blocks remote content.
     */
    private function wrap(array $case, string $body, string $purpose = 'enquiry', string $subject = ''): string
    {
        $shop = e((string) config('ocr.shop_name'));
        $damaged = ($case['case_type'] ?? '') === 'damaged';
        $tag = $damaged ? 'DELIVERY EXCEPTION' : 'SHORT DELIVERY';

        $paras = '';
        foreach (preg_split('/\n{2,}/', trim($body)) as $p) {
            $p = trim($p);
            if ($p === '') {
                continue;
            }
            $paras .= '<p style="margin:0 0 16px;">'.nl2br(e($p)).'</p>';
        }

        $facts = $this->factsTable($case, $damaged);
        $choices = $purpose === 'enquiry' ? $this->choices($case, $damaged, $subject) : '';

        return '<!doctype html><html><head><meta charset="utf-8">'
            .'<meta name="viewport" content="width=device-width,initial-scale=1"></head>'
            .'<body style="margin:0;background:#eceaf6;font-family:Arial,Helvetica,sans-serif;color:#1a1c2f;">'
            .'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eceaf6;">'
            .'<tr><td align="center" style="padding:28px 16px;">'
            .'<table role="presentation" width="640" cellpadding="0" cellspacing="0" style="width:640px;max-width:100%;">'

            .'<tr><td style="background:#5546e0;border-radius:18px 18px 0 0;padding:20px 32px;">'
            .'<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>'
            .'<td>'.$this->logo($shop).'</td>'
            .'<td align="right" valign="middle" style="color:#c9c2f7;font-size:11px;letter-spacing:1.4px;">'.$tag.'</td>'
            .'</tr></table></td></tr>'

            .'<tr><td style="background:#ffffff;padding:30px 32px 6px;line-height:1.6;font-size:14px;">'
            .'<p style="margin:0 0 16px;">Dear '.e((string) $case['supplier']).',</p>'
            .$paras.$facts
            .'</td></tr>'

            .$choices

            .'<tr><td style="background:#ffffff;padding:18px 32px 26px;line-height:1.6;font-size:13px;">'
            .($purpose === 'enquiry'
                ? '<p style="margin:0 0 18px;color:#68668a;">Prefer to write your own reply? Just reply to this '
                  .'email in your own words &mdash; that works equally well. The invoice for this delivery is on '
                  .'hold until it is settled.</p>'
                : '')
            .'<p style="margin:0;font-size:14px;">Regards,<br><strong>'.$shop.'</strong></p></td></tr>'

            .'<tr><td style="background:#ffffff;border-radius:0 0 18px 18px;border-top:1px solid #efeefa;'
            .'padding:16px 32px 22px;font-size:11.5px;color:#8c8aa6;line-height:1.7;">'
            .'Purchase order '.e((string) $case['po_number'])
            .' &nbsp;&middot;&nbsp; Reference '.e((string) $case['case_number']).'</td></tr>'

            .'</table></td></tr></table></body></html>';
    }

    /**
     * A Message-ID of our own, in the form local-part@domain with no angle brackets, which is what
     * Symfony's addIdHeader expects.
     *
     * The domain is taken from the address the email is sent from. A made-up domain here would make the
     * message look forged to a spam filter, which is a good way to have a supplier never see it.
     */
    private function newMessageId(int $emailId): string
    {
        $from = (string) (config('ocr.mail_from') ?: config('mail.from.address') ?: '');
        $at = strrchr($from, '@');
        $domain = $at === false ? 'aura-erp.local' : substr($at, 1);

        return 'aura-'.$emailId.'-'.bin2hex(random_bytes(8)).'@'.$domain;
    }

    /**
     * The AURA mark and the shop's name, built out of table cells rather than an image.
     *
     * An emailed logo is normally a hosted PNG, and most email programs block remote images until the
     * reader allows them - so the first thing a supplier sees is a broken rectangle, and mail filters treat
     * image-led mail as marketing. Drawn in markup it always appears, costs nothing to load, and survives
     * having images turned off. Outlook ignores border-radius, so the tile is simply square there.
     */
    private function logo(string $shop): string
    {
        $bar = fn (int $h) => '<td style="padding:0 2px;vertical-align:bottom;">'
            .'<div style="width:4px;height:'.$h.'px;background:#5546e0;border-radius:2px;font-size:0;line-height:0;">&nbsp;</div></td>';

        return '<table role="presentation" cellpadding="0" cellspacing="0"><tr>'
            .'<td width="40" height="40" align="center" valign="middle" '
            .'style="width:40px;height:40px;background:#ffffff;border-radius:11px;">'
            .'<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 auto;"><tr>'
            .$bar(9).$bar(17).$bar(13)
            .'</tr></table></td>'
            .'<td style="padding-left:13px;">'
            .'<div style="color:#ffffff;font-size:17px;font-weight:bold;letter-spacing:.4px;line-height:1.25;">'.$shop.'</div>'
            .'<div style="color:#c3bbf5;font-size:11px;letter-spacing:.7px;line-height:1.3;">Retail Operations</div>'
            .'</td></tr></table>';
    }

    /** The quantities, so the supplier can check them against their own records without reading prose. */
    private function factsTable(array $case, bool $damaged): string
    {
        $row = fn (string $k, string $v, bool $first = false) => '<tr>'
            .'<td style="padding:9px 18px;color:#68668a;font-size:13px;'
            .($first ? '' : 'border-top:1px solid #efeefa;').'">'.e($k).'</td>'
            .'<td align="right" style="padding:9px 18px;font-size:13px;font-weight:bold;'
            .($first ? '' : 'border-top:1px solid #efeefa;').'">'.e($v).'</td></tr>';

        $bad = self::n($damaged ? $case['quantity_damaged'] : $case['quantity_outstanding']);
        $worth = $case['open_value'] === null ? '' : ' &nbsp;&middot;&nbsp; &#8377;'.number_format((float) $case['open_value'], 2);

        $out = '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" '
            .'style="border:1px solid #e3e1f0;border-radius:14px;border-collapse:separate;overflow:hidden;">'
            .'<tr><td colspan="2" style="background:#f6f5fd;padding:11px 18px;font-size:11px;letter-spacing:1.2px;'
            .'color:#68668a;">'.e(mb_strtoupper((string) $case['item_name'])).'</td></tr>'
            .$row('Ordered', self::n($case['quantity_ordered']), true)
            .$row('Received', self::n($case['quantity_received']))
            .$row('Accepted into stock', self::n($case['quantity_accepted']))
            .'<tr><td style="padding:11px 18px;color:#b4243f;font-size:13px;font-weight:bold;'
            .'border-top:1px solid #efeefa;background:#fdf3f5;">'
            .($damaged ? 'Rejected at inspection' : 'Still outstanding').'</td>'
            .'<td align="right" style="padding:11px 18px;font-size:13px;font-weight:bold;color:#b4243f;'
            .'border-top:1px solid #efeefa;background:#fdf3f5;">'.e($bad).$worth.'</td></tr>'
            .'</table>';

        if ($case['grn_number']) {
            $out .= '<p style="margin:14px 0 0;font-size:13px;color:#68668a;">Goods receipt '
                .e((string) $case['grn_number']).'</p>';
        }

        return $out;
    }

    /** The ways out, as mailto: buttons that start the supplier's reply for them. */
    private function choices(array $case, bool $damaged, string $subject): string
    {
        $qty = self::n($damaged ? $case['quantity_damaged'] : $case['quantity_outstanding']);
        $worth = $case['open_value'] === null ? 'the rejected units'
            : '&#8377;'.number_format((float) $case['open_value'], 2);
        /*
         * The signature carries the case reference, and that line is what ties the answer back.
         *
         * A mailto: link opens a NEW message. The subject can say "Re:" because we put it there, but the
         * mail program adds no In-Reply-To header - there is no way for a link to express "this answers
         * that". So threading alone can never match a reply written from one of these buttons, and the
         * reference in the text is what does it. If the supplier uses their own Reply button instead, the
         * quoted footer carries the same reference, so both routes work.
         */
        $sign = "\n\n".($case['supplier'] ?? '')."\n\nReference: ".$case['case_number'];

        $options = $damaged
            ? [
                ['Send replacements', "We will deliver {$qty} replacement units",
                    'Reply with a date', "We will deliver {$qty} replacement units.\n\nDate we will deliver: "],
                ['Collect the rejected goods', 'We will send someone to collect them',
                    'Reply with a date', "We will collect the {$qty} rejected units.\n\nDate we will collect: "],
                ['Credit note or refund', 'Settle '.$worth.' against this invoice',
                    'Reply to settle', "We will issue a credit note or refund for the {$qty} rejected units.\n\nReference: "],
            ]
            : [
                ['Deliver the outstanding units', "We will deliver the remaining {$qty}",
                    'Reply with a date', "We will deliver the remaining {$qty} units.\n\nDate we will deliver: "],
                ['Cannot deliver them', 'Tell us why, so we can source elsewhere',
                    'Reply with the reason', "We cannot deliver the remaining {$qty} units.\n\nReason: "],
                ['Credit note or refund', 'Settle '.$worth.' against this invoice',
                    'Reply to settle', "We will issue a credit note or refund for the {$qty} undelivered units.\n\nReference: "],
            ];

        $replyTo = (string) (config('ocr.mail_reply_to') ?: config('ocr.mail_from') ?: config('mail.from.address'));
        $re = 'Re: '.($subject !== '' ? $subject : (string) $case['po_number']);

        $html = '<tr><td style="background:#ffffff;padding:12px 32px 4px;">'
            .'<p style="margin:0 0 4px;font-size:15px;font-weight:bold;">How would you like to resolve this?</p>'
            .'<p style="margin:0 0 18px;font-size:13px;color:#68668a;line-height:1.6;">Choose one below and your '
            .'email will open with the reply started. Add the date and send &mdash; there is nothing to log in to.</p>'
            .'<table role="presentation" width="100%" cellpadding="0" cellspacing="0">';

        foreach ($options as $i => [$title, $sub, $cta, $reply]) {
            // The address goes in as it is. Percent-encoding the @ is legal in a mailto but Gmail and some
            // other clients then leave the To field empty, so only the subject and body are encoded.
            $href = 'mailto:'.$replyTo.'?subject='.rawurlencode($re)
                .'&body='.rawurlencode('Option '.($i + 1).' - '.$title."\n\n".$reply.$sign);
            $solid = $i === 0;
            $html .= '<tr><td style="padding-bottom:10px;">'
                .'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" '
                .'style="border:1px solid #e3e1f0;border-radius:14px;"><tr>'
                .'<td style="padding:14px 18px;">'
                .'<div style="font-size:14px;font-weight:bold;">'.($i + 1).' &nbsp;'.e($title).'</div>'
                .'<div style="font-size:12.5px;color:#68668a;padding-top:2px;">'.$sub.'</div></td>'
                .'<td align="right" style="padding:14px 18px;">'
                .'<a href="'.e($href).'" style="'
                .($solid ? 'background:#5546e0;color:#ffffff;' : 'background:#ffffff;color:#5546e0;border:1px solid #cdc7f4;')
                .'text-decoration:none;font-size:13px;font-weight:bold;padding:10px 18px;border-radius:999px;'
                .'display:inline-block;white-space:nowrap;">'.e($cta).'</a></td>'
                .'</tr></table></td></tr>';
        }

        return $html.'</table></td></tr>';
    }

    private static function n(mixed $v): string
    {
        return rtrim(rtrim(number_format((float) $v, 2, '.', ''), '0'), '.');
    }
}