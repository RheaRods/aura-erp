-- ============================================================================
-- AURA Trend Analyzer :: data verification
-- READ ONLY. This is ONE single SELECT. Nothing is created, changed or deleted.
--
-- Supabase's SQL editor shows only the LAST result when a script has several
-- statements, so every check is folded into one result table here.
-- Run it, then copy or screenshot the whole table.
--
--   check_group = which question is being answered
--   item        = what the row is about
--   value       = the answer
-- ============================================================================

with batch_stock as (
    -- the same stock rule the Trend Analyzer uses
    select product_id, sum(quantity_available) as batch_qty
    from inventory_batches
    where status = 'active'
      and quantity_available > 0
      and (expiry_date is null or expiry_date >= current_date)
    group by product_id
),
ledger_latest as (
    -- newest running balance the ledger recorded, per product
    select distinct on (product_id) product_id, current_stock
    from stock_ledger
    order by product_id, transaction_date desc nulls last, ledger_id desc
),
compare as (
    select im.product_id, im.sku, im.product_name,
           coalesce(b.batch_qty, 0) as batches_say,
           l.current_stock          as ledger_says,
           coalesce(b.batch_qty, 0) - coalesce(l.current_stock, 0) as diff
    from item_master im
    left join batch_stock   b on b.product_id = im.product_id
    left join ledger_latest l on l.product_id = im.product_id
),
results as (

-- 1. STOCK ACCURACY: do inventory_batches and stock_ledger agree?
    select '1. stock vs ledger' as check_group, 'a. products in item_master' as item, count(*)::text as value from compare
    union all select '1. stock vs ledger', 'b. agree', count(*)::text from compare where batches_say = coalesce(ledger_says, 0)
    union all select '1. stock vs ledger', 'c. DISAGREE', count(*)::text from compare where batches_say <> coalesce(ledger_says, 0)
    union all select '1. stock vs ledger', 'd. no ledger rows at all', count(*)::text from compare where ledger_says is null
    union all select * from (
        select '1. stock vs ledger', 'e. gap: ' || sku || ' ' || product_name,
               'batches ' || batches_say || ' vs ledger ' || coalesce(ledger_says::text,'none') || ' (diff ' || diff || ')'
        from compare where batches_say <> coalesce(ledger_says, 0)
        order by abs(diff) desc limit 10
    ) gaps

-- 2. LEDGER CONTENT: what kinds of movement are recorded?
    union all select '2. ledger content', 'a. total rows', count(*)::text from stock_ledger
    union all select * from (
        select '2. ledger content', 'b. type: ' || transaction_type,
               count(*) || ' rows, ' || coalesce(min(transaction_date)::date::text,'?') || ' to ' || coalesce(max(transaction_date)::date::text,'?')
        from stock_ledger group by transaction_type order by count(*) desc limit 10
    ) t

-- 3. BATCH STATUS: is anything hiding in a non-active status?
    union all select * from (
        select '3. batch status', 'status: ' || coalesce(status,'(null)'),
               count(*) || ' batches, ' || coalesce(sum(quantity_available),0) || ' units'
        from inventory_batches group by status order by count(*) desc limit 10
    ) b

-- 4. SALES VALIDITY: sales_order has NO status column, so these are the only
--    possible markers of a bad row.
    union all select '4. sales validity', 'a. total sale lines', count(*)::text from sales_order
    union all select '4. sales validity', 'b. qty_sold <= 0  (should be 0)', count(*) filter (where qty_sold <= 0)::text from sales_order
    union all select '4. sales validity', 'c. tot_amt null or <= 0  (should be 0)', count(*) filter (where tot_amt is null or tot_amt <= 0)::text from sales_order
    union all select '4. sales validity', 'd. sale_date missing  (should be 0)', count(*) filter (where sale_date is null)::text from sales_order
    union all select '4. sales validity', 'e. date range', coalesce(min(sale_date)::date::text,'?') || ' to ' || coalesce(max(sale_date)::date::text,'?') from sales_order
    union all select '4. sales validity', 'f. same product twice in one order  (should be 0)',
        (select count(*)::text from (select order_id, product_id from sales_order group by order_id, product_id having count(*) > 1) d)

-- 5. STORES: sales have a store, stock does not.
    union all select * from (
        select '5. stores', 'store: ' || coalesce(store_location,'(null)'),
               count(*) || ' lines, ' || coalesce(sum(qty_sold),0) || ' units'
        from sales_order group by store_location order by count(*) desc limit 10
    ) s

-- 6. OPEN PURCHASE ORDERS: can "already on order" be worked out today?
    union all select '6. purchase orders', 'a. purchase_order_items rows', count(*)::text from purchase_order_items
    union all select '6. purchase orders', 'b. purchase_orders rows', count(*)::text from purchase_orders
    union all select '6. purchase orders', 'c. po_lines rows', count(*)::text from po_lines
    union all select '6. purchase orders', 'd. goods_receipts rows', count(*)::text from goods_receipts
    union all select '6. purchase orders', 'e. po items pointing at a real product', count(*)::text
        from purchase_order_items poi join item_master im on im.product_id = poi.product_id

-- 7. SUPPLIERS: needed for real lead times
    union all select '7. suppliers', 'a. total', count(*)::text from suppliers
    union all select '7. suppliers', 'b. previously used', count(*) filter (where is_previous_supplier)::text from suppliers
)
select check_group, item, value from results order by check_group, item;
