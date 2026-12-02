# ProjectHub: everything you need to know

> **For Claude (or any developer) reading this:** this is the complete guide to
> ProjectHub, a private project-management and personal-CRM web app. Read it
> fully before suggesting changes. Follow the "Rules for changing the code" and
> "Security model" sections: they record decisions that were made on purpose.
> Never ask for, print or commit passwords, the Supabase secret key or other
> secrets.

The owner's own accounts, addresses and project refs are kept in `OWNER-NOTES.md` (owner only;
left out of copies handed to anyone else). **Setting it up from scratch? Start with README.md.**
Last updated: 2 December 2026 (to-dos for several people, progress alerts).

---

## 1. What it is

A private, invite-only web app for keeping every project in one place:

- **Projects** with a colour, status, dates, archive/restore.
- **Home page**: greeting, "Start new project", project cards, and **paper sticky notes** with
  today's to-dos and meetings for each project (tick them off right there), plus an "Overdue" note.
- **Notes** (OneNote-style), on **light paper with black writing** in every theme:
  - rich text editor, nested subpages, drag-and-drop to reorder, hold on a note to put another
    inside it, drag left/right to change level, autosave
  - **everyone has their own notes**: "My notes" (yours, editable) at the top, then a view-only
    section per person ("Sanna's notes"); others' notes open read-only (`note-viewer.tsx`)
  - **live**: the list and the open note update by themselves while you're on them (a check every
    4 seconds, and straight away when you come back to the tab); a toast says whose changes came in.
    If someone changes a note while you're typing in it (AI notes), you get a warning with "Show
    their version" / "Keep mine" and nothing is overwritten until you choose
  - **Download** (above every note): PDF (a print page with the drawings, "Save as PDF"), Word
    (.docx) or Markdown (.md); `lib/note-export.ts` (tested), `components/notes/note-actions.tsx`
  - **Expand**: a computer-screen button that hides the notes list and widens the page (the text
    grows with it, like zooming in); remembered in this browser
  - **the page scales as one**: the text size follows the page's width (`lib/page-scale.ts`,
    `use-page-scale.ts`, note styles in em in `theme.css`), so making the window smaller or bigger
    never re-wraps lines or moves pictures and ink. Phones (page under 480px) keep normal-size text
    that wraps
  - **hide my notes**: the eye button next to "My notes" hides all your notes in that project from
    everyone else (admins too) and shows them again; enforced by the database (migration 20)
  - **right-click** a word: a formatting bar above it (bold, italic, underline, strike, headings,
    lists, clear formatting, cut/copy/paste); on a picture: sizes and Delete. Shift + right-click
    gives the browser's own menu (`components/notes/format-bubble.tsx`)
  - **double-click on empty paper** to start typing there: below the text it adds lines down to that
    point, starting where you clicked across the page (`indent`, in em)
  - **drawing**: Type / Pen / Highlighter / Eraser / Select tools; drag to move, drag a box to
    pick several, Delete, resize pictures from the corner, bring to front / send to back,
    duplicate, copy and paste. Everything stays on the paper (the page grows downwards)
  - **screenshots and pictures**: paste with Ctrl+V, drop, or "Add a picture" (PNG/JPG, 10 MB). They go
    **into the text** like Word (`components/notes/note-picture.tsx`), with the cursor on a new line
    below so you keep typing. Click one to pick it, drag it to move it, drag the corner to resize
    (keeps its shape; width is stored as a share of the page). Pictures placed on the drawing layer
    by older versions stay there; click one while typing to move it straight away
  - **one undo for everything**: Ctrl+Z / Ctrl+Y undo and redo the last change, text or drawing
  - **keyboard**: T/P/H/E/S pick tools, Esc leaves the text or goes back to typing, ? lists all
    shortcuts; with Select also Ctrl+A, arrows to nudge, Ctrl+C/X/V/D, ] and [
  - a status bar shows the current tool; screen readers hear what happens; the drawing toolbar
    never wraps and shows ‹ › arrows when it doesn't fit
  - code: `lib/drawing.ts` (tested), `components/notes/drawing-layer.tsx`, `draw-toolbar.tsx`,
    `drawing-help.tsx`, `scroll-row.tsx`
- **To-dos** (the Tasks tab) are a **board**, like a kanban board: columns **Open / In progress /
  Blocked / Done** with counts and a "3/8 tasks done" bar. Drag a card to another column (or its ⋯
  menu; with the keyboard: the card's handle, Space, ← →, Space). Click a card to edit it:
  status, **due date** (quick picks Today / Tomorrow / In a week / No due date), time, **who it's for
  (any number of people on the project: tick their names)**,
  priority, notes. Cards show who it's for and "Due today" / "Overdue · 27 Nov" / "Done 2d ago".
  Chips: Open / Today / This week / Overdue / Done / All; an **Anyone / Me / person** picker;
  search. **List** shows the same as a table (status changeable there). "Add task" at the foot
  of a column starts a to-do in that status. Cards show everyone it's for ("you and Sam", overlapping
  initials); the "Me" filter includes to-dos shared with others. Done and ticked-off always agree: ticking a to-do off
  on Home, the calendar or through Claude moves it to Done (migration 22). Code:
  `components/tasks/tasks-view.tsx`, board logic in `lib/schedule.ts` (tested). **Assign to**
  anyone on the project (members and admins); "Added by …" shows in the editor.
- **Calendar**: month view per project and across all projects; **meetings** (day, from/to
  time or all-day, place/link, notes).
- **Outlook calendar** (Settings → Outlook calendar): each person can connect their own Outlook
  (Sign in with Microsoft, or a published ICS link). Their Outlook meetings show on the Calendar and
  Home (blue), with Join/Open in Outlook, and can be linked to a project; only they ever see them.
  Code: `lib/outlook/`, `components/outlook/`, `components/settings/outlook-settings.tsx`,
  `app/api/outlook/`. Setup: docs/OUTLOOK-CALENDAR.md
- **Files**: private uploads (PDF, Word, Excel, CSV, PowerPoint, text, PNG, JPG, ZIP; max 50 MB),
  folders inside folders, drag to move, rename, preview images, open/download.
- **People** (admins): invite by email, choose each person's projects, make admin/member,
  password reset links, remove people, and switch on extra powers per member: **Create projects**
  and **Meeting recorder** (section 8). Each project's **Members** tab shows who can open it.
- **Colour themes** (Settings → Appearance): Dark (default), Light, Black, Purple (like OneNote),
  Blue (like Word), Match my device. Remembered per device in the `ph-theme` cookie (no database
  change); colours are CSS variables in `src/app/theme.css` (`lib/theme.ts` has the list).
- **Meeting recorder and AI notes**: a bot joins a Teams/Zoom/Meet call, records it, and Claude
  writes the notes into the project you pick, in a shared **AI notes** section anyone on the
  project can edit. See section 16.
- **Claude connector**: people can use ProjectHub from Claude ("what's due today?", "add a to-do for
  Sanna"). Claude signs in as that person and sees only what they can see. See section 15.
- **Messages** (end-to-end encrypted): one-to-one chats, named groups and a chat per project (everyone
  who can open the project, admins included, is in it as soon as it's started, and is notified). Files (encrypted in the browser, 25 MB), @mentions, replies,
  reactions, edit/delete, read receipts, search inside a chat (on the device), mute, security codes,
  and **Make a to-do** from any message (posts a to-do card in the chat). Each person sets a
  **messages passphrase** once; a new browser asks for it. See section 17 and docs/MESSAGING.md.
- **Notifications**: a to-do given to you (each person on it is told), a to-do you added or are on
  started, blocked, finished or reopened by someone else,
  @mentions, being added to a group. Sidebar badges (Messages and Notifications, every 15 s),
  pop-ups with **Open to-do** (opens `/projects/<p>/tasks?task=<id>` with that to-do's window
  open), optional desktop alerts, and a Notifications page (filters, mark read, clear).
- **CRM** (company-wide; admins, and members an admin switches "CRM" on for): accounts, contacts,
  a drag-and-drop sales pipeline, activities, delivery, issues and reports, an Excel tracker import,
  links to projects, Messages, notifications and Outlook. See section 18 and docs/CRM.md.
- **Search everything** (Ctrl+K or "/"): projects, notes (with highlighted snippets), to-dos,
  meetings and files.
- **Security**: invite-only, 2FA (authenticator app) required for admins, database-level access
  rules on every table, private file storage.

Default dark theme: background `#111111`, sidebar `#191919`, panels `#202020`, orange accent `#d97757`.

---

## 2. Where everything lives

| What | Where | Notes |
|---|---|---|
| **Live app** | Your hosting address (`SITE_URL`) | Production |
| **Code** | Your Git repository (e.g. a private GitHub repo) | With Vercel, the `main` branch deploys automatically |
| **Code on your computer** | Any folder **not** synced by OneDrive/Dropbox | Syncing breaks `node_modules` |
| **Hosting** | Vercel, or your own server with Docker / Kubernetes | `vercel.json` picks the server region (`lhr1` = London; change it to suit) |
| **Database, logins, file storage** | Supabase | Usually two projects, below |
| Supabase **dev** | A practice project | Used by `npm run dev`; test data |
| Supabase **prod** | The real project | Used by the live site; real data |
| **Email** | Gmail SMTP with an app password, or Resend | Section 5, "Email" |
| Secrets | A password manager | `.env.local` copy, database passwords, API keys |

### Dev and prod, in plain words

Two **separate** Supabase projects that share nothing (no data, no accounts). **Dev** is the
practice copy used by `npm run dev`; **prod** is the real one used by the live site. They're kept
the same shape by the files in `supabase/migrations/`: every database change is pushed to dev
first, checked, then pushed to prod. To look at the data: Supabase dashboard → the project →
**Table Editor** (be careful editing rows in prod: the app's rules don't stop you there).

### Free or paid plans

Everything can run on free plans to start; `docs/PLANS-AND-COSTS.md` compares free and paid
options. The two free-plan catches that matter most:

- **Supabase Free**: 2 active projects (dev + prod use both). A project is **paused after 1 week
  without activity**: the site stops working until you click **Restore** in the Supabase dashboard
  (data is kept). **No downloadable backups**: keep copies of important files elsewhere.
- **Vercel Hobby**: for **personal, non-commercial use only**. Business use needs Vercel Pro (or
  host it yourself with Docker/Kubernetes).

---

## 3. Tech stack

| Part | What | Version |
|---|---|---|
| Framework | Next.js (App Router, TypeScript, `src/` folder, Turbopack) | 16.4 |
| UI | React, Tailwind CSS 4, shadcn/ui (Radix, "Nova" preset), lucide-react icons, sonner toasts, Geist font | React 19.3 |
| Backend | Supabase: Postgres, Auth (with 2FA), Storage | `@supabase/ssr` 0.12, `@supabase/supabase-js` 2.119 |
| Supabase CLI | migrations and types | 3.1 (dev dependency, run with `npx supabase`) |
| Notes editor | TipTap: **all six @tiptap packages must be the same exact version** | 3.33.1 |
| Drag and drop | dnd-kit (core, sortable, utilities, modifiers) | core 6.3 |
| Ordering | fractional-indexing (sortable text keys) | |
| Validation | Zod | 4 |
| Dates | date-fns, plus our own `lib/days.ts` | |
| Email | Gmail SMTP via **Nodemailer 10** (preferred), or Resend REST API as a fallback | `src/lib/email.ts` |
| Drawing on notes | Our own SVG layer (no drawing library); pictures in Supabase Storage | `src/lib/drawing.ts` |
| Themes | CSS variables per theme, chosen with a cookie (no database) | `src/app/theme.css`, `src/lib/theme.ts` |
| Tests | Vitest | 5 (needs `@types/node` 22) |
| Hosting | Vercel | |
| Containers | Docker, Kubernetes manifests (for hosting elsewhere) | |
| Laptop | Windows, PowerShell, VS Code, Node 22, Git | Node v22.15 |

Next.js 16 notes: middleware is now **`src/proxy.ts`**; **Cache Components is switched off**
(every page is private to the logged-in user).

---

## 4. Folder structure (the important parts)

```
projecthub/
├─ README.md                    ← START HERE: setting it up, step by step
├─ PROJECTHUB.md                ← this file (how it all works)
├─ OWNER-NOTES.md               ← the owner's own accounts and refs (never handed over)
├─ docs/                        ← deploying (Vercel, Docker, Kubernetes), plans and costs, optional features, troubleshooting
├─ scripts/                     ← npm run setup / doctor / db:types / secret / clean-copy
├─ TESTING.md                   ← how to test (automated + click-through checklist)
├─ Dockerfile, .dockerignore, docker-compose.yml, .env.docker.example   ← containers
├─ deploy/kubernetes/           ← Kubernetes manifests (kustomize)
├─ vercel.json                  ← runs on Vercel in London
├─ next.config.ts               ← security headers; standalone output for Docker
├─ vitest.config.mts, tests/unit/*.test.ts   ← automated tests
├─ .github/workflows/checks.yml ← GitHub runs the checks on every push
├─ supabase/
│  ├─ migrations/               ← the 29 database changes, applied in order
│  └─ tests/security-check.sql  ← paste into Supabase SQL Editor to test the rules
└─ src/
   ├─ proxy.ts                  ← runs before every page: refreshes the login, sends logged-out people to /login
   ├─ app/
   │  ├─ mcp/route.ts           ← the Claude connector's address (section 15)
   │  ├─ api/recall/webhook/    ← Recall.ai tells the meeting recorder what its bot is doing (section 16)
   │  ├─ .well-known/           ← "how to sign in" documents for the connector
   │  ├─ layout.tsx, theme.css  ← sets the colour theme (cookie ph-theme) before anything is drawn
   │  ├─ (auth)/                ← login, setup, mfa, forgot-password, update-password, welcome, oauth/consent,
   │  │                           invite/[code] (invite links), continue (reset links)
   │  ├─ auth/confirm/          ← old-style email links: forwards them to /continue
   │  ├─ auth/signout/          ← signs out removed accounts
   │  └─ (app)/                 ← logged-in area (loading.tsx files show placeholders instantly)
   │     ├─ page.tsx            ← home (cards + sticky notes)
   │     ├─ calendar/, people/, settings/, recorder/ (meeting recorder), messages/, notifications/, crm/
   │     └─ projects/[projectId]/  ← overview, notes, tasks, calendar, files (+ [fileId] open/download route), members
   ├─ actions/                  ← server actions: auth.ts, projects.ts, members.ts, oauth.ts, meetings.ts
   ├─ components/               ← auth, calendar, files, home, layout, messages, notes, notifications, outlook, people, projects, search, settings, tasks, ui
   │  └─ notes/                 ← editor, viewer, tree, other-notes, drawing-layer, draw-toolbar, drawing-help, scroll-row
   ├─ lib/
   │  ├─ supabase/              ← client.ts (browser), server.ts (pages), admin.ts (SECRET key, server only), proxy.ts
   │  ├─ auth.ts                ← getCurrentUser(): login, 2FA and password-change checks for every page
   │  ├─ validation/            ← Zod rules (auth, project, members)
   │  ├─ days.ts, schedule.ts, file-types.ts, search.ts, note-tree.ts, drawing.ts, invite-code.ts ← pure helpers (unit-tested)
   │  ├─ theme.ts               ← the list of colour themes
   │  ├─ mcp/                   ← Claude connector: protocol.ts, tools.ts, auth.ts, metadata.ts, words.ts
   │  ├─ meetings/              ← meeting recorder: words.ts + signature.ts (tested), recall.ts, summarise.ts, process.ts, data.ts
   │  ├─ e2ee/                  ← Messages encryption: crypto.ts (tested), keystore.ts, messenger.ts
   │  ├─ tasks.ts, files.ts, notes.ts, projects.ts, people.ts            ← server-side data loading
   │  ├─ email.ts, rate-limit.ts, audit.ts, request.ts (getSiteUrl), paths.ts (safeNextPath)
   └─ types/database.ts         ← generated from the database (don't edit by hand)
```

---

## 5. Settings (environment variables)

On your computer these are in **`.env.local`** (never committed; keep a copy in a password manager).
`npm run setup` creates the file by asking questions, and `npm run doctor` checks it.
On Vercel: **Settings → Environment Variables**, ticked for **Production** only.

| Name | What | Secret? |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | `https://<project-ref>.supabase.co` | No (public) |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | `sb_publishable_…` | No (public) |
| `SUPABASE_SECRET_KEY` | `sb_secret_…`, bypasses all database rules; server only | **Yes** |
| `SETUP_TOKEN` | 32+ random characters for the one-time `/setup` page; delete after the first admin exists | **Yes** |
| `SITE_URL` | The app's address, no trailing slash (used in email links). Required in production | No |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER` | Email sending, e.g. `smtp.gmail.com`, `465`, your Gmail address (see "Email" below) | No |
| `SMTP_PASSWORD` | Gmail **app password** (16 letters), never your normal Gmail password | **Yes** |
| `RESEND_API_KEY`, `EMAIL_FROM` | Alternative to SMTP (only used if the SMTP settings are missing) | Key: **yes** |
| `RECALL_API_KEY` | Meeting recorder: Recall.ai API key (section 16) | **Yes** |
| `RECALL_REGION` | The Recall.ai region your account is in: `eu-central-1` (EU), `us-west-2`, `us-east-1` or `ap-northeast-1` | No |
| `RECALL_WEBHOOK_SECRET` | Recall.ai's workspace verification secret (`whsec_…`), proves webhooks come from Recall | **Yes** |
| `ANTHROPIC_API_KEY` | Claude Console API key, for writing meeting summaries (pay as you go, not your Claude Pro plan) | **Yes** |
| `ANTHROPIC_MODEL` | Optional, default `claude-sonnet-5-5` (`claude-haiku-5-5` is cheaper) | No |
| `MICROSOFT_CLIENT_ID`, `MICROSOFT_TENANT` | Optional Outlook "Sign in with Microsoft": the Entra app's client ID, and the tenant ID (one organisation) or `common`. docs/OUTLOOK-CALENDAR.md | No |
| `MICROSOFT_CLIENT_SECRET` | The Entra app's client secret **value** (expires; renew it) | **Yes** |
| `RECALL_KEEP_MEDIA` | Optional: `true` keeps recordings at Recall.ai (by default they're deleted once ProjectHub has the transcript) | No |

### Email (invites and password resets)

The app emails invites, "New sign-up link" renewals, resends and password resets **automatically**.
Emails **don't name or show the admin** who sent them: the sender name is just "ProjectHub",
there's no Reply-To, and the text says "You have been invited…". The only address shown is the
sending Gmail (`SMTP_USER`), so use a dedicated Gmail rather than a personal one. The People page shows a green banner when email is set up
and a yellow one when it isn't (then links are shown to copy by hand instead).

Gmail setup (free):
1. Google Account → **Security** → turn on **2-Step Verification**.
2. Go to <https://myaccount.google.com/apppasswords>, name it `ProjectHub`, copy the 16-letter password
   (store it in the password manager).
3. Add `SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=465`, `SMTP_USER=<the Gmail address>`,
   `SMTP_PASSWORD=<app password, no spaces>` to `.env.local` and to Vercel (Production; mark
   `SMTP_PASSWORD` Sensitive), then redeploy.
- Gmail sends as the Gmail account in `SMTP_USER`, with "ProjectHub" as the display name.
  A separate Gmail just for ProjectHub keeps your personal address private. Gmail's limit is ~500 emails/day.
- To revoke: delete the app password in Google; email stops and the banner turns yellow.
- Port 465 = TLS from the start; any other port (587) uses STARTTLS, which is required.

Make a new random token in PowerShell:
```powershell
$b = New-Object byte[] 48; [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); [Convert]::ToBase64String($b)
```

---

## 6. Commands (run in the project folder; Windows PowerShell, macOS or Linux)

| Task | Command |
|---|---|
| Run locally (uses **dev** database) | `npm run dev` → http://localhost:3000 |
| All automated checks | `npm run check` (types + lint + 244 tests) |
| Tests only / re-run on save | `npm test` / `npm run test:watch` |
| Apply database changes to the **linked** project | `npx supabase db push --remote` (**always `--remote`**) |
| See which migrations are applied | `npx supabase migration list --remote` |
| Refresh the TypeScript database types | `npm run db:types` (after every `db push`) |
| Create / update the settings file | `npm run setup` (or `-- --for docker` / `-- --for kubernetes`) |
| Check settings, Supabase and the database | `npm run doctor` (or `-- --file .env.docker`) |
| A new random token (e.g. `SETUP_TOKEN`) | `npm run secret` |
| Point the CLI at a project | `npx supabase link --project-ref <ref>` (asks for that project's database password) |
| Copy a file to paste into the SQL Editor | Windows: `Get-Content supabase\tests\security-check.sql -Raw -Encoding UTF8 \| Set-Clipboard`; macOS: `pbcopy < supabase/tests/security-check.sql` (paste into **+ → Create a new snippet**) |
| Make a clean copy to hand over (owner) | `npm run clean-copy` (see `OWNER-NOTES.md`) |
| Save and deploy | `git add .` → `git commit -m "…"` → `git push` |

Never use `npm install --force` or `--legacy-peer-deps`. If npm reports ERESOLVE, find the real
cause. Examples: TipTap packages on different versions (uninstall all six, reinstall all six at
one version); Vitest needing `@types/node@22`.

---

## 7. How to release a change

1. Make the change locally and try it with `npm run dev` (dev database).
2. `npm run check` must pass.
3. If the change adds a file in `supabase/migrations/`:
   - push it to **dev**: `npx supabase db push --remote` and regenerate types
   - then link **prod** (`npx supabase link --project-ref <prod-ref>`), run
     `npx supabase db push --remote`, and **link back to dev**
   - run `supabase/tests/security-check.sql` on prod (should say ALL CHECKS PASSED)
4. `git add .`, `git commit -m "…"`, `git push`. Vercel rebuilds and updates the live site in a
   minute or two; GitHub Actions runs the checks (tick or cross next to the commit).

---

## 8. Security model (don't weaken these)

- **Invite-only.** Supabase "Allow new users to sign up" is **off**. New people only come in
  through an admin's invite.
- **Invite links** are ProjectHub's own: `/invite/<43-character random code>`, valid **7 days**
  and until the person has chosen a username and password. Only a SHA-256 fingerprint of the code
  is stored. **Opening a link never uses it**: the page shows a **Continue** button, and only
  pressing it confirms the email and signs the person in (server action `acceptInvite`). This is
  because Outlook Safe Links, Teams/WhatsApp previews and email scanners open links
  automatically; the first version used the one-time code on opening, so scanners "used" invites
  and people saw "link expired" (fixed 12 Nov 2026). Password reset links work the same way via
  `/continue`. A person stuck half-way shows "Hasn't finished signing up" on the People page
  with **⋯ → New sign-up link**; old-style pending invites show "Old link: click Resend". The first admin was created once through `/setup` with `SETUP_TOKEN`.
  No passwords are hardcoded anywhere.
- **Roles**: `admin` (sees everything, manages people and projects) and `member` (only projects
  they're added to). **Per-member switches** (People page, admins only, enforced by the database):
  *CRM* lets a member use the CRM; *CRM in Claude* (needs CRM) also lets their Claude connector use
  it (migration 28). *Create projects* lets a member make new projects; they're added to each one they make and can
  edit, archive and delete it, and add or remove other people on it, while they're on it (not
  invites, and not taking themselves off; migration 19). Switching it off only stops new
  projects: they stay on the ones they made until an admin takes them off, and then lose those
  powers too. *Meeting recorder*
  shows them the recorder and lets them send the bot (the server checks it; only the server can
  create recordings). New projects get their id from the server, because a member creator can only
  read the project once the database has added them to it. A person's role and projects come **only** from the invitation, never from
  anything they can type. Nobody can change their own role, so there's always an admin.
- **2FA**: required for admins. For anyone who has set it up, the **database itself** hides
  everything until the code is entered (a restrictive rule checking `aal2`).
- **Row Level Security (RLS)** on every table: the database decides what each person can read
  or change, not just the screens. Logged-out visitors (`anon`) have no access to any table.
  Helper functions live in the `private` schema.
- **Files**: private bucket `project-files`, 50 MB, 12 allowed types. Stored at
  `{project_id}/{file_id}/{readable name}`. Opening/downloading goes through
  `/projects/{id}/files/{fileId}`: the server checks access, then redirects to a link that
  expires after 60 seconds. Downloads are logged.
- **Secret key** (`SUPABASE_SECRET_KEY`) is used only in `lib/supabase/admin.ts` (import guarded
  by `server-only`), for: setup, username lookup at login, rate limits, the activity log,
  invites/resets, and removing users. Every caller checks permissions first.
- **Rate limits** (stored in Postgres) on login, setup, password reset and invites.
- **Activity log** (`activity_logs`) is written only by the server; it can't be forged.
- **Own notes**: everyone on a project can read all its notes, but only the writer can change them,
  including their drawing (enforced by the database, not just the screen).
- **Note pictures** are stored in the same private bucket at `{project}/note-images/{note}/…` and
  shown through signed links that expire after an hour.
- **Claude connector** (`/mcp`): every request needs a valid access token from Supabase's OAuth
  server; tools run through a Supabase client carrying **that person's** token, so RLS applies exactly
  as on the website (never the secret key). People must be fully signed in (with 2FA) to press
  Allow. No delete tools. CRM tools are only listed for admins and people with CRM + CRM in Claude,
  and the database refuses connector tokens CRM data otherwise (`private.crm_user()`). 300 tool calls per person per 10 minutes. Disconnect in Settings.
- **Outlook calendar**: each person's sign-in token or calendar link is encrypted (AES-256-GCM, key
  derived from `SUPABASE_SECRET_KEY`) and that column can't be read through the API by anyone; their
  copied meetings are visible only to them. Sign-in uses OAuth with PKCE and a state cookie tied to
  the person; only the narrow `Calendars.ReadBasic` permission is asked for. Calendar links are only
  downloaded from Outlook's own addresses (so the server can't be pointed elsewhere).
- **Messages are end-to-end encrypted** (Web Crypto: ECDH P-256 keys, AES-256-GCM, HKDF; the
  private key is kept in the browser and backed up only locked with the person's messages
  passphrase, PBKDF2 600,000 rounds). The database stores scrambled text; only chat members can read
  a chat's rows and files, admins included (admins are visible members of every project chat). Senders, times and edit/delete rights are set by the database. Leaving a chat forces a new
  chat key. Notifications are only written by database triggers. Details: docs/MESSAGING.md.
- **Theme cookie** (`ph-theme`) only holds a colour name; it's checked against the list and never
  trusted for anything else.
- **Assigning to-dos**: anyone on a project can assign its to-dos to anyone else on it. The
  database refuses an assignee who can't open the project, and unassigns people taken off it.
  "Added by" (`created_by`) is set by the database, so it can't be faked. Admins' names are visible
  to every signed-in person (so members can assign to them); other people's only to teammates.
- **Email links** are built from `SITE_URL`, never from the request's address (a faked "Host"
  header could otherwise point a real link at another site).
- **Redirects after login** (`?next=`) go through `safeNextPath()`: same-site paths only;
  control characters and backslashes are refused.
- **Security headers** (`next.config.ts`): no framing, nosniff, strict referrer, permissions
  policy, a basic CSP, HSTS in production.
- **Removed accounts** are signed out on their next click (`/auth/signout?reason=removed`).
- **Proof**: `supabase/tests/security-check.sql` runs over 100 checks of these rules on the real
  database and rolls everything back.

---

## 9. Database

29 migrations in `supabase/migrations/`, applied in order:

1. `20261111220000_schema.sql`: tables, enums, triggers (new user → profile; role and projects from the invitation)
2. `20261111220100_security.sql`: RLS on everything, 2FA rule, logged-out lockout, rate-limit function
3. `20261111220200_storage.sql`: the private `project-files` bucket and its rules
4. `20261111230000_private_helpers.sql`: moves helper functions into the `private` schema
5. `20261112000000_note_preview.sql`: `notes.preview` (first 160 characters)
6. `20261112120000_meetings.sql`: `meetings`
7. `20261112130000_folders.sql`: `folders`, `files.folder_id`
8. `20261112140000_readable_file_names.sql`: readable storage names; `file_overview` view
9. `20261112150000_invitation_tracking.sql`: invitation `user_id`, `last_sent_at`, `full_name`
10. `20261112160000_global_search.sql`: `search_everything()` and search columns
11. `20261112180000_invite_links.sql`: `invitations.token_hash` (fingerprint of the invite link code)
12. `20261112200000_task_assignees.sql`: assigning to-dos (assignee must be able to open the project;
    unassigned when taken off it; everyone signed in can see admins' names)
13. `20261112210000_personal_notes.sql`: own notes (only the writer, `created_by`, can edit/move/
    delete a note; admins can tidy up notes whose writer's account is gone; subpages must have the
    same writer as their parent)
14. `20261113120000_note_drawings.sql`: `notes.drawing` (ink and pictures as JSON, max 3 MB);
    pictures are stored at `{project}/note-images/{note}/…` in the private bucket
15. `20261113200000_connector_2fa.sql`: `private.connector_approvals`; `private.mfa_ok()` also
    accepts a connector token from the exact app the person approved with their 2FA code entered
16. `20261113220000_meeting_recorder.sql`: `notes.kind` (`personal` or `ai`; AI notes can be
    edited or deleted by anyone on the project, are always top-level, and a note's kind can't
    change); `meeting_recordings` (only the person who sent the bot sees or deletes a row; only
    the server writes them); `assign_recording()` and `file_recording_note()` (section 16)
17. `20261114140000_member_permissions.sql`: `profiles.can_create_projects` and
    `profiles.can_use_meeting_bot` (only admins can change them); members with permission can
    create projects and are added to them automatically; a project's creator can edit/archive it
    while they're on it
18. `20261115120000_transcript_files.sql`: `meeting_recordings.transcript_file_id`: which file in
    Files → Transcripts a meeting's transcript became (server-written, so it's saved once)
19. `20261117120000_creator_powers.sql`: whoever created a project can, while they're on it, delete
    it and add or remove other people on it (not themselves); `private.is_project_creator()`;
    `public.can_delete_project()` tells the app whether to show Delete and the member controls;
    a note's `updated_at` now only changes when its title, text or drawing changes (not when it's
    moved), so the editor's "only save over the version on screen" check isn't fooled by moves
20. `20261123120000_hide_my_notes.sql`: `hidden_note_writers` (your own row = your notes in that
    project are hidden); the notes read rule leaves out other people's hidden personal notes
    (`private.notes_hidden()`), and a storage rule keeps their pictures private
    (`private.note_picture_hidden()`). AI notes are never hidden
21. `20261124120000_outlook_calendar.sql`: `calendar_connections` (each person's Outlook sign-in or
    calendar link, encrypted; the `secret` column can't be read through the API at all) and
    `outlook_events` (each person's copied Outlook meetings; only they can see them, and they may only
    change which project one is linked to). See docs/OUTLOOK-CALENDAR.md
22. `20261130120000_task_status.sql`: `tasks.status` (`open`, `in_progress`, `blocked`, `done`)
    for the Tasks board; a trigger keeps Done and `completed_at` in step either way, so ticking a
    to-do off anywhere moves it to Done and moving it out of Done un-ticks it
23. `20261201120000_messages_and_notifications.sql`: encrypted Messages (`user_keys`,
    `key_backups`, `conversations`, `conversation_members`, `conversation_key_versions`,
    `conversation_keys`, `messages`, `message_reactions`, private `message-files` bucket) and
    `notifications` (written by triggers on to-dos, messages and group members). Chats change only
    through checked functions (`start_direct_chat`, `create_group_chat`, `open_project_chat`,
    `add_chat_members`, `remove_chat_member`, `rename_group_chat`); `chat_list()`,
    `unread_counts()`, `message_contacts()`. Project chats follow `project_members`. See
    docs/MESSAGING.md
24. `20261202120000_project_chats_for_everyone.sql`: a project chat includes the admins as well as
    the project's members from the start (and follows role changes); starting one, or being added
    to one or a group, sends an "added you to …" notification
25. `20261203120000_chat_history_for_newcomers.sql`: `conversation_members.added_by` ("Sam added you"
    in the chat list and the chat); `chat_list()` returns who added you and puts new chats on top;
    `keys_to_share()` lists chat keys (all versions) your chats' members are missing, so every
    unlocked browser shares them in the background and newcomers can read the whole history
26. `20261204120000_crm.sql`: the CRM (section 18): `profiles.can_use_crm`, `crm_*` tables and
    enums (the tracker's exact dropdowns), RLS for CRM users only, history/notification/rules
    triggers, contact erasure, `crm_dashboard`, `crm_report`, `crm_import`, `crm_remind_me`,
    `crm_similar_accounts`, `crm_project_customers`; notifications get `crm_type`, `crm_id`,
    `dedupe_key`; CRM users can message each other
27. `20261205120000_engagement_matches_wedge_fit.sql`: a delivery's engagement type
    (`crm_engagement`) now has the Wedge Fit options; existing deliveries converted, with the old
    value added to their notes (triggers paused, so nothing looks updated or notifies anyone)
28. `20261206120000_crm_in_claude.sql`: `profiles.can_use_crm_connector` ("CRM in Claude", admins
    only); `private.via_connector()` (the token carries a `client_id`); `private.crm_user()` refuses
    connector requests unless the person is an admin or has CRM + CRM in Claude; turning CRM off
    turns CRM in Claude off
29. `20261207120000_task_multiple_assignees.sql`: `tasks.assignee_ids` (everyone a to-do is for;
    `assignee_id` is kept as the first of them, and a change to it alone swaps just that person);
    each must be able to open the project and is taken off when they can't; new notification kinds
    `task_started`, `task_blocked`, `task_reopened`; `task_assigned` for each person added and
    `task_done` etc. to whoever added it and everyone on it (never the person who made the change)

**Tables**: `profiles`, `projects`, `project_members`, `notes`, `tasks`, `meetings`, `files`,
`folders`, `invitations`, `activity_logs`, `project_views`, `app_settings`, `rate_limits`,
`meeting_recordings`, `hidden_note_writers`, `calendar_connections`, `outlook_events`,
`user_keys`, `key_backups`, `conversations`, `conversation_members`, `conversation_key_versions`,
`conversation_keys`, `messages`, `message_reactions`, `notifications`, and the CRM's `crm_accounts`,
`crm_contacts`, `crm_opportunities`, `crm_opportunity_contacts`, `crm_activities`, `crm_deliveries`,
`crm_issues`, `crm_account_projects`, `crm_opportunity_projects`, `crm_delivery_projects`,
`crm_discussions`, `crm_email_links`, `crm_history`.
**View**: `file_overview` (every file with project, folder path, real name, size, uploader:
open it in Supabase's Table Editor). **Function**: `search_everything(query, limit)`.

Important: the first tables rely on Supabase's **"Automatically expose new tables"** setting
(ON) for their permissions. Keep it ON when creating a new Supabase project for this app.
**"Enable Data API"** must also be ON.

---

## 10. Rules for changing the code (lessons learned)

- Pure logic goes in plain `src/lib/*.ts` files with a test in `tests/unit/`; server data loading
  goes in `server-only` files; don't export non-component values from `"use client"` files.
- Never call `supabase.auth.getSession()` or `getAuthenticatorAssuranceLevel()` on the server:
  use `getClaims()` (and `getUser()` only for the 2FA factor list).
- Every dnd-kit `<DndContext>` needs a fixed `id` prop (otherwise hydration errors).
  The notes tree uses a "stable gap" sortable-tree design (`components/notes/note-tree.tsx`);
  tuning knobs `NEST_DELAY_MS` (250) and `LEVEL_DRAG_PX` (32).
- Hover-only menus need `[@media(hover:none)]:opacity-100` so phones can use them.
- Long user text needs `[overflow-wrap:anywhere]` and `min-w-0` on its parents.
- Search highlights (⟦ ⟧ markers) are rendered as text, never as HTML.
- **Colours**: never hard-code a hex colour in a screen; use the theme variables (`bg-card`,
  `text-muted-foreground`, or the extras like `bg-(--hover)`, `text-(--ok)`, `bg-(--paper)`), so
  every theme works. Add new colours to every theme block in `theme.css`.
- Drawings are stored in page units (the page is always 800 units wide) and scaled to the screen.
- New tables: add RLS, the 2FA restrictive rule, revoke `anon`, grant `authenticated`, and add
  checks to `security-check.sql`.
- After adding a migration, regenerate `src/types/database.ts`.
- ESLint includes React Compiler rules: `useCallback` dependencies must be whole values.
- **Fast taps:** `loading.tsx` files in `(app)/`, `projects/[projectId]/` and `.../notes/` make every
  tap show a placeholder at once, and let Next.js fetch each page's frame ahead of time (it skips
  pages that have none). New sections need to sit under one of them. Keep independent database
  calls in `Promise.all` (as in `getCurrentUser()`), not one after another.
- Open notes through `LatestNote` (never pass the page's note straight to the editor): the page's
  copy can be an old one the browser kept.
- **Don't switch on `experimental.staleTimes`** (keeping visited pages in memory): notes, to-dos and
  files are saved straight from the browser, so a kept page would show old content and the notes
  editor could save over newer text.

---

## 11. Testing

See **TESTING.md**. In short:
1. `npm run check` before every push (also runs on GitHub).
2. `supabase/tests/security-check.sql` in the SQL Editor after database changes (dev, then prod).
3. The click-through checklist in TESTING.md before big releases, with a test member account.

---

## 12. Known limits and ideas

**Known**
- Two people editing the same note at once (AI notes): no live co-typing. Each save only goes
  through if nobody else saved first (`.eq("updated_at", …)` in `note-editor.tsx`); otherwise your
  changes wait and a warning offers "Show their version" or "Keep mine".
- Live refresh is a check every 4 seconds (`LIVE_CHECK_MS` in `lib/note-tree.ts`), not Supabase
  Realtime: simpler, works on every plan, and the RLS rules apply to every check as normal.
- Meeting recorder: Recall.ai (the bot, recording, transcript) and Anthropic (the summary) are
  outside services that see the meeting's audio/words. Get approval before recording meetings with
  company or client information, and tell people they're being recorded (the bot also says so in
  the meeting chat). The Teams meeting must let guests join; the bot waits in the lobby to be let in.
- Notes save about a second after typing stops, and straight away when you leave the note (another
  tab or note), switch apps on a phone, or close the tab (small saves use `keepalive`). If you typed
  while a save was on its way and then left, the last changes are sent as soon as it finishes
  (fixed 13 Nov 2026: they used to be lost). `components/notes/use-autosave.ts`, `note-editor.tsx`.
- Coming back to notes (switching tabs, Back button) used to show the browser's older copy of the
  notes list and of a note, so a new note seemed to vanish and an old copy could be saved over
  newer text. Fixed 13 Nov 2026: the list and each opened note are re-read from the database
  (`notes-context.tsx`, `components/notes/latest-note.tsx`), and on a computer the **Notes** tab
  reopens the note you last had open in that project (`lib/last-note.ts`, kept in this browser's
  localStorage; phones show the list).
- Opening a note that contains a table triggers one harmless extra save.
- Files uploaded before migration 8 are stored as `{project}/{file id}` (no name) until renamed.
- Storage doesn't mirror ProjectHub folders (on purpose; folder paths are in `file_overview`).
- Note pictures follow the bucket's project-wide rule: anyone on the project could technically
  delete one through the API (the note itself, and its drawing, are still writer-only). Pictures in
  hidden notes can't be seen or opened by anyone else.
- Word and Markdown downloads show "[Picture]" where a picture is (the pictures are private);
  the PDF download has them.
- Hidden notes are hidden in the app, search and the Claude connector; anyone with access to the
  Supabase dashboard can still see all data.
- Claude connector: Supabase's OAuth server is in **beta**. Its tokens always say `aal1`, even when
  the person entered their 2FA code before pressing Allow (confirmed 13 Nov 2026). Migration 15
  handles this without weakening 2FA (see section 15). Someone who turns 2FA on after connecting
  needs to reconnect once.
- On phones the text re-wraps (it would be too small otherwise), so ink drawn next to a line of
  text can sit slightly off it there. On computers everything scales together.
- Messages: no push to phones while ProjectHub is closed (desktop alerts need it open in a tab);
  search in a chat covers the messages loaded; someone new to a chat reads the whole history once any member has ProjectHub
  open (keys are shared in the background, `keys_to_share()`); signing out doesn't lock Messages on that browser ("Lock messages
  here" does). Polling (2.5 s in an open chat, 4 s chat list, 15 s badges), not Realtime.

**Ideas offered, not built yet**: drag to-dos between days; repeating to-dos and meetings;
email people when a to-do is assigned to them; phone push notifications (service worker); adding ProjectHub meetings *to* Outlook (the Outlook
connection only reads); custom domain (also lets email come
from your own address);
an explicit-permissions migration so "Automatically expose new tables" could be turned off.

---

## 13. Running it elsewhere (Docker / Kubernetes) and handing it over

The app itself holds nothing on its own disk: all data (including note drawings and pictures) is
in Supabase. So running it anywhere means: **a Supabase project** + **the app** (Vercel, or the
container anywhere) + **HTTPS** in front + optionally **email** and the **meeting recorder**.

- Step-by-step setup for a new owner, in order: **README.md**
- Vercel: `docs/DEPLOY-VERCEL.md`
- Docker on one server: `docs/DEPLOY-DOCKER.md` (`Dockerfile`, `docker-compose.yml`, `.env.docker.example`)
- Kubernetes: `docs/DEPLOY-KUBERNETES.md` (`deploy/kubernetes/`)
- Free vs paid plans: `docs/PLANS-AND-COSTS.md`
- Email, meeting recorder, Claude connector: `docs/OPTIONAL-FEATURES.md`
- Problems: `docs/TROUBLESHOOTING.md`

Checked 14 November 2026: the image builds, runs read-only with no extra Linux permissions, its
health check reports healthy, and logged-out visitors are sent to /login.

Handing a copy to someone else: `npm run clean-copy` makes a copy without the owner's details,
keys or Git history (owner's checklist in `OWNER-NOTES.md`). The new owner creates their own
Supabase, hosting and service accounts and starts with an empty database.

---

## 14. Build history (short)

All built 6–13 November 2026 with Claude, step by step:

1. Architecture and accounts → Supabase schema and security → login, setup, 2FA
2. Projects and home → notes (tree, drag and drop, autosave) → to-dos, calendar, meetings, sticky notes
3. Files and folders (readable storage names) → people and invites → search everything
4. Testing (unit tests, database security check, GitHub checks; found and fixed a redirect hole)
5. Deployment (Supabase prod in London, Vercel) → Docker and Kubernetes
6. Invite links that survive link scanners (Continue button, 7-day codes) → automatic invite
   emails (Gmail SMTP) that don't name the admin
7. Instant taps (loading screens, faster login check)
8. Assigning to-dos to people, brighter to-do cards → everyone's own notes (view-only for others)
9. Colour themes, light note paper, drawing and screenshots on notes → drawings stay on the
   paper, one undo for text and drawing, keyboard shortcuts and screen-reader support

10. Claude connector (MCP) with sign-in through Supabase's OAuth server, an approval page and
    Settings → Connected apps
11. Meeting recorder (Recall.ai bot → transcript → Claude summary) and shared AI notes in each
    project; notes stay put after switching tabs
12. Per-member switches on the People page: Create projects, Meeting recorder
13. Transcripts saved to Files → Transcripts; Docker/Kubernetes and a hand-over README
14. Notes: live refresh, Download (PDF/Word/Markdown), Expand; creators can delete their projects
    and manage who's on them
15. Notes: pictures in the text, the page scales as one, right-click formatting bar, double-click
    to type, hide my notes from others
16. Outlook calendar: Sign in with Microsoft or a calendar link; meetings on Calendar and Home,
    linkable to projects, private to each person
17. Tasks as a board: Open / In progress / Blocked / Done columns, due dates, drag and drop,
    filters, search, list view
18. End-to-end encrypted Messages (chats, groups, project chats, files, mentions, reactions,
    to-dos from messages, security codes) and Notifications (to-dos given/finished, mentions,
    groups; badges, pop-ups, desktop alerts; links open the to-do)
19. Company CRM: accounts, contacts, pipeline board, activities, delivery, issues, reports,
    Excel tracker import, project/Messages/notification/Outlook links

Now: 29 database changes, 244 automated tests, the database security check, and browser runs
against the practice database: connector (38 steps), the CRM through the connector and its switch (64), meeting recorder (56 + 4 retry), notes after
switching tabs (23), permissions (29), project creators (16), live notes/download/expand (29),
pictures/layout/right-click/double-click/hiding (40), Outlook calendar (46, against stand-ins for
Microsoft; real Microsoft sign-in still needs trying on the live site), Tasks board (36), to-dos for several people and their alerts (28),
Messages and notifications with four people in separate browsers (72), project chats reaching
everyone (9), newcomers reading the whole history (13), the CRM (72: access, import, accounts,
duplicates, projects, activities, notifications, reminders, board by mouse and keyboard, lost/won,
stale, Discuss, the message menu's position, engagement types, issues, reports, erasure, phones).

---

## 15. Claude connector (use ProjectHub from Claude)

**What it is.** A "remote MCP server" at `https://<site>/mcp`. Someone adds it in Claude
(**Settings → Connectors → Add custom connector**, address `https://<your-site>/mcp`),
signs in to ProjectHub and presses **Allow**. Claude can then use these tools as that person:

| Reads | Writes (nothing is ever deleted) |
|---|---|
| CRM (admins, and members with **CRM in Claude**): `crm_overview`, `crm_find`, `crm_get_account`, `crm_get_deal`, `crm_list_deals`, `crm_list_activities`, `crm_list_issues`, `crm_list_deliveries` | CRM: `crm_add_account`, `crm_add_contact`, `crm_add_deal`, `crm_update_deal`, `crm_add_activity`, `crm_update_activity`, `crm_add_issue`, `crm_update_issue`, `crm_add_delivery`, `crm_update_delivery` |
| `about_me`, `list_projects`, `list_todos` (overdue / today / this week / for me, including shared ones…), `list_meetings`, `list_notes`, `read_note`, `search` | `add_todo` (for one or several people: "Sam and Priya"), `update_todo` (tick off, reopen, move to In progress / Blocked / Done, change due day, `for` / `also_for` / `no_longer_for`), `add_meeting`, `add_note` (in your own section, or with `ai: true` in the shared AI notes), `add_to_note` (your own notes and AI notes) |

Dates like "tomorrow", "Friday" and "2pm" are understood in the person's time zone. Each person
connects their own Claude account; it uses their own Claude plan, and costs ProjectHub nothing.

**How sign-in works.**
1. Claude calls `/mcp` without a token → `401` with `WWW-Authenticate: Bearer resource_metadata=…`.
2. Claude reads `/.well-known/oauth-protected-resource/mcp`: "sign in with
   `https://<ref>.supabase.co/auth/v1`" (Supabase's OAuth 2.1 server).
3. Claude registers itself with Supabase (dynamic client registration) and sends the person to
   Supabase, which sends them to **`/oauth/consent`** in ProjectHub. They log in (password and 2FA)
   if needed, see what Claude will be able to do, and press **Allow** (`actions/oauth.ts`).
4. Supabase gives Claude an access token (a normal ProjectHub login for that person) and a
   refresh token. Claude sends the access token with every request.
5. `/mcp` checks the token (`lib/mcp/auth.ts`), loads the person, and runs the tool through a
   Supabase client carrying their token, so all the database rules apply.

**Supabase settings (do this for dev and prod).** Authentication → **OAuth Server**:
enable it, set **Authorization Path** to `/oauth/consent`, and turn on **dynamic client
registration** ("Allow Dynamic OAuth Apps"). The Site URL (Authentication → URL Configuration) must
be the app's address, because the path is added to it. No database change and no new settings in
Vercel (it uses `SITE_URL` and the two public Supabase values).

**Code.** `src/app/mcp/route.ts` (HTTP), `src/lib/mcp/protocol.ts` (JSON-RPC, no extra package),
`tools.ts` (the tools), `crm-tools.ts` + `crm-words.ts` (the CRM tools; listed only when `me.crm`), `auth.ts` (token check), `metadata.ts` + `src/app/.well-known/*`
(discovery), `words.ts` (dates, times, names, text → note), `(auth)/oauth/consent/page.tsx`,
`components/settings/connected-apps.tsx`. Claude registers itself as a new app each time it
connects, so pressing **Allow** removes older connections with the same app name, Settings shows
each app once, and **Disconnect** removes all of that app's connections. The CSP `form-action` allows redirects back to
`claude.ai`, `claude.com` and localhost (Claude Code).

**Testing.** Unit tests in `tests/unit/mcp.test.ts`. On the live site: connect from Claude, then
ask "What projects do I have in ProjectHub?" and "Add a to-do to <project> for tomorrow".
Settings → Connected apps shows Claude, with Disconnect.

**People with two-step sign-in (2FA).** Supabase's connector tokens always say `aal1`, so the
database's 2FA rule would hide everything from them. So when someone presses **Allow** with their
code entered, the server (secret key) records "this person approved this exact app" in
`private.connector_approvals`, and `private.mfa_ok()` accepts a token carrying that app's
`client_id` for that person. Someone with only the password can't create the record (the page
needs the code; only the server can write it), one app's approval doesn't help any other app, and
Disconnect (or connecting again) removes it. Six checks in `security-check.sql` prove this.

**Troubleshooting.**
- "Couldn't reach the MCP server" in Claude: check `https://<site>/.well-known/oauth-protected-resource/mcp`
  opens and shows JSON; check the OAuth Server is enabled in Supabase.
- Sign-in page says "This request has expired": requests last ~10 minutes; connect again.
- Connector says "two-step sign-in": disconnect in Claude's connector settings, connect again, enter
  the 2FA code when ProjectHub asks, and press Allow.

---

## 16. Meeting recorder and AI notes

**What it does.** An admin, or a member with the *Meeting recorder* switch on, opens **Meeting recorder** (sidebar), pastes a Teams, Zoom or Google
Meet link and presses **Send notetaker**. A bot called "ProjectHub Notetaker" joins (from the lobby,
once someone lets it in), posts a chat message saying it's recording, and records. When the meeting
ends, ProjectHub gets the transcript, Claude writes the notes (summary, key points, decisions,
action items as tick boxes, open questions), and the page asks **"Which
project is this meeting for?"** (or uses the project picked when sending the bot). The notes become
an **AI note** in that project's Notes tab, in the **AI notes** section at the top. Anyone on the
project can open, add to, rename or delete AI notes (personal notes stay writer-only). The **full
transcript** is saved as a text file in that project's **Files → Transcripts** folder (made the first
time), named after what the meeting was about and the day, e.g. `Lens supplier decision - 14 Nov 2026.txt`
(the date in the sender's time zone; " (2)" is added if the name is taken). The AI note says where it is. Anyone can
also add a blank AI note with the **+**, and Claude can add one through the connector
(`add_note` with `ai: true`), which is the free way to summarise a transcript you upload to a Claude chat.

**Flow.**
1. `actions/meetings.ts` `sendBot`: admins and members with the switch on, 10 per hour, link checked (`lib/meetings/words.ts`
   `checkMeetingUrl`), row saved, then `lib/meetings/recall.ts` `createBot` (Recall's
   `POST /api/v1/bot/` with `recallai_streaming` transcription, the chat notice and our row id as metadata).
2. Recall calls **`/api/recall/webhook`** on every status change. The signature
   (`webhook-id`/`-timestamp`/`-signature`, HMAC with `RECALL_WEBHOOK_SECRET`, at most 5 minutes old)
   is checked first (`lib/meetings/signature.ts`); unsigned or wrong requests get 401. Status only
   moves forwards (`nextStatus`).
3. On `bot.done` / `transcript.done`, `lib/meetings/process.ts` runs after the reply (Next.js
   `after()`, up to 300 s): it claims the row (so a repeated webhook can't pay for two summaries),
   downloads the transcript, keeps a copy, **deletes the media at Recall**, asks Claude
   (`lib/meetings/summarise.ts`, Messages API) and marks it **ready**. If a project is set,
   `file_recording_note()` makes the AI note straight away, then `saveTranscriptFile()` uploads the
   transcript (server key) and adds it to Files (`meeting_recordings.transcript_file_id`, migration 18,
   makes sure it's saved once; if it fails, the recorder page's regular check tries again).
4. The person picks a project: `assign_recording()` (database function) checks they sent the bot
   and can open the project; the transcript file follows straight after.
5. While the recorder page is open it also asks Recall every 8 s (`checkRecordings`), so it works
   on your own computer, where Recall can't reach the webhook.

**Statuses**: joining → waiting in the lobby → recording → meeting over (getting the transcript) →
writing the summary → ready (pick a project) → added. Or "didn't work" with a plain reason
(nobody let it in, link wrong, nobody spoke, Claude busy…) and **Try again** (reuses the kept
transcript, so it doesn't need Recall again).

**Costs** (check the current prices on their sites): Recall.ai pay-as-you-go is about $0.50 per
recording hour plus $0.15 per hour for its transcription, with some free hours to start. Claude
Sonnet 5.5 is $2 / $10 per million input/output tokens, so a one-hour meeting is a few US cents
(`ANTHROPIC_MODEL=claude-haiku-5-5` is cheaper still). Set a spending limit in the Claude Console.
Claude Pro doesn't cover API use. The bot leaves after 10 minutes alone or in the lobby.

**Setup** (once; then the same Vercel settings for prod):
1. Recall.ai: sign up, choose the **EU (Frankfurt) region** (`eu-central-1`), create an API key;
   Developers → API Keys & Secrets → **Create Workspace Secret** (`whsec_…`); Webhooks → **Add
   Endpoint** `https://<your-site>/api/recall/webhook` (all bot and transcript events).
2. Claude Console: add a payment method/credit, set a monthly limit, create an API key.
3. Put `RECALL_API_KEY`, `RECALL_REGION`, `RECALL_WEBHOOK_SECRET`, `ANTHROPIC_API_KEY` in
   `.env.local` and in Vercel (Production, secrets marked Sensitive), redeploy.
4. Migration 16 on dev and prod, regenerate types, run the security check.

**Testing.** `tests/unit/meetings.test.ts` (links, statuses, transcript, summary → note,
signatures); `security-check.sql` (AI notes and recordings rules); a browser run with stand-ins
for Recall and Claude (51 steps). Live: send the bot to a Teams meeting you start yourself, talk
for a minute, end it, and pick a project when asked.

---

## 17. Messages and notifications

**Where things are**
- Pages: `app/(app)/messages/page.tsx` (`?chat=`, `&message=`), `app/(app)/notifications/page.tsx`.
- Encryption and data (browser): `lib/e2ee/crypto.ts` (tested), `keystore.ts` (IndexedDB),
  `messenger.ts` (keys, chat keys, send/edit/delete/react, files, polling queries).
- Server loaders: `lib/messages.ts`, `lib/notifications.ts`. Pure helpers: `lib/chat-text.ts`,
  `lib/notification-links.ts` (tested).
- UI: `components/messages/` (`messages-app`, `key-gate`, `chat-list`, `new-chat-dialog`, `thread`,
  `message-row`, `composer`, `attachment-view`, `thread-dialogs`, `passphrase-dialog`) and
  `components/notifications/` (`activity-context` = badges, pop-ups, desktop alerts;
  `notifications-view`; `notification-bell` for phones).
- To-do links: `tasks/page.tsx` reads `?task=`, `ScheduleProvider` gets `openTaskId` and opens that
  to-do's window, then removes `?task=` from the address.

**Rules worth keeping**
- A hover-only toolbar must stay shown while its menu is open (`message-row.tsx` keeps it open
  with `menuOpen`): a menu is placed next to its button, and a hidden button has no position, so
  the menu would jump to the top-left corner.
- Never send plaintext message content, chat keys or private keys to the server or into logs; never
  make `user_keys` writable for anyone else or `key_backups` readable by anyone else.
- Anything decrypted comes from another person's browser: `cleanBody()` accepts only the expected
  shape, links are http(s) only, files are shown inline only for safe picture types (`safeType`).
- The database decides sender, times, membership and who may edit; the browser can't.
- New kinds of notification: add the kind to the check constraint and a trigger (never let browsers
  insert), then `notificationHref` / `notificationAction` in `lib/notification-links.ts`.

---

## 18. CRM

Full guide for users: `docs/CRM.md`.

**Where things are**
- Pages: `app/(app)/crm/` (`page.tsx` overview, `accounts`, `contacts`, `opportunities` (board and
  `?view=list`), `activities` (`?open=<id>` opens one), `delivery`, `issues` (`?open=<id>` shows one
  with its history), `reports`, `import`). `layout.tsx` calls `requireCrm()` (404 without access).
- Server loading: `lib/crm/data.ts` (paged, filtered in the database). Browser saving:
  `lib/crm/client.ts`. Pure logic (tested): `lib/crm/options.ts` (dropdowns, stale rules),
  `values.ts` (one-off/recurring, reading "£2,500 one-off + £250/month"), `import.ts` (the workbook),
  `history.ts` (timeline wording).
- UI: `components/crm/` — `crm-provider` (add/edit windows, delete confirmation, "deal won" prompt,
  duplicate warnings), `record-form`, `record-parts` (Discuss, Message owner, Email, Link an email,
  project links, activity ticks, archive), `sections` (timeline, activities, emails, meetings),
  `pipeline-board` (dnd-kit), `import-wizard`, `charts` (no chart library), `controls` (filters in
  the address), `ui`.
- Elsewhere: sidebar link and the CRM switch on the People page (`permission-switches.tsx`);
  project Overview "Customers" box (`crm_project_customers`); `notification-links.ts` (crm_* kinds);
  `ActivityProvider` calls `crm_remind_me()` every 5 minutes for CRM users; the Messages composer
  picks up `sessionStorage["ph:draft:<chatId>"]` (left by Discuss).

**Rules worth keeping**
- Access is `private.crm_user()` in every CRM policy (admin or `can_use_crm`, plus the 2FA rule).
  Never show CRM data from a page that doesn't call `requireCrm()`, and never use the secret key for it.
- Dropdowns are Postgres enums with the tracker's exact labels; changing one is a migration.
  Exception, on purpose: engagement type uses the Wedge Fit labels (`ENGAGEMENT_TYPES = WEDGE_FITS`
  in `options.ts`; `OLD_ENGAGEMENT_TYPES` converts the tracker's older names on import).
- History is written by the `crm_log` trigger only; contact deletion erases the contact from history.
- Reminders are lazy (made when someone uses the app) and deduplicated by `dedupe_key`; there is no
  cron job, on purpose (free plans).
- Outlook: the CRM only uses the calendar connection people already made, `mailto:` / Outlook web
  compose links, and hand-pasted email links. It never asks Microsoft for mail permissions.
- Vercel Hobby is non-commercial: company CRM use needs Vercel Pro or self-hosting (the owner's
  decision; nothing was changed).
