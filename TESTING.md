# Testing ProjectHub

There are three kinds of checks. Run the first one whenever you change code,
the second after every database change, and the third before you deploy.

Checking a setup rather than code? `npm run doctor` checks the settings file, Supabase, the
database and the optional services in one go (see README.md).

## 1. Automated checks (one command)

```powershell
npm run check
```

This runs, in order:

| Command             | What it checks                                                        |
| ------------------- | --------------------------------------------------------------------- |
| `npm run typecheck` | The code fits together (types)                                        |
| `npm run lint`      | Common mistakes and React rules                                       |
| `npm test`          | The app's own logic (244 tests): redirects stay on this site, notes move correctly and are split by writer, day groups and calendar, the Tasks board (columns, filters, due labels), who a to-do can be assigned to, file names and allowed types, invite codes, emails can't be tampered with and don't name the admin, form rules, search links, drawing (saved drawings are checked, things stay on the page, select/move/resize/copy), the Claude connector (including how it reads CRM stages and options), the meeting recorder (links, statuses, transcripts, summaries, webhook signatures), downloading notes as Markdown and Word, the note page layout (text size, picture sizes, double-click indents), Outlook calendars (Microsoft and ICS events, repeating meetings, time zones, which links are accepted), the Messages encryption (only the right person can open a chat key, messages can't be moved or altered, wrong passphrases are refused, files and reactions, security codes) message/notification helpers (links and @mentions, where a notification goes) and the CRM (stale rules, reading deal values, importing the tracker: examples left out, bad rows refused, duplicates merged, people matched; CRM notification links) |

All green means it passed. A red ✗ shows the test name and what was expected.
`npm run test:watch` re-runs the tests every time you save a file.

The same checks run on GitHub on every push (the **Actions** tab, or the tick
or cross next to each commit).

## 2. Security check against the real database

`supabase/tests/security-check.sql` proves the database's own rules work on
your actual Supabase project. It creates throwaway test people and projects,
tries things as each of them (a member peeking at another project, someone
making themselves admin, a logged-out visitor, 2FA not entered…), then undoes
everything, so **nothing is saved**.

1. Copy it: `Get-Content supabase\tests\security-check.sql -Raw -Encoding UTF8 | Set-Clipboard`
2. Supabase dashboard → your **dev** project → **SQL Editor** → **+** → **Create a new snippet**
   (not "logs query": that uses a different language and fails with "sql parser error")
3. Click in the editor, press Ctrl+A then Delete, paste with Ctrl+V and click **Run**. If it warns
   about "destructive operations", click **Run query**: it only touches its own test data and
   undoes everything.
4. You should see one row: **ALL CHECKS PASSED**. An error starting with
   `FAIL:` says which rule broke. A FAIL about a rule you've just added usually means that
   database change hasn't been pushed to this project yet (`npx supabase migration list --remote`).

Run it again after every `npx supabase db push --remote`, and once on the
production project after deploying.

## 3. Click-through checklist

Use two browsers (or a normal and a private window): you as admin, and a test
member invited to **one** project.

**Signing in**
- [ ] Wrong password → "That email/username or password is not correct."
- [ ] Sign in with your username and with your email
- [ ] As admin you're asked for your 2FA code
- [ ] Forgot password → email arrives → **Continue** → new password → signed in

**Projects and home**
- [ ] Create, edit, archive and restore a project
- [ ] Today's to-dos and meetings appear on the sticky notes; ticking one crosses it out
- [ ] A very long to-do stays inside its sticky note

**Notes**
- [ ] New note, type, wait a moment, refresh: the text is still there
- [ ] Add a subpage; drag notes above/below others; hold on a note to put one inside; drag left to take it out

**To-dos and calendar**
- [ ] Tasks tab: the board shows Open / In progress / Blocked / Done with counts
- [ ] New task: pick a status and a due date (Today / Tomorrow / In a week / a date); it lands in the right column with "Due …"
- [ ] Drag a card to In progress, then Done ("Done today", the bar goes up), then back to Open
- [ ] The ⋯ menu's Move to works; with the keyboard: Tab to a card's handle, Space, →, Space
- [ ] Chips (Overdue, Today, This week, Done), Anyone → Me, and search filter the board; List shows a table
- [ ] Tick a to-do off on Home: it's in Done on the board
- [ ] Add a meeting; an end time before the start time is refused
- [ ] The Calendar shows both; clicking a day lists them

**Files**
- [ ] Upload a PDF and a photo; open the PDF; download it
- [ ] An .exe is refused with a clear message
- [ ] Make a folder, drag a file into it and back out; rename a file

**People and access**
- [ ] Invite the test member to one project; they set up their account from the link
- [ ] They see only that project in the sidebar, on the home page, in the calendar and in search
- [ ] Typing another project's address (`/projects/<id>`) as them shows "not found"
- [ ] They don't see People, New project, or project settings
- [ ] Give them a second project: it appears after a refresh. Remove them: they're signed out on their next click

**Invites and email**
- [ ] People page shows the green "emailed automatically" banner
- [ ] Invite a test address: the email arrives from "ProjectHub", says "You have been invited…",
      and doesn't show your name or address
- [ ] The link opens a page with a **Continue** button; pressing it lets them choose a username
- [ ] For someone who hasn't finished: **⋯ → New sign-up link** emails a fresh link; the old one
      stops working

**Assigning to-dos**
- [ ] As the member, add a to-do and assign it to you (the admin); you see "For you"
- [ ] **For me** shows only your to-dos; the to-do's editor says "Added by …"
- [ ] Take the member off the project: their to-dos there become unassigned

**Everyone's own notes**
- [ ] The member's notes appear under "<Name>'s notes", view only, for you
- [ ] Opening one shows "view only"; you can't type in it

**Permissions (People page)**
- [ ] Switch **Create projects** on for the test member: they get "Start new project"; make one;
      it opens and they can rename, archive and delete it (try deleting a second test one)
- [ ] In that project's **Members** tab they see **Add people** (not Invite by email); they add
      someone and take them off again, but have no button to take themselves off
- [ ] Someone they added can't add people, take people off or delete the project
- [ ] Switch it off: no create button, but their project stays and they can still work in it
- [ ] Take them off that project (Choose projects…): it disappears for them, you still have it
- [ ] Switch **Meeting recorder** on: they see Meeting recorder; off: it's gone

**Notes after switching tabs**
- [ ] Make a new note, type, click Tasks straight away, then Notes: on a computer the same note
      reopens with your text; on a phone it's in the list
- [ ] Edit a note, go to Calendar, press the browser's Back button: your latest text is there
- [ ] The test member sees the new note in your section

**Outlook calendar** (once Sign in with Microsoft is set up, docs/OUTLOOK-CALENDAR.md; use a work account only once IT has said yes)
- [ ] Settings → Outlook calendar → Sign in with Microsoft: you come back to "Outlook is connected" and your email
- [ ] Calendar: today's Outlook meetings in blue at the right times; click one: Join / Open in Outlook work
- [ ] Link a meeting to a project: it shows on that project's calendar and its note on Home
- [ ] The test member doesn't see your Outlook meetings anywhere
- [ ] Move a meeting in Outlook, press the "Outlook · updated…" button on the Calendar: it moves
- [ ] Disconnect in Settings: the meetings disappear

**CRM** (you, and the test member with and without the CRM switch)
- [ ] Without the switch: no CRM link, and `/crm` says "This page could not be found"
- [ ] People → the test member → turn on **CRM**: the CRM link appears for them (after a reload)
- [ ] CRM → Import tracker → choose the tracker: example rows unticked, rows with errors can't be ticked, names matched to people → Import → the report lists what was added and what wasn't
- [ ] Accounts: "Northwind Ltd" and "Northwind Limited" are one account; New account → type an existing name → "This might already be in the CRM"
- [ ] Leads & Opportunities: drag a deal to another stage; reload: it stayed. Move one to Closed Lost: it asks why. Move one to Closed Won: "set up delivery?" → the delivery form
- [ ] A deal not touched for 14 days shows ⚠ Stale (or check the Overview's "Needs attention")
- [ ] Add an activity for the test member: they get "… assigned you an activity"; Open goes to it; tick it done
- [ ] Log a High issue routed to them: they're told; the row is orange in Issues
- [ ] A deal → Discuss → pick them → Messages opens with a link to the deal ready to send
- [ ] In a chat, click ⋯ on a message: the menu opens right next to it (not in the corner) and stays there as you move onto it
- [ ] New delivery record: Engagement type lists the Wedge Fit options; Hardware-Bundled shows the hardware fields
- [ ] An account → Link a project → the project's Overview shows it under Customers
- [ ] Reports: change the date range and owner; the figures change
- [ ] Delete a test contact: gone, and its name no longer appears in any timeline
- [ ] On a phone: the board scrolls sideways inside itself; pages don't spill off the screen

**To-dos for several people**
- [ ] New task → tick yourself and the test member under **Who it's for** → Save: the card says "you and <them>"
- [ ] The test member gets "<you> gave you a to-do"; their **Me** filter shows it
- [ ] They move it to In progress, then Blocked, then Done: you're told each time ("started", "marked … as blocked", "finished"); they aren't
- [ ] Untick them and tick someone else: only the new person is told

**Messages and notifications** (you and the test member, in two browsers)
- [ ] Sidebar → Messages: "Set up secure messages"; choose a passphrase; the test member does the same
- [ ] New → the test member → Open chat; send "hi @<their name>" (pick them from the @ list)
- [ ] They get a pop-up / the Messages badge within about 15 seconds; the chat opens and reads fine; you see "Seen"
- [ ] Supabase → Table Editor → `messages`: the `ciphertext` is gibberish, not your words
- [ ] Reply, react 👍, edit (shows "(edited)"), delete (shows "This message was deleted") all show up on the other side
- [ ] Attach a picture and a PDF: the picture shows, the PDF downloads and opens
- [ ] ⋯ on a message → Make a to-do for them: they get "… gave you a to-do"; **Open to-do** opens it on the Tasks page
- [ ] They tick it off: you get "… finished a to-do"
- [ ] Shield button: both of you see the same security code
- [ ] A person who isn't on any of your projects can't find you under New and can't open your chat's link
- [ ] Lock button → Lock messages here → it asks for the passphrase; a wrong one is refused
- [ ] Another browser: it asks to unlock (not set up), and old messages open after the passphrase
- [ ] Notifications page: Mark all read clears the badge; Desktop alerts on → a to-do given to you while the tab is in the background shows a system notification

**Pictures, layout, right-click, double-click, hiding**
- [ ] Type a line, paste a screenshot (Ctrl+V): it sits under the line and you carry on typing below it (no Enter)
- [ ] Click the picture: blue outline, bin button and corner handle; drag the corner smaller; drag the picture somewhere else; Ctrl+Z
- [ ] Make the browser window narrower and wider: words stay on the same lines, pictures keep their shape and place
- [ ] Right-click a word: the bar appears above it; Bold works; Escape closes it. Right-click a picture: Small/Medium/Large/Full width
- [ ] Double-click on empty paper below the text, part-way across: typing starts there
- [ ] Eye button next to "My notes": the test member's list loses your notes within a few seconds; press it again and they come back
- [ ] An older note with a picture on the drawing layer: click and drag the picture without choosing Select first

**Live notes, Download, Expand** (two browsers: you and the test member)
- [ ] The member makes a note: it appears in your list within a few seconds, no refresh
- [ ] Open the member's note; they change it: your page updates and says "Updated with …'s changes"
- [ ] Both open the same AI note; you type; they change it: you get the "changed this note" warning,
      your words stay on screen; try "Show their version", then again with "Keep mine"
- [ ] The member deletes a note you have open: you see "This note has been deleted"
- [ ] Download → Word and Markdown: the files open with the title, text and lists
- [ ] Download → PDF: a print window with just the note (and its drawing), white page; Save as PDF
- [ ] Expand: the list hides and the page widens; refresh: still expanded; Narrow puts it back

**Drawing on notes**
- [ ] Pen, highlighter and eraser work with a mouse (and a finger on a phone)
- [ ] Paste a screenshot (Windows+Shift+S, then Ctrl+V on the note); drag it and resize it from
      the corner; it can't go off the paper
- [ ] Ctrl+Z undoes the last thing (drawing or text), Ctrl+Y redoes it
- [ ] Esc, then P / S / T switch tools; ? shows the shortcuts
- [ ] Refresh: the drawing and picture are still there; the member sees them in your note

**Themes and speed**
- [ ] Settings → Appearance: each theme changes the whole app straight away and is still set after
      a refresh; notes stay light paper with black writing
- [ ] Tapping between tabs shows the grey placeholder at once, then the content

**Claude connector**
- [ ] Settings → Connected apps shows the `/mcp` address
- [ ] In Claude: Settings → Connectors → Add custom connector → that address → sign in → **Allow**
- [ ] Ask Claude "What projects do I have in ProjectHub?": it lists only yours
- [ ] Ask it to add a to-do for tomorrow: it appears in the app with "Added by" you
- [ ] As the test member, Claude can't see projects they're not on, or change your notes
- [ ] Settings → Connected apps → Disconnect: Claude has to sign in again
- [ ] People → a member with CRM on: **CRM in Claude** is off; their Claude gets no CRM tools (ask "what's in the CRM pipeline?": it can't)
- [ ] Turn **CRM in Claude** on for them; in a new Claude chat ask for the pipeline overview, then "add a call with <contact> tomorrow": it appears in the CRM's Activities with their name
- [ ] Turn their **CRM** off: **CRM in Claude** goes off too, and Claude loses the CRM again

**Meeting recorder and AI notes**
- [ ] Sidebar → Meeting recorder: no yellow "isn't set up yet" box (all four settings are in Vercel)
- [ ] Start a Teams meeting yourself, copy its link, paste it, Send notetaker
- [ ] "ProjectHub Notetaker" appears in the lobby; let it in; it posts the recording notice in the chat
- [ ] The page shows Waiting in the lobby → Recording by itself
- [ ] Talk for a minute, end the meeting: Meeting over → Writing the summary → "Which project is
      this meeting for?" (the sidebar shows a 1)
- [ ] Pick a project → Open AI notes: summary, decisions, action items as tick boxes (no transcript)
- [ ] Open transcript (or the project's Files → Transcripts): `<title> - <date>.txt` with every line, time and speaker
- [ ] As the test member: the AI note is in **AI notes**, opens in the editor, and their changes save
- [ ] Recall.ai dashboard → the bot: its media has been deleted
- [ ] Send the bot to a meeting nobody lets it into: after 10 minutes it says "Nobody let the bot in"

**Search**
- [ ] Ctrl+K finds a note by a word inside it, a to-do, a meeting and a file
- [ ] As the test member, searching for something in a project they're not on finds nothing
