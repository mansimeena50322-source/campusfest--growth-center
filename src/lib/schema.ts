/**
 * Database schema. Four layers:
 *   raw_*  : the original Challenge B workbook, loaded VERBATIM (duplicates kept), protected by triggers.
 *   v_*    : cleaned views (dedup of import retries, union with app edits).
 *   app_*  : everything users change in the app (new deals, stage moves, tasks, initiatives, budget moves).
 *   sim_*  : clearly labelled SIMULATED overlays (budget lines; payment schedule is a view).
 * Point-in-time logic lives in SQL functions that take an as-of DATE and treat it as end-of-day IST:
 *   visible  <=>  timestamp < (as_of_date + 1 day).   All timestamps are stored as IST wall-clock `timestamp`.
 */
export const SCHEMA_VERSION = "2026-11-28.2";

export const SCHEMA_SQL = /* sql */ `
create table if not exists meta (key text primary key, value text);

-- ───────────────────────── RAW (verbatim source, never modified) ─────────────────────────
create table if not exists raw_event (row_no int primary key, event_name text, history_start timestamp, history_end timestamp,
  event_starts_at timestamp, event_ends_at timestamp, timezone text, currency text, fictional boolean);
create table if not exists raw_targets (row_no int primary key, effective_at timestamp, qualified_brands_goal numeric,
  confirmed_partnerships_goal numeric, target_version text);
create table if not exists raw_brands (row_no int primary key, brand_name text, industry text, owner_name text,
  created_at timestamp, brand_id text, owner_id text);
create table if not exists raw_contacts (row_no int primary key, contact_name text, job_title text, brand_name text,
  created_at timestamp, contact_id text, brand_id text);
create table if not exists raw_campaigns (row_no int primary key, campaign_name text, channel text, objective text, audience text,
  owner_name text, planned_start_at timestamp, planned_end_at timestamp, created_at timestamp, sponsor_campaign_id text, owner_id text);
create table if not exists raw_interactions (row_no int primary key, brand_name text, contact_name text, campaign_name text, channel text,
  event_type text, outcome text, summary text, occurred_at timestamp, interaction_id text, attempt_id text, origin_interaction_id text,
  brand_id text, contact_id text, sponsor_campaign_id text, owner_id text);
create table if not exists raw_qualification (row_no int primary key, brand_name text, qualification_status text, reason text,
  source_campaign_name text, effective_at timestamp, history_id text, brand_id text, sponsor_campaign_id text);
create table if not exists raw_opportunities (row_no int primary key, opportunity_name text, brand_name text, primary_contact_name text,
  originating_campaign_name text, support_type text, created_at timestamp, opportunity_id text, brand_id text,
  primary_contact_id text, sponsor_campaign_id text);
create table if not exists raw_opp_history (row_no int primary key, opportunity_name text, brand_name text, stage text,
  proposed_value_inr numeric, confirmed_value_inr numeric, owner_name text, effective_at timestamp, history_id text,
  opportunity_id text, brand_id text, owner_id text);
create table if not exists raw_activations (row_no int primary key, brand_name text, opportunity_name text, attendee_campaign_name text,
  activation_note text, linked_at timestamp, activation_id text, brand_id text, opportunity_id text, attendee_campaign_id text);

create or replace function raw_is_read_only() returns trigger language plpgsql as $$
begin
  if current_setting('app.seeding', true) = 'on' then return coalesce(new, old); end if;
  raise exception 'raw_* tables hold the original dataset and are read-only (attempted % on %)', tg_op, tg_table_name;
end $$;

do $$
declare t text;
begin
  foreach t in array array['raw_event','raw_targets','raw_brands','raw_contacts','raw_campaigns','raw_interactions',
                           'raw_qualification','raw_opportunities','raw_opp_history','raw_activations'] loop
    execute format('drop trigger if exists %I_ro on %I', t, t);
    execute format('create trigger %I_ro before update or delete on %I for each row execute function raw_is_read_only()', t, t);
    execute format('drop trigger if exists %I_ro_trunc on %I', t, t);
    execute format('create trigger %I_ro_trunc before truncate on %I for each statement execute function raw_is_read_only()', t, t);
  end loop;
end $$;

-- ───────────────────────── APP (user edits; cleared by "Reset to original dataset") ─────────────────────────
create table if not exists app_brands (brand_id text primary key, brand_name text not null, industry text, owner_name text,
  created_at timestamp not null, inserted_at timestamptz default now());
create table if not exists app_opportunities (opportunity_id text primary key, opportunity_name text not null, brand_id text not null,
  brand_name text, primary_contact_name text, primary_contact_id text, originating_campaign_name text, sponsor_campaign_id text,
  support_type text not null check (support_type in ('cash','in_kind')), created_at timestamp not null, inserted_at timestamptz default now());
create table if not exists app_opp_history (history_id text primary key, opportunity_id text not null,
  stage text not null check (stage in ('prospecting','contacted','proposal_sent','negotiating','partner_confirmed','lost','withdrawn')),
  proposed_value_inr numeric, confirmed_value_inr numeric not null default 0, owner_name text, effective_at timestamp not null,
  note text, source text not null default 'manual', seq bigserial, inserted_at timestamptz default now());
create table if not exists app_payment_events (id bigserial primary key, milestone_id text not null,
  event text not null check (event in ('paid','unpaid','written_off')), event_at timestamp not null, note text,
  source text not null default 'manual', inserted_at timestamptz default now());
create table if not exists app_initiatives (id text primary key, name text not null, bet_rank int, verdict text, owner text,
  status text not null default 'planned', budget_inr numeric default 0, start_date date, end_date date, kpi text,
  linked_campaign_ids text[], notes text, source text default 'plan', updated_at timestamptz default now());
create table if not exists app_tasks (id bigserial primary key, title text not null, description text, owner text, due_date date,
  status text not null default 'todo' check (status in ('todo','in_progress','blocked','done')),
  priority text not null default 'medium' check (priority in ('low','medium','high','urgent')),
  opportunity_id text, initiative_id text, sponsor_campaign_id text, source text not null default 'manual',
  created_at timestamptz default now(), updated_at timestamptz default now());
create table if not exists app_budget_moves (id bigserial primary key, from_campaign_id text, to_campaign_id text,
  amount_inr numeric not null check (amount_inr > 0), effective_date date not null, reason text, source text not null default 'manual',
  inserted_at timestamptz default now());
create table if not exists app_pending_actions (id text primary key, action_type text not null, payload jsonb not null, summary text,
  status text not null default 'pending', created_at timestamptz default now(), resolved_at timestamptz, result jsonb);
create table if not exists app_change_log (id bigserial primary key, at timestamptz default now(), actor text, action text, detail jsonb);

-- ───────────────────────── SIM (simulated overlays, clearly labelled) ─────────────────────────
create table if not exists sim_budget_lines (budget_line_id text primary key, sponsor_campaign_id text not null, line_item text,
  week_start date not null, recognised_at timestamp not null, planned_inr numeric not null, actual_spend_inr numeric not null,
  data_source text not null default 'SIMULATED');

-- ───────────────────────── CLEAN VIEWS (dedup + union with app edits) ─────────────────────────
-- Exact import-retry duplicates share a stable ID AND identical payload: keep the first occurrence.
create or replace view v_interactions as
  select distinct on (interaction_id) interaction_id, attempt_id, origin_interaction_id, brand_id, brand_name, contact_id, contact_name,
    sponsor_campaign_id, campaign_name, channel, event_type, outcome, summary, occurred_at, owner_id
  from raw_interactions order by interaction_id, row_no;

create or replace view v_qual_versions as
  select distinct on (history_id) history_id, brand_id, brand_name, qualification_status, reason, source_campaign_name,
    sponsor_campaign_id, effective_at
  from raw_qualification order by history_id, row_no;

create or replace view v_opp_versions as
  select history_id, opportunity_id, stage, proposed_value_inr, confirmed_value_inr, owner_name, effective_at,
         0 as src_rank, 0::bigint as seq, null::text as note, 'dataset'::text as source
  from (select distinct on (history_id) * from raw_opp_history order by history_id, row_no) r
  union all
  select history_id, opportunity_id, stage, proposed_value_inr, confirmed_value_inr, owner_name, effective_at,
         1, seq, note, source
  from app_opp_history;

create or replace view v_opportunities as
  select opportunity_id, opportunity_name, brand_id, brand_name, primary_contact_name, primary_contact_id,
         originating_campaign_name, sponsor_campaign_id, support_type, created_at, 'dataset'::text as source
  from (select distinct on (opportunity_id) * from raw_opportunities order by opportunity_id, row_no) r
  union all
  select opportunity_id, opportunity_name, brand_id, brand_name, primary_contact_name, primary_contact_id,
         originating_campaign_name, sponsor_campaign_id, support_type, created_at, 'app'
  from app_opportunities;

create or replace view v_brands as
  select brand_id, brand_name, industry, owner_name, created_at, 'dataset'::text as source
  from (select distinct on (brand_id) * from raw_brands order by brand_id, row_no) r
  union all
  select brand_id, brand_name, industry, owner_name, created_at, 'app' from app_brands;

create or replace view v_contacts as
  select distinct on (contact_id) contact_id, contact_name, job_title, brand_id, brand_name, created_at
  from raw_contacts order by contact_id, row_no;

create or replace view v_campaigns as
  select distinct on (sponsor_campaign_id) sponsor_campaign_id, campaign_name, channel, objective, audience, owner_name,
    planned_start_at, planned_end_at, created_at,
    case when sponsor_campaign_id in ('SC02','SC04','SC05') then 'warm' else 'cold' end as channel_group
  from raw_campaigns order by sponsor_campaign_id, row_no;

-- ───────────────────────── POINT-IN-TIME FUNCTIONS ─────────────────────────
create or replace function f_cut(d date) returns timestamp language sql immutable as $$ select (d + 1)::timestamp $$;

create or replace function interactions_at(d date) returns setof v_interactions language sql stable as $$
  select * from v_interactions where occurred_at < f_cut(d) $$;

create or replace function qual_state(d date)
returns table (brand_id text, brand_name text, qualification_status text, reason text, sponsor_campaign_id text,
               source_campaign_name text, effective_at timestamp, history_id text)
language sql stable as $$
  select distinct on (q.brand_id) q.brand_id, q.brand_name, q.qualification_status, q.reason, q.sponsor_campaign_id,
         q.source_campaign_name, q.effective_at, q.history_id
  from v_qual_versions q where q.effective_at < f_cut(d)
  order by q.brand_id, q.effective_at desc, q.history_id desc $$;

create or replace function opp_versions_at(d date) returns setof v_opp_versions language sql stable as $$
  select * from v_opp_versions where effective_at < f_cut(d) $$;

-- Latest version per opportunity (dataset + app edits), and when it entered its current stage.
create or replace function opp_state(d date)
returns table (opportunity_id text, opportunity_name text, brand_id text, brand_name text, primary_contact_name text,
  primary_contact_id text, originating_campaign_name text, sponsor_campaign_id text, support_type text, created_at timestamp,
  source text, stage text, proposed_value_inr numeric, confirmed_value_inr numeric, owner_name text, version_at timestamp,
  stage_since timestamp, history_id text)
language sql stable as $$
  with vis as (
    select h.*,
      lag(h.stage) over (partition by h.opportunity_id order by h.effective_at, h.src_rank, h.seq, h.history_id) as prev_stage,
      row_number() over (partition by h.opportunity_id order by h.effective_at desc, h.src_rank desc, h.seq desc, h.history_id desc) as rn
    from v_opp_versions h where h.effective_at < f_cut(d)
  ), since as (
    select v.opportunity_id, max(v.effective_at) filter (where v.prev_stage is distinct from v.stage) as stage_since
    from vis v group by v.opportunity_id
  )
  select o.opportunity_id, o.opportunity_name, o.brand_id, o.brand_name, o.primary_contact_name, o.primary_contact_id,
         o.originating_campaign_name, o.sponsor_campaign_id, o.support_type, o.created_at, o.source,
         l.stage, l.proposed_value_inr, l.confirmed_value_inr, l.owner_name, l.effective_at, s.stage_since, l.history_id
  from v_opportunities o
  left join vis l on l.opportunity_id = o.opportunity_id and l.rn = 1
  left join since s on s.opportunity_id = o.opportunity_id
  where o.created_at < f_cut(d) $$;

create or replace function target_at(d date)
returns table (effective_at timestamp, qualified_brands_goal numeric, confirmed_partnerships_goal numeric, target_version text)
language sql stable as $$
  select effective_at, qualified_brands_goal, confirmed_partnerships_goal, target_version
  from raw_targets where effective_at < f_cut(d) order by effective_at desc limit 1 $$;

-- ───────────────────────── SIMULATED PAYMENT SCHEDULE ─────────────────────────
-- Same rules and seeded hash as scripts/overlays.py (Phase 1), so dashboard and README agree to the rupee.
create or replace function f_u(k text) returns double precision language sql immutable as $$
  select (('x' || lpad(substr(encode(sha256(convert_to(k, 'UTF8')), 'hex'), 1, 12), 16, '0'))::bit(64)::bigint)::double precision
         / 281474976710656.0 $$;

create or replace view v_payment_schedule as
with signed as (
  select distinct on (h.opportunity_id) h.opportunity_id, h.effective_at as signed_at, h.confirmed_value_inr as value
  from v_opp_versions h join v_opportunities o on o.opportunity_id = h.opportunity_id
  where h.stage = 'partner_confirmed' and o.support_type = 'cash'
  order by h.opportunity_id, h.effective_at, h.src_rank, h.seq, h.history_id
), ended as (
  select s.opportunity_id, min(h.effective_at) as ended_at
  from signed s join v_opp_versions h on h.opportunity_id = s.opportunity_id
   and h.effective_at > s.signed_at and h.stage in ('withdrawn','lost')
  group by s.opportunity_id
), base as (
  select s.*, e.ended_at, f_u('profile|' || s.opportunity_id) as up, m.milestone, m.pct
  from signed s left join ended e using (opportunity_id)
  cross join (values ('M1_on_signing', 0.5::numeric), ('M2_pre_event_T-14', 0.5::numeric)) m(milestone, pct)
), prof as (
  select b.*,
    case when up < 0.60 then 'prompt' when up < 0.85 then 'standard' when up < 0.95 then 'slow' else 'default' end as payer_profile,
    case when milestone like 'M1%' then signed_at + interval '7 days'
         else greatest(timestamp '2025-03-29 18:00:00', signed_at + interval '7 days') end as due_at,
    f_u('lag|' || opportunity_id || '|' || milestone) as ul
  from base b
), sched as (
  select p.*,
    case payer_profile
      when 'default' then case when milestone like 'M1%' then due_at + make_interval(days => floor(1 + 5 * ul)::int) end
      when 'prompt'   then due_at + make_interval(days => floor(0 + 6 * ul)::int)
      when 'standard' then due_at + make_interval(days => floor(6 + 10 * ul)::int)
      else                 due_at + make_interval(days => floor(16 + 20 * ul)::int)
    end as sim_paid_at
  from prof p
), ovr as (
  select distinct on (milestone_id) milestone_id, event, event_at from app_payment_events order by milestone_id, id desc
), joined as (
  select 'PM-' || s.opportunity_id || '-' || left(s.milestone, 2) as milestone_id, s.*, o.event as override_event, o.event_at as override_at
  from sched s left join ovr o on o.milestone_id = 'PM-' || s.opportunity_id || '-' || left(s.milestone, 2)
), eff as (
  select j.*,
    case when override_event = 'paid' then override_at
         when override_event in ('unpaid','written_off') then null
         else sim_paid_at end as paid_raw
  from joined j
)
select milestone_id, opportunity_id, milestone, pct, floor(value * pct) as amount_inr, signed_at as invoiced_at, due_at,
  case when ended_at is not null and not (paid_raw is not null and paid_raw <= ended_at) then null else paid_raw end as paid_at,
  case when ended_at is not null and not (paid_raw is not null and paid_raw <= ended_at) then ended_at end as cancelled_at,
  case when ended_at is not null and paid_raw is not null and paid_raw <= ended_at then ended_at end as refunded_at,
  payer_profile, override_event, (override_event = 'written_off') as written_off, 'SIMULATED'::text as data_source
from eff;

-- ───────────────────────── AUDIT VIEW (live dedup / conflict check on the raw layer) ─────────────────────────
create or replace view v_dedup_audit as
  select 'Sponsor interactions' as source_table, 'interaction_id' as id_field, count(*) as raw_rows,
         count(distinct interaction_id) as distinct_ids,
         count(*) - (select count(*) from (select distinct brand_name, contact_name, campaign_name, channel, event_type, outcome, summary,
            occurred_at, interaction_id, attempt_id, origin_interaction_id, brand_id, contact_id, sponsor_campaign_id, owner_id from raw_interactions) x) as exact_duplicates,
         (select count(*) from (select interaction_id from (select distinct brand_name, contact_name, campaign_name, channel, event_type, outcome, summary,
            occurred_at, interaction_id, attempt_id, origin_interaction_id, brand_id, contact_id, sponsor_campaign_id, owner_id from raw_interactions) y
            group by interaction_id having count(*) > 1) z) as same_id_conflicts
  from raw_interactions
  union all
  select 'Brand qualification', 'history_id', count(*), count(distinct history_id),
         count(*) - (select count(*) from (select distinct brand_name, qualification_status, reason, source_campaign_name, effective_at, history_id,
            brand_id, sponsor_campaign_id from raw_qualification) x),
         (select count(*) from (select history_id from (select distinct brand_name, qualification_status, reason, source_campaign_name, effective_at,
            history_id, brand_id, sponsor_campaign_id from raw_qualification) y group by history_id having count(*) > 1) z)
  from raw_qualification
  union all
  select 'Opportunity history', 'history_id', count(*), count(distinct history_id),
         count(*) - (select count(*) from (select distinct opportunity_name, brand_name, stage, proposed_value_inr, confirmed_value_inr, owner_name,
            effective_at, history_id, opportunity_id, brand_id, owner_id from raw_opp_history) x),
         (select count(*) from (select history_id from (select distinct opportunity_name, brand_name, stage, proposed_value_inr, confirmed_value_inr,
            owner_name, effective_at, history_id, opportunity_id, brand_id, owner_id from raw_opp_history) y group by history_id having count(*) > 1) z)
  from raw_opp_history
  union all
  select 'Brands', 'brand_id', count(*), count(distinct brand_id), count(*) - count(distinct brand_id), 0 from raw_brands
  union all
  select 'Sponsor contacts', 'contact_id', count(*), count(distinct contact_id), count(*) - count(distinct contact_id), 0 from raw_contacts
  union all
  select 'Partner opportunities', 'opportunity_id', count(*), count(distinct opportunity_id), count(*) - count(distinct opportunity_id), 0 from raw_opportunities
  union all
  select 'Sponsor campaigns', 'sponsor_campaign_id', count(*), count(distinct sponsor_campaign_id), count(*) - count(distinct sponsor_campaign_id), 0 from raw_campaigns
  union all
  select 'Sponsor activations', 'activation_id', count(*), count(distinct activation_id), count(*) - count(distinct activation_id), 0 from raw_activations;

-- ───────────────────────── LOCK DOWN (Supabase) ─────────────────────────
-- Supabase exposes the public schema over its REST API to the anon/authenticated roles. This app never uses that API:
-- all access goes through the server's own connection (table owner, which bypasses RLS). So: RLS on, no policies, no grants.
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table %I enable row level security', t);
  end loop;
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on all tables in schema public from anon, authenticated';
    execute 'revoke all on all sequences in schema public from anon, authenticated';
    execute 'revoke execute on all functions in schema public from anon, authenticated';
  end if;
end $$;
`;
