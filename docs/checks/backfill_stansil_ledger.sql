-- Adds the ONE missing stock_ledger row for a product that has stock in
-- inventory_batches but no ledger history, caused by the Inventory page
-- saving a batch without a ledger row.
--
-- Safe to run twice: the NOT EXISTS clause means a product that already has
-- any ledger row is skipped, so nothing is ever duplicated.
-- Change the SKU if you added more test products the same way.
insert into stock_ledger (product_id, transaction_type, qty, current_stock, batch_number, transaction_date, remarks)
select b.product_id,
       'OPENING_STOCK',
       b.quantity_available,
       b.quantity_available,          -- new product: opening stock IS the running balance
       b.batch_number,
       (now() at time zone 'utc'),
       'Backfill: opening stock entered on the Inventory page'
from inventory_batches b
join item_master im on im.product_id = b.product_id
where im.sku = 'SKU-Stensil-15679'
  and b.status = 'active'
  and b.quantity_available > 0
  and not exists (select 1 from stock_ledger l where l.product_id = b.product_id);
