-- AURA ERP · Procurement P6 — ROLLBACK. Moves everything in P6_apply.sql back to public.
-- NOT RUN by procurement.
BEGIN;

ALTER TABLE legacy.vendor_evaluations SET SCHEMA public;
ALTER TABLE legacy.vendors            SET SCHEMA public;
ALTER TABLE legacy.inventory          SET SCHEMA public;
ALTER FUNCTION legacy.evaluate_vendors_for_request(uuid)                                          SET SCHEMA public;
ALTER FUNCTION legacy.approve_procurement_request(uuid, text, text)                               SET SCHEMA public;
ALTER FUNCTION legacy.approve_po(uuid)                                                            SET SCHEMA public;
ALTER FUNCTION legacy.reject_po(uuid, text)                                                       SET SCHEMA public;
ALTER FUNCTION legacy.record_goods_receipt(uuid, uuid, numeric, numeric, text, text, text, text)  SET SCHEMA public;
ALTER FUNCTION legacy.upsert_inventory_on_receipt(uuid, text, text, text, numeric)                SET SCHEMA public;

DROP SCHEMA legacy; -- only works if it is empty

COMMIT;
