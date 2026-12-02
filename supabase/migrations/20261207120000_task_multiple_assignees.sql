-- To-dos for several people, with alerts.
--
-- 1. tasks.assignee_ids: everyone a to-do is for (in the order they were added). The old single
--    tasks.assignee_id is kept in step (it's the first person), so anything still using it, for
--    example a browser that hasn't reloaded since this was deployed, keeps working.
-- 2. Everyone on a to-do must be able to open its project; taken off the project (or no longer
--    an admin), they're taken off its to-dos.
-- 3. Alerts (the Notifications page, badges and pop-ups):
--    - each person added to a to-do is told ("Sam gave you a to-do");
--    - when its status changes (started, blocked, done, reopened), the person who added it and
--      everyone it's for are told. Nobody is told about their own change.

-- ---------------------------------------------------------------- 1. the column
alter table public.tasks add column assignee_ids uuid[] not null default '{}';
update public.tasks set assignee_ids = array[assignee_id] where assignee_id is not null;
alter table public.tasks add constraint tasks_assignee_ids_check
  check (array_position(assignee_ids, null) is null and cardinality(assignee_ids) <= 25);
create index tasks_assignee_ids_idx on public.tasks using gin (assignee_ids);

-- Keeps both columns in step. Runs before the other "before" triggers (names run in order).
create function private.sync_task_assignees()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.assignee_ids is not distinct from old.assignee_ids
     and new.assignee_id is distinct from old.assignee_id then
    -- Only the old single column was changed: swap that one person, keep the others.
    new.assignee_ids := array_remove(old.assignee_ids, old.assignee_id);
    if new.assignee_id is not null then
      new.assignee_ids := array[new.assignee_id] || new.assignee_ids;
    end if;
  elsif tg_op = 'INSERT' and cardinality(new.assignee_ids) = 0 and new.assignee_id is not null then
    new.assignee_ids := array[new.assignee_id];
  end if;
  -- No one twice, first-added first.
  new.assignee_ids := coalesce((
    select array_agg(u order by first)
      from (select u, min(i) as first from unnest(new.assignee_ids) with ordinality as x(u, i) where u is not null group by u) d
  ), '{}');
  new.assignee_id := new.assignee_ids[1];
  return new;
end;
$$;
create trigger tasks_assignees_sync
  before insert or update on public.tasks
  for each row execute function private.sync_task_assignees();

-- ---------------------------------------------------------------- 2. who can be on a to-do
create or replace function private.check_task_assignee()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  u uuid;
begin
  foreach u in array new.assignee_ids loop
    if not private.user_can_open_project(u, new.project_id) then
      raise exception 'Someone you picked can''t open this project, so the to-do can''t be for them.'
        using errcode = 'check_violation';
    end if;
  end loop;
  return new;
end;
$$;
drop trigger tasks_check_assignee on public.tasks;
create trigger tasks_check_assignee
  before insert or update of assignee_id, assignee_ids, project_id on public.tasks
  for each row execute function private.check_task_assignee();

create or replace function private.unassign_removed_member()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.tasks
     set assignee_ids = array_remove(assignee_ids, old.user_id)
   where project_id = old.project_id
     and old.user_id = any (assignee_ids)
     and not private.user_can_open_project(old.user_id, old.project_id);
  return old;
end;
$$;

create or replace function private.unassign_former_admin()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.tasks t
     set assignee_ids = array_remove(t.assignee_ids, new.id)
   where new.id = any (t.assignee_ids)
     and not exists (select 1 from public.project_members m where m.project_id = t.project_id and m.user_id = new.id);
  return new;
end;
$$;

-- ---------------------------------------------------------------- 3. alerts
alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in (
  'task_assigned', 'task_done', 'task_started', 'task_blocked', 'task_reopened',
  'mention', 'added_to_chat',
  'crm_assigned', 'crm_handoff', 'crm_issue', 'crm_due', 'crm_review'));

create or replace function private.task_notifications()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := (select auth.uid());
  kind text;
begin
  -- Newly on the to-do (and it isn't done): "X gave you a to-do".
  if new.completed_at is null then
    insert into public.notifications (user_id, kind, actor_id, project_id, task_id, title)
    select u, 'task_assigned', actor, new.project_id, new.id, new.title
      from unnest(new.assignee_ids) as u
     where u is distinct from actor
       and (tg_op = 'INSERT' or not (u = any (old.assignee_ids)));
  end if;

  -- Its status changed: tell whoever added it and everyone it's for.
  if tg_op = 'UPDATE' then
    if new.completed_at is not null and old.completed_at is null then
      kind := 'task_done';
    elsif new.completed_at is null and old.completed_at is not null then
      kind := 'task_reopened';
    elsif new.status is distinct from old.status and new.status = 'in_progress' then
      kind := 'task_started';
    elsif new.status is distinct from old.status and new.status = 'blocked' then
      kind := 'task_blocked';
    end if;
    if kind is not null then
      insert into public.notifications (user_id, kind, actor_id, project_id, task_id, title)
      select distinct u, kind, actor, new.project_id, new.id, new.title
        from unnest(array[new.created_by] || new.assignee_ids) as u
       where u is not null and u is distinct from actor
         -- Someone just added to it already got "gave you a to-do".
         and (kind <> 'task_reopened' or u = any (old.assignee_ids) or u = new.created_by);
    end if;
  end if;
  return null;
end;
$$;

revoke execute on function private.sync_task_assignees() from public, anon, authenticated;
