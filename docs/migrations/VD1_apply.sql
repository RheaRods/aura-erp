-- VD1 (Vendor discovery): review table for web-found vendors.
-- NOTHING here has been run. The DB owner applies it in the Supabase SQL Editor.
-- Adds ONE new table. No existing table or column is changed.
-- Web vendors wait here until a manager approves them; only then are they copied
-- into suppliers / supplier_products (by Laravel, in one transaction).

begin;

do $$
begin
  if to_regclass('public.vendor_discovery_candidates') is not null then
    raise exception 'VD1 already applied: vendor_discovery_candidates exists';
  end if;
  if to_regclass('public.procurement_requests') is null
     or to_regclass('public.suppliers') is null
     or to_regclass('public.user_profiles') is null then
    raise exception 'Missing prerequisite table (procurement_requests / suppliers / user_profiles)';
  end if;
end $$;

create table vendor_discovery_candidates (
  id                  uuid primary key default gen_random_uuid(),
  request_id          uuid not null references procurement_requests(id) on delete cascade,
  search_round        integer not null default 1 check (search_round >= 1),

  -- what the web search found
  name                text not null,
  domain              text,                 -- normalised website host; used for duplicate + exclusion checks
  website             text,
  phone               text,
  email               text,
  address             text,
  city                text,
  product_name_raw    text,
  quoted_price        numeric(12,2),
  product_match_score product_match_score,
  evidence            jsonb not null default '{}'::jsonb,  -- listed price, delivery info, rating, certifications, each with its source URL
  is_sample           boolean not null default false,      -- true = built-in sample data, never a real vendor

  -- human-in-the-loop review
  status              text not null default 'pending_review'
                      check (status in ('pending_review','approved','rejected')),
  reviewed_by         uuid references user_profiles(id),
  reviewed_at         timestamptz,
  review_comment      text,
  supplier_id         integer references suppliers(supplier_id) on delete restrict, -- set when approved

  created_at          timestamptz not null default now(),

  -- a sample row can never become a real supplier
  constraint vdc_no_sample_approval check (not (is_sample and status = 'approved')),
  -- an approved row must point at the supplier it created
  constraint vdc_approved_has_supplier check (status <> 'approved' or supplier_id is not null)
);

-- the same website is never queued twice for one request
create unique index vdc_request_domain_uq on vendor_discovery_candidates (request_id, domain) where domain is not null;
create index vdc_request_status_idx on vendor_discovery_candidates (request_id, status);

commit;
