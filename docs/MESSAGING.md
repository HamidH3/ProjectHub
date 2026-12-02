# Messages (end-to-end encrypted) and Notifications

## What people get

**Messages** (sidebar → Messages)
- **Chats**: one-to-one, named groups, and one chat per project. Everyone who can open the project (its members and the admins) is in its chat from the moment it's started, and people join and leave with the project. They're told when a chat is started for them, or when they're added to one ("Sam added you to Chatoo Opticians"). The chat then appears in their Messages list saying "Sam added you", and the chat itself shows a "Sam added you" line.
- **Who you can message**: people you share a project with, and admins.
- **End-to-end encrypted**: messages, reactions and files are scrambled in the sender's browser. Only the people in the chat can unscramble them. The database, Supabase, Vercel, and anyone with the secret key or dashboard access only ever see scrambled text.
- **Sending**: Enter sends, Shift+Enter starts a new line. Links are clickable.
- **@mentions**: type @ to pick someone in the chat. They get a notification.
- **Replies**: click the quote to jump to the original message.
- **Reactions**: 👍 ❤️ 😂 🎉 👀 ✅.
- **Editing and deleting**: you can edit or delete your own messages. Edits are marked "(edited)". Deleting removes a message for everyone, along with its files.
- **Files**: up to 10 per message, 25 MB each. Attach with the paperclip, by pasting, or by dropping them on the chat.
  - Pictures show inline; click one to enlarge it.
  - Other files download.
  - Every file is encrypted with its own key before upload.
- **Read receipts**: "Seen" in one-to-one chats, "Seen by …" in groups.
- **Make a to-do from any message**:
  - you choose the project, who it's for and the due date
  - the person gets a notification
  - a to-do card with an **Open** link is posted in the chat
- **Search inside a chat**: done on your own device, because the server can't read the messages.
- **Mute a chat**: it stops counting towards the badge and pop-ups. @mentions still notify you.
- **Group admins**: can rename the group and add or remove people. Anyone can leave.
- **Security codes**: 60 digits you compare in person or on a call. If they match, nobody (not even the server) can be reading the chat. You can mark someone as verified. If their key later changes (for example, they chose "Start over"), a warning appears in your chats with them.
- **Retrying**: if a message fails to send, it stays in the chat with **Retry** and **Discard** buttons.
- **Closing notes**: the "hasn't opened Messages yet" and "end-to-end encrypted" notes in a chat have a ✕. This browser remembers that you closed them. The first comes back if the list of people changes.
- **Whole history for newcomers**: someone added to a chat (or who has just set up Messages) can read everything said before, not just new messages.
- **On a phone**: the chat list and the open chat each take the whole screen, with a Back button.

**Notifications** (sidebar → Notifications, the bell on a phone)

You get a notification when:
- a to-do is given to you (when it's created for you, or you're added to it). A to-do can be for
  several people; each of them is told
- a to-do you added, or that's for you, moves on: someone **starts** it (In progress), marks it
  **Blocked**, **finishes** it, or **reopens** it. You're never told about your own changes
- someone @mentions you
- someone adds you to a group, or starts a chat for a project you're on

How they reach you:
- **Pop-ups**: these appear on any page within about 15 seconds. "Open to-do" goes straight to the to-do: its project's Tasks page opens with that to-do's window already open.
- **Desktop alerts**: optional. Turn them on with the button on the Notifications page. They show while ProjectHub is open in a background tab.
- **The page itself**: grouped by day, with these filters:
  - All
  - Unread
  - To-dos
  - Mentions & chats

  There are also "Mark all read", "Clear read", and a menu on each notification for read/unread and remove.
- **The sidebar**: shows unread counts for Messages and Notifications.

## Using it the first time

The first time, Messages asks you to **set up secure messages** with a **messages passphrase**:
- It is separate from your sign-in password.
- It's needed once on each new browser or device.
- Nobody can reset it.

If someone forgets it, they choose **"Forgot your passphrase? Start over"**:
- They get a new key, and their chats carry on.
- Older messages open again once a teammate in each chat has ProjectHub open (keys are shared again automatically).
- Their teammates see a "new security code" warning.

The lock button at the top of Messages has two options:
- **Change passphrase**
- **Lock messages here**: forgets the key on this browser. Use it on shared computers.

## How the encryption works (for whoever maintains this)

The code is in `src/lib/e2ee/`:
- `crypto.ts`: the maths only. Built-in Web Crypto, no libraries. Unit tested in `tests/unit/e2ee.test.ts`.
- `keystore.ts`: this browser's key, in IndexedDB.
- `messenger.ts`: talks to Supabase.

**Each person's key**
- Each person has an ECDH P-256 key pair.
- The **public** half is in `user_keys`. Anyone signed in may read it.
- The **private** half is kept in IndexedDB as a non-exportable key.
- A backup copy of the private half is stored in `key_backups`:
  - locked with PBKDF2-SHA256 (600,000 rounds) and AES-256-GCM
  - tied to the person and the key version
  - only the owner can read their row

**Each chat's key**
- Each chat has a random AES-256 key per **key version** (`conversation_key_versions`).
- That key is stored once per member in `conversation_keys`.
- Each copy is locked with a key that only the sharer and that member can work out: ECDH → HKDF-SHA256. The HKDF info covers the chat, version, sharer, recipient and their key versions.
- Any member can share the key with a newcomer. `keys_to_share()` (migration 25) lists, in one call, every chat key version you hold that a member of your chats is missing. Every unlocked browser checks it every 30 seconds on any page (every 15 seconds on Messages) and shares what's missing. So newcomers get the **whole history**, not just new messages, as soon as any member has ProjectHub open.

**Messages and reactions**
- Encrypted with AES-256-GCM.
- The "additional data" covers the chat, sender, message id and key version. So the server can't move, re-attribute or swap them.
- Message text is padded to 256-byte blocks so its length doesn't show.

**Files**
- Each file has its own random key.
- That key travels inside the encrypted message.
- The stored bytes are `application/octet-stream` in the private `message-files` bucket, at `{chat}/{message}/{file}`.

**Forward security on leaving**
- When someone leaves or is taken off a chat, the database raises `min_key_version`.
- The next message must use a new chat key, which the leaver never receives.
- The same happens when someone starts over with a new personal key.

**Not encrypted**: who is in which chat, who sent each message, and when. The database needs these to apply its access rules and count unread messages.

## Database (migration 23: `20261201120000_messages_and_notifications.sql`)

**Tables**

| Table | What it holds |
|---|---|
| `user_keys` | public keys |
| `key_backups` | locked private keys |
| `conversations` | the chats |
| `conversation_members` | who is in each chat, and who added them (`added_by`) |
| `conversation_key_versions` | each chat's key versions |
| `conversation_keys` | each chat key, locked per member |
| `messages` | encrypted messages |
| `message_reactions` | encrypted reactions |
| `notifications` | notifications |

**Who can do what**
- Only members can read a chat and its keys, messages, reactions and files. **Admins can't read other people's chats.** The one exception: admins are in every project's chat, the same way they can open every project. They show as members.
- Messages:
  - are sent as yourself: the database fills in the sender and time
  - must use a current key that you hold
  - only the sender can edit or delete them
  - a deleted message has its text wiped and can't be brought back
- Chats are created and changed only through functions that check permissions: `start_direct_chat`, `create_group_chat`, `open_project_chat`, `add_chat_members`, `remove_chat_member`, `rename_group_chat`.
- `chat_list()` and `unread_counts()` give the lists and badge numbers.
- `message_contacts()` lists who you can message.
- Notifications:
  - are written only by database triggers
  - can be read, marked read and removed only by their owner
  - their titles can't be changed
- Everything has the 2FA rule (restrictive `mfa_ok()`), and logged-out visitors get nothing.
- `supabase/tests/security-check.sql` checks all of this (section "Messages and notifications").

**Storage**
- The `message-files` bucket is private, 25 MB, and only accepts encrypted bytes.
- Chat members can read and upload.
- Only a message's sender can delete its files.

**Polling, not Realtime**
- An open chat checks every 2.5 seconds while you're looking.
- The chat list checks every 4 seconds.
- The badges check every 15 seconds.

This works on the free plan, and every check goes through the same access rules.

## Known limits

- **No push to phones when ProjectHub is closed**: desktop alerts need ProjectHub open in a tab. Real push needs a service worker and a push service.
- **Message search only covers messages loaded in the chat**: "Search further back" loads more.
- **People who haven't opened Messages yet can't read**: they can read everything once they set up and anyone in the chat has ProjectHub open in a browser where Messages is unlocked. Until then they see "Waiting for this message's key".
- **The server could swap a public key**: a server that wanted to read messages could hand out a fake public key. That's what security codes are for, and the key-change warning catches it after the first conversation.
- **Signing out doesn't lock Messages on that browser**: use "Lock messages here" on shared computers.
