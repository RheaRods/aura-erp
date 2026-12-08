-- Undo stock_postings_apply.sql.
-- Dropping this table does NOT remove any stock_ledger row it created. Stock movements are history and are
-- never deleted; dropping this table only removes the record of which receipt caused which movement, which
-- means a receipt could then be posted again. Rollback only if nothing has been posted yet.

BEGIN;

DROP TABLE IF EXISTS public.stock_postings;

COMMIT;