-- =============================================================================
-- AURA ERP · B2C customer orders B2C1: orders, order items, stock holds, order history (APPLY)
-- For: Supabase SQL Editor. NOT RUN by the B2C module. The DB owner runs it after review.
-- Review: docs/migrations/B2C1_REVIEW.md      Undo: docs/migrations/B2C1_rollback.sql
-- Adds four NEW tables. No existing table, column, enum or row is changed.
-- One transaction: all or nothing. Run the read-only checks in the review first.
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. customer_orders: one row per order placed in the customer app.
--    Integer id, so it fits the integer order/reference columns elsewhere if the
--    owners later decide to link them (payments.order_id, delivery_tracking.reference_id).
--    Status and payment values are text + CHECK. The names come from the existing
--    enums delivery_status and payment_method / payment_status. The enums themselves
--    are not used or changed.
-- -----------------------------------------------------------------------------
CREATE TABLE public.customer_orders (
    order_id             serial        PRIMARY KEY,
    customer_id          integer       NOT NULL REFERENCES public.customers (customer_id) ON DELETE RESTRICT,

    -- made by the app for each checkout; a double tap or a retried request cannot make two orders
    client_ref           uuid          NOT NULL UNIQUE,

    -- ordered          placed, waiting for the manager. Stock is on hold.
    -- confirmed        manager approved. Stock stays on hold.
    -- rejected         manager rejected. Hold released.
    -- cancelled        customer cancelled while still 'ordered'. Hold released.
    -- ready_for_pickup pickup orders: packed and waiting at the counter
    -- out_for_delivery delivery staff has left with it
    -- delivered        handed to the customer (at the door, or at the counter for pickup)
    -- not_delivered    delivery attempt failed; the manager decides what happens next
    status               text          NOT NULL DEFAULT 'ordered',

    fulfilment_type      text          NOT NULL DEFAULT 'delivery',   -- delivery | pickup
    payment_method       text          NOT NULL,                      -- cod | pos_instore
    payment_status       text          NOT NULL DEFAULT 'pending',    -- pending | paid | failed | refunded
    paid_at              timestamptz,
    payment_collected_by integer       REFERENCES public.users (user_id) ON DELETE RESTRICT,

    -- copied at checkout, so a later change to the customer's profile does not change a past order
    contact_name         varchar(120),
    contact_phone        varchar(20)   NOT NULL,
    delivery_address     text,

    total_amount         numeric(12,2) NOT NULL,
    customer_note        text,

    -- the manager's decision (human in the loop)
    decided_by           integer       REFERENCES public.users (user_id) ON DELETE RESTRICT,
    decided_at           timestamptz,
    reject_reason        text,

    -- who took it out for delivery, and what happened at the door
    delivery_user_id     integer       REFERENCES public.users (user_id) ON DELETE RESTRICT,
    delivery_note        text,

    created_at           timestamptz   NOT NULL DEFAULT now(),
    updated_at           timestamptz   NOT NULL DEFAULT now(),

    CONSTRAINT customer_orders_status_check CHECK (status IN
        ('ordered','confirmed','rejected','cancelled','ready_for_pickup','out_for_delivery','delivered','not_delivered')),
    CONSTRAINT customer_orders_fulfilment_check CHECK (fulfilment_type IN ('delivery','pickup')),
    CONSTRAINT customer_orders_payment_method_check CHECK (payment_method IN ('cod','pos_instore')),
    CONSTRAINT customer_orders_payment_status_check CHECK (payment_status IN ('pending','paid','failed','refunded')),
    CONSTRAINT customer_orders_total_check CHECK (total_amount >= 0),
    -- a delivery needs somewhere to go
    CONSTRAINT customer_orders_address_check CHECK (fulfilment_type = 'pickup' OR delivery_address IS NOT NULL),
    -- pickup orders never go out for delivery
    CONSTRAINT customer_orders_pickup_flow_check CHECK (fulfilment_type = 'delivery' OR status NOT IN ('out_for_delivery','not_delivered')),
    -- delivery orders are never "ready for pickup"
    CONSTRAINT customer_orders_delivery_flow_check CHECK (fulfilment_type = 'pickup' OR status <> 'ready_for_pickup'),
    -- a rejection always says why
    CONSTRAINT customer_orders_reject_reason_check CHECK (status <> 'rejected' OR reject_reason IS NOT NULL),
    -- anything past the manager's decision records who decided
    CONSTRAINT customer_orders_decided_check CHECK (status IN ('ordered','cancelled') OR (decided_by IS NOT NULL AND decided_at IS NOT NULL)),
    -- "paid" always records when
    CONSTRAINT customer_orders_paid_check CHECK (payment_status <> 'paid' OR paid_at IS NOT NULL)
);

CREATE INDEX customer_orders_status_idx   ON public.customer_orders (status, created_at);
CREATE INDEX customer_orders_customer_idx ON public.customer_orders (customer_id, created_at DESC);
CREATE INDEX customer_orders_delivery_idx ON public.customer_orders (delivery_user_id) WHERE delivery_user_id IS NOT NULL;

COMMENT ON TABLE public.customer_orders IS
    'B2C orders from the customer app. Owner: B2C module (Aakanksha). Nothing here is confirmed until a manager approves. Proposal B2C1.';

-- -----------------------------------------------------------------------------
-- 2. customer_order_items: the lines of an order. Name and price are copied at
--    checkout, so a later price change does not change what the customer agreed to.
-- -----------------------------------------------------------------------------
CREATE TABLE public.customer_order_items (
    order_item_id    serial        PRIMARY KEY,
    order_id         integer       NOT NULL REFERENCES public.customer_orders (order_id) ON DELETE RESTRICT,
    product_id       integer       NOT NULL REFERENCES public.item_master (product_id) ON DELETE RESTRICT,
    product_name     varchar(255)  NOT NULL,
    unit_of_measure  varchar(50),
    unit_price       numeric(12,2) NOT NULL,
    quantity         integer       NOT NULL,
    line_total       numeric(12,2) NOT NULL,
    created_at       timestamptz   NOT NULL DEFAULT now(),

    CONSTRAINT customer_order_items_qty_check   CHECK (quantity > 0),
    CONSTRAINT customer_order_items_price_check CHECK (unit_price >= 0 AND line_total >= 0),
    -- one line per product per order; more of the same product raises the quantity
    CONSTRAINT customer_order_items_product_unique UNIQUE (order_id, product_id)
);

CREATE INDEX customer_order_items_product_idx ON public.customer_order_items (product_id);

COMMENT ON TABLE public.customer_order_items IS
    'Lines of a B2C order. Owner: B2C module. Proposal B2C1.';

-- -----------------------------------------------------------------------------
-- 3. stock_reservations: stock held for an order line.
--    Available to sell = current_stock of the product's latest stock_ledger row
--                        minus the sum of its ACTIVE reservations.
--    The B2C module never writes stock_ledger. A hold becomes 'fulfilled' only when the
--    owner of StockPostingService posts the SALE row for it and records that row here.
--    fulfilled_ledger_id is UNIQUE, so one ledger row can settle only one hold, and a
--    settled hold no longer counts as held: the sale is never counted twice.
-- -----------------------------------------------------------------------------
CREATE TABLE public.stock_reservations (
    reservation_id       serial       PRIMARY KEY,
    order_id             integer      NOT NULL REFERENCES public.customer_orders (order_id) ON DELETE RESTRICT,
    order_item_id        integer      NOT NULL UNIQUE REFERENCES public.customer_order_items (order_item_id) ON DELETE RESTRICT,
    product_id           integer      NOT NULL REFERENCES public.item_master (product_id) ON DELETE RESTRICT,
    quantity             integer      NOT NULL,

    -- active    holding stock
    -- released  given back (rejected, cancelled, or the manager's decision after a failed delivery)
    -- fulfilled the SALE row has been posted to stock_ledger; no longer held
    status               text         NOT NULL DEFAULT 'active',
    released_at          timestamptz,
    release_reason       text,
    fulfilled_ledger_id  integer      UNIQUE REFERENCES public.stock_ledger (ledger_id) ON DELETE RESTRICT,
    fulfilled_at         timestamptz,

    created_at           timestamptz  NOT NULL DEFAULT now(),
    updated_at           timestamptz  NOT NULL DEFAULT now(),

    CONSTRAINT stock_reservations_qty_check    CHECK (quantity > 0),
    CONSTRAINT stock_reservations_status_check CHECK (status IN ('active','released','fulfilled')),
    CONSTRAINT stock_reservations_released_check
        CHECK ((status = 'released') = (released_at IS NOT NULL)),
    CONSTRAINT stock_reservations_fulfilled_check
        CHECK ((status = 'fulfilled') = (fulfilled_ledger_id IS NOT NULL AND fulfilled_at IS NOT NULL))
);

-- "how much is on hold for this product" reads only active rows
CREATE INDEX stock_reservations_active_idx ON public.stock_reservations (product_id) WHERE status = 'active';
CREATE INDEX stock_reservations_order_idx  ON public.stock_reservations (order_id);

COMMENT ON TABLE public.stock_reservations IS
    'Stock held for B2C order lines. Owner: B2C module. Never written to stock_ledger by B2C; fulfilled only by the StockPostingService owner. Proposal B2C1.';

-- -----------------------------------------------------------------------------
-- 4. customer_order_events: the history of each order (who did what, when).
--    Used for the steps shown to the manager, the delivery staff and the customer.
--    Insert-only. audit_log is not used because its entity_type CHECK cannot take a new type.
-- -----------------------------------------------------------------------------
CREATE TABLE public.customer_order_events (
    event_id           bigserial    PRIMARY KEY,
    order_id           integer      NOT NULL REFERENCES public.customer_orders (order_id) ON DELETE RESTRICT,
    event_type         text         NOT NULL,
    from_status        text,
    to_status          text,
    actor_type         text         NOT NULL,                 -- customer | user | system
    actor_customer_id  integer      REFERENCES public.customers (customer_id) ON DELETE RESTRICT,
    actor_user_id      integer      REFERENCES public.users (user_id) ON DELETE RESTRICT,
    note               text,
    created_at         timestamptz  NOT NULL DEFAULT now(),

    CONSTRAINT customer_order_events_type_check CHECK (event_type IN
        ('placed','approved','rejected','cancelled','ready_for_pickup','out_for_delivery',
         'delivered','not_delivered','payment_received','hold_released','note')),
    CONSTRAINT customer_order_events_actor_check CHECK (
           (actor_type = 'customer' AND actor_customer_id IS NOT NULL AND actor_user_id IS NULL)
        OR (actor_type = 'user'     AND actor_user_id     IS NOT NULL AND actor_customer_id IS NULL)
        OR (actor_type = 'system'   AND actor_user_id     IS NULL     AND actor_customer_id IS NULL))
);

CREATE INDEX customer_order_events_order_idx ON public.customer_order_events (order_id, created_at);

COMMENT ON TABLE public.customer_order_events IS
    'Insert-only history of B2C orders. Owner: B2C module. Proposal B2C1.';

-- -----------------------------------------------------------------------------
-- 5. Row Level Security on, with no policies: the Supabase anon and authenticated keys
--    can neither read nor change these tables (they hold customers' phone numbers and
--    addresses). Laravel connects as the tables' owner, which RLS does not block, and
--    the customer app only ever goes through Laravel. (Added when B2C1 was run on 30 Dec:
--    the Supabase SQL Editor's "Run and enable RLS" did the same.)
-- -----------------------------------------------------------------------------
ALTER TABLE public.customer_orders       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_order_items  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_reservations    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_order_events ENABLE ROW LEVEL SECURITY;

COMMIT;

-- Check (read-only): should list the four new tables, each with 0 rows.
SELECT 'customer_orders' AS table_name, count(*) AS row_count FROM public.customer_orders
UNION ALL SELECT 'customer_order_items',  count(*) FROM public.customer_order_items
UNION ALL SELECT 'stock_reservations',    count(*) FROM public.stock_reservations
UNION ALL SELECT 'customer_order_events', count(*) FROM public.customer_order_events;
