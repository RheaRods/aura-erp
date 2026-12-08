-- Delivery exceptions for the Invoices/OCR module (Britnie): damaged goods and short deliveries.
--
-- SIX new tables. NO existing table is changed, and no column is added to any existing table.
-- Run the whole file in the Supabase SQL editor. If anything fails, nothing is applied (BEGIN/COMMIT).
--
-- The damaged goods live in blocked_stock and NEVER reach stock_ledger or item_master, so they can never be
-- sold. Good goods keep going into stock_ledger when the bill is paid, exactly as they do today.

BEGIN;

-- An earlier draft of this module created a single delivery_cases table with a supplier reply link.
-- That design is gone (there is no supplier interface). Drop it if it was ever applied.
DROP TABLE IF EXISTS public.delivery_cases CASCADE;


-- ===================================================================== 1. the case
-- One case = one problem on one PO line. A PO with one damaged item and one short item gets two cases.
CREATE TABLE public.delivery_cases (
    case_id            bigserial PRIMARY KEY,
    case_number        text        NOT NULL UNIQUE,          -- DC-2026-0005-1
    case_type          text        NOT NULL,                 -- damaged | short
    status             text        NOT NULL DEFAULT 'open',

    -- what it is about (all read-only tables of the other modules)
    po_id              uuid        NOT NULL REFERENCES public.purchase_orders(id),
    po_line_id         uuid        NOT NULL REFERENCES public.po_lines(id),
    goods_receipt_id   uuid                 REFERENCES public.goods_receipts(id),  -- the GRN that found the damage
    invoice_id         integer              REFERENCES public.invoices(invoice_id), -- the bill held because of it
    supplier_id        integer     NOT NULL REFERENCES public.suppliers(supplier_id),
    product_id         integer              REFERENCES public.item_master(product_id),
    item_name          text        NOT NULL,

    -- the numbers as they were when the case was opened (cumulative over every GRN of the line)
    quantity_ordered   numeric     NOT NULL,
    quantity_received  numeric     NOT NULL DEFAULT 0,       -- physically arrived
    quantity_accepted  numeric     NOT NULL DEFAULT 0,       -- passed inspection, usable
    quantity_damaged   numeric     NOT NULL DEFAULT 0,       -- failed inspection
    quantity_outstanding numeric   NOT NULL DEFAULT 0,       -- ordered - received
    quantity_invoiced  numeric     NOT NULL DEFAULT 0,
    unit_price         numeric,
    inspection_note    text,                                 -- why it was rejected, from the GRN

    -- the supplier's answer, TYPED IN BY THE MANAGER after reading their email
    supplier_response  text,                                 -- replace | collect | both | unable | refused | other
    supplier_remarks   text,
    response_recorded_by text,
    response_recorded_at timestamptz,

    -- the owner's decision, for anything above the manager's authority
    owner_decision     text,                                 -- close_balance | source_elsewhere | keep_waiting | pay_received | reject | other
    owner_reason       text,
    owner_decided_by   text,
    owner_decided_at   timestamptz,

    -- the money side, owner only
    settlement_type    text,                                 -- credit_note | refund | none
    settlement_reference text,
    settlement_amount  numeric,
    settlement_by      text,
    settlement_at      timestamptz,

    closed_reason      text,
    closed_by          text,
    closed_at          timestamptz,
    created_by         text,
    created_at         timestamptz NOT NULL DEFAULT now(),
    updated_at         timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT delivery_cases_type_check   CHECK (case_type IN ('damaged', 'short')),
    CONSTRAINT delivery_cases_status_check CHECK (status IN ('open', 'awaiting_supplier', 'in_progress', 'with_owner', 'closed')),
    CONSTRAINT delivery_cases_resp_check   CHECK (supplier_response IS NULL OR supplier_response IN ('replace', 'collect', 'both', 'unable', 'refused', 'other')),
    CONSTRAINT delivery_cases_owner_check  CHECK (owner_decision IS NULL OR owner_decision IN ('close_balance', 'source_elsewhere', 'keep_waiting', 'pay_received', 'reject', 'other')),
    CONSTRAINT delivery_cases_settle_check CHECK (settlement_type IS NULL OR settlement_type IN ('credit_note', 'refund', 'none')),
    CONSTRAINT delivery_cases_qty_check    CHECK (quantity_ordered > 0)
);

-- one open case per PO line per kind: a second case for the same unresolved problem is refused
CREATE UNIQUE INDEX delivery_cases_one_open_idx
    ON public.delivery_cases (po_line_id, case_type) WHERE status <> 'closed';
CREATE INDEX delivery_cases_status_idx  ON public.delivery_cases (status);
CREATE INDEX delivery_cases_invoice_idx ON public.delivery_cases (invoice_id);
CREATE INDEX delivery_cases_po_idx      ON public.delivery_cases (po_id);


-- ===================================================================== 2. what the supplier promised
-- Collection and replacement are tracked SEPARATELY, so one can be finished while the other is still open.
CREATE TABLE public.delivery_case_commitments (
    commitment_id      bigserial PRIMARY KEY,
    case_id            bigint      NOT NULL REFERENCES public.delivery_cases(case_id) ON DELETE CASCADE,
    kind               text        NOT NULL,                 -- replacement | collection | remaining_delivery
    quantity_promised  numeric     NOT NULL,
    promised_date      date,
    status             text        NOT NULL DEFAULT 'pending',
    quantity_fulfilled numeric     NOT NULL DEFAULT 0,
    quantity_rejected  numeric     NOT NULL DEFAULT 0,       -- replacement goods that were damaged again
    fulfilled_at       date,
    goods_receipt_id   uuid                 REFERENCES public.goods_receipts(id),  -- the GRN of the replacement
    cancel_reason      text,
    supplier_remarks   text,
    recorded_by        text,
    created_at         timestamptz NOT NULL DEFAULT now(),
    updated_at         timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT commitments_kind_check   CHECK (kind IN ('replacement', 'collection', 'remaining_delivery')),
    CONSTRAINT commitments_status_check CHECK (status IN ('pending', 'accepted', 'cancelled', 'partially_fulfilled', 'fulfilled')),
    CONSTRAINT commitments_qty_check    CHECK (quantity_promised > 0)
);
CREATE INDEX commitments_case_idx ON public.delivery_case_commitments (case_id);
CREATE INDEX commitments_due_idx  ON public.delivery_case_commitments (promised_date)
    WHERE status IN ('pending', 'accepted', 'partially_fulfilled');


-- ===================================================================== 3. audit trail
CREATE TABLE public.delivery_case_events (
    event_id    bigserial PRIMARY KEY,
    case_id     bigint      NOT NULL REFERENCES public.delivery_cases(case_id) ON DELETE CASCADE,
    action      text        NOT NULL,                        -- case_opened, email_sent, response_recorded, ...
    detail      text,
    actor       text,                                        -- who did it
    old_values  jsonb,
    new_values  jsonb,
    created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX case_events_case_idx ON public.delivery_case_events (case_id, event_id);


-- ===================================================================== 4. emails to the supplier
-- An email is 'sent' ONLY when the mail server actually accepted it. A failure is kept with its reason.
CREATE TABLE public.delivery_case_emails (
    email_id     bigserial PRIMARY KEY,
    case_id      bigint      NOT NULL REFERENCES public.delivery_cases(case_id) ON DELETE CASCADE,
    purpose      text        NOT NULL DEFAULT 'enquiry',     -- enquiry | follow_up | cancellation | other
    to_address   text        NOT NULL,
    subject      text        NOT NULL,
    body         text        NOT NULL,
    status       text        NOT NULL DEFAULT 'draft',       -- draft | sent | failed
    error        text,
    approved_by  text,                                       -- the manager who approved the wording
    sent_at      timestamptz,
    created_at   timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT case_emails_status_check CHECK (status IN ('draft', 'sent', 'failed')),
    CONSTRAINT case_emails_purpose_check CHECK (purpose IN ('enquiry', 'follow_up', 'cancellation', 'other'))
);
CREATE INDEX case_emails_case_idx ON public.delivery_case_emails (case_id, email_id);


-- ===================================================================== 5. blocked (rejected) stock
-- Goods that arrived but failed inspection. They are NOT usable inventory and are never written to
-- stock_ledger or item_master, so they can never be sold or counted as available.
CREATE TABLE public.blocked_stock (
    blocked_id       bigserial PRIMARY KEY,
    case_id          bigint               REFERENCES public.delivery_cases(case_id) ON DELETE SET NULL,
    po_id            uuid        NOT NULL REFERENCES public.purchase_orders(id),
    po_line_id       uuid        NOT NULL REFERENCES public.po_lines(id),
    goods_receipt_id uuid        NOT NULL REFERENCES public.goods_receipts(id),
    supplier_id      integer     NOT NULL REFERENCES public.suppliers(supplier_id),
    product_id       integer              REFERENCES public.item_master(product_id),
    item_name        text        NOT NULL,
    quantity         numeric     NOT NULL,
    quantity_cleared numeric     NOT NULL DEFAULT 0,         -- collected, returned or written off so far
    unit_price       numeric,
    reason           text        NOT NULL DEFAULT 'damaged', -- damaged | wrong_brand | expired | other
    status           text        NOT NULL DEFAULT 'blocked', -- blocked | returned | scrapped | written_off
    location         text,                                   -- where it is kept apart in the shop
    notes            text,
    cleared_at       timestamptz,
    cleared_by       text,
    created_at       timestamptz NOT NULL DEFAULT now(),
    updated_at       timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT blocked_stock_reason_check CHECK (reason IN ('damaged', 'wrong_brand', 'expired', 'other')),
    CONSTRAINT blocked_stock_status_check CHECK (status IN ('blocked', 'returned', 'scrapped', 'written_off')),
    CONSTRAINT blocked_stock_qty_check    CHECK (quantity > 0 AND quantity_cleared >= 0 AND quantity_cleared <= quantity)
);
-- the same goods receipt line is blocked once
CREATE UNIQUE INDEX blocked_stock_receipt_idx ON public.blocked_stock (goods_receipt_id, po_line_id, reason);
CREATE INDEX blocked_stock_status_idx ON public.blocked_stock (status);

COMMENT ON TABLE public.blocked_stock IS
    'Goods received but rejected at inspection. NOT usable inventory: never written to stock_ledger or item_master.';


-- ===================================================================== 6. tolerance settings (owner)
-- A small shortage the business accepts without starting a supplier follow-up. Fixed units or a percentage,
-- set globally, per category, or per product. The most specific active row wins.
CREATE TABLE public.tolerance_settings (
    tolerance_id    bigserial PRIMARY KEY,
    scope           text        NOT NULL DEFAULT 'global',   -- global | category | product
    scope_value     text,                                    -- category name, or the product_id as text
    tolerance_type  text        NOT NULL DEFAULT 'quantity', -- quantity | percentage
    tolerance_value numeric     NOT NULL DEFAULT 0,
    is_active       boolean     NOT NULL DEFAULT true,
    note            text,
    updated_by      text,
    created_at      timestamptz NOT NULL DEFAULT now(),
    updated_at      timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT tolerance_scope_check CHECK (scope IN ('global', 'category', 'product')),
    CONSTRAINT tolerance_type_check  CHECK (tolerance_type IN ('quantity', 'percentage')),
    CONSTRAINT tolerance_value_check CHECK (tolerance_value >= 0),
    CONSTRAINT tolerance_scope_value_check CHECK ((scope = 'global' AND scope_value IS NULL) OR (scope <> 'global' AND scope_value IS NOT NULL))
);
CREATE UNIQUE INDEX tolerance_one_per_scope_idx ON public.tolerance_settings (scope, coalesce(scope_value, '')) WHERE is_active;

-- Start with zero tolerance everywhere. The owner changes it on the Owner screen.
INSERT INTO public.tolerance_settings (scope, scope_value, tolerance_type, tolerance_value, note, updated_by)
VALUES ('global', NULL, 'quantity', 0, 'Default: every shortage is followed up. Change on the owner screen.', 'migration');

COMMIT;
