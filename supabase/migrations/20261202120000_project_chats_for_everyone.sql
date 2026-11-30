-- =============================================================================
-- ProjectHub — migration 24: project chats reach everyone straight away
--
-- 1. A project's chat includes everyone who can open the project: its members
--    AND the admins (admins can open every project). Before, admins who weren't
--    listed on the project only joined when they opened the chat themselves.
--    Someone made admin joins every project chat; someone who stops being admin
--    leaves the ones for projects they aren't on.
-- 2. Starting a project chat, or being added to one or to a group, sends a
--    notification ("Sam added you to a chat: Chatoo Opticians") so people know
--    it's there, even before the first message.
-- =============================================================================

-- Project chat: members + admins.
create or replace function public.open_project_chat(p_project uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  chat uuid;
begin
  if me is null or not private.can_access_project(p_project) then
    raise exception 'You can''t open that project.' using errcode = '42501';
  end if;
  select id into chat from public.conversations where project_id = p_project;
  if chat is null then
    insert into public.conversations (kind, project_id, created_by) values ('project', p_project, me)
    on conflict (project_id) do nothing returning id into chat;
    if chat is null then
      select id into chat from public.conversations where project_id = p_project;
    else
      -- You first (so you're the one who "added" everyone else), then everyone else.
      insert into public.conversation_members (conversation_id, user_id) values (chat, me) on conflict do nothing;
      insert into public.conversation_members (conversation_id, user_id)
      select chat, u from (
        select pm.user_id as u from public.project_members pm where pm.project_id = p_project
        union
        select p.id from public.profiles p where p.role = 'admin'
      ) everyone
      on conflict do nothing;
    end if;
  end if;
  insert into public.conversation_members (conversation_id, user_id) values (chat, me) on conflict do nothing;
  return chat;
end;
$$;

-- Notify on being added to a group OR a project chat (not when you add yourself).
create or replace function private.chat_member_added()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  chat public.conversations;
  name text;
begin
  select * into chat from public.conversations where id = new.conversation_id;
  if chat.kind = 'direct' or new.user_id is not distinct from (select auth.uid()) then
    return null;
  end if;
  name := coalesce(chat.title, (select p.name from public.projects p where p.id = chat.project_id), 'a chat');
  insert into public.notifications (user_id, kind, actor_id, project_id, conversation_id, title)
  values (new.user_id, 'added_to_chat', (select auth.uid()), chat.project_id, new.conversation_id, left(name, 300));
  return null;
end;
$$;

-- Taken off a project: leave its chat, unless you're an admin (admins can open every project).
create or replace function private.project_chat_sync()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    insert into public.conversation_members (conversation_id, user_id)
    select c.id, new.user_id from public.conversations c where c.project_id = new.project_id
    on conflict do nothing;
    return new;
  else
    delete from public.conversation_members cm
    using public.conversations c
    where c.project_id = old.project_id and cm.conversation_id = c.id and cm.user_id = old.user_id
      and not exists (select 1 from public.profiles p where p.id = old.user_id and p.role = 'admin');
    return old;
  end if;
end;
$$;

-- Admin role changes: join or leave project chats to match.
create function private.project_chats_follow_role()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.role = 'admin' and old.role is distinct from 'admin' then
    insert into public.conversation_members (conversation_id, user_id)
    select c.id, new.id from public.conversations c where c.kind = 'project'
    on conflict do nothing;
  elsif old.role = 'admin' and new.role is distinct from 'admin' then
    delete from public.conversation_members cm
    using public.conversations c
    where cm.conversation_id = c.id and c.kind = 'project' and cm.user_id = new.id
      and not exists (select 1 from public.project_members pm where pm.project_id = c.project_id and pm.user_id = new.id);
  end if;
  return null;
end;
$$;
create trigger profiles_project_chats_follow_role
  after update of role on public.profiles
  for each row execute function private.project_chats_follow_role();

-- Project chats that already exist: add the admins (no notifications for this catch-up).
alter table public.conversation_members disable trigger chat_member_added;
insert into public.conversation_members (conversation_id, user_id)
select c.id, p.id from public.conversations c cross join public.profiles p
where c.kind = 'project' and p.role = 'admin'
on conflict do nothing;
alter table public.conversation_members enable trigger chat_member_added;
