-- Undoes supplier_replies_apply.sql. Drops only what that file added.

BEGIN;

DROP TABLE IF EXISTS public.delivery_case_replies;

DROP INDEX IF EXISTS public.delivery_case_emails_message_idx;
ALTER TABLE public.delivery_case_emails DROP COLUMN IF EXISTS message_id;

COMMIT;