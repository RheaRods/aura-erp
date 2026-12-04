-- READ ONLY. Only SELECT statements: nothing is created, changed or deleted.
-- Paste into the Supabase SQL editor and run. Copy the results back.
-- Purpose: verify the three points raised in the Trend Analyzer review.

-- ============================================================
-- CHECK 1: Does inventory_batches agree with stock_ledger?
-- Compares the sum of usable batch quantities with the newest
-- running balance recorded in the ledger, per product.
-- Expect: difference = 0 for every product.
-- ============================================================
with batch_stock as (
  select product_id, sum(quantity_available) as batch_qty
  from inventory_batches
  where status = 'active'
    and quantity_available > 0
    and (expiry_date is null or expiry_date >= current_date)
  group by product_id
),
ledger_latest as (
  select distinct on (product_id) product_id, current_stock, transaction_date
  from stock_ledger
  order by product_id, transaction_date desc, ledger_id desc
)
select
  im.product_id,
  im.sku,
  im.product_name,
  coalesce(b.batch_qty, 0)      as batches_say,
  l.current_stock               as ledger_says,
  coalesce(b.batch_qty, 0) - coalesce(l.current_stock, 0) as difference
from item_master im
left join batch_stock   b on b.product_id = im.product_id
left join ledger_latest l on l.product_id = im.product_id
where coalesce(b.batch_qty, 0) <> coalesce(l.current_stock, 0)
order by abs(coalesce(b.batch_qty, 0) - coalesce(l.current_stock, 0)) desc
limit 30;

-- CHECK 1b: how many products disagree, out of how many?
with batch_stock as (
  select product_id, sum(quantity_available) as batch_qty
  from inventory_batches
  where status = 'active' and quantity_available > 0
    and (expiry_date is null or expiry_date >= current_date)
  group by product_id
),
ledger_latest as (
  select distinct on (product_id) product_id, current_stock
  from stock_ledger order by product_id, transaction_date desc, ledger_id desc
)
select
  count(*)                                                        as products_total,
  count(*) filter (where l.product_id is null)                    as no_ledger_rows,
  count(*) filter (where coalesce(b.batch_qty,0) = coalesce(l.current_stock,0)) as agree,
  count(*) filter (where coalesce(b.batch_qty,0) <> coalesce(l.current_stock,0)) as disagree
from item_master im
left join batch_stock b on b.product_id = im.product_id
left join ledger_latest l on l.product_id = im.product_id;

-- CHECK 1c: what transaction types does the ledger use?
select transaction_type, count(*) as rows, min(transaction_date)::date as first, max(transaction_date)::date as last
from stock_ledger group by transaction_type order by rows desc;

-- CHECK 1d: do batch statuses hold anything unexpected?
select status, count(*) as batches, sum(quantity_available) as units
from inventory_batches group by status order by batches desc;

-- ============================================================
-- CHECK 2: Are there cancelled or invalid sales rows?
-- sales_order has NO status column, so the only possible markers
-- are non-positive quantities/amounts or duplicate lines.
-- Expect: all three counts = 0.
-- ============================================================
select
  count(*)                                           as sales_rows_total,
  count(*) filter (where qty_sold <= 0)              as non_positive_qty,
  count(*) filter (where tot_amt is null or tot_amt <= 0) as non_positive_amount,
  count(*) filter (where sale_date is null)          as missing_date,
  min(sale_date)::date                               as first_sale,
  max(sale_date)::date                               as last_sale
from sales_order;

-- CHECK 2b: duplicate product lines inside one order (possible double-entry)
select order_id, product_id, count(*) as lines
from sales_order group by order_id, product_id having count(*) > 1
order by lines desc limit 20;

-- CHECK 2c: which stores exist? (stock has no store column, so sales are summed across all)
select store_location, count(*) as sale_lines, sum(qty_sold) as units
from sales_order group by store_location order by sale_lines desc;

-- ============================================================
-- CHECK 3: Can "already on order" be worked out today?
-- purchase_order_items.po_id is an integer, purchase_orders.id is a uuid,
-- and po_lines stores a text description instead of a product_id.
-- Expect: this shows whether any usable PO data exists at all.
-- ============================================================
select 'purchase_order_items' as source, count(*) as rows from purchase_order_items
union all select 'purchase_orders', count(*) from purchase_orders
union all select 'po_lines',        count(*) from po_lines
union all select 'goods_receipts',  count(*) from goods_receipts;

-- CHECK 3b: do any PO items point at real products?
select poi.product_id, im.product_name, sum(poi.quantity) as qty_on_order, count(*) as po_item_rows
from purchase_order_items poi
left join item_master im on im.product_id = poi.product_id
group by poi.product_id, im.product_name
order by qty_on_order desc limit 20;

-- ============================================================
-- CHECK 4: Supplier lead times (used by the 21-day cover assumption)
-- ============================================================
select count(*) as suppliers_total,
       count(*) filter (where is_previous_supplier) as previous_suppliers
from suppliers;
