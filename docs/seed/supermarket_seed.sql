-- =============================================================================
-- AURA ERP: supermarket demo seed (Varca, Goa)
--
-- !! NOT RUN. For the DB owner to review and apply, if wanted.             !!
-- !! It writes to teammates' tables (item_master, suppliers,               !!
-- !! supplier_products, supplier_order_history); get their OK first.       !!
--
-- Uses ONLY existing live columns and enum values (docs/schema/live_schema.md):
--   supplier_source       = existing | discovered
--   product_match_score   = high | medium | low
-- No new columns. Safe to re-run: every insert skips rows that already exist
-- (item_master by sku; suppliers by name; supplier_products by
-- supplier+product; history by supplier+product+order_date).
-- Foreign keys are resolved by natural key (sku / supplier name), never by
-- hard-coded ids. delay_days and on_time are computed from the dates.
--
-- Distributors are FICTIONAL. Phones are NULL and emails use the reserved
-- .example domain, so nothing can reach a real business.
--
-- Prices in INR. Selling price ~ MRP; quoted (wholesale) price per unit.
-- History quantities are whole cases (e.g. 24 / 48 / 96 units, 20-bag lots).
--
-- Distributor profiles (for ranking + red/green flags):
--   Salcete FMCG Distributors (Margao)  reliable: always on time, no issues
--   Varca Wholesale Traders (Varca)     cheapest, but 4 of 8 deliveries damaged
--   Colva Agencies (Colva)              often late (2–5 days), good quality
--   Navelim Supply Co. (Navelim)        improving: late/damaged early, on time lately
--   Verna Trade Links (Verna)           thin history: 1 delivery, newly discovered
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. Products: item_master
--    (sku, barcode, product_name, category, brand, unit_of_measure,
--     selling_price, reorder_level, status)
-- -----------------------------------------------------------------------------
INSERT INTO item_master (sku, barcode, product_name, category, brand, unit_of_measure, selling_price, reorder_level, status)
VALUES
  ('GOA-COLGATE-ST-200G',  NULL, 'Colgate Strong Teeth Toothpaste 200g', 'Personal Care', 'Colgate',    'pcs',  118.00,  48, 'active'),
  ('GOA-AASHIRVAAD-ATTA-5KG', NULL, 'Aashirvaad Shudh Chakki Atta 5kg', 'Staples',       'Aashirvaad', 'bag',  285.00,  20, 'active'),
  ('GOA-AMUL-BUTTER-500G', NULL, 'Amul Butter 500g',                     'Dairy',         'Amul',       'pcs',  285.00,  24, 'active'),
  ('GOA-MAGGI-12PK',       NULL, 'Maggi 2-Minute Noodles 12-pack',       'Packaged Food', 'Maggi',      'pack', 168.00,  40, 'active'),
  ('GOA-TATA-SALT-1KG',    NULL, 'Tata Salt 1kg',                        'Staples',       'Tata',       'pcs',   28.00, 100, 'active'),
  ('GOA-FORTUNE-SUN-1L',   NULL, 'Fortune Sunflower Oil 1L',             'Edible Oil',    'Fortune',    'pcs',  165.00,  48, 'active'),
  ('GOA-SURF-EW-1KG',      NULL, 'Surf Excel Easy Wash 1kg',             'Home Care',     'Surf Excel', 'pcs',  140.00,  36, 'active'),
  ('GOA-PARLEG-800G',      NULL, 'Parle-G Biscuits 800g',                'Snacks',        'Parle',      'pcs',   90.00,  48, 'active')
ON CONFLICT (sku) DO NOTHING;

-- -----------------------------------------------------------------------------
-- 2. Distributors: suppliers
--    (name, phone, email, address, city, latitude, longitude, website,
--     source, rating, is_previous_supplier)
--    Varca reference point ~ (15.2320, 73.9437).
-- -----------------------------------------------------------------------------
INSERT INTO suppliers (name, phone, email, address, city, latitude, longitude, website, source, rating, is_previous_supplier)
SELECT v.name, NULL, v.email, v.address, v.city, v.lat, v.lng, NULL, v.source::supplier_source, v.rating, v.prev
FROM (VALUES
  ('Salcete FMCG Distributors', 'orders@salcete-fmcg.example',     'Station Road, Margao, Goa',         'Margao',  15.2832, 73.9862, 'existing',   4.6, true),
  ('Varca Wholesale Traders',   'sales@varca-wholesale.example',   'Varca Village Road, Varca, Goa',    'Varca',   15.2295, 73.9420, 'existing',   3.4, true),
  ('Colva Agencies',            'orders@colva-agencies.example',   'Colva Beach Road, Colva, Goa',      'Colva',   15.2799, 73.9227, 'existing',   3.6, true),
  ('Navelim Supply Co.',        'supply@navelim-supply.example',   'Navelim Main Road, Navelim, Goa',   'Navelim', 15.2626, 73.9723, 'existing',   3.9, true),
  ('Verna Trade Links',         'hello@verna-tradelinks.example',  'Verna Industrial Estate, Verna, Goa','Verna',  15.3637, 73.9436, 'discovered', NULL, false)
) AS v(name, email, address, city, lat, lng, source, rating, prev)
WHERE NOT EXISTS (SELECT 1 FROM suppliers s WHERE s.name = v.name);

-- -----------------------------------------------------------------------------
-- 3. Who sells what, at what wholesale price: supplier_products
--    (supplier_id, product_id, product_name_raw, quoted_price,
--     product_match_score, source, fetched_at)
--    Varca cheapest; Verna slightly dearest; Colva has no butter/detergent;
--    Navelim has no oil.
-- -----------------------------------------------------------------------------
INSERT INTO supplier_products (supplier_id, product_id, product_name_raw, quoted_price, product_match_score, source, fetched_at)
SELECT s.supplier_id, p.product_id, v.raw_name, v.price, 'high'::product_match_score, 'seed', now()
FROM (VALUES
  -- Salcete FMCG Distributors
  ('Salcete FMCG Distributors', 'GOA-COLGATE-ST-200G',      'Colgate Strong Teeth 200g (case of 48)',  101.00),
  ('Salcete FMCG Distributors', 'GOA-AASHIRVAAD-ATTA-5KG',  'Aashirvaad Atta 5kg (lot of 20 bags)',    248.00),
  ('Salcete FMCG Distributors', 'GOA-AMUL-BUTTER-500G',     'Amul Butter 500g (case of 24)',           252.00),
  ('Salcete FMCG Distributors', 'GOA-MAGGI-12PK',           'Maggi Noodles 12-pack (case of 48)',      146.00),
  ('Salcete FMCG Distributors', 'GOA-TATA-SALT-1KG',        'Tata Salt 1kg (case of 96)',               23.50),
  ('Salcete FMCG Distributors', 'GOA-FORTUNE-SUN-1L',       'Fortune Sunflower 1L (case of 48)',       142.00),
  ('Salcete FMCG Distributors', 'GOA-SURF-EW-1KG',          'Surf Excel Easy Wash 1kg (case of 36)',   121.00),
  ('Salcete FMCG Distributors', 'GOA-PARLEG-800G',          'Parle-G 800g (case of 48)',                78.00),
  -- Varca Wholesale Traders (cheapest)
  ('Varca Wholesale Traders',   'GOA-COLGATE-ST-200G',      'Colgate Strong 200g x48',                  95.00),
  ('Varca Wholesale Traders',   'GOA-AASHIRVAAD-ATTA-5KG',  'Ashirvad atta 5 kg x20',                  236.00),
  ('Varca Wholesale Traders',   'GOA-AMUL-BUTTER-500G',     'Amul butter 500g x24',                    245.00),
  ('Varca Wholesale Traders',   'GOA-MAGGI-12PK',           'Maggi 12pk x48',                          139.00),
  ('Varca Wholesale Traders',   'GOA-TATA-SALT-1KG',        'Tata salt 1kg x96',                        22.00),
  ('Varca Wholesale Traders',   'GOA-FORTUNE-SUN-1L',       'Fortune sunflower 1L x48',                135.00),
  ('Varca Wholesale Traders',   'GOA-SURF-EW-1KG',          'Surf excel 1kg x36',                      114.00),
  ('Varca Wholesale Traders',   'GOA-PARLEG-800G',          'Parle G 800g x48',                         74.00),
  -- Colva Agencies (no butter, no detergent)
  ('Colva Agencies',            'GOA-COLGATE-ST-200G',      'Colgate Strong Teeth 200g (48)',           99.00),
  ('Colva Agencies',            'GOA-AASHIRVAAD-ATTA-5KG',  'Aashirvaad Shudh Chakki Atta 5kg (20)',   244.00),
  ('Colva Agencies',            'GOA-MAGGI-12PK',           'Maggi 2-Minute 12-pack (48)',             143.00),
  ('Colva Agencies',            'GOA-TATA-SALT-1KG',        'Tata Salt 1kg (96)',                       23.00),
  ('Colva Agencies',            'GOA-FORTUNE-SUN-1L',       'Fortune Sunflower Oil 1L (48)',           140.00),
  ('Colva Agencies',            'GOA-PARLEG-800G',          'Parle-G 800g (48)',                        76.00),
  -- Navelim Supply Co. (no oil)
  ('Navelim Supply Co.',        'GOA-COLGATE-ST-200G',      'Colgate Strong Teeth 200g',               100.00),
  ('Navelim Supply Co.',        'GOA-AASHIRVAAD-ATTA-5KG',  'Aashirvaad Atta 5kg',                     246.00),
  ('Navelim Supply Co.',        'GOA-AMUL-BUTTER-500G',     'Amul Butter 500g',                        250.00),
  ('Navelim Supply Co.',        'GOA-MAGGI-12PK',           'Maggi Noodles 12-pack',                   145.00),
  ('Navelim Supply Co.',        'GOA-TATA-SALT-1KG',        'Tata Salt 1kg',                            23.50),
  ('Navelim Supply Co.',        'GOA-SURF-EW-1KG',          'Surf Excel Easy Wash 1kg',                119.00),
  ('Navelim Supply Co.',        'GOA-PARLEG-800G',          'Parle-G 800g',                             77.00),
  -- Verna Trade Links (slightly dearest, newly discovered)
  ('Verna Trade Links',         'GOA-COLGATE-ST-200G',      'Colgate Strong Teeth Toothpaste 200g',    103.00),
  ('Verna Trade Links',         'GOA-AASHIRVAAD-ATTA-5KG',  'Aashirvaad Shudh Chakki Atta 5kg',        250.00),
  ('Verna Trade Links',         'GOA-AMUL-BUTTER-500G',     'Amul Butter 500g',                        255.00),
  ('Verna Trade Links',         'GOA-MAGGI-12PK',           'Maggi 2-Minute Noodles 12-pack',          147.00),
  ('Verna Trade Links',         'GOA-TATA-SALT-1KG',        'Tata Salt 1kg',                            24.00),
  ('Verna Trade Links',         'GOA-FORTUNE-SUN-1L',       'Fortune Sunflower Oil 1L',                144.00),
  ('Verna Trade Links',         'GOA-SURF-EW-1KG',          'Surf Excel Easy Wash 1kg',                123.00),
  ('Verna Trade Links',         'GOA-PARLEG-800G',          'Parle-G Biscuits 800g',                    79.00)
) AS v(supplier_name, sku, raw_name, price)
JOIN suppliers s   ON s.name = v.supplier_name
JOIN item_master p ON p.sku  = v.sku
WHERE NOT EXISTS (
  SELECT 1 FROM supplier_products sp WHERE sp.supplier_id = s.supplier_id AND sp.product_id = p.product_id
);

-- -----------------------------------------------------------------------------
-- 4. Delivery history: supplier_order_history
--    (supplier_id, po_id, product_id, order_date, promised_delivery_date,
--     actual_delivery_date, delay_days, on_time, quantity, unit_price,
--     quality_issue)
--    po_id stays NULL (integer column; can't reference uuid purchase orders).
--    delay_days = actual - promised; on_time = delay_days <= 0.
-- -----------------------------------------------------------------------------
INSERT INTO supplier_order_history
  (supplier_id, po_id, product_id, order_date, promised_delivery_date, actual_delivery_date, delay_days, on_time, quantity, unit_price, quality_issue)
SELECT s.supplier_id, NULL, p.product_id, v.ordered, v.promised, v.actual,
       (v.actual - v.promised), (v.actual - v.promised) <= 0, v.qty, v.price, v.quality_issue
FROM (VALUES
  -- Salcete: reliable (8 deliveries, all on time or early, no issues)
  ('Salcete FMCG Distributors', 'GOA-COLGATE-ST-200G',     DATE '2026-08-04', DATE '2026-08-06', DATE '2026-08-06', 48, 100.00, false),
  ('Salcete FMCG Distributors', 'GOA-AASHIRVAAD-ATTA-5KG', DATE '2026-08-18', DATE '2026-08-20', DATE '2026-08-20', 20, 247.00, false),
  ('Salcete FMCG Distributors', 'GOA-AMUL-BUTTER-500G',    DATE '2026-09-01', DATE '2026-09-03', DATE '2026-09-02', 24, 251.00, false),
  ('Salcete FMCG Distributors', 'GOA-MAGGI-12PK',          DATE '2026-09-15', DATE '2026-09-17', DATE '2026-09-17', 48, 145.00, false),
  ('Salcete FMCG Distributors', 'GOA-TATA-SALT-1KG',       DATE '2026-10-01', DATE '2026-10-03', DATE '2026-10-03', 96,  23.50, false),
  ('Salcete FMCG Distributors', 'GOA-FORTUNE-SUN-1L',      DATE '2026-10-14', DATE '2026-10-16', DATE '2026-10-16', 48, 141.00, false),
  ('Salcete FMCG Distributors', 'GOA-SURF-EW-1KG',         DATE '2026-10-28', DATE '2026-10-30', DATE '2026-10-30', 36, 120.00, false),
  ('Salcete FMCG Distributors', 'GOA-PARLEG-800G',         DATE '2026-11-12', DATE '2026-11-14', DATE '2026-11-14', 48,  78.00, false),
  -- Varca: cheapest, mostly on time, but damaged goods in 4 of 8
  ('Varca Wholesale Traders',   'GOA-COLGATE-ST-200G',     DATE '2026-08-05', DATE '2026-08-06', DATE '2026-08-06', 48,  94.00, false),
  ('Varca Wholesale Traders',   'GOA-AASHIRVAAD-ATTA-5KG', DATE '2026-08-19', DATE '2026-08-20', DATE '2026-08-20', 20, 235.00, true),
  ('Varca Wholesale Traders',   'GOA-AMUL-BUTTER-500G',    DATE '2026-09-02', DATE '2026-09-03', DATE '2026-09-03', 24, 244.00, true),
  ('Varca Wholesale Traders',   'GOA-MAGGI-12PK',          DATE '2026-09-16', DATE '2026-09-17', DATE '2026-09-18', 48, 138.00, false),
  ('Varca Wholesale Traders',   'GOA-TATA-SALT-1KG',       DATE '2026-10-02', DATE '2026-10-03', DATE '2026-10-03', 96,  22.00, false),
  ('Varca Wholesale Traders',   'GOA-FORTUNE-SUN-1L',      DATE '2026-10-15', DATE '2026-10-16', DATE '2026-10-16', 48, 134.00, true),
  ('Varca Wholesale Traders',   'GOA-SURF-EW-1KG',         DATE '2026-10-29', DATE '2026-10-30', DATE '2026-10-30', 36, 113.00, false),
  ('Varca Wholesale Traders',   'GOA-PARLEG-800G',         DATE '2026-11-13', DATE '2026-11-14', DATE '2026-11-14', 48,  73.00, true),
  -- Colva: good quality, but late 6 of 8 (2–5 days)
  ('Colva Agencies',            'GOA-COLGATE-ST-200G',     DATE '2026-08-06', DATE '2026-08-08', DATE '2026-08-11', 48,  99.00, false),
  ('Colva Agencies',            'GOA-AASHIRVAAD-ATTA-5KG', DATE '2026-08-20', DATE '2026-08-22', DATE '2026-08-26', 20, 243.00, false),
  ('Colva Agencies',            'GOA-MAGGI-12PK',          DATE '2026-09-03', DATE '2026-09-05', DATE '2026-09-05', 48, 142.00, false),
  ('Colva Agencies',            'GOA-TATA-SALT-1KG',       DATE '2026-09-17', DATE '2026-09-19', DATE '2026-09-21', 96,  23.00, false),
  ('Colva Agencies',            'GOA-FORTUNE-SUN-1L',      DATE '2026-10-03', DATE '2026-10-05', DATE '2026-10-10', 48, 139.00, false),
  ('Colva Agencies',            'GOA-PARLEG-800G',         DATE '2026-10-16', DATE '2026-10-18', DATE '2026-10-21', 48,  76.00, false),
  ('Colva Agencies',            'GOA-COLGATE-ST-200G',     DATE '2026-10-30', DATE '2026-11-01', DATE '2026-11-01', 48,  99.00, false),
  ('Colva Agencies',            'GOA-MAGGI-12PK',          DATE '2026-11-14', DATE '2026-11-16', DATE '2026-11-20', 48, 143.00, false),
  -- Navelim: improving: late/damaged in Aug–Sep, on time since October
  ('Navelim Supply Co.',        'GOA-COLGATE-ST-200G',     DATE '2026-08-07', DATE '2026-08-09', DATE '2026-08-13', 48, 101.00, true),
  ('Navelim Supply Co.',        'GOA-AASHIRVAAD-ATTA-5KG', DATE '2026-08-21', DATE '2026-08-23', DATE '2026-08-26', 20, 247.00, false),
  ('Navelim Supply Co.',        'GOA-AMUL-BUTTER-500G',    DATE '2026-09-04', DATE '2026-09-06', DATE '2026-09-08', 24, 251.00, true),
  ('Navelim Supply Co.',        'GOA-MAGGI-12PK',          DATE '2026-09-18', DATE '2026-09-20', DATE '2026-09-21', 48, 145.00, false),
  ('Navelim Supply Co.',        'GOA-TATA-SALT-1KG',       DATE '2026-10-04', DATE '2026-10-06', DATE '2026-10-06', 96,  23.50, false),
  ('Navelim Supply Co.',        'GOA-SURF-EW-1KG',         DATE '2026-10-17', DATE '2026-10-19', DATE '2026-10-19', 36, 119.00, false),
  ('Navelim Supply Co.',        'GOA-PARLEG-800G',         DATE '2026-10-31', DATE '2026-11-02', DATE '2026-11-01', 48,  77.00, false),
  ('Navelim Supply Co.',        'GOA-COLGATE-ST-200G',     DATE '2026-11-15', DATE '2026-11-17', DATE '2026-11-17', 48, 100.00, false),
  -- Verna: thin history (one delivery, on time)
  ('Verna Trade Links',         'GOA-MAGGI-12PK',          DATE '2026-11-05', DATE '2026-11-08', DATE '2026-11-08', 48, 147.00, false)
) AS v(supplier_name, sku, ordered, promised, actual, qty, price, quality_issue)
JOIN suppliers s   ON s.name = v.supplier_name
JOIN item_master p ON p.sku  = v.sku
WHERE NOT EXISTS (
  SELECT 1 FROM supplier_order_history h
  WHERE h.supplier_id = s.supplier_id AND h.product_id = p.product_id AND h.order_date = v.ordered
);

COMMIT;

-- Quick check after applying (read-only):
-- SELECT s.name, count(h.*) AS deliveries,
--        round(avg(CASE WHEN h.on_time THEN 1 ELSE 0 END) * 100) AS on_time_pct,
--        round(avg(CASE WHEN h.quality_issue THEN 1 ELSE 0 END) * 100) AS issue_pct,
--        round(avg(h.delay_days), 1) AS avg_delay
-- FROM suppliers s LEFT JOIN supplier_order_history h USING (supplier_id)
-- WHERE s.name IN ('Salcete FMCG Distributors','Varca Wholesale Traders','Colva Agencies','Navelim Supply Co.','Verna Trade Links')
-- GROUP BY s.name ORDER BY s.name;
