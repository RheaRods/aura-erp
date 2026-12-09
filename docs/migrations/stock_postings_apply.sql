-- One new table so a goods receipt can post stock exactly once.
--
-- NOTHING existing is changed. No column is added to stock_ledger, goods_receipts, item_master or inventory.
-- The unique key on goods_receipt_id is what makes posting safe to retry: the database refuses a second
-- posting for the same receipt, so a double submit or a retried request cannot double the stock.
--
-- Run the whole file in the Supabase SQL editor. If anything fails, nothing is applied.

BEGIN;

CREATE TABLE IF NOT EXISTS public.stock_postings (
    posting_id        bigserial PRIMARY KEY,

    -- the receipt this posting belongs to. ONE posting row per receipt, ever.
    goods_receipt_id  uuid        NOT NULL UNIQUE REFERENCES public.goods_receipts(id),
    po_id             uuid                 REFERENCES public.purchase_orders(id),
    po_line_id        uuid                 REFERENCES public.po_lines(id),
    product_id        integer              REFERENCES public.item_master(product_id),

    -- what has been posted so far for this receipt. A later correction posts only the difference.
    quantity_posted   numeric     NOT NULL DEFAULT 0,
    quantity_damaged  numeric     NOT NULL DEFAULT 0,   -- what went to blocked_stock, for reconciling

    -- the stock_ledger rows this posting created, newest last: [{ledger_id, qty, at}]
    movements         jsonb       NOT NULL DEFAULT '[]'::jsonb,

    posted_by         text,
    created_at        timestamptz NOT NULL DEFAULT now(),
    updated_at        timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT stock_postings_qty_check CHECK (quantity_posted >= 0 AND quantity_damaged >= 0)
);

CREATE INDEX IF NOT EXISTS stock_postings_line_idx    ON public.stock_postings (po_line_id);
CREATE INDEX IF NOT EXISTS stock_postings_product_idx ON public.stock_postings (product_id);

COMMENT ON TABLE public.stock_postings IS
    'Links a goods receipt to the stock_ledger movements it caused. The unique key on goods_receipt_id makes posting idempotent: a receipt can never add stock twice.';

COMMIT;