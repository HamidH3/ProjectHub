-- The CRM through the Claude connector, for the people an admin chooses.
--
-- profiles.can_use_crm_connector ("CRM in Claude" on the People page) can only be changed by an
-- admin. A request that comes through the Claude connector (its token carries the app's
-- client_id; website sign-ins don't) only counts as a CRM user if the person is an admin, or has
-- both CRM access and this switch. Every CRM rule already goes through private.crm_user(), so this
-- one change covers all CRM tables and functions: without the switch, Claude can't read or change
-- a single CRM row, whatever it asks.

alter table public.profiles add column can_use_crm_connector boolean not null default false;

comment on column public.profiles.can_use_crm_connector is
  'Lets this person use the CRM through the Claude connector (needs can_use_crm too). Admins only can change it.';

-- Only admins change what someone is allowed to do.
create or replace function private.protect_permissions()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is not null
     and not private.is_admin()
     and (new.can_create_projects is distinct from old.can_create_projects
          or new.can_use_meeting_bot is distinct from old.can_use_meeting_bot
          or new.can_use_crm is distinct from old.can_use_crm
          or new.can_use_crm_connector is distinct from old.can_use_crm_connector) then
    raise exception 'Only an admin can change what someone is allowed to do.' using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$$;
drop trigger profiles_protect_permissions on public.profiles;
create trigger profiles_protect_permissions
  before update of can_create_projects, can_use_meeting_bot, can_use_crm, can_use_crm_connector on public.profiles
  for each row execute function private.protect_permissions();

-- Is this request coming through the Claude connector?
create function private.via_connector()
returns boolean language sql stable set search_path = '' as $$
  select coalesce((select auth.jwt() ->> 'client_id'), '') <> '';
$$;

-- The caller may use the CRM: on the website with CRM access; through Claude only with the switch.
create or replace function private.crm_user()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles p
     where p.id = (select auth.uid())
       and (p.role = 'admin' or p.can_use_crm)
       and (not private.via_connector() or p.role = 'admin' or p.can_use_crm_connector)
  );
$$;

revoke execute on function private.via_connector() from public, anon;
grant execute on function private.via_connector() to authenticated;

-- Taking someone's CRM access away also takes away CRM in Claude.
create function private.crm_connector_follows_crm()
returns trigger language plpgsql set search_path = '' as $$
begin
  if not new.can_use_crm then
    new.can_use_crm_connector := false;
  end if;
  return new;
end;
$$;
create trigger profiles_crm_connector_follows_crm
  before insert or update of can_use_crm, can_use_crm_connector on public.profiles
  for each row execute function private.crm_connector_follows_crm();
