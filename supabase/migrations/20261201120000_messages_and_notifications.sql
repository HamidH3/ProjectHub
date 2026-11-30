-- =============================================================================
-- ProjectHub — migration 23: end-to-end encrypted messages, and notifications
--
-- MESSAGES (the Messages tab) are end-to-end encrypted: they are encrypted in
-- the sender's browser and only decrypted in the browsers of the people in the
-- chat. This database (and anyone who can read it, including the site's owner)
-- only ever sees scrambled text. How it works:
--
--   user_keys            each person's PUBLIC key (anyone signed in may read
--                        it, so they can encrypt for that person)
--   key_backups          each person's PRIVATE key, locked with their messages
--                        passphrase in their own browser before it's stored.
--                        Only that person can read their row; without the
--                        passphrase it's useless.
--   conversations        direct chats, group chats, and one chat per project
--                        (whose members follow the project's members)
--   conversation_members who is in each chat, when they last read it
--   conversation_key_versions / conversation_keys
--                        each chat has a secret key (renewed when someone
--                        leaves). It is stored once per member, locked for
--                        that member's public key.
--   messages             the encrypted messages (who sent them and when is
--                        not encrypted; what they say, and attachments, are)
--   message_reactions    encrypted reactions
--   storage: message-files  encrypted attachments (private bucket)
--
-- NOTIFICATIONS (the bell): a to-do was assigned to you, a to-do you made or
-- were given was finished, someone @mentioned you, you were added to a group.
-- They're written only by the database itself (triggers), never by browsers.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Keys
-- ---------------------------------------------------------------------------
create table public.user_keys (
  user_id    uuid not null references public.profiles (id) on delete cascade,
  version    int  not null check (version > 0),
  public_key text not null check (char_length(public_key) between 60 and 400),
  created_at timestamptz not null default now(),
  primary key (user_id, version)
);

create table public.key_backups (
  user_id               uuid primary key references public.profiles (id) on delete cascade,
  version               int  not null check (version > 0),
  encrypted_private_key text not null check (char_length(encrypted_private_key) <= 2000),
  iv                    text not null check (char_length(iv) <= 40),
  salt                  text not null check (char_length(salt) <= 60),
  iterations            int  not null check (iterations between 100000 and 10000000),
  updated_at            timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Chats
-- ---------------------------------------------------------------------------
create table public.conversations (
  id              uuid primary key default gen_random_uuid(),
  kind            text not null check (kind in ('direct', 'group', 'project')),
  title           text check (char_length(title) between 1 and 80),
  project_id      uuid unique references public.projects (id) on delete cascade,
  direct_pair     text unique,                        -- "<smaller id>:<larger id>"
  created_by      uuid references public.profiles (id) on delete set null,
  created_at      timestamptz not null default now(),
  last_message_at timestamptz,
  min_key_version int not null default 1,             -- messages must use this key or newer
  check ((kind = 'project') = (project_id is not null)),
  check ((kind = 'direct') = (direct_pair is not null)),
  check (kind <> 'group' or title is not null)
);

create table public.conversation_members (
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  user_id         uuid not null references public.profiles (id) on delete cascade,
  role            text not null default 'member' check (role in ('admin', 'member')),
  joined_at       timestamptz not null default now(),
  last_read_at    timestamptz not null default now(),
  muted           boolean not null default false,
  primary key (conversation_id, user_id)
);
create index conversation_members_user_idx on public.conversation_members (user_id);

create table public.conversation_key_versions (
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  version         int  not null check (version > 0),
  created_by      uuid references public.profiles (id) on delete set null,
  created_at      timestamptz not null default now(),
  primary key (conversation_id, version)
);

create table public.conversation_keys (
  conversation_id uuid not null,
  version         int  not null,
  user_id         uuid not null references public.profiles (id) on delete cascade,  -- who can unlock it
  recipient_key   int  not null,                                                    -- with which of their keys
  wrapped_key     text not null check (char_length(wrapped_key) <= 200),
  iv              text not null check (char_length(iv) <= 40),
  wrapped_by      uuid not null references public.profiles (id) on delete cascade,
  wrapped_by_key  int  not null,
  created_at      timestamptz not null default now(),
  primary key (conversation_id, version, user_id, recipient_key),
  foreign key (conversation_id, version) references public.conversation_key_versions (conversation_id, version) on delete cascade
);

create table public.messages (
  id              uuid primary key,                 -- chosen by the sender's browser (part of the encryption)
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  sender_id       uuid references public.profiles (id) on delete set null,
  key_version     int  not null,
  iv              text not null check (char_length(iv) <= 40),
  ciphertext      text check (char_length(ciphertext) <= 200000),   -- null once deleted
  reply_to        uuid references public.messages (id) on delete set null,
  mentions        uuid[] not null default '{}' check (cardinality(mentions) <= 50),
  created_at      timestamptz not null default now(),
  edited_at       timestamptz,
  deleted_at      timestamptz,
  updated_at      timestamptz not null default now()
);
create index messages_conversation_time_idx on public.messages (conversation_id, created_at);
create index messages_conversation_updated_idx on public.messages (conversation_id, updated_at);

create table public.message_reactions (
  message_id      uuid not null references public.messages (id) on delete cascade,
  user_id         uuid not null references public.profiles (id) on delete cascade,
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  key_version     int  not null,
  iv              text not null check (char_length(iv) <= 40),
  ciphertext      text not null check (char_length(ciphertext) <= 400),
  updated_at      timestamptz not null default now(),
  primary key (message_id, user_id)
);
create index message_reactions_conversation_idx on public.message_reactions (conversation_id, updated_at);

-- ---------------------------------------------------------------------------
-- Notifications
-- ---------------------------------------------------------------------------
create table public.notifications (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references public.profiles (id) on delete cascade,
  kind            text not null check (kind in ('task_assigned', 'task_done', 'mention', 'added_to_chat')),
  actor_id        uuid references public.profiles (id) on delete set null,
  project_id      uuid references public.projects (id) on delete cascade,
  task_id         uuid references public.tasks (id) on delete cascade,
  conversation_id uuid references public.conversations (id) on delete cascade,
  message_id      uuid references public.messages (id) on delete cascade,
  title           text not null check (char_length(title) <= 300),
  created_at      timestamptz not null default now(),
  read_at         timestamptz
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);
create index notifications_unread_idx on public.notifications (user_id) where read_at is null;

-- ---------------------------------------------------------------------------
-- Helpers (private schema, run with the database's rights, yes/no answers)
-- ---------------------------------------------------------------------------
create function private.is_chat_member(p_conversation uuid, p_user uuid default null)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.conversation_members
    where conversation_id = p_conversation and user_id = coalesce(p_user, (select auth.uid()))
  );
$$;

create function private.is_chat_admin(p_conversation uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.conversation_members
    where conversation_id = p_conversation and user_id = (select auth.uid()) and role = 'admin'
  );
$$;

-- Storage paths are "<conversation id>/<message id>/<file id>".
create function private.chat_from_path(p_name text)
returns uuid language plpgsql immutable set search_path = '' as $$
begin
  return split_part(p_name, '/', 1)::uuid;
exception when invalid_text_representation then
  return null;
end;
$$;

create function private.sent_message_in_path(p_name text)
returns boolean language plpgsql stable security definer set search_path = '' as $$
begin
  return exists (
    select 1 from public.messages
    where id = split_part(p_name, '/', 2)::uuid and sender_id = (select auth.uid())
  );
exception when invalid_text_representation then
  return false;
end;
$$;

-- You can message people you share a project with, and admins (and admins can
-- message everyone).
create function private.can_message(p_other uuid)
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
    );
$$;

revoke execute on function private.is_chat_member(uuid, uuid), private.is_chat_admin(uuid),
  private.chat_from_path(text), private.sent_message_in_path(text), private.can_message(uuid) from public, anon;
grant execute on function private.is_chat_member(uuid, uuid), private.is_chat_admin(uuid),
  private.chat_from_path(text), private.sent_message_in_path(text), private.can_message(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Permissions and rules
-- ---------------------------------------------------------------------------
alter table public.user_keys                  enable row level security;
alter table public.key_backups                enable row level security;
alter table public.conversations              enable row level security;
alter table public.conversation_members       enable row level security;
alter table public.conversation_key_versions  enable row level security;
alter table public.conversation_keys          enable row level security;
alter table public.messages                   enable row level security;
alter table public.message_reactions          enable row level security;
alter table public.notifications              enable row level security;

revoke all on public.user_keys, public.key_backups, public.conversations, public.conversation_members,
  public.conversation_key_versions, public.conversation_keys, public.messages, public.message_reactions,
  public.notifications from anon, authenticated;
grant all on public.user_keys, public.key_backups, public.conversations, public.conversation_members,
  public.conversation_key_versions, public.conversation_keys, public.messages, public.message_reactions,
  public.notifications to service_role;

grant select, insert on public.user_keys to authenticated;
grant select, insert, update on public.key_backups to authenticated;
grant select on public.conversations to authenticated;
grant select on public.conversation_members to authenticated;
grant update (last_read_at, muted) on public.conversation_members to authenticated;
grant select, insert on public.conversation_key_versions to authenticated;
grant select, insert on public.conversation_keys to authenticated;
grant select on public.messages to authenticated;
grant insert (id, conversation_id, key_version, iv, ciphertext, reply_to, mentions) on public.messages to authenticated;
grant update (key_version, iv, ciphertext, edited_at, deleted_at) on public.messages to authenticated;
grant select, insert, update, delete on public.message_reactions to authenticated;
grant select, delete on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;

-- Public keys: anyone signed in can read them; you add your own.
create policy "user keys: read" on public.user_keys for select to authenticated using (true);
create policy "user keys: add your own" on public.user_keys for insert to authenticated
  with check (user_id = (select auth.uid()));

-- Your locked private key: only yours.
create policy "key backup: your own" on public.key_backups for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy "chats: members read" on public.conversations for select to authenticated
  using (private.is_chat_member(id));

create policy "chat members: members read" on public.conversation_members for select to authenticated
  using (private.is_chat_member(conversation_id));
create policy "chat members: update your own" on public.conversation_members for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy "chat key versions: members read" on public.conversation_key_versions for select to authenticated
  using (private.is_chat_member(conversation_id));
-- A new key is always the next number, made by a member.
create policy "chat key versions: members add the next" on public.conversation_key_versions for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and private.is_chat_member(conversation_id)
    and version = coalesce((select max(v.version) from public.conversation_key_versions v
                            where v.conversation_id = conversation_key_versions.conversation_id), 0) + 1
  );

create policy "chat keys: members read" on public.conversation_keys for select to authenticated
  using (private.is_chat_member(conversation_id));
-- Members lock the chat key for other members (and themselves).
create policy "chat keys: members share with members" on public.conversation_keys for insert to authenticated
  with check (
    wrapped_by = (select auth.uid())
    and private.is_chat_member(conversation_id)
    and private.is_chat_member(conversation_id, user_id)
  );

create policy "messages: members read" on public.messages for select to authenticated
  using (private.is_chat_member(conversation_id));
-- Send: in your chats, as yourself, with a current key that you hold.
create policy "messages: members send" on public.messages for insert to authenticated
  with check (
    private.is_chat_member(conversation_id)
    and key_version >= (select c.min_key_version from public.conversations c where c.id = conversation_id)
    and exists (select 1 from public.conversation_keys k
                where k.conversation_id = messages.conversation_id and k.version = messages.key_version
                  and k.user_id = (select auth.uid()))
    and (reply_to is null or exists (select 1 from public.messages r where r.id = messages.reply_to and r.conversation_id = messages.conversation_id))
  );
-- Edit or delete only your own, while you're still in the chat.
create policy "messages: edit your own" on public.messages for update to authenticated
  using (sender_id = (select auth.uid()) and deleted_at is null and private.is_chat_member(conversation_id))
  with check (sender_id = (select auth.uid()));

create policy "reactions: members read" on public.message_reactions for select to authenticated
  using (private.is_chat_member(conversation_id));
create policy "reactions: your own" on public.message_reactions for all to authenticated
  using (user_id = (select auth.uid()) and private.is_chat_member(conversation_id))
  with check (
    user_id = (select auth.uid())
    and private.is_chat_member(conversation_id)
    and exists (select 1 from public.messages m where m.id = message_id and m.conversation_id = message_reactions.conversation_id)
  );

create policy "notifications: your own" on public.notifications for select to authenticated
  using (user_id = (select auth.uid()));
create policy "notifications: mark yours read" on public.notifications for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "notifications: clear yours" on public.notifications for delete to authenticated
  using (user_id = (select auth.uid()));

-- 2FA: nothing here until the code is entered (for people who have 2FA).
create policy "2fa: code entered if enrolled" on public.user_keys as restrictive for all to authenticated using (private.mfa_ok()) with check (private.mfa_ok());
create policy "2fa: code entered if enrolled" on public.key_backups as restrictive for all to authenticated using (private.mfa_ok()) with check (private.mfa_ok());
create policy "2fa: code entered if enrolled" on public.conversations as restrictive for all to authenticated using (private.mfa_ok()) with check (private.mfa_ok());
create policy "2fa: code entered if enrolled" on public.conversation_members as restrictive for all to authenticated using (private.mfa_ok()) with check (private.mfa_ok());
create policy "2fa: code entered if enrolled" on public.conversation_key_versions as restrictive for all to authenticated using (private.mfa_ok()) with check (private.mfa_ok());
create policy "2fa: code entered if enrolled" on public.conversation_keys as restrictive for all to authenticated using (private.mfa_ok()) with check (private.mfa_ok());
create policy "2fa: code entered if enrolled" on public.messages as restrictive for all to authenticated using (private.mfa_ok()) with check (private.mfa_ok());
create policy "2fa: code entered if enrolled" on public.message_reactions as restrictive for all to authenticated using (private.mfa_ok()) with check (private.mfa_ok());
create policy "2fa: code entered if enrolled" on public.notifications as restrictive for all to authenticated using (private.mfa_ok()) with check (private.mfa_ok());

-- ---------------------------------------------------------------------------
-- Encrypted attachments: a private bucket. Files are encrypted in the browser
-- before upload, so they're stored as plain bytes of no known type.
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('message-files', 'message-files', false, 26214400, array['application/octet-stream'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create policy "message-files: chat members read" on storage.objects for select to authenticated
  using (bucket_id = 'message-files' and private.is_chat_member(private.chat_from_path(name)));
create policy "message-files: chat members upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'message-files' and private.is_chat_member(private.chat_from_path(name)));
create policy "message-files: senders delete" on storage.objects for delete to authenticated
  using (bucket_id = 'message-files' and private.sent_message_in_path(name));

-- ---------------------------------------------------------------------------
-- Message rules the database fills in itself
-- ---------------------------------------------------------------------------
create function private.messages_before_write()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    -- Who and when come from the database, never from the browser.
    new.sender_id := coalesce((select auth.uid()), new.sender_id);
    new.created_at := now();
    new.edited_at := null;
    new.deleted_at := null;
  else
    if old.deleted_at is not null then
      raise exception 'This message was deleted.' using errcode = '42501';
    end if;
    if new.deleted_at is not null then
      new.deleted_at := now();
      new.ciphertext := null;
      new.edited_at := old.edited_at;
    elsif new.ciphertext is distinct from old.ciphertext then
      new.edited_at := now();
    end if;
    new.created_at := old.created_at;
    new.sender_id := old.sender_id;
    new.conversation_id := old.conversation_id;
  end if;
  new.updated_at := now();
  return new;
end;
$$;
create trigger messages_before_write before insert or update on public.messages
  for each row execute function private.messages_before_write();

create function private.reactions_before_write()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
create trigger reactions_before_write before insert or update on public.message_reactions
  for each row execute function private.reactions_before_write();

-- After a message: the chat's "last message" time, and @mention notifications.
create function private.messages_after_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  chat public.conversations;
begin
  update public.conversations set last_message_at = new.created_at where id = new.conversation_id
  returning * into chat;
  insert into public.notifications (user_id, kind, actor_id, project_id, conversation_id, message_id, title)
  select distinct m, 'mention', new.sender_id, chat.project_id, new.conversation_id, new.id,
         coalesce(chat.title, (select p.name from public.projects p where p.id = chat.project_id), 'a chat')
  from unnest(new.mentions) as m
  where m is distinct from new.sender_id
    and exists (select 1 from public.conversation_members cm where cm.conversation_id = new.conversation_id and cm.user_id = m);
  return null;
end;
$$;
create trigger messages_after_insert after insert on public.messages
  for each row execute function private.messages_after_insert();

-- Someone left or was taken off a chat: the next message uses a new key they
-- don't have, so they can't read anything said after they left.
create function private.chat_member_removed()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.conversations c
  set min_key_version = greatest(c.min_key_version,
        coalesce((select max(v.version) from public.conversation_key_versions v where v.conversation_id = c.id), 0) + 1)
  where c.id = old.conversation_id;
  return null;
end;
$$;
create trigger chat_member_removed after delete on public.conversation_members
  for each row execute function private.chat_member_removed();

-- Someone reset their messages key (forgot the passphrase): their chats move
-- to a new key so they can take part again.
create function private.user_key_replaced()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.version > 1 then
    update public.conversations c
    set min_key_version = greatest(c.min_key_version,
          coalesce((select max(v.version) from public.conversation_key_versions v where v.conversation_id = c.id), 0) + 1)
    where c.id in (select conversation_id from public.conversation_members where user_id = new.user_id);
  end if;
  return null;
end;
$$;
create trigger user_key_replaced after insert on public.user_keys
  for each row execute function private.user_key_replaced();

-- "Added you to <group>" notification.
create function private.chat_member_added()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  chat public.conversations;
begin
  select * into chat from public.conversations where id = new.conversation_id;
  if chat.kind = 'group' and new.user_id is distinct from (select auth.uid()) then
    insert into public.notifications (user_id, kind, actor_id, conversation_id, title)
    values (new.user_id, 'added_to_chat', (select auth.uid()), new.conversation_id, chat.title);
  end if;
  return null;
end;
$$;
create trigger chat_member_added after insert on public.conversation_members
  for each row execute function private.chat_member_added();

-- Project chats follow the project's members.
create function private.project_chat_sync()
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
    where c.project_id = old.project_id and cm.conversation_id = c.id and cm.user_id = old.user_id;
    return old;
  end if;
end;
$$;
create trigger project_chat_sync after insert or delete on public.project_members
  for each row execute function private.project_chat_sync();

-- ---------------------------------------------------------------------------
-- To-do notifications
-- ---------------------------------------------------------------------------
create function private.task_notifications()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := (select auth.uid());
begin
  -- Assigned to someone (other than the person doing it).
  if new.assignee_id is not null
     and new.assignee_id is distinct from actor
     and new.completed_at is null
     and (tg_op = 'INSERT' or new.assignee_id is distinct from old.assignee_id) then
    insert into public.notifications (user_id, kind, actor_id, project_id, task_id, title)
    values (new.assignee_id, 'task_assigned', actor, new.project_id, new.id, new.title);
  end if;
  -- Finished: tell whoever added it, and whoever it was for.
  if tg_op = 'UPDATE' and new.completed_at is not null and old.completed_at is null then
    insert into public.notifications (user_id, kind, actor_id, project_id, task_id, title)
    select distinct u, 'task_done', actor, new.project_id, new.id, new.title
    from unnest(array[new.created_by, new.assignee_id]) as u
    where u is not null and u is distinct from actor;
  end if;
  return null;
end;
$$;
-- (No column list: the status trigger can set completed_at for you, which a
-- column list wouldn't notice.)
create trigger task_notifications after insert or update on public.tasks
  for each row execute function private.task_notifications();

-- ---------------------------------------------------------------------------
-- What the app calls (each checks who's asking)
-- ---------------------------------------------------------------------------

-- People you can message, and whether they've set up secure messages yet.
create function public.message_contacts()
returns table (id uuid, full_name text, username text, has_key boolean)
language sql stable security definer set search_path = '' as $$
  select p.id, p.full_name, p.username,
         exists (select 1 from public.user_keys k where k.user_id = p.id)
  from public.profiles p
  where private.can_message(p.id)
  order by coalesce(p.full_name, p.username);
$$;

-- Opens (or starts) a one-to-one chat.
create function public.start_direct_chat(p_other uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  pair text;
  chat uuid;
begin
  if me is null or not private.can_message(p_other) then
    raise exception 'You can''t message that person.' using errcode = '42501';
  end if;
  pair := least(me::text, p_other::text) || ':' || greatest(me::text, p_other::text);
  select id into chat from public.conversations where direct_pair = pair;
  if chat is null then
    insert into public.conversations (kind, direct_pair, created_by) values ('direct', pair, me)
    on conflict (direct_pair) do nothing
    returning id into chat;
    if chat is null then
      select id into chat from public.conversations where direct_pair = pair;
    end if;
    insert into public.conversation_members (conversation_id, user_id, role)
    values (chat, me, 'admin'), (chat, p_other, 'admin')
    on conflict do nothing;
  end if;
  return chat;
end;
$$;

-- Starts a group chat with a name and people.
create function public.create_group_chat(p_title text, p_members uuid[])
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  chat uuid;
  m uuid;
  t text := nullif(btrim(p_title), '');
begin
  if me is null then raise exception 'Not signed in.' using errcode = '42501'; end if;
  if t is null or char_length(t) > 80 then raise exception 'Give the group a name (up to 80 characters).' using errcode = '22023'; end if;
  if coalesce(cardinality(p_members), 0) = 0 or cardinality(p_members) > 100 then
    raise exception 'Pick between 1 and 100 people.' using errcode = '22023';
  end if;
  foreach m in array p_members loop
    if m <> me and not private.can_message(m) then
      raise exception 'You can''t add one of those people.' using errcode = '42501';
    end if;
  end loop;
  insert into public.conversations (kind, title, created_by) values ('group', t, me) returning id into chat;
  insert into public.conversation_members (conversation_id, user_id, role) values (chat, me, 'admin');
  insert into public.conversation_members (conversation_id, user_id)
  select chat, x from unnest(p_members) as x where x <> me on conflict do nothing;
  return chat;
end;
$$;

-- Opens (or starts) a project's chat: everyone on the project is in it.
create function public.open_project_chat(p_project uuid)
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
      insert into public.conversation_members (conversation_id, user_id)
      select chat, pm.user_id from public.project_members pm where pm.project_id = p_project
      on conflict do nothing;
    end if;
  end if;
  -- An admin who isn't on the project joins when they open it.
  insert into public.conversation_members (conversation_id, user_id) values (chat, me) on conflict do nothing;
  return chat;
end;
$$;

-- Group admins add people.
create function public.add_chat_members(p_chat uuid, p_members uuid[])
returns void language plpgsql security definer set search_path = '' as $$
declare
  m uuid;
begin
  if not exists (select 1 from public.conversations where id = p_chat and kind = 'group') or not private.is_chat_admin(p_chat) then
    raise exception 'Only the group''s admins can add people.' using errcode = '42501';
  end if;
  foreach m in array coalesce(p_members, '{}') loop
    if not private.can_message(m) then
      raise exception 'You can''t add one of those people.' using errcode = '42501';
    end if;
  end loop;
  insert into public.conversation_members (conversation_id, user_id)
  select p_chat, x from unnest(p_members) as x on conflict do nothing;
end;
$$;

-- Leave a group, or (group admins) take someone off it.
create function public.remove_chat_member(p_chat uuid, p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.conversations where id = p_chat and kind = 'group') then
    raise exception 'Only group chats can be left.' using errcode = '42501';
  end if;
  if p_user is distinct from (select auth.uid()) and not private.is_chat_admin(p_chat) then
    raise exception 'Only the group''s admins can take people off.' using errcode = '42501';
  end if;
  delete from public.conversation_members where conversation_id = p_chat and user_id = p_user;
  -- A group never loses its last admin while people remain.
  if not exists (select 1 from public.conversation_members where conversation_id = p_chat and role = 'admin') then
    update public.conversation_members set role = 'admin'
    where conversation_id = p_chat
      and user_id = (select user_id from public.conversation_members where conversation_id = p_chat order by joined_at limit 1);
  end if;
end;
$$;

create function public.rename_group_chat(p_chat uuid, p_title text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  t text := nullif(btrim(p_title), '');
begin
  if not exists (select 1 from public.conversations where id = p_chat and kind = 'group') or not private.is_chat_admin(p_chat) then
    raise exception 'Only the group''s admins can rename it.' using errcode = '42501';
  end if;
  if t is null or char_length(t) > 80 then raise exception 'Give the group a name (up to 80 characters).' using errcode = '22023'; end if;
  update public.conversations set title = t where id = p_chat;
end;
$$;

-- Your chats, newest first, with unread counts.
create function public.chat_list()
returns table (
  id uuid, kind text, title text, project_id uuid, other_user uuid,
  last_message_at timestamptz, unread int, muted boolean, members int, min_key_version int
)
language sql stable security definer set search_path = '' as $$
  select c.id, c.kind,
         case c.kind
           when 'group' then c.title
           when 'project' then (select p.name from public.projects p where p.id = c.project_id)
           else (select coalesce(pr.full_name, pr.username) from public.conversation_members o
                 join public.profiles pr on pr.id = o.user_id
                 where o.conversation_id = c.id and o.user_id <> me.user_id limit 1)
         end,
         c.project_id,
         case when c.kind = 'direct' then (select o.user_id from public.conversation_members o
                                            where o.conversation_id = c.id and o.user_id <> me.user_id limit 1) end,
         c.last_message_at,
         (select count(*)::int from public.messages m
          where m.conversation_id = c.id and m.created_at > me.last_read_at
            and m.sender_id is distinct from me.user_id and m.deleted_at is null),
         me.muted,
         (select count(*)::int from public.conversation_members x where x.conversation_id = c.id),
         c.min_key_version
  from public.conversation_members me
  join public.conversations c on c.id = me.conversation_id
  where me.user_id = (select auth.uid())
  order by coalesce(c.last_message_at, c.created_at) desc;
$$;

-- The two numbers on the sidebar: unread messages (not muted) and notifications.
create function public.unread_counts()
returns table (messages int, notifications int)
language sql stable security definer set search_path = '' as $$
  select
    (select count(*)::int from public.conversation_members me
       join public.messages m on m.conversation_id = me.conversation_id
      where me.user_id = (select auth.uid()) and not me.muted
        and m.created_at > me.last_read_at and m.sender_id is distinct from me.user_id and m.deleted_at is null),
    (select count(*)::int from public.notifications n where n.user_id = (select auth.uid()) and n.read_at is null);
$$;

revoke execute on function public.message_contacts(), public.start_direct_chat(uuid), public.create_group_chat(text, uuid[]),
  public.open_project_chat(uuid), public.add_chat_members(uuid, uuid[]), public.remove_chat_member(uuid, uuid),
  public.rename_group_chat(uuid, text), public.chat_list(), public.unread_counts() from public, anon;
grant execute on function public.message_contacts(), public.start_direct_chat(uuid), public.create_group_chat(text, uuid[]),
  public.open_project_chat(uuid), public.add_chat_members(uuid, uuid[]), public.remove_chat_member(uuid, uuid),
  public.rename_group_chat(uuid, text), public.chat_list(), public.unread_counts() to authenticated;
