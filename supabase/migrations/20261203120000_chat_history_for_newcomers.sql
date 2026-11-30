-- =============================================================================
-- ProjectHub — migration 25: newcomers see the whole chat, and who added them
--
-- 1. conversation_members.added_by: who added each person (set by the database
--    from whoever made the change). The app shows "Sam added you" in the chat
--    list and in the chat.
-- 2. chat_list() also returns who added you and when, and puts a chat you've
--    just been added to at the top.
-- 3. keys_to_share(): for the chats you're in, which members are missing a
--    chat key that you hold (any key version, so the WHOLE history). Browsers
--    use it to share keys in the background, so someone new to a chat (or new
--    to Messages) can read everything said before, without waiting for someone
--    to open that chat. Keys are still locked for each person in the browser;
--    this only lists what's missing.
-- =============================================================================

alter table public.conversation_members
  add column added_by uuid references public.profiles (id) on delete set null default auth.uid();

-- Lists members' keys quickly.
create index conversation_keys_user_idx on public.conversation_keys (user_id, recipient_key);

drop function public.chat_list();
create function public.chat_list()
returns table (
  id uuid, kind text, title text, project_id uuid, other_user uuid,
  last_message_at timestamptz, unread int, muted boolean, members int, min_key_version int,
  added_by uuid, joined_at timestamptz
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
         c.min_key_version,
         case when me.added_by is distinct from me.user_id then me.added_by end,
         me.joined_at
  from public.conversation_members me
  join public.conversations c on c.id = me.conversation_id
  where me.user_id = (select auth.uid())
  order by greatest(coalesce(c.last_message_at, c.created_at), me.joined_at) desc;
$$;

create function public.keys_to_share()
returns table (conversation_id uuid, version int, user_id uuid, recipient_key int, public_key text)
language sql stable security definer set search_path = '' as $$
  with latest as (
    select distinct on (k.user_id) k.user_id, k.version, k.public_key
    from public.user_keys k
    order by k.user_id, k.version desc
  ),
  mine as (
    select l.version from latest l where l.user_id = (select auth.uid())
  ),
  held as (
    select k.conversation_id, k.version
    from public.conversation_keys k
    where k.user_id = (select auth.uid()) and k.recipient_key = (select version from mine)
  )
  select h.conversation_id, h.version, m.user_id, l.version, l.public_key
  from held h
  join public.conversation_members m on m.conversation_id = h.conversation_id
  join latest l on l.user_id = m.user_id
  where not exists (
    select 1 from public.conversation_keys x
    where x.conversation_id = h.conversation_id and x.version = h.version
      and x.user_id = m.user_id and x.recipient_key = l.version
  )
  order by h.conversation_id, h.version
  limit 300;
$$;

revoke execute on function public.chat_list(), public.keys_to_share() from public, anon;
grant execute on function public.chat_list(), public.keys_to_share() to authenticated;
