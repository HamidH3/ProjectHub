-- =============================================================================
-- ProjectHub — migration 26: the CRM (company-wide)
--
-- One CRM for the whole company (not one per project), built on the existing
-- people, projects, messages and notifications:
--   crm_accounts            companies (customers, prospects, former, inactive)
--   crm_contacts            people at those companies
--   crm_opportunities       deals (the Pipeline sheet), one-off AND recurring values
--   crm_opportunity_contacts  which contacts are on which deal (one is primary)
--   crm_activities          calls, meetings, emails, follow-ups, tasks…
--   crm_deliveries          what happens after Closed Won (the Delivery sheet)
--   crm_issues              escalations (the Issues Log sheet)
--   crm_account_projects / crm_opportunity_projects / crm_delivery_projects
--                           links to existing ProjectHub projects
--   crm_discussions         links from a record to an existing (encrypted) chat
--   crm_email_links         references to Outlook emails (subject/sender/date
--                           and Outlook's link; never the body or attachments)
--   crm_history             what changed, when and by whom (written only by
--                           the database)
--
-- Who can use it: admins, and members an admin switches "CRM" on for
-- (profiles.can_use_crm, People page). Everyone else sees nothing, enforced
-- here in the database. Owners and assignees must be CRM users.
-- Notifications reuse the existing notifications table.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Who can use the CRM
-- ---------------------------------------------------------------------------
alter table public.profiles add column can_use_crm boolean not null default false;

create or replace function private.protect_permissions()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is not null
     and not private.is_admin()
     and (new.can_create_projects is distinct from old.can_create_projects
          or new.can_use_meeting_bot is distinct from old.can_use_meeting_bot
          or new.can_use_crm is distinct from old.can_use_crm) then
    raise exception 'Only an admin can change what someone is allowed to do.' using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$$;
drop trigger profiles_protect_permissions on public.profiles;
create trigger profiles_protect_permissions
  before update of can_create_projects, can_use_meeting_bot, can_use_crm on public.profiles
  for each row execute function private.protect_permissions();

create function private.is_crm_user(p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = p_user and (role = 'admin' or can_use_crm));
$$;

create function private.crm_user()
returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_crm_user((select auth.uid()));
$$;

revoke execute on function private.is_crm_user(uuid), private.crm_user() from public, anon;
grant execute on function private.is_crm_user(uuid), private.crm_user() to authenticated;

-- CRM users can message each other (to discuss customers), even without a
-- shared project.
create or replace function private.can_message(p_other uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select p_other is not null
    and p_other <> (select auth.uid())
    and exists (select 1 from public.profiles where id = p_other)
    and (
      private.is_admin()
      or exists (select 1 from public.profiles where id = p_other and role = 'admin')
      or exists (
        select 1 from public.project_members a
        join public.project_members b on b.project_id = a.project_id
        where a.user_id = (select auth.uid()) and b.user_id = p_other
      )
      or (private.is_crm_user((select auth.uid())) and private.is_crm_user(p_other))
    );
$$;

-- CRM users can see each other's names (to pick owners and assignees).
create policy "profiles: crm users see each other" on public.profiles for select to authenticated
  using (private.crm_user() and private.is_crm_user(id));

-- ---------------------------------------------------------------------------
-- Choices (exactly the workbook's dropdowns)
-- ---------------------------------------------------------------------------
create type public.crm_account_status as enum ('Prospect', 'Active Customer', 'Former Customer', 'Inactive');
create type public.crm_vertical as enum ('Financial', 'Retail', 'Education', 'Manufacturing', 'General SME', 'Healthcare', 'Other');
create type public.crm_source as enum ('Existing Base', 'Partner/Referral', 'Cold Outbound', 'RFP/Tender', 'Inbound/Web');
create type public.crm_wedge as enum ('Core - Assess/Managed IT', 'Hardware-Bundled', 'Stretch - SOC/Protect', 'Software Solution', 'Public Sector RFP');
create type public.crm_qualification as enum ('Not Qualified', 'Qualified', 'Stretch Lead');
create type public.crm_stage as enum ('Lead Sourced', 'Qualified', 'Discovery Call', 'Proposal Sent', 'Negotiation', 'Closed Won', 'Closed Lost');
create type public.crm_close_reason as enum ('Price', 'Timing', 'Competitor', 'No Budget', 'No Decision Maker', 'Scope Mismatch', 'Other');
create type public.crm_period as enum ('month', 'quarter', 'year');
create type public.crm_activity_type as enum ('Call', 'Meeting', 'Email', 'Follow-up', 'Task', 'Internal discussion', 'Other');
create type public.crm_activity_status as enum ('Pending', 'Completed', 'Cancelled');
create type public.crm_engagement as enum ('Assess', 'Managed IT / Protect / D&R Retainer', 'Recover & Evolve', 'Hardware-Attached Lane A', 'Hardware-Attached Lane B');
create type public.crm_delivery_stage as enum ('Onboarding', 'Execution', 'Review', 'Complete', 'Steady-State (Retainer)');
create type public.crm_distributor as enum ('Comstor', 'Exclusive Networks', 'N/A');
create type public.crm_yes_no as enum ('Y', 'N', 'N/A');
create type public.crm_severity as enum ('Critical', 'High', 'Medium', 'Low');
create type public.crm_issue_source as enum ('Customer-Initiated', 'Delivery-Phase', 'Sales/Delivery Conflict', 'Hardware/Install');
create type public.crm_issue_status as enum ('Open', 'In Progress', 'Resolved');

-- "Northwind Ltd", "northwind limited" and "NORTHWIND LTD." are the same company.
create function public.crm_name_key(p_name text)
returns text language sql immutable set search_path = '' as $$
  select btrim(regexp_replace(regexp_replace(regexp_replace(regexp_replace(lower(coalesce(p_name, '')),
    '&', ' and ', 'g'),
    '[^a-z0-9]+', ' ', 'g'),
    '\m(ltd|limited|plc|llp|llc|inc|co|company|group|uk|the)\M', ' ', 'g'),
    '\s+', ' ', 'g'));
$$;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table public.crm_accounts (
  id                  uuid primary key default gen_random_uuid(),
  name                text not null check (char_length(btrim(name)) between 1 and 200),
  name_key            text generated always as (public.crm_name_key(name)) stored,
  website             text check (char_length(website) <= 300),
  vertical            public.crm_vertical,
  address             text check (char_length(address) <= 1000),
  email               text check (char_length(email) <= 320),
  phone               text check (char_length(phone) <= 50),
  status              public.crm_account_status not null default 'Prospect',
  owner_id            uuid references public.profiles (id) on delete set null,
  notes               text check (char_length(notes) <= 20000),
  last_interaction_at timestamptz,
  archived_at         timestamptz,
  created_by          uuid references public.profiles (id) on delete set null,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
create index crm_accounts_name_key_idx on public.crm_accounts (name_key);
create index crm_accounts_owner_idx on public.crm_accounts (owner_id);

create table public.crm_contacts (
  id                  uuid primary key default gen_random_uuid(),
  account_id          uuid references public.crm_accounts (id) on delete set null,
  first_name          text not null default '' check (char_length(first_name) <= 100),
  last_name           text not null default '' check (char_length(last_name) <= 100),
  job_title           text check (char_length(job_title) <= 150),
  role                text check (char_length(role) <= 150),   -- role in the organisation (e.g. Owner, CEO)
  email               text check (char_length(email) <= 320),
  phone               text check (char_length(phone) <= 50),
  decision_maker      boolean not null default false,
  owner_id            uuid references public.profiles (id) on delete set null,
  notes               text check (char_length(notes) <= 20000),
  last_interaction_at timestamptz,
  created_by          uuid references public.profiles (id) on delete set null,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  check (char_length(btrim(first_name || last_name)) > 0)
);
create index crm_contacts_account_idx on public.crm_contacts (account_id);
create index crm_contacts_email_idx on public.crm_contacts (lower(email));

create table public.crm_opportunities (
  id                    uuid primary key default gen_random_uuid(),
  account_id            uuid not null references public.crm_accounts (id) on delete restrict,
  title                 text check (char_length(title) <= 200),          -- e.g. "FG-40F renewal"
  source                public.crm_source,
  vertical              public.crm_vertical,
  wedge_fit             public.crm_wedge,
  qualification         public.crm_qualification,
  stage                 public.crm_stage not null default 'Lead Sourced',
  owner_id              uuid references public.profiles (id) on delete set null,
  one_off_value         numeric(12, 2) check (one_off_value >= 0),
  recurring_value       numeric(12, 2) check (recurring_value >= 0),
  recurring_period      public.crm_period,
  recurring_term_months int check (recurring_term_months between 1 and 120),
  value_note            text check (char_length(value_note) <= 300),     -- as written in the tracker
  -- One clear figure for the pipeline: one-off + recurring over the term (12 months if not set).
  est_value             numeric(14, 2) generated always as (
                          coalesce(one_off_value, 0) + coalesce(recurring_value, 0) *
                          case recurring_period
                            when 'month' then coalesce(recurring_term_months, 12)::numeric
                            when 'quarter' then coalesce(recurring_term_months, 12)::numeric / 3
                            when 'year' then coalesce(recurring_term_months, 12)::numeric / 12
                            else 0 end) stored,
  entered_on            date not null default current_date,              -- Date Entered Pipeline
  expected_close_date   date,
  next_action           text check (char_length(next_action) <= 500),
  next_action_date      date,
  close_reason          public.crm_close_reason,
  notes                 text check (char_length(notes) <= 20000),
  stage_changed_at      timestamptz not null default now(),
  closed_at             timestamptz,
  created_by            uuid references public.profiles (id) on delete set null,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),         -- Last Updated
  check (recurring_value is null or recurring_period is not null)
);
create index crm_opportunities_account_idx on public.crm_opportunities (account_id);
create index crm_opportunities_stage_idx on public.crm_opportunities (stage, updated_at);
create index crm_opportunities_owner_idx on public.crm_opportunities (owner_id);

create table public.crm_opportunity_contacts (
  opportunity_id uuid not null references public.crm_opportunities (id) on delete cascade,
  contact_id     uuid not null references public.crm_contacts (id) on delete cascade,
  is_primary     boolean not null default false,
  primary key (opportunity_id, contact_id)
);
create unique index crm_opportunity_contacts_one_primary on public.crm_opportunity_contacts (opportunity_id) where is_primary;
create index crm_opportunity_contacts_contact_idx on public.crm_opportunity_contacts (contact_id);

create table public.crm_deliveries (
  id                    uuid primary key default gen_random_uuid(),
  account_id            uuid not null references public.crm_accounts (id) on delete restrict,
  opportunity_id        uuid unique references public.crm_opportunities (id) on delete set null,   -- one per won deal
  engagement_type       public.crm_engagement,
  owner_id              uuid references public.profiles (id) on delete set null,
  handoff_date          date,
  kickoff_date          date,
  stage                 public.crm_delivery_stage not null default 'Onboarding',
  retainer_review_date  date,
  proposal_template_ver text check (char_length(proposal_template_ver) <= 50),
  sow_template_ver      text check (char_length(sow_template_ver) <= 50),
  -- Hardware-attached engagements only:
  distributor           public.crm_distributor,
  order_date            date,
  confirmed_lead_time   text check (char_length(confirmed_lead_time) <= 100),
  installer             text check (char_length(installer) <= 150),
  install_date          date,
  warranty_commissioned public.crm_yes_no,
  notes                 text check (char_length(notes) <= 20000),
  completed_at          timestamptz,
  created_by            uuid references public.profiles (id) on delete set null,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);
create index crm_deliveries_account_idx on public.crm_deliveries (account_id);
create index crm_deliveries_stage_idx on public.crm_deliveries (stage, updated_at);

create table public.crm_issues (
  id               uuid primary key default gen_random_uuid(),
  account_id       uuid not null references public.crm_accounts (id) on delete restrict,
  opportunity_id   uuid references public.crm_opportunities (id) on delete set null,
  delivery_id      uuid references public.crm_deliveries (id) on delete set null,
  project_id       uuid references public.projects (id) on delete set null,
  logged_on        date not null default current_date,
  severity         public.crm_severity not null default 'Medium',
  description      text not null check (char_length(btrim(description)) between 1 and 5000),
  source           public.crm_issue_source,
  assigned_to      uuid references public.profiles (id) on delete set null,   -- Routed To
  status           public.crm_issue_status not null default 'Open',
  resolution_notes text check (char_length(resolution_notes) <= 10000),
  resolved_on      date,
  created_by       uuid references public.profiles (id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index crm_issues_account_idx on public.crm_issues (account_id);
create index crm_issues_open_idx on public.crm_issues (status, severity);

create table public.crm_activities (
  id             uuid primary key default gen_random_uuid(),
  title          text not null check (char_length(btrim(title)) between 1 and 300),
  description    text check (char_length(description) <= 10000),
  type           public.crm_activity_type not null default 'Task',
  status         public.crm_activity_status not null default 'Pending',
  assigned_to    uuid references public.profiles (id) on delete set null,
  account_id     uuid references public.crm_accounts (id) on delete cascade,
  contact_id     uuid references public.crm_contacts (id) on delete set null,
  opportunity_id uuid references public.crm_opportunities (id) on delete cascade,
  delivery_id    uuid references public.crm_deliveries (id) on delete cascade,
  issue_id       uuid references public.crm_issues (id) on delete cascade,
  due_date       date,
  due_time       time,
  completed_at   timestamptz,
  created_by     uuid references public.profiles (id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index crm_activities_assigned_idx on public.crm_activities (assigned_to, status, due_date);
create index crm_activities_account_idx on public.crm_activities (account_id);
create index crm_activities_opportunity_idx on public.crm_activities (opportunity_id);
create index crm_activities_contact_idx on public.crm_activities (contact_id);

create table public.crm_account_projects (
  account_id uuid not null references public.crm_accounts (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  primary key (account_id, project_id)
);
create index crm_account_projects_project_idx on public.crm_account_projects (project_id);

create table public.crm_opportunity_projects (
  opportunity_id uuid not null references public.crm_opportunities (id) on delete cascade,
  project_id     uuid not null references public.projects (id) on delete cascade,
  created_by     uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at     timestamptz not null default now(),
  primary key (opportunity_id, project_id)
);
create index crm_opportunity_projects_project_idx on public.crm_opportunity_projects (project_id);

create table public.crm_delivery_projects (
  delivery_id uuid not null references public.crm_deliveries (id) on delete cascade,
  project_id  uuid not null references public.projects (id) on delete cascade,
  created_by  uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at  timestamptz not null default now(),
  primary key (delivery_id, project_id)
);
create index crm_delivery_projects_project_idx on public.crm_delivery_projects (project_id);

create table public.crm_discussions (
  id              uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  account_id      uuid references public.crm_accounts (id) on delete cascade,
  opportunity_id  uuid references public.crm_opportunities (id) on delete cascade,
  delivery_id     uuid references public.crm_deliveries (id) on delete cascade,
  issue_id        uuid references public.crm_issues (id) on delete cascade,
  created_by      uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at      timestamptz not null default now(),
  check (num_nonnulls(account_id, opportunity_id, delivery_id, issue_id) = 1)
);
create unique index crm_discussions_unique on public.crm_discussions
  (conversation_id, coalesce(account_id, opportunity_id, delivery_id, issue_id));
create index crm_discussions_record_idx on public.crm_discussions (coalesce(account_id, opportunity_id, delivery_id, issue_id));

create table public.crm_email_links (
  id             uuid primary key default gen_random_uuid(),
  message_id     text not null check (char_length(message_id) <= 500),     -- Outlook's id (in the linker's mailbox)
  web_link       text check (web_link like 'https://%' and char_length(web_link) <= 2000),
  subject        text check (char_length(subject) <= 500),
  sender         text check (char_length(sender) <= 320),
  sent_at        timestamptz,
  account_id     uuid references public.crm_accounts (id) on delete cascade,
  contact_id     uuid references public.crm_contacts (id) on delete cascade,
  opportunity_id uuid references public.crm_opportunities (id) on delete cascade,
  created_by     uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at     timestamptz not null default now(),
  check (num_nonnulls(account_id, contact_id, opportunity_id) >= 1)
);
create index crm_email_links_account_idx on public.crm_email_links (account_id, sent_at desc);
create index crm_email_links_opportunity_idx on public.crm_email_links (opportunity_id);
create index crm_email_links_contact_idx on public.crm_email_links (contact_id);

create table public.crm_history (
  id          bigint generated always as identity primary key,
  entity_type text not null,          -- account, contact, opportunity, activity, delivery, issue
  entity_id   uuid not null,
  account_id  uuid references public.crm_accounts (id) on delete cascade,
  actor_id    uuid references public.profiles (id) on delete set null,
  action      text not null,          -- created, updated, deleted
  label       text,                   -- the record's name when it happened
  changes     jsonb,                  -- { field: [before, after] }
  created_at  timestamptz not null default now()
);
create index crm_history_entity_idx on public.crm_history (entity_type, entity_id, created_at desc);
create index crm_history_account_idx on public.crm_history (account_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Notifications: CRM kinds, and a key so a reminder is only ever sent once
-- ---------------------------------------------------------------------------
alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in (
  'task_assigned', 'task_done', 'mention', 'added_to_chat',
  'crm_assigned', 'crm_handoff', 'crm_issue', 'crm_due', 'crm_review'));
alter table public.notifications
  add column crm_type text check (crm_type in ('account', 'contact', 'opportunity', 'activity', 'delivery', 'issue')),
  add column crm_id uuid,
  add column dedupe_key text check (char_length(dedupe_key) <= 200);
create unique index notifications_dedupe_idx on public.notifications (user_id, dedupe_key) where dedupe_key is not null;

create function private.crm_notify(p_user uuid, p_kind text, p_type text, p_id uuid, p_title text, p_key text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_user is null or p_user is not distinct from (select auth.uid()) or not private.is_crm_user(p_user) then
    return;
  end if;
  insert into public.notifications (user_id, kind, actor_id, crm_type, crm_id, title, dedupe_key)
  values (p_user, p_kind, (select auth.uid()), p_type, p_id, left(coalesce(nullif(btrim(p_title), ''), 'A CRM record'), 300), p_key)
  on conflict (user_id, dedupe_key) where dedupe_key is not null do nothing;
end;
$$;

-- ---------------------------------------------------------------------------
-- Housekeeping triggers
-- ---------------------------------------------------------------------------
-- Who made it, and "Last Updated" (kept as given when importing a new row).
create function private.crm_stamp()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.created_by := coalesce((select auth.uid()), new.created_by);
    new.created_at := now();
    new.updated_at := coalesce(new.updated_at, now());
  else
    new.created_by := old.created_by;
    new.created_at := old.created_at;
    new.updated_at := now();
  end if;
  return new;
end;
$$;

-- Owners and assignees must be people who can use the CRM.
create function private.crm_check_person(p_user uuid)
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if p_user is not null and not private.is_crm_user(p_user) then
    raise exception 'That person can''t use the CRM. An admin can switch it on for them on the People page.' using errcode = '23514';
  end if;
end;
$$;

create function private.crm_opportunity_rules()
returns trigger language plpgsql set search_path = '' as $$
begin
  perform private.crm_check_person(new.owner_id);
  if tg_op = 'INSERT' or new.stage is distinct from old.stage then
    new.stage_changed_at := now();
    new.closed_at := case when new.stage in ('Closed Won', 'Closed Lost') then coalesce(new.closed_at, now()) end;
  end if;
  return new;
end;
$$;

create function private.crm_delivery_rules()
returns trigger language plpgsql set search_path = '' as $$
begin
  perform private.crm_check_person(new.owner_id);
  if new.stage = 'Complete' and (tg_op = 'INSERT' or old.stage is distinct from 'Complete') then
    new.completed_at := coalesce(new.completed_at, now());
  elsif new.stage <> 'Complete' then
    new.completed_at := null;
  end if;
  -- A delivery belongs to the same account as its deal.
  if new.opportunity_id is not null then
    new.account_id := (select o.account_id from public.crm_opportunities o where o.id = new.opportunity_id);
  end if;
  return new;
end;
$$;

create function private.crm_issue_rules()
returns trigger language plpgsql set search_path = '' as $$
begin
  perform private.crm_check_person(new.assigned_to);
  if new.status = 'Resolved' then
    new.resolved_on := coalesce(new.resolved_on, current_date);
  elsif tg_op = 'UPDATE' and old.status = 'Resolved' then
    new.resolved_on := null;
  end if;
  return new;
end;
$$;

create function private.crm_activity_rules()
returns trigger language plpgsql set search_path = '' as $$
begin
  perform private.crm_check_person(new.assigned_to);
  -- Fill in the account from whatever it's about, so it shows on the account.
  if new.account_id is null then
    new.account_id := coalesce(
      (select o.account_id from public.crm_opportunities o where o.id = new.opportunity_id),
      (select d.account_id from public.crm_deliveries d where d.id = new.delivery_id),
      (select i.account_id from public.crm_issues i where i.id = new.issue_id),
      (select c.account_id from public.crm_contacts c where c.id = new.contact_id));
  end if;
  if num_nonnulls(new.account_id, new.contact_id, new.opportunity_id, new.delivery_id, new.issue_id) = 0 then
    raise exception 'Link the activity to an account, contact or deal.' using errcode = '23514';
  end if;
  if new.status = 'Completed' then
    new.completed_at := coalesce(new.completed_at, now());
  else
    new.completed_at := null;
  end if;
  return new;
end;
$$;

create function private.crm_owner_rules()
returns trigger language plpgsql set search_path = '' as $$
begin
  perform private.crm_check_person(new.owner_id);
  return new;
end;
$$;

-- A completed call/meeting/email/follow-up is the latest interaction.
create function private.crm_activity_interaction()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'Completed' and new.type in ('Call', 'Meeting', 'Email', 'Follow-up')
     and (tg_op = 'INSERT' or old.status is distinct from 'Completed') then
    update public.crm_accounts set last_interaction_at = greatest(coalesce(last_interaction_at, new.completed_at), new.completed_at)
    where id = new.account_id;
    update public.crm_contacts set last_interaction_at = greatest(coalesce(last_interaction_at, new.completed_at), new.completed_at)
    where id = new.contact_id;
  end if;
  return null;
end;
$$;

-- History: what changed (ignores bookkeeping columns).
create function private.crm_log()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  kind text := case tg_table_name
    when 'crm_accounts' then 'account' when 'crm_contacts' then 'contact'
    when 'crm_opportunities' then 'opportunity' when 'crm_activities' then 'activity'
    when 'crm_deliveries' then 'delivery' else 'issue' end;
  rec jsonb := to_jsonb(coalesce(new, old));
  v_old jsonb := case when tg_op = 'INSERT' then '{}'::jsonb else to_jsonb(old) end;
  v_new jsonb := case when tg_op = 'DELETE' then '{}'::jsonb else to_jsonb(new) end;
  diff jsonb := '{}'::jsonb;
  k text;
  acct uuid;
  label text;
begin
  acct := case when kind = 'account' then (rec->>'id')::uuid else (rec->>'account_id')::uuid end;
  if kind = 'account' and tg_op = 'DELETE' then acct := null; end if;
  label := case kind
    when 'account' then rec->>'name'
    when 'contact' then btrim(coalesce(rec->>'first_name', '') || ' ' || coalesce(rec->>'last_name', ''))
    when 'opportunity' then coalesce(nullif(rec->>'title', ''), 'Deal')
    when 'activity' then rec->>'title'
    when 'delivery' then coalesce(rec->>'engagement_type', 'Delivery')
    else left(rec->>'description', 120) end;
  if tg_op = 'UPDATE' then
    for k in select jsonb_object_keys(v_new) loop
      if k not in ('updated_at', 'created_at', 'name_key', 'est_value', 'stage_changed_at', 'closed_at', 'completed_at', 'last_interaction_at')
         and (v_old->k) is distinct from (v_new->k) then
        diff := diff || jsonb_build_object(k, jsonb_build_array(v_old->k, v_new->k));
      end if;
    end loop;
    if diff = '{}'::jsonb then return null; end if;
  end if;
  insert into public.crm_history (entity_type, entity_id, account_id, actor_id, action, label, changes)
  values (kind, (rec->>'id')::uuid,
          case when acct is not null and exists (select 1 from public.crm_accounts a where a.id = acct) then acct end,
          (select auth.uid()), case tg_op when 'INSERT' then 'created' when 'UPDATE' then 'updated' else 'deleted' end, left(label, 200),
          case when tg_op = 'UPDATE' then diff end);
  return null;
end;
$$;

-- Erasing a contact (UK GDPR) also erases what the history said about them.
create function private.crm_contact_erased()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from public.crm_history where entity_type = 'contact' and entity_id = old.id;
  insert into public.crm_history (entity_type, entity_id, account_id, actor_id, action, label)
  values ('contact', old.id,
          case when exists (select 1 from public.crm_accounts a where a.id = old.account_id) then old.account_id end,
          (select auth.uid()), 'erased', 'A contact');
  return null;
end;
$$;

-- Notifications for owners and assignees.
create function private.crm_notifications()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  acct_name text;
  acct_owner uuid;
  t text;
begin
  if tg_table_name = 'crm_opportunities' then
    select name, owner_id into acct_name, acct_owner from public.crm_accounts where id = new.account_id;
    t := acct_name || coalesce(' – ' || nullif(new.title, ''), '');
    if new.owner_id is not null and (tg_op = 'INSERT' or new.owner_id is distinct from old.owner_id) then
      perform private.crm_notify(new.owner_id, 'crm_assigned', 'opportunity', new.id, t);
    end if;
    if new.stage = 'Closed Won' and (tg_op = 'INSERT' or old.stage is distinct from 'Closed Won') then
      perform private.crm_notify(new.owner_id, 'crm_handoff', 'opportunity', new.id, t, 'won:' || new.id);
      perform private.crm_notify(acct_owner, 'crm_handoff', 'opportunity', new.id, t, 'won:' || new.id);
      perform private.crm_notify(d.owner_id, 'crm_handoff', 'opportunity', new.id, t, 'won:' || new.id)
      from public.crm_deliveries d where d.opportunity_id = new.id;
    end if;
  elsif tg_table_name = 'crm_activities' then
    if new.assigned_to is not null and new.status = 'Pending' and (tg_op = 'INSERT' or new.assigned_to is distinct from old.assigned_to) then
      perform private.crm_notify(new.assigned_to, 'crm_assigned', 'activity', new.id, new.title);
    end if;
  elsif tg_table_name = 'crm_deliveries' then
    select name into acct_name from public.crm_accounts where id = new.account_id;
    if new.owner_id is not null and (tg_op = 'INSERT' or new.owner_id is distinct from old.owner_id) then
      perform private.crm_notify(new.owner_id, 'crm_assigned', 'delivery', new.id, acct_name || coalesce(' – ' || new.engagement_type::text, ''));
    end if;
  elsif tg_table_name = 'crm_issues' then
    select name, owner_id into acct_name, acct_owner from public.crm_accounts where id = new.account_id;
    t := acct_name || ': ' || left(new.description, 200);
    if new.assigned_to is not null and new.severity not in ('Critical', 'High')
       and (tg_op = 'INSERT' or new.assigned_to is distinct from old.assigned_to) then
      perform private.crm_notify(new.assigned_to, 'crm_assigned', 'issue', new.id, t);
    end if;
    if new.severity in ('Critical', 'High') and new.status <> 'Resolved'
       and (tg_op = 'INSERT' or new.severity is distinct from old.severity or new.assigned_to is distinct from old.assigned_to) then
      perform private.crm_notify(new.assigned_to, 'crm_issue', 'issue', new.id, new.severity::text || ' – ' || t, 'issue:' || new.id || ':' || new.severity);
      perform private.crm_notify(acct_owner, 'crm_issue', 'issue', new.id, new.severity::text || ' – ' || t, 'issue:' || new.id || ':' || new.severity);
    end if;
  end if;
  return null;
end;
$$;

-- Wire them up.
create trigger crm_accounts_stamp before insert or update on public.crm_accounts for each row execute function private.crm_stamp();
create trigger crm_contacts_stamp before insert or update on public.crm_contacts for each row execute function private.crm_stamp();
create trigger crm_opportunities_stamp before insert or update on public.crm_opportunities for each row execute function private.crm_stamp();
create trigger crm_activities_stamp before insert or update on public.crm_activities for each row execute function private.crm_stamp();
create trigger crm_deliveries_stamp before insert or update on public.crm_deliveries for each row execute function private.crm_stamp();
create trigger crm_issues_stamp before insert or update on public.crm_issues for each row execute function private.crm_stamp();

create trigger crm_accounts_rules before insert or update on public.crm_accounts for each row execute function private.crm_owner_rules();
create trigger crm_contacts_rules before insert or update on public.crm_contacts for each row execute function private.crm_owner_rules();
create trigger crm_opportunities_rules before insert or update on public.crm_opportunities for each row execute function private.crm_opportunity_rules();
create trigger crm_deliveries_rules before insert or update on public.crm_deliveries for each row execute function private.crm_delivery_rules();
create trigger crm_issues_rules before insert or update on public.crm_issues for each row execute function private.crm_issue_rules();
create trigger crm_activities_rules before insert or update on public.crm_activities for each row execute function private.crm_activity_rules();
create trigger crm_activities_interaction after insert or update on public.crm_activities for each row execute function private.crm_activity_interaction();

create trigger crm_accounts_log after insert or update or delete on public.crm_accounts for each row execute function private.crm_log();
create trigger crm_contacts_log after insert or update on public.crm_contacts for each row execute function private.crm_log();
create trigger crm_contacts_erased after delete on public.crm_contacts for each row execute function private.crm_contact_erased();
create trigger crm_opportunities_log after insert or update or delete on public.crm_opportunities for each row execute function private.crm_log();
create trigger crm_activities_log after insert or update or delete on public.crm_activities for each row execute function private.crm_log();
create trigger crm_deliveries_log after insert or update or delete on public.crm_deliveries for each row execute function private.crm_log();
create trigger crm_issues_log after insert or update or delete on public.crm_issues for each row execute function private.crm_log();

create trigger crm_opportunities_notify after insert or update on public.crm_opportunities for each row execute function private.crm_notifications();
create trigger crm_activities_notify after insert or update on public.crm_activities for each row execute function private.crm_notifications();
create trigger crm_deliveries_notify after insert or update on public.crm_deliveries for each row execute function private.crm_notifications();
create trigger crm_issues_notify after insert or update on public.crm_issues for each row execute function private.crm_notifications();

-- ---------------------------------------------------------------------------
-- Permissions
-- ---------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array['crm_accounts', 'crm_contacts', 'crm_opportunities', 'crm_opportunity_contacts', 'crm_activities',
    'crm_deliveries', 'crm_issues', 'crm_account_projects', 'crm_opportunity_projects', 'crm_delivery_projects',
    'crm_discussions', 'crm_email_links', 'crm_history'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('create policy "2fa: code entered if enrolled" on public.%I as restrictive for all to authenticated using (private.mfa_ok()) with check (private.mfa_ok())', t);
  end loop;
end $$;

-- Main records: every CRM user reads and edits; deleting is for the owner,
-- whoever added it, or an admin (accounts: admins only).
grant select, insert, update, delete on public.crm_accounts, public.crm_contacts, public.crm_opportunities,
  public.crm_activities, public.crm_deliveries, public.crm_issues to authenticated;

create policy "crm: read" on public.crm_accounts for select to authenticated using (private.crm_user());
create policy "crm: add" on public.crm_accounts for insert to authenticated with check (private.crm_user());
create policy "crm: edit" on public.crm_accounts for update to authenticated using (private.crm_user()) with check (private.crm_user());
create policy "crm: delete (admins)" on public.crm_accounts for delete to authenticated using (private.crm_user() and private.is_admin());

create policy "crm: read" on public.crm_contacts for select to authenticated using (private.crm_user());
create policy "crm: add" on public.crm_contacts for insert to authenticated with check (private.crm_user());
create policy "crm: edit" on public.crm_contacts for update to authenticated using (private.crm_user()) with check (private.crm_user());
create policy "crm: delete" on public.crm_contacts for delete to authenticated
  using (private.crm_user() and (private.is_admin() or owner_id = (select auth.uid()) or created_by = (select auth.uid())));

create policy "crm: read" on public.crm_opportunities for select to authenticated using (private.crm_user());
create policy "crm: add" on public.crm_opportunities for insert to authenticated with check (private.crm_user());
create policy "crm: edit" on public.crm_opportunities for update to authenticated using (private.crm_user()) with check (private.crm_user());
create policy "crm: delete" on public.crm_opportunities for delete to authenticated
  using (private.crm_user() and (private.is_admin() or owner_id = (select auth.uid()) or created_by = (select auth.uid())));

create policy "crm: read" on public.crm_activities for select to authenticated using (private.crm_user());
create policy "crm: add" on public.crm_activities for insert to authenticated with check (private.crm_user());
create policy "crm: edit" on public.crm_activities for update to authenticated using (private.crm_user()) with check (private.crm_user());
create policy "crm: delete" on public.crm_activities for delete to authenticated
  using (private.crm_user() and (private.is_admin() or assigned_to = (select auth.uid()) or created_by = (select auth.uid())));

create policy "crm: read" on public.crm_deliveries for select to authenticated using (private.crm_user());
create policy "crm: add" on public.crm_deliveries for insert to authenticated with check (private.crm_user());
create policy "crm: edit" on public.crm_deliveries for update to authenticated using (private.crm_user()) with check (private.crm_user());
create policy "crm: delete" on public.crm_deliveries for delete to authenticated
  using (private.crm_user() and (private.is_admin() or owner_id = (select auth.uid()) or created_by = (select auth.uid())));

create policy "crm: read" on public.crm_issues for select to authenticated using (private.crm_user());
create policy "crm: add" on public.crm_issues for insert to authenticated with check (private.crm_user());
create policy "crm: edit" on public.crm_issues for update to authenticated using (private.crm_user()) with check (private.crm_user());
create policy "crm: delete" on public.crm_issues for delete to authenticated
  using (private.crm_user() and (private.is_admin() or created_by = (select auth.uid())));

-- Deal contacts.
grant select, insert, update, delete on public.crm_opportunity_contacts to authenticated;
create policy "crm: all" on public.crm_opportunity_contacts for all to authenticated
  using (private.crm_user()) with check (private.crm_user());

-- Project links: you can only link a project you can open.
grant select, insert, delete on public.crm_account_projects, public.crm_opportunity_projects, public.crm_delivery_projects to authenticated;
create policy "crm: read" on public.crm_account_projects for select to authenticated using (private.crm_user());
create policy "crm: link" on public.crm_account_projects for insert to authenticated with check (private.crm_user() and private.can_access_project(project_id));
create policy "crm: unlink" on public.crm_account_projects for delete to authenticated using (private.crm_user() and private.can_access_project(project_id));
create policy "crm: read" on public.crm_opportunity_projects for select to authenticated using (private.crm_user());
create policy "crm: link" on public.crm_opportunity_projects for insert to authenticated with check (private.crm_user() and private.can_access_project(project_id));
create policy "crm: unlink" on public.crm_opportunity_projects for delete to authenticated using (private.crm_user() and private.can_access_project(project_id));
create policy "crm: read" on public.crm_delivery_projects for select to authenticated using (private.crm_user());
create policy "crm: link" on public.crm_delivery_projects for insert to authenticated with check (private.crm_user() and private.can_access_project(project_id));
create policy "crm: unlink" on public.crm_delivery_projects for delete to authenticated using (private.crm_user() and private.can_access_project(project_id));

-- Discussions: you only see links to chats you're in (messages stay members-only).
grant select, insert, delete on public.crm_discussions to authenticated;
create policy "crm: read your chats" on public.crm_discussions for select to authenticated
  using (private.crm_user() and private.is_chat_member(conversation_id));
create policy "crm: link your chats" on public.crm_discussions for insert to authenticated
  with check (private.crm_user() and private.is_chat_member(conversation_id) and created_by = (select auth.uid()));
create policy "crm: unlink" on public.crm_discussions for delete to authenticated
  using (private.crm_user() and private.is_chat_member(conversation_id));

-- Email references.
grant select, insert, delete on public.crm_email_links to authenticated;
create policy "crm: read" on public.crm_email_links for select to authenticated using (private.crm_user());
create policy "crm: add" on public.crm_email_links for insert to authenticated with check (private.crm_user() and created_by = (select auth.uid()));
create policy "crm: remove" on public.crm_email_links for delete to authenticated
  using (private.crm_user() and (created_by = (select auth.uid()) or private.is_admin()));

-- History: read only (written by the database).
grant select on public.crm_history to authenticated;
create policy "crm: read" on public.crm_history for select to authenticated using (private.crm_user());

-- ---------------------------------------------------------------------------
-- What the app calls
-- ---------------------------------------------------------------------------

-- Possible duplicates of a company name (for "is this the same company?").
create function public.crm_similar_accounts(p_name text)
returns table (id uuid, name text, status public.crm_account_status, archived boolean)
language sql stable set search_path = '' as $$
  select a.id, a.name, a.status, a.archived_at is not null
  from public.crm_accounts a
  where public.crm_name_key(p_name) <> ''
    and (a.name_key = public.crm_name_key(p_name)
         or a.name_key like public.crm_name_key(p_name) || ' %'
         or public.crm_name_key(p_name) like a.name_key || ' %')
  order by a.archived_at nulls first, a.name
  limit 5;
$$;

-- Reminders for the signed-in person, created when they use the app (no
-- scheduled jobs). Each reminder is sent once (dedupe key).
create function public.crm_remind_me()
returns int language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  n int := 0;
  c int;
begin
  if me is null or not private.is_crm_user(me) then return 0; end if;
  -- Activities due today or tomorrow (or overdue).
  insert into public.notifications (user_id, kind, crm_type, crm_id, title, dedupe_key)
  select me, 'crm_due', 'activity', a.id, left(a.title, 300), 'due:' || a.id || ':' || a.due_date
  from public.crm_activities a
  where a.assigned_to = me and a.status = 'Pending' and a.due_date <= current_date + 1
  on conflict (user_id, dedupe_key) where dedupe_key is not null do nothing;
  get diagnostics c = row_count; n := n + c;
  -- Deals' next actions due today or tomorrow (open deals you own).
  insert into public.notifications (user_id, kind, crm_type, crm_id, title, dedupe_key)
  select me, 'crm_due', 'opportunity', o.id,
         left(acc.name || ': ' || coalesce(nullif(o.next_action, ''), 'next action'), 300), 'next:' || o.id || ':' || o.next_action_date
  from public.crm_opportunities o join public.crm_accounts acc on acc.id = o.account_id
  where o.owner_id = me and o.stage not in ('Closed Won', 'Closed Lost') and o.next_action_date <= current_date + 1
  on conflict (user_id, dedupe_key) where dedupe_key is not null do nothing;
  get diagnostics c = row_count; n := n + c;
  -- Retainer reviews in the next 7 days.
  insert into public.notifications (user_id, kind, crm_type, crm_id, title, dedupe_key)
  select me, 'crm_review', 'delivery', d.id, left(acc.name || ' – retainer review ' || to_char(d.retainer_review_date, 'DD Mon'), 300),
         'review:' || d.id || ':' || d.retainer_review_date
  from public.crm_deliveries d join public.crm_accounts acc on acc.id = d.account_id
  where d.owner_id = me and d.stage <> 'Complete'
    and d.retainer_review_date between current_date and current_date + 7
  on conflict (user_id, dedupe_key) where dedupe_key is not null do nothing;
  get diagnostics c = row_count; n := n + c;
  return n;
end;
$$;

-- The Overview: counts, breakdowns and what needs attention, in one call.
create function public.crm_dashboard()
returns jsonb language sql stable set search_path = '' as $$
  with o as (select * from public.crm_opportunities),
  open_o as (select * from o where stage not in ('Closed Won', 'Closed Lost')),
  d as (select * from public.crm_deliveries),
  i as (select * from public.crm_issues),
  a as (select * from public.crm_accounts where archived_at is null)
  select jsonb_build_object(
    'accounts', (select count(*) from a),
    'customers', (select count(*) from a where status = 'Active Customer'),
    'prospects', (select count(*) from a where status = 'Prospect'),
    'open_deals', (select count(*) from open_o),
    'open_value', (select coalesce(sum(est_value), 0) from open_o),
    'won_value', (select coalesce(sum(est_value), 0) from o where stage = 'Closed Won'),
    'won', (select count(*) from o where stage = 'Closed Won'),
    'lost', (select count(*) from o where stage = 'Closed Lost'),
    'active_deliveries', (select count(*) from d where stage <> 'Complete'),
    'overdue_activities', (select count(*) from public.crm_activities where status = 'Pending' and due_date < current_date),
    'open_issues', (select count(*) from i where status <> 'Resolved'),
    'by_stage', (select coalesce(jsonb_agg(jsonb_build_object('key', s, 'count', coalesce(x.n, 0), 'value', coalesce(x.v, 0)) order by s), '[]')
                 from unnest(enum_range(null::public.crm_stage)) s
                 left join (select stage, count(*) n, sum(est_value) v from o group by stage) x on x.stage = s),
    'by_source', (select coalesce(jsonb_agg(jsonb_build_object('key', coalesce(source::text, 'Not set'), 'count', n, 'value', v) order by n desc), '[]')
                  from (select source, count(*) n, sum(est_value) v from o group by source) x),
    'by_vertical', (select coalesce(jsonb_agg(jsonb_build_object('key', coalesce(vertical::text, 'Not set'), 'count', n, 'value', v) order by n desc), '[]')
                    from (select vertical, count(*) n, sum(est_value) v from open_o group by vertical) x),
    'by_delivery_stage', (select coalesce(jsonb_agg(jsonb_build_object('key', s, 'count', coalesce(x.n, 0)) order by s), '[]')
                          from unnest(enum_range(null::public.crm_delivery_stage)) s
                          left join (select stage, count(*) n from d group by stage) x on x.stage = s),
    'issues_by_severity', (select coalesce(jsonb_agg(jsonb_build_object('key', s, 'count', coalesce(x.n, 0)) order by s), '[]')
                           from unnest(enum_range(null::public.crm_severity)) s
                           left join (select severity, count(*) n from i where status <> 'Resolved' group by severity) x on x.severity = s),
    'monthly', (select coalesce(jsonb_agg(jsonb_build_object('month', to_char(m, 'YYYY-MM'),
                  'won', (select count(*) from o where stage = 'Closed Won' and date_trunc('month', closed_at) = m),
                  'won_value', (select coalesce(sum(est_value), 0) from o where stage = 'Closed Won' and date_trunc('month', closed_at) = m),
                  'lost', (select count(*) from o where stage = 'Closed Lost' and date_trunc('month', closed_at) = m),
                  'new', (select count(*) from o where date_trunc('month', entered_on::timestamptz) = m)) order by m), '[]')
                from generate_series(date_trunc('month', now()) - interval '11 months', date_trunc('month', now()), interval '1 month') m),
    'stale_deals', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'account', acc.name, 'title', x.title, 'stage', x.stage, 'updated_at', x.updated_at, 'owner_id', x.owner_id) order by x.updated_at), '[]')
                    from (select * from open_o where updated_at < now() - interval '14 days' order by updated_at limit 10) x
                    join public.crm_accounts acc on acc.id = x.account_id),
    'stale_deals_count', (select count(*) from open_o where updated_at < now() - interval '14 days'),
    'no_next_action', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'account', acc.name, 'title', x.title, 'stage', x.stage, 'owner_id', x.owner_id)), '[]')
                       from (select * from open_o where next_action_date is null or coalesce(btrim(next_action), '') = '' order by updated_at limit 10) x
                       join public.crm_accounts acc on acc.id = x.account_id),
    'no_next_action_count', (select count(*) from open_o where next_action_date is null or coalesce(btrim(next_action), '') = ''),
    'stale_deliveries', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'account', acc.name, 'engagement_type', x.engagement_type, 'stage', x.stage, 'updated_at', x.updated_at) order by x.updated_at), '[]')
                         from (select * from d where stage <> 'Complete' and updated_at < now() - interval '21 days' order by updated_at limit 10) x
                         join public.crm_accounts acc on acc.id = x.account_id),
    'stale_deliveries_count', (select count(*) from d where stage <> 'Complete' and updated_at < now() - interval '21 days'),
    'overdue', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'title', x.title, 'type', x.type, 'due_date', x.due_date, 'assigned_to', x.assigned_to, 'account', acc.name) order by x.due_date), '[]')
                from (select * from public.crm_activities where status = 'Pending' and due_date < current_date order by due_date limit 10) x
                left join public.crm_accounts acc on acc.id = x.account_id),
    'upcoming', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'title', x.title, 'type', x.type, 'due_date', x.due_date, 'due_time', x.due_time, 'assigned_to', x.assigned_to, 'account', acc.name) order by x.due_date, x.due_time nulls last), '[]')
                 from (select * from public.crm_activities where status = 'Pending' and due_date between current_date and current_date + 7 order by due_date, due_time limit 10) x
                 left join public.crm_accounts acc on acc.id = x.account_id),
    'serious_issues', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'account', acc.name, 'severity', x.severity, 'description', left(x.description, 160), 'status', x.status, 'logged_on', x.logged_on) order by x.severity, x.logged_on), '[]')
                       from (select * from i where status <> 'Resolved' and severity in ('Critical', 'High') limit 10) x
                       join public.crm_accounts acc on acc.id = x.account_id),
    'reviews', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'account', acc.name, 'date', x.retainer_review_date, 'owner_id', x.owner_id) order by x.retainer_review_date), '[]')
                from (select * from d where stage <> 'Complete' and retainer_review_date between current_date and current_date + 30 limit 10) x
                join public.crm_accounts acc on acc.id = x.account_id)
  )
  where private.crm_user();
$$;

-- Reports, filtered by date range (when a deal entered the pipeline / an
-- engagement or issue was created), owner and account.
create function public.crm_report(p_from date default null, p_to date default null, p_owner uuid default null, p_account uuid default null)
returns jsonb language sql stable set search_path = '' as $$
  with o as (
    select * from public.crm_opportunities
    where (p_from is null or entered_on >= p_from) and (p_to is null or entered_on <= p_to)
      and (p_owner is null or owner_id = p_owner) and (p_account is null or account_id = p_account)
  ),
  d as (
    select * from public.crm_deliveries
    where (p_from is null or created_at::date >= p_from) and (p_to is null or created_at::date <= p_to)
      and (p_owner is null or owner_id = p_owner) and (p_account is null or account_id = p_account)
  ),
  i as (
    select * from public.crm_issues
    where (p_from is null or logged_on >= p_from) and (p_to is null or logged_on <= p_to)
      and (p_owner is null or assigned_to = p_owner) and (p_account is null or account_id = p_account)
  ),
  a as (
    select * from public.crm_accounts
    where (p_owner is null or owner_id = p_owner) and (p_account is null or id = p_account)
  )
  select jsonb_build_object(
    'sales', jsonb_build_object(
      'by_stage', (select coalesce(jsonb_agg(jsonb_build_object('key', s, 'count', coalesce(x.n, 0), 'value', coalesce(x.v, 0)) order by s), '[]')
                   from unnest(enum_range(null::public.crm_stage)) s left join (select stage, count(*) n, sum(est_value) v from o group by stage) x on x.stage = s),
      'by_owner', (select coalesce(jsonb_agg(jsonb_build_object('key', owner_id, 'count', n, 'open', op, 'won', w, 'value', v) order by n desc), '[]')
                   from (select owner_id, count(*) n, count(*) filter (where stage not in ('Closed Won', 'Closed Lost')) op,
                                count(*) filter (where stage = 'Closed Won') w, sum(est_value) filter (where stage not in ('Closed Lost')) v
                         from o group by owner_id) x),
      'by_source', (select coalesce(jsonb_agg(jsonb_build_object('key', coalesce(source::text, 'Not set'), 'count', n, 'won', w, 'value', v) order by n desc), '[]')
                    from (select source, count(*) n, count(*) filter (where stage = 'Closed Won') w, sum(est_value) v from o group by source) x),
      'by_vertical', (select coalesce(jsonb_agg(jsonb_build_object('key', coalesce(vertical::text, 'Not set'), 'count', n, 'won', w, 'value', v) order by n desc), '[]')
                      from (select vertical, count(*) n, count(*) filter (where stage = 'Closed Won') w, sum(est_value) v from o group by vertical) x),
      'open_value', (select coalesce(sum(est_value), 0) from o where stage not in ('Closed Won', 'Closed Lost')),
      'won', (select count(*) from o where stage = 'Closed Won'),
      'lost', (select count(*) from o where stage = 'Closed Lost'),
      'won_value', (select coalesce(sum(est_value), 0) from o where stage = 'Closed Won'),
      'avg_won_value', (select coalesce(round(avg(est_value) filter (where est_value > 0), 2), 0) from o where stage = 'Closed Won'),
      'lost_reasons', (select coalesce(jsonb_agg(jsonb_build_object('key', coalesce(close_reason::text, 'Not given'), 'count', n) order by n desc), '[]')
                       from (select close_reason, count(*) n from o where stage = 'Closed Lost' group by close_reason) x),
      'monthly', (select coalesce(jsonb_agg(jsonb_build_object('month', m, 'won', w, 'won_value', v, 'lost', l) order by m), '[]')
                  from (select to_char(date_trunc('month', closed_at), 'YYYY-MM') m,
                               count(*) filter (where stage = 'Closed Won') w,
                               coalesce(sum(est_value) filter (where stage = 'Closed Won'), 0) v,
                               count(*) filter (where stage = 'Closed Lost') l
                        from o where closed_at is not null group by 1) x)
    ),
    'delivery', jsonb_build_object(
      'by_stage', (select coalesce(jsonb_agg(jsonb_build_object('key', s, 'count', coalesce(x.n, 0)) order by s), '[]')
                   from unnest(enum_range(null::public.crm_delivery_stage)) s left join (select stage, count(*) n from d group by stage) x on x.stage = s),
      'by_owner', (select coalesce(jsonb_agg(jsonb_build_object('key', owner_id, 'count', n, 'active', act) order by n desc), '[]')
                   from (select owner_id, count(*) n, count(*) filter (where stage <> 'Complete') act from d group by owner_id) x),
      'by_type', (select coalesce(jsonb_agg(jsonb_build_object('key', coalesce(engagement_type::text, 'Not set'), 'count', n) order by n desc), '[]')
                  from (select engagement_type, count(*) n from d group by engagement_type) x),
      'completed', (select count(*) from d where stage = 'Complete'),
      'stale', (select count(*) from d where stage <> 'Complete' and updated_at < now() - interval '21 days'),
      'reviews', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'account', acc.name, 'date', x.retainer_review_date) order by x.retainer_review_date), '[]')
                  from (select * from d where stage <> 'Complete' and retainer_review_date >= current_date order by retainer_review_date limit 20) x
                  join public.crm_accounts acc on acc.id = x.account_id)
    ),
    'customers', jsonb_build_object(
      'by_status', (select coalesce(jsonb_agg(jsonb_build_object('key', s, 'count', coalesce(x.n, 0)) order by s), '[]')
                    from unnest(enum_range(null::public.crm_account_status)) s left join (select status, count(*) n from a where archived_at is null group by status) x on x.status = s),
      'total', (select count(*) from a where archived_at is null),
      'new', (select count(*) from a where (p_from is null or created_at::date >= p_from) and (p_to is null or created_at::date <= p_to)),
      'most_active', (select coalesce(jsonb_agg(jsonb_build_object('id', x.account_id, 'name', acc.name, 'open', x.n, 'value', x.v) order by x.n desc, x.v desc), '[]')
                      from (select account_id, count(*) n, sum(est_value) v from o where stage not in ('Closed Won', 'Closed Lost') group by account_id order by count(*) desc limit 10) x
                      join public.crm_accounts acc on acc.id = x.account_id),
      'engagement', (select coalesce(jsonb_agg(jsonb_build_object('id', acc.id, 'name', acc.name, 'last', acc.last_interaction_at,
                       'activities', (select count(*) from public.crm_activities ac where ac.account_id = acc.id and ac.status = 'Completed')) order by acc.last_interaction_at desc nulls last), '[]')
                     from (select * from a where archived_at is null order by last_interaction_at desc nulls last limit 15) acc)
    ),
    'issues', jsonb_build_object(
      'by_severity', (select coalesce(jsonb_agg(jsonb_build_object('key', s, 'count', coalesce(x.n, 0), 'open', coalesce(x.op, 0)) order by s), '[]')
                      from unnest(enum_range(null::public.crm_severity)) s
                      left join (select severity, count(*) n, count(*) filter (where status <> 'Resolved') op from i group by severity) x on x.severity = s),
      'by_status', (select coalesce(jsonb_agg(jsonb_build_object('key', s, 'count', coalesce(x.n, 0)) order by s), '[]')
                    from unnest(enum_range(null::public.crm_issue_status)) s left join (select status, count(*) n from i group by status) x on x.status = s),
      'by_source', (select coalesce(jsonb_agg(jsonb_build_object('key', coalesce(source::text, 'Not set'), 'count', n) order by n desc), '[]')
                    from (select source, count(*) n from i group by source) x),
      'by_assignee', (select coalesce(jsonb_agg(jsonb_build_object('key', assigned_to, 'count', n, 'open', op) order by n desc), '[]')
                      from (select assigned_to, count(*) n, count(*) filter (where status <> 'Resolved') op from i group by assigned_to) x),
      'avg_days_to_resolve', (select round(avg(resolved_on - logged_on)::numeric, 1) from i where status = 'Resolved' and resolved_on is not null),
      'resolution_by_severity', (select coalesce(jsonb_agg(jsonb_build_object('key', severity, 'days', d, 'count', n) order by severity), '[]')
                                 from (select severity, round(avg(resolved_on - logged_on)::numeric, 1) d, count(*) n from i where status = 'Resolved' and resolved_on is not null group by severity) x)
    )
  )
  where private.crm_user();
$$;

-- Workbook import: everything in one go (all or nothing), as the signed-in
-- person, so all the rules above apply. Accounts are matched to existing ones
-- by name (crm_name_key); contacts by account + name. Returns what happened.
create function public.crm_import(p_data jsonb)
returns jsonb language plpgsql set search_path = '' as $$
declare
  r jsonb;
  acct_ids jsonb := '{}'::jsonb;      -- client key -> account id
  contact_ids jsonb := '{}'::jsonb;   -- client key -> contact id
  opp_ids jsonb := '{}'::jsonb;       -- client key -> opportunity id
  aid uuid;
  cid uuid;
  oid uuid;
  made jsonb := jsonb_build_object('accounts_new', 0, 'accounts_matched', 0, 'contacts_new', 0, 'contacts_matched', 0,
                                   'opportunities', 0, 'deliveries', 0, 'issues', 0);
begin
  if not private.crm_user() then
    raise exception 'You don''t have access to the CRM.' using errcode = '42501';
  end if;

  for r in select * from jsonb_array_elements(coalesce(p_data->'accounts', '[]')) loop
    select a.id into aid from public.crm_accounts a where a.name_key = public.crm_name_key(r->>'name') order by a.archived_at nulls first, a.created_at limit 1;
    if aid is null then
      insert into public.crm_accounts (name, vertical, status, owner_id)
      values (btrim(r->>'name'), (r->>'vertical')::public.crm_vertical,
              coalesce((r->>'status')::public.crm_account_status, 'Prospect'), (r->>'owner_id')::uuid)
      returning id into aid;
      made := jsonb_set(made, '{accounts_new}', to_jsonb((made->>'accounts_new')::int + 1));
    else
      -- An existing prospect that's now won becomes a customer; nothing else is overwritten.
      if r->>'status' = 'Active Customer' then
        update public.crm_accounts set status = 'Active Customer' where id = aid and status = 'Prospect';
      end if;
      made := jsonb_set(made, '{accounts_matched}', to_jsonb((made->>'accounts_matched')::int + 1));
    end if;
    acct_ids := acct_ids || jsonb_build_object(r->>'key', aid);
  end loop;

  for r in select * from jsonb_array_elements(coalesce(p_data->'contacts', '[]')) loop
    aid := (acct_ids->>(r->>'account'))::uuid;
    select c.id into cid from public.crm_contacts c
    where c.account_id = aid and lower(btrim(c.first_name || ' ' || c.last_name)) = lower(btrim(coalesce(r->>'first_name', '') || ' ' || coalesce(r->>'last_name', '')))
    limit 1;
    if cid is null then
      insert into public.crm_contacts (account_id, first_name, last_name, role, owner_id, decision_maker)
      values (aid, coalesce(r->>'first_name', ''), coalesce(r->>'last_name', ''), nullif(r->>'role', ''), (r->>'owner_id')::uuid,
              coalesce((r->>'decision_maker')::boolean, false))
      returning id into cid;
      made := jsonb_set(made, '{contacts_new}', to_jsonb((made->>'contacts_new')::int + 1));
    else
      made := jsonb_set(made, '{contacts_matched}', to_jsonb((made->>'contacts_matched')::int + 1));
    end if;
    contact_ids := contact_ids || jsonb_build_object(r->>'key', cid);
  end loop;

  for r in select * from jsonb_array_elements(coalesce(p_data->'opportunities', '[]')) loop
    insert into public.crm_opportunities (account_id, title, source, vertical, wedge_fit, qualification, stage, owner_id,
      one_off_value, recurring_value, recurring_period, value_note, entered_on, next_action, next_action_date, close_reason, notes, updated_at)
    values ((acct_ids->>(r->>'account'))::uuid, nullif(r->>'title', ''),
      (r->>'source')::public.crm_source, (r->>'vertical')::public.crm_vertical, (r->>'wedge_fit')::public.crm_wedge,
      (r->>'qualification')::public.crm_qualification, coalesce((r->>'stage')::public.crm_stage, 'Lead Sourced'),
      (r->>'owner_id')::uuid, (r->>'one_off_value')::numeric, (r->>'recurring_value')::numeric,
      (r->>'recurring_period')::public.crm_period, nullif(r->>'value_note', ''),
      coalesce((r->>'entered_on')::date, current_date), nullif(r->>'next_action', ''), (r->>'next_action_date')::date,
      (r->>'close_reason')::public.crm_close_reason, nullif(r->>'notes', ''),
      coalesce((r->>'updated_on')::date::timestamptz, now()))
    returning id into oid;
    if r ? 'contact' and (contact_ids->>(r->>'contact')) is not null then
      insert into public.crm_opportunity_contacts (opportunity_id, contact_id, is_primary)
      values (oid, (contact_ids->>(r->>'contact'))::uuid, true);
    end if;
    opp_ids := opp_ids || jsonb_build_object(r->>'key', oid);
    made := jsonb_set(made, '{opportunities}', to_jsonb((made->>'opportunities')::int + 1));
  end loop;

  for r in select * from jsonb_array_elements(coalesce(p_data->'deliveries', '[]')) loop
    insert into public.crm_deliveries (account_id, opportunity_id, engagement_type, owner_id, handoff_date, kickoff_date, stage,
      retainer_review_date, proposal_template_ver, sow_template_ver, distributor, order_date, confirmed_lead_time, installer,
      install_date, warranty_commissioned, notes, updated_at)
    values ((acct_ids->>(r->>'account'))::uuid, (opp_ids->>(r->>'opportunity'))::uuid,
      (r->>'engagement_type')::public.crm_engagement, (r->>'owner_id')::uuid, (r->>'handoff_date')::date, (r->>'kickoff_date')::date,
      coalesce((r->>'stage')::public.crm_delivery_stage, 'Onboarding'), (r->>'retainer_review_date')::date,
      nullif(r->>'proposal_template_ver', ''), nullif(r->>'sow_template_ver', ''), (r->>'distributor')::public.crm_distributor,
      (r->>'order_date')::date, nullif(r->>'confirmed_lead_time', ''), nullif(r->>'installer', ''), (r->>'install_date')::date,
      (r->>'warranty_commissioned')::public.crm_yes_no, nullif(r->>'notes', ''), coalesce((r->>'updated_on')::date::timestamptz, now()));
    made := jsonb_set(made, '{deliveries}', to_jsonb((made->>'deliveries')::int + 1));
  end loop;

  for r in select * from jsonb_array_elements(coalesce(p_data->'issues', '[]')) loop
    insert into public.crm_issues (account_id, logged_on, severity, description, source, assigned_to, status, resolution_notes, resolved_on)
    values ((acct_ids->>(r->>'account'))::uuid, coalesce((r->>'logged_on')::date, current_date),
      coalesce((r->>'severity')::public.crm_severity, 'Medium'), r->>'description', (r->>'source')::public.crm_issue_source,
      (r->>'assigned_to')::uuid, coalesce((r->>'status')::public.crm_issue_status, 'Open'), nullif(r->>'resolution_notes', ''),
      (r->>'resolved_on')::date);
    made := jsonb_set(made, '{issues}', to_jsonb((made->>'issues')::int + 1));
  end loop;

  return made;
end;
$$;

-- Project page: the customers linked to a project (and through its deals and
-- deliveries), for CRM users who can open the project.
create function public.crm_project_customers(p_project uuid)
returns table (account_id uuid, name text, status public.crm_account_status, open_deals int, active_deliveries int, open_issues int)
language sql stable set search_path = '' as $$
  select a.id, a.name, a.status,
    (select count(*)::int from public.crm_opportunities o where o.account_id = a.id and o.stage not in ('Closed Won', 'Closed Lost')),
    (select count(*)::int from public.crm_deliveries d where d.account_id = a.id and d.stage <> 'Complete'),
    (select count(*)::int from public.crm_issues i where i.account_id = a.id and i.status <> 'Resolved')
  from public.crm_accounts a
  where private.crm_user() and private.can_access_project(p_project) and a.id in (
    select ap.account_id from public.crm_account_projects ap where ap.project_id = p_project
    union select o.account_id from public.crm_opportunity_projects op join public.crm_opportunities o on o.id = op.opportunity_id where op.project_id = p_project
    union select d.account_id from public.crm_delivery_projects dp join public.crm_deliveries d on d.id = dp.delivery_id where dp.project_id = p_project
    union select i.account_id from public.crm_issues i where i.project_id = p_project)
  order by a.name;
$$;

revoke execute on function public.crm_similar_accounts(text), public.crm_remind_me(), public.crm_dashboard(),
  public.crm_report(date, date, uuid, uuid), public.crm_import(jsonb), public.crm_project_customers(uuid) from public, anon;
grant execute on function public.crm_similar_accounts(text), public.crm_remind_me(), public.crm_dashboard(),
  public.crm_report(date, date, uuid, uuid), public.crm_import(jsonb), public.crm_project_customers(uuid) to authenticated;
