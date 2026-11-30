-- =============================================================================
-- ProjectHub — migration 22: to-do status (Open / In progress / Blocked / Done)
--
-- The Tasks tab is now a board with a column per status. A to-do's day
-- (scheduled_date) is now shown as its due date.
--
-- "Done" and completed_at always agree: ticking a to-do off (anywhere: Home,
-- the calendar, the Claude connector) moves it to Done, and moving it out of
-- Done un-ticks it. A trigger keeps them in step, so older code that only
-- sets completed_at keeps working.
-- =============================================================================

create type public.task_status as enum ('open', 'in_progress', 'blocked', 'done');

alter table public.tasks add column status public.task_status not null default 'open';
update public.tasks set status = 'done' where completed_at is not null;

create index tasks_project_status_idx on public.tasks (project_id, status);

create function private.tasks_sync_status()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.completed_at is not null then
      new.status := 'done';
    elsif new.status = 'done' then
      new.completed_at := now();
    end if;
  elsif new.status is distinct from old.status then
    -- The status was changed: it decides.
    if new.status = 'done' then
      new.completed_at := coalesce(new.completed_at, old.completed_at, now());
    else
      new.completed_at := null;
    end if;
  elsif new.completed_at is distinct from old.completed_at then
    -- Only ticked / un-ticked: un-ticking a done to-do reopens it.
    if new.completed_at is not null then
      new.status := 'done';
    elsif old.status = 'done' then
      new.status := 'open';
    end if;
  end if;
  return new;
end;
$$;

create trigger tasks_sync_status
  before insert or update on public.tasks
  for each row execute function private.tasks_sync_status();
