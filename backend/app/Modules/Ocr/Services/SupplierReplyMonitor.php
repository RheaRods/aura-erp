<?php

namespace App\Modules\Ocr\Services;

use App\Modules\Ocr\Exceptions\OcrException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Throwable;
use Webklex\PHPIMAP\ClientManager;

/**
 * Reads the shop's mailbox and files supplier replies against their cases.
 *
 * WHAT IT DOES NOT DO
 * -------------------
 * It changes nothing on a case. Every reply it finds is written to delivery_case_replies as a SUGGESTION,
 * with the supplier's own words beside what the parser made of them, and waits for a manager. Mail is read
 * by a machine from text written by a human, which goes wrong often enough that booking a date off the back
 * of it unseen would be reckless.
 *
 * HOW A REPLY FINDS ITS CASE
 * --------------------------
 * CaseMailer stamps every email it sends with a Message-ID of ours. A reply carries that value in its
 * In-Reply-To header, so the match is made by the mail system's own threading. That survives a supplier
 * editing the subject, translating it, or replying from a different address at the same company.
 *
 * Where that header is missing - a supplier writing a fresh email rather than replying - it falls back to
 * the case number or PO number in the subject, and only accepts it when the sender is that supplier's
 * address. A reply that matches nothing is left alone: unmatched mail in a shared mailbox is somebody
 * else's business.
 *
 * ONE MAILBOX, BOTH DIRECTIONS
 * ----------------------------
 * In testing, OCR_MAIL_REDIRECT_TO points at the same mailbox AURA sends from, so outgoing and incoming
 * sit side by side. AURA's own emails are skipped because they have no In-Reply-To and carry our
 * X-AURA-Case header, so the two are never confused.
 */
class SupplierReplyMonitor
{
    public function __construct(private readonly SupplierReplyParser $parser) {}

    public function enabled(): bool
    {
        return (bool) config('ocr.imap_enabled') && (string) config('ocr.imap_username') !== '';
    }

    /**
     * Reads recent mail and records whatever is new.
     *
     * @return array{checked: int, matched: int, added: int, skipped: array<int, string>, error: ?string}
     */
    public function check(?int $days = null, bool $dryRun = false): array
    {
        $out = ['checked' => 0, 'matched' => 0, 'added' => 0, 'skipped' => [], 'error' => null,
            'looked_like_replies' => 0, 'stamped_emails' => 0, 'why' => null];

        if (! $this->enabled()) {
            $out['error'] = 'Reading the mailbox is switched off (OCR_IMAP_ENABLED is not true).';

            return $out;
        }

        $days = max(1, min(90, $days ?? (int) config('ocr.imap_days', 14)));

        try {
            $messages = $this->fetch($days);
        } catch (Throwable $e) {
            Log::error('[ocr] could not read the mailbox: '.$e->getMessage());
            throw new OcrException('Could not read the mailbox. '.$this->explain($e));
        }

        // How many of our own emails carry a Message-ID. An email sent before that was added has none, so
        // a reply to it has nothing to match against - worth saying out loud rather than leaving somebody
        // to wonder why a reply they can see in their inbox is not being found.
        $out['stamped_emails'] = (int) DB::table('delivery_case_emails')
            ->whereNotNull('message_id')->where('status', 'sent')->count();

        foreach ($messages as $message) {
            $out['checked']++;
            if ($this->header($message, 'in-reply-to') !== '') {
                $out['looked_like_replies']++;
            }
            try {
                $r = $this->consider($message, $dryRun);
            } catch (Throwable $e) {
                // one bad message must never stop the rest
                Log::warning('[ocr] skipped a message while reading replies: '.$e->getMessage());
                $out['skipped'][] = 'A message could not be read: '.$e->getMessage();

                continue;
            }
            if ($r === null) {
                continue;
            }
            $out['matched']++;
            if ($r === 'added') {
                $out['added']++;
            }
        }

        $out['why'] = $this->why($out);

        return $out;
    }

    /** Says in plain words why a check found nothing, instead of leaving somebody to guess. */
    private function why(array $o): ?string
    {
        if ($o['added'] > 0 || $o['matched'] > 0) {
            return null;
        }
        if ($o['checked'] === 0) {
            return 'The mailbox has no messages at all in this period. Try a longer period with --days.';
        }
        if ($o['stamped_emails'] === 0) {
            return 'None of the emails AURA has sent carry a Message-ID yet, so a reply has nothing to be '
                .'matched against. Send a fresh email from the case and reply to that one.';
        }
        return 'Read '.$o['checked'].' message(s), but none of them belongs to a case. A reply is matched '
            .'either by the mail threading or by the "Reference: ..." line our email asks the supplier to '
            .'keep. Send a fresh email from the case and answer that one, leaving the reference line in.';
    }

    /**
     * Lists what is actually in the mailbox and what the matcher makes of each message.
     *
     * For working out why a reply is not being picked up. It writes nothing and decides nothing: it just
     * shows, message by message, whether the mail carries threading, whether a case reference was found in
     * it, and which case it would be filed against.
     *
     * @return array<int, array{date: string, from: string, subject: string, threaded: string, reference: string, verdict: string}>
     */
    public function describe(?int $days = null): array
    {
        $days = max(1, min(90, $days ?? (int) config('ocr.imap_days', 14)));
        $out = [];

        foreach ($this->fetch($days) as $message) {
            $subject = $this->header($message, 'subject');
            $from = $this->sender($message);
            $raw = $this->body($message);
            $ids = $this->ids($this->header($message, 'in-reply-to').' '.$this->header($message, 'references'));

            preg_match_all('/\b[A-Z]{2,4}-\d{4}-\d{3,6}-\d+\b/i', $subject."\n".$raw, $found);
            $refs = array_unique($found[0] ?? []);

            $byThread = $this->matchByThread($ids);
            $byRef = $byThread ? null : $this->matchByReference($subject."\n".$raw);
            $bySubject = ($byThread || $byRef) ? null : $this->matchBySubject($subject, $from);
            $hit = $byThread ?? $byRef ?? $bySubject;

            $messageId = $this->header($message, 'message-id');
            $ours = $messageId !== '' && DB::table('delivery_case_emails')->where('message_id', $messageId)->exists();

            $verdict = $ours ? 'sent by AURA, skipped'
                : ($hit === null
                    ? 'no case'
                    : 'case '.$hit->case_id.' by '.($byThread ? 'threading' : ($byRef ? 'reference' : 'subject')));

            if (! $ours && $hit !== null
                && DB::table('delivery_case_replies')->where('message_id', $messageId)->exists()) {
                $verdict .= ' (already read in)';
            }

            $out[] = [
                'date' => substr((string) $this->receivedAt($message), 0, 16),
                'from' => $from,
                'subject' => mb_substr($subject, 0, 38),
                'threaded' => $ids === [] ? 'no' : 'yes',
                'reference' => $refs === [] ? 'none in text' : implode(',', $refs),
                'verdict' => $verdict,
            ];
        }

        return $out;
    }

    /** Recent messages from the inbox. Kept in one place so the library is only spoken to here. */
    private function fetch(int $days): iterable
    {
        $client = (new ClientManager)->make([
            'host' => (string) config('ocr.imap_host'),
            'port' => (int) config('ocr.imap_port'),
            'encryption' => (string) config('ocr.imap_encryption'),
            'validate_cert' => (bool) config('ocr.imap_validate_cert', true),
            'username' => (string) config('ocr.imap_username'),
            'password' => (string) config('ocr.imap_password'),
            'protocol' => 'imap',
            'authentication' => null,
        ]);
        $client->connect();

        $folder = $client->getFolder((string) config('ocr.imap_folder', 'INBOX'));

        // Newest first and a modest cap. Each message costs a round trip to fetch, and a supplier reply
        // worth finding is always among the most recent - pulling hundreds only makes the manager wait.
        return $folder->query()->since(now()->subDays($days))
            ->setFetchOrder('desc')->limit((int) config('ocr.imap_limit', 40))->get();
    }

    /**
     * One message: is it a supplier reply to a case, and is it new?
     *
     * @return 'added'|'known'|null  null when the message is nothing to do with us
     */
    private function consider(object $message, bool $dryRun): ?string
    {
        $messageId = $this->header($message, 'message-id');
        if ($messageId === '') {
            return null;                               // nothing to key on, so it could be read in twice
        }

        $inReplyTo = $this->ids($this->header($message, 'in-reply-to').' '.$this->header($message, 'references'));
        $subject = $this->header($message, 'subject');
        $from = $this->sender($message);

        /*
         * Our own outgoing mail, sitting in the same mailbox because the test redirect points back here.
         *
         * The certain test is the Message-ID: every email AURA sends is stored with its own, so anything
         * carrying one of those is a copy of ours, not an answer to it. That matters because our emails
         * quote the case reference in their footer - without this they would match themselves and file a
         * reply from the shop to the shop. The X-AURA-Case header is kept as a second check for a message
         * whose Message-ID was never recorded.
         */
        if (DB::table('delivery_case_emails')->where('message_id', $messageId)->exists()) {
            return null;
        }
        if ($inReplyTo === [] && $this->header($message, 'x-aura-case') !== '') {
            return null;
        }

        $raw = $this->body($message);

        // Threading first where it exists, then the case reference carried in the text, then the subject.
        // The reference is what catches a reply written from one of the buttons in our own email: those
        // open a new message, so no amount of looking at headers will ever find them.
        $email = $this->matchByThread($inReplyTo)
            ?? $this->matchByReference($subject."\n".$raw)
            ?? $this->matchBySubject($subject, $from);
        if ($email === null) {
            return null;
        }

        if (DB::table('delivery_case_replies')->where('message_id', $messageId)->exists()) {
            return 'known';                            // already read in on an earlier check
        }

        if (trim($raw) === '') {
            return null;
        }

        $case = DB::table('delivery_cases')->where('case_id', $email->case_id)->first(['case_type']);
        $own = $this->parser->ownWordsOnly($raw);
        $suggestion = $this->parser->parse($raw, $case->case_type ?? 'damaged');

        if ($dryRun) {
            return 'added';
        }

        DB::table('delivery_case_replies')->insert([
            'case_id' => $email->case_id,
            'email_id' => $email->email_id,
            'message_id' => $messageId,
            'from_address' => $from,
            'subject' => $subject,
            'body' => $own,
            'raw_body' => $raw,
            'received_at' => $this->receivedAt($message),
            'suggestion' => json_encode($suggestion),
            'status' => 'suggested',
            'created_at' => now()->toDateTimeString(),
        ]);

        Log::info('[ocr] supplier reply filed against case '.$email->case_id.' from '.$from);

        return 'added';
    }

    /** The reliable match: the reply quotes the Message-ID of the email we sent. */
    private function matchByThread(array $ids): ?object
    {
        if ($ids === []) {
            return null;
        }

        return DB::table('delivery_case_emails')->whereIn('message_id', $ids)
            ->orderByDesc('email_id')->first(['email_id', 'case_id']);
    }

    /**
     * The case reference written in the message, such as DC-2026-0007-1.
     *
     * Our own emails put it in the footer and in the reply the buttons start, so it travels with the
     * conversation whichever way the supplier answers. The reference is specific to one case and appears
     * nowhere else, so finding it is enough on its own - no guessing from subject lines.
     */
    private function matchByReference(string $text): ?object
    {
        if (! preg_match_all('/\b[A-Z]{2,4}-\d{4}-\d{3,6}-\d+\b/i', $text, $m)) {
            return null;
        }
        $row = DB::table('delivery_cases')
            ->whereIn(DB::raw('upper(case_number)'), array_map('mb_strtoupper', array_unique($m[0])))
            ->orderByDesc('case_id')->first(['case_id']);

        return $row === null ? null : (object) ['email_id' => null, 'case_id' => $row->case_id];
    }

    /**
     * The fallback: a case or PO number in the subject, but only from that supplier's own address.
     * Without the address check, anybody who quoted a PO number could write to a case.
     */
    private function matchBySubject(string $subject, string $from): ?object
    {
        if ($subject === '' || $from === '') {
            return null;
        }
        $row = DB::table('delivery_cases as c')
            ->join('suppliers as s', 's.supplier_id', '=', 'c.supplier_id')
            ->leftJoin('purchase_orders as p', 'p.id', '=', 'c.po_id')
            ->whereRaw('lower(s.email) = ?', [mb_strtolower($from)])
            ->where(fn ($q) => $q->whereRaw('? ilike concat(\'%\', c.case_number, \'%\')', [$subject])
                ->orWhereRaw('? ilike concat(\'%\', p.po_number, \'%\')', [$subject]))
            ->orderByDesc('c.case_id')
            ->first(['c.case_id']);

        return $row === null ? null : (object) ['email_id' => null, 'case_id' => $row->case_id];
    }

    /* ------------------------------------------------------------------ reading one message safely */

    /**
     * The library has changed how headers are reached across versions, and a header that is absent must
     * read as empty rather than throw, so each way is tried in turn.
     */
    private function header(object $message, string $name): string
    {
        foreach ([
            fn () => $message->getHeader()?->get($name),
            fn () => $message->{'get'.str_replace(' ', '', ucwords(str_replace('-', ' ', $name)))}(),
            fn () => $message->{str_replace('-', '_', $name)},
        ] as $try) {
            try {
                $v = $try();
            } catch (Throwable) {
                continue;
            }
            if ($v === null || $v === '' || $v === []) {
                continue;
            }
            if (is_object($v) && method_exists($v, 'toString')) {
                $v = $v->toString();
            }
            if (is_array($v)) {
                $v = reset($v);
            }

            return trim((string) $v);
        }

        return '';
    }

    /** Message-IDs out of an In-Reply-To or References header, angle brackets removed. */
    private function ids(string $header): array
    {
        preg_match_all('/<([^<>\s]+)>/', $header, $m);
        $ids = $m[1] ?? [];
        if ($ids === [] && trim($header) !== '') {
            $ids = preg_split('/\s+/', trim($header)) ?: [];
        }

        return array_values(array_filter(array_map('trim', $ids)));
    }

    private function sender(object $message): string
    {
        try {
            $from = $message->getFrom();
            $first = is_array($from) || $from instanceof \Traversable ? (iterator_to_array($from)[0] ?? null) : $from;
            $mail = is_object($first) ? ($first->mail ?? $first->address ?? null) : $first;
            if ($mail) {
                return mb_strtolower(trim((string) $mail));
            }
        } catch (Throwable) {
            // fall through to the header
        }
        $raw = $this->header($message, 'from');

        return preg_match('/<([^<>]+)>/', $raw, $m) ? mb_strtolower($m[1]) : mb_strtolower($raw);
    }

    /** The plain text. HTML is only used when there is no text part, and is reduced to text. */
    private function body(object $message): string
    {
        try {
            $text = (string) $message->getTextBody();
            if (trim($text) !== '') {
                return $text;
            }
        } catch (Throwable) {
            // fall through
        }
        try {
            $html = (string) $message->getHTMLBody();
            if (trim($html) !== '') {
                $html = preg_replace('#<(br|/p|/div|/tr)[^>]*>#i', "\n", $html);

                return trim(html_entity_decode(strip_tags($html), ENT_QUOTES | ENT_HTML5, 'UTF-8'));
            }
        } catch (Throwable) {
            // nothing readable
        }

        return '';
    }

    private function receivedAt(object $message): ?string
    {
        try {
            $d = $message->getDate();
            $d = is_object($d) && method_exists($d, 'first') ? $d->first() : $d;

            return $d ? (string) $d->format('Y-m-d H:i:s') : null;
        } catch (Throwable) {
            return null;
        }
    }

    /** Mail errors are cryptic; these are the three that actually happen. */
    private function explain(Throwable $e): string
    {
        $m = mb_strtolower($e->getMessage());
        if (str_contains($m, 'authenticationfailed') || str_contains($m, 'invalid credentials') || str_contains($m, 'login')) {
            return 'The username or app password was refused. Check OCR_IMAP_USERNAME and OCR_IMAP_PASSWORD, '
                .'and that IMAP is switched on in the mailbox settings.';
        }
        if (str_contains($m, 'connection') || str_contains($m, 'timed out') || str_contains($m, 'resolve')) {
            return 'Could not reach the mail server. Check OCR_IMAP_HOST and OCR_IMAP_PORT, and that you are online.';
        }

        return $e->getMessage();
    }
}