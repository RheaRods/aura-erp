-- VD1 rollback. Drops the review table AND every row in it.
-- Suppliers that were already approved stay in suppliers / supplier_products.
begin;

do $$
begin
  if to_regclass('public.vendor_discovery_candidates') is null then
    raise exception 'Nothing to roll back: vendor_discovery_candidates does not exist';
  end if;
  if exists (select 1 from vendor_discovery_candidates where status = 'approved') then
    raise exception 'Refusing: approved rows exist (they record which supplier came from which search). Export them first, then drop manually.';
  end if;
end $$;

drop table vendor_discovery_candidates;

commit;
