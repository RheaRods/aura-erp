-- Undo delivery_exceptions_apply.sql. Drops the six new tables and everything in them.
-- No existing table was changed by the apply script, so nothing else has to be put back.

BEGIN;

DROP TABLE IF EXISTS public.blocked_stock CASCADE;
DROP TABLE IF EXISTS public.delivery_case_emails CASCADE;
DROP TABLE IF EXISTS public.delivery_case_events CASCADE;
DROP TABLE IF EXISTS public.delivery_case_commitments CASCADE;
DROP TABLE IF EXISTS public.delivery_cases CASCADE;
DROP TABLE IF EXISTS public.tolerance_settings CASCADE;

COMMIT;
