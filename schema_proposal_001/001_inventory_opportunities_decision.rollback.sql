-- ROLLBACK for 001_inventory_opportunities_decision.apply.sql
-- WARNING: dropping the columns deletes any decisions already recorded in them.
-- Export first if that matters:  select opportunity_id, decision_status, decided_by, decided_at, decision_note, decision_history from inventory_opportunities where decision_status <> 'pending';
begin;
alter table inventory_opportunities drop constraint if exists inventory_opportunities_decision_status_chk;
alter table inventory_opportunities
  drop column if exists decision_status,
  drop column if exists decided_by,
  drop column if exists decided_at,
  drop column if exists decision_note,
  drop column if exists decision_history;
commit;
