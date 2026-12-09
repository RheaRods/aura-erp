-- Reading supplier replies out of the shop's mailbox.
--
-- Two changes, both additive. Nothing existing is altered and no other module's tables are touched.
--
--   1. delivery_case_emails.message_id  - the Message-ID AURA puts on the email it sends. A reply carries
--      that value in its In-Reply-To header, so a reply is matched to a case by the mail system's own
--      threading rather than by reading subject lines, which suppliers edit.
--
--   2. delivery_case_replies            - one row per supplier reply that has been read in. It holds the
--      supplier's actual words and what the parser THINKS they said. Nothing from here changes a case
--      until a manager confirms it, which is why 'suggested' is a status of its own.
--
-- Run the whole file in the Supabase SQL editor. If anything fails, nothing is applied.

BEGIN;

ALTER TABLE public.delivery_case_emails
    ADD COLUMN IF NOT EXISTS message_id text;

-- One outgoing email per Message-ID, so a reply can never match two.
CREATE UNIQUE INDEX IF NOT EXISTS delivery_case_emails_message_idx
    ON public.delivery_case_emails (message_id) WHERE message_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.delivery_case_replies (
    reply_id      bigserial PRIMARY KEY,
    case_id       bigint      NOT NULL REFERENCES public.delivery_cases(case_id) ON DELETE CASCADE,

    -- the email of ours this answers, when we can tell
    email_id      bigint               REFERENCES public.delivery_case_emails(email_id),

    -- the reply's own Message-ID. UNIQUE is what stops the same reply being read in twice, however
    -- often the mailbox is checked.
    message_id    text        NOT NULL UNIQUE,

    from_address  text        NOT NULL,
    subject       text,
    body          text        NOT NULL,          -- the supplier's own words, quoted history removed
    raw_body      text,                          -- everything, kept so a manager can see what was cut
    received_at   timestamptz,

    -- what the parser made of it: response, promised_date, quantity, confidence, reasons
    suggestion    jsonb       NOT NULL DEFAULT '{}'::jsonb,

    -- suggested  : read in, waiting for a manager
    -- recorded   : a manager accepted it (possibly after editing) and the case was updated
    -- ignored    : a manager decided it was not an answer
    status        text        NOT NULL DEFAULT 'suggested'
                  CHECK (status IN ('suggested', 'recorded', 'ignored')),

    handled_by    text,
    handled_at    timestamptz,
    created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS delivery_case_replies_case_idx   ON public.delivery_case_replies (case_id);
CREATE INDEX IF NOT EXISTS delivery_case_replies_status_idx ON public.delivery_case_replies (status);

COMMENT ON TABLE public.delivery_case_replies IS
    'Supplier replies read from the mailbox. A row is a SUGGESTION: a manager confirms or corrects it before anything on the case changes.';

COMMIT;