-- PROPOSAL (not applied). Trend Analyzer: let a person approve, reject or ignore a NEW-PRODUCT idea.
-- Table: inventory_opportunities. Adds columns only. No existing column, row or constraint is changed.
-- Safe to run twice (IF NOT EXISTS). Adding a column with a constant default does not rewrite the table.
begin;

alter table inventory_opportunities
  add column if not exists decision_status  varchar(30) not null default 'pending',
  add column if not exists decided_by       varchar(100),
  add column if not exists decided_at       timestamp without time zone,
  add column if not exists decision_note    text,
  add column if not exists decision_history jsonb not null default '[]'::jsonb;

-- Allowed values. Named so the rollback can drop it. NOT VALID is not needed: every row gets 'pending'.
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'inventory_opportunities_decision_status_chk') then
    alter table inventory_opportunities
      add constraint inventory_opportunities_decision_status_chk
      check (decision_status in ('pending','approved','rejected','ignored'));
  end if;
end $$;

commit;

-- Checks (expect the 5 new columns, then every existing row 'pending'):
select column_name, data_type, column_default from information_schema.columns
where table_name = 'inventory_opportunities'
  and (column_name like 'decision%' or column_name in ('decided_by','decided_at'))
order by column_name;
select decision_status, count(*) from inventory_opportunities group by 1;
