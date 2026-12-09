<?php

namespace App\Modules\Ocr\Services;

/**
 * Reads a supplier's emailed reply and works out what they said.
 *
 * WHAT THIS IS AND IS NOT
 * -----------------------
 * It produces a SUGGESTION, never a decision. Everything it finds is shown to the manager beside the
 * supplier's actual words, in fields they can change, and nothing is recorded until they confirm. A parser
 * that quietly books the wrong date is worse than no parser, so every answer carries a confidence and the
 * reasons behind it, and 'needs_review' is a perfectly good outcome.
 *
 * It leans on the fact that our own emails hand the supplier a line to fill in - "Option 1 - Send
 * replacements" and "Date we will deliver: ____" - so the common case is reliable. Anything else, a supplier
 * writing freely, is read as best it can and flagged as low confidence.
 */
class SupplierReplyParser
{
    /** Our own option lines, in the order the email offers them. */
    private const DAMAGED = [1 => 'replace', 2 => 'collect', 3 => 'credit_note'];

    private const SHORT = [1 => 'replace', 2 => 'unable', 3 => 'credit_note'];

    /** Words a supplier might use when they are not following our numbered options. */
    private const WORDS = [
        'replace' => ['replacement', 'replace', 'resend', 're-send', 'send new', 'fresh stock', 'deliver again', 'redeliver'],
        'collect' => ['collect', 'pick up', 'pickup', 'take them back', 'collection', 'reverse pick'],
        'credit_note' => ['credit note', 'credit memo', 'refund', 'adjust the invoice', 'deduct', 'credit the'],
        'unable' => ['cannot', 'can not', "can't", 'unable', 'out of stock', 'discontinued', 'not able'],
        'refused' => ['we do not accept', 'not our fault', 'reject the claim', 'we disagree', 'damaged in your'],
    ];

    /**
     * @return array{response: ?string, option: ?int, promised_date: ?string, quantity: ?float,
     *               confidence: string, reasons: array<int, string>, quoted: bool}
     */
    public function parse(string $email, string $caseType = 'damaged'): array
    {
        $body = $this->ownWordsOnly($email);
        $reasons = [];

        [$option, $response] = $this->option($body, $caseType);
        if ($option !== null) {
            $reasons[] = 'They chose option '.$option.' from the email.';
        }

        if ($response === null) {
            $response = $this->fromWords($body, $reasons);
        }

        $date = $this->date($body, $reasons);
        $qty = $this->quantity($body, $reasons);

        return [
            'response' => $response,
            'option' => $option,
            'promised_date' => $date,
            'quantity' => $qty,
            'confidence' => $this->confidence($option, $response, $date),
            'reasons' => $reasons,
            'quoted' => $body !== trim($email),
        ];
    }

    /**
     * Keeps only what the supplier actually typed.
     *
     * Email programs quote the message being replied to underneath, and ours is full of the very words this
     * parser looks for - the option titles, "Date we will deliver". Reading the quoted part would mean
     * finding our own question and reporting it as their answer. Gmail, Outlook and Apple Mail all mark the
     * boundary differently, so each is cut here, and lines beginning with ">" go too.
     */
    public function ownWordsOnly(string $email): string
    {
        $cuts = [
            '/^On .+ wrote:$/mi',                      // Gmail, Apple Mail
            '/^-{2,}\s*Original Message\s*-{2,}$/mi',  // Outlook
            '/^_{10,}$/m',                             // Outlook's rule
            '/^From:\s*.+$/mi',                        // forwarded or quoted header block
            '/^Sent from my \w+/mi',
        ];
        $body = str_replace("\r\n", "\n", $email);
        foreach ($cuts as $re) {
            if (preg_match($re, $body, $m, PREG_OFFSET_CAPTURE)) {
                $body = substr($body, 0, $m[0][1]);
            }
        }
        $kept = [];
        foreach (explode("\n", $body) as $line) {
            if (! preg_match('/^\s*>/', $line)) {
                $kept[] = $line;
            }
        }

        return trim(implode("\n", $kept));
    }

    /** "Option 2 - Collect the rejected goods", the line our own email writes for them. */
    private function option(string $body, string $caseType): array
    {
        if (! preg_match('/\bOption\s*([1-3])\b/i', $body, $m)) {
            return [null, null];
        }
        $n = (int) $m[1];
        $map = $caseType === 'damaged' ? self::DAMAGED : self::SHORT;

        return [$n, $map[$n] ?? null];
    }

    /** No option line, so read their own wording. First match wins; ties are reported, not guessed. */
    private function fromWords(string $body, array &$reasons): ?string
    {
        $low = mb_strtolower($body);
        $hits = [];
        foreach (self::WORDS as $response => $words) {
            foreach ($words as $w) {
                $at = mb_strpos($low, $w);
                if ($at !== false) {
                    $hits[$response] = min($hits[$response] ?? PHP_INT_MAX, $at);
                    break;
                }
            }
        }
        if ($hits === []) {
            $reasons[] = 'Nothing in the reply says what they want to do.';

            return null;
        }
        asort($hits);
        $best = array_key_first($hits);
        if (count($hits) > 1) {
            $reasons[] = 'The reply mentions more than one outcome ('
                .implode(', ', array_keys($hits)).'); read it before saving.';
        } else {
            $reasons[] = 'Read from their wording, not a numbered option.';
        }

        return $best;
    }

    /**
     * The date they promised, as YYYY-MM-DD.
     *
     * A line that names the date ("Date we will deliver: 12 December 2026") is trusted first. Otherwise the
     * first date anywhere is taken. Day comes before month: these are Indian suppliers, where 12/10/2026 is
     * 12 October. Guessing the other way round would move a date by months without anyone noticing.
     */
    private function date(string $body, array &$reasons): ?string
    {
        $labelled = null;
        if (preg_match('/(?:date[^:\n]*|by|on)\s*:?\s*([^\n]{4,40})/i', $body, $m)) {
            $labelled = $this->readDate($m[1]);
        }
        $any = $this->firstDate($body);
        $date = $labelled ?? $any;

        if ($date === null) {
            $reasons[] = 'No date in the reply.';

            return null;
        }
        if ($labelled !== null && $any !== null && $labelled !== $any) {
            $reasons[] = 'The reply has more than one date; took the one on the "date" line.';
        }
        if ($date < date('Y-m-d')) {
            $reasons[] = 'The date they gave is in the past. Check it.';
        }

        return $date;
    }

    private function firstDate(string $body): ?string
    {
        foreach (explode("\n", $body) as $line) {
            if ($d = $this->readDate($line)) {
                return $d;
            }
        }

        return null;
    }

    /** One line in, YYYY-MM-DD out, or null. Day-first throughout. */
    private function readDate(string $text): ?string
    {
        $text = trim($text);

        // 12 December 2026 / 12 Dec 2026 / December 12, 2026
        if (preg_match('/\b(\d{1,2})(?:st|nd|rd|th)?[\s.\-]+([A-Za-z]{3,9})[\s.,\-]+(\d{4})\b/', $text, $m)) {
            return $this->build((int) $m[1], $m[2], (int) $m[3]);
        }
        if (preg_match('/\b([A-Za-z]{3,9})[\s.\-]+(\d{1,2})(?:st|nd|rd|th)?[\s.,\-]+(\d{4})\b/', $text, $m)) {
            return $this->build((int) $m[2], $m[1], (int) $m[3]);
        }
        // 12/10/2026, 12-10-2026, 12.10.26 - day first
        if (preg_match('/\b(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})\b/', $text, $m)) {
            $y = (int) $m[3];
            $y += $y < 100 ? ($y < 70 ? 2000 : 1900) : 0;

            return $this->valid((int) $m[1], (int) $m[2], $y);
        }
        // 2026-12-12
        if (preg_match('/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/', $text, $m)) {
            return $this->valid((int) $m[3], (int) $m[2], (int) $m[1]);
        }

        return null;
    }

    private function build(int $d, string $monthName, int $y): ?string
    {
        $m = date_parse($monthName)['month'] ?? false;
        if (! $m) {
            $t = strtotime($monthName.' 1 2000');
            $m = $t ? (int) date('n', $t) : false;
        }

        return $m ? $this->valid($d, (int) $m, $y) : null;
    }

    private function valid(int $d, int $m, int $y): ?string
    {
        return checkdate($m, $d, $y) ? sprintf('%04d-%02d-%02d', $y, $m, $d) : null;
    }

    /** "We will deliver 5 replacement units" - only when a number is tied to units, never a stray figure. */
    private function quantity(string $body, array &$reasons): ?float
    {
        // Up to two words may sit between the number and the noun: "5 replacement units", "5 new packs".
        if (preg_match('/\b(\d+(?:\.\d+)?)\s+(?:[A-Za-z]+\s+){0,2}(?:units?|pcs?|pieces?|packs?|nos?\.?|bags?|cartons?|kg|boxes|box)\b/i', $body, $m)) {
            return (float) $m[1];
        }
        if (preg_match('/\b(?:all|both)\s+(\d+(?:\.\d+)?)\b/i', $body, $m)) {
            return (float) $m[1];
        }
        $reasons[] = 'No quantity in the reply; the full outstanding amount is assumed.';

        return null;
    }

    /**
     * high   - they used our numbered option and gave a date
     * medium - one of the two
     * low    - neither; the manager is reading this one properly
     */
    private function confidence(?int $option, ?string $response, ?string $date): string
    {
        if ($option !== null && $date !== null) {
            return 'high';
        }
        if ($response !== null && $date !== null) {
            return 'medium';
        }
        if ($response !== null || $date !== null) {
            return 'medium';
        }

        return 'low';
    }
}