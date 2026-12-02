# The CRM

A company-wide customer relationship manager inside ProjectHub: accounts, contacts, the sales
pipeline, activities, delivery, issues and reports. It uses ProjectHub's own sign-in, projects,
Messages, notifications and Outlook calendar connection; nothing new to sign up for, and nothing
extra to pay.

## Who can use it

- **Admins** always can.
- Anyone else needs the **CRM** switch: **Settings → Members → (person) → CRM**. Without it, the CRM
  link doesn't appear and every `/crm` page is "not found". This is enforced by the database
  (row level security), not just hidden in the menu: someone without the switch can't read a single
  CRM row, even with their own tools.
- Everyone with access sees all CRM records (it's company-wide). Deleting is narrower:
  - accounts: admins only (everyone else can **Archive**, which hides it but keeps its history)
  - contacts, deals, delivery records: an admin, the owner or whoever added it
  - activities: an admin, the person it's assigned to or whoever added it
  - issues: an admin or whoever logged it
- Project links only show projects you can open. A project linked by someone else that you can't open
  shows as "A project you can't open".

## The sections

| Tab | What's there |
|---|---|
| **Overview** | Key figures, what needs attention (stale deals, deals with no next action, overdue activities, serious issues, stale deliveries, retainer reviews), what's coming up, your Outlook meetings this week, and charts. |
| **Accounts** | Companies. Search, filter by status/vertical/owner, sort, archived ones. Each account page has its contacts, deals, delivery, issues, activities, linked projects, your upcoming Outlook meetings that mention the company, linked emails and a timeline of every change. |
| **Contacts** | People at those companies, with their deals, activities and emails. |
| **Leads & Opportunities** | The pipeline as a **board** (drag a deal between stages, or use the stage menu on its card; with a keyboard: Tab to the ⋮⋮ handle, Space, ← →, Space) or a **list** with filters and sorting. |
| **Activities** | Calls, meetings, emails, follow-ups and tasks: My open, Team open, Upcoming, Overdue, Completed. Tick the circle to mark one done. |
| **Delivery** | Won work being delivered: engagement type, owner, handoff, kickoff, stage, retainer review, templates, and (for hardware-attached engagements only) distributor, order, lead time, installer, install date and warranty. |
| **Issues** | Customer and delivery issues, most serious first. Critical rows are red, High orange. Click one to see its details and full history. |
| **Reports** | Sales, delivery, customers and issues, filtered by date range, owner and account. Every bar is labelled with its number; most link to the matching records. |

## Rules it follows

- **The tracker's dropdowns are kept exactly** (stages, sources, verticals, wedge fit, qualification,
  close reasons, delivery stages, distributors, severities, issue sources, statuses).
  They're database types, so nothing else can be saved.
- **Engagement type uses the Wedge Fit options** (Core - Assess/Managed IT, Hardware-Bundled,
  Stretch - SOC/Protect, Software Solution, Public Sector RFP), so a deal and its delivery are
  described the same way. The hardware details (distributor, order, installer, warranty) show for
  **Hardware-Bundled**. Changed on 1 Dec 2026 (migration 27): older records were converted
  (Assess, Managed IT / Protect / D&R Retainer and Recover & Evolve → Core - Assess/Managed IT;
  Hardware-Attached Lane A/B → Hardware-Bundled), with the old value written into their notes.
  A workbook that still uses the old names imports the same way, with a warning on each row.
- **Stale**: an open deal not updated for **14 days**, or a delivery (not Complete) not updated for
  **21 days**, gets a ⚠ Stale badge. Updating anything on the record clears it.
- **Values**: a deal has a **one-off** value and a **recurring** value (per month, quarter or year)
  stored separately. The "estimated total" is one-off + recurring for the term (12 months unless you
  set another term). The tracker's original text (e.g. "£700–£3,263 depending on licence") is kept in
  "Value as written".
- **Closed Lost** needs a close reason. **Closed Won** stamps the close date, tells the owner (and the
  account owner and any delivery owner) it needs handing off, and offers to set up the delivery record.
  One delivery record per won deal.
- **Duplicates**: adding an account warns if a similar company exists ("Ltd", "Limited", "plc",
  punctuation and case are ignored). Adding a contact warns about the same name or email.
- **Nothing disappears silently.** Deleting asks first; deleting an account with deals or deliveries
  is refused until they're moved or deleted (archive it instead). Every create, change and delete is
  recorded in the timeline with who did it and when.

## Notifications (the bell and pop-ups you already have)

| When | Who's told |
|---|---|
| A deal, delivery, activity or issue is given to someone | That person |
| A deal is won | The deal's owner, the account's owner, the delivery owner |
| A Critical or High issue is logged or raised to Critical/High | Who it's routed to, and the account owner |
| An activity is due today or tomorrow, or a deal's next action is | The assignee / deal owner |
| A retainer review is in the next 7 days | The delivery owner |

Nobody is notified about their own changes. The reminders (last three rows) are made while you use
ProjectHub, each one once, so no scheduled job (or paid plan) is needed. If nobody opens ProjectHub
for a while, the reminders arrive the next time they do.

## Messages and Outlook

- **Discuss** (on accounts, deals, deliveries and issues) starts an encrypted chat in Messages with
  the people you pick, linked to the record, with a link back to it ready to send. After that the
  button becomes **Open discussion**. **Message owner / salesperson** opens a one-to-one chat.
  A linked project's **Team chat** opens that project's chat.
- **Email** opens a new message in your email app (or **Outlook web**) addressed to the contact or
  account. ProjectHub doesn't send email itself.
- **Link an email**: paste the Outlook on the web link of an email (open it in a new window and copy
  the address) plus its subject, so it's kept with the record. ProjectHub **does not read your
  mailbox**: reading Outlook mail would need an extra Microsoft permission (Mail.Read) that your IT
  admin would have to approve, so it's deliberately not used. Only people who can open that email in
  Outlook can follow the link.
- **Your upcoming meetings**: the account page lists your own upcoming Outlook meetings (from the
  calendar you connected in Settings) whose title mentions the company. It doesn't see anyone else's
  calendar.

## Claude (the ProjectHub connector)

People who use ProjectHub from Claude (Settings → Connected apps) can also use the CRM there, if
they're an admin or an admin has turned on **CRM in Claude** for them (**People** page; it needs
**CRM** on first, and turning CRM off turns it off too). Members have it off until an admin turns it
on. The database enforces it, so without the switch Claude can't read a single CRM record, even
though they can use the CRM on the website.

What Claude can do, always as that person (the timeline shows their name, and notifications go
out as usual):

| Read | Add and change (nothing can be deleted) |
|---|---|
| `crm_overview` (pipeline by stage, what needs attention), `crm_find` (companies, contacts, deals), `crm_get_account`, `crm_get_deal`, `crm_list_deals` (stage, owner, company, wedge fit, stale), `crm_list_activities`, `crm_list_issues`, `crm_list_deliveries` | `crm_add_account` (stops at a likely duplicate), `crm_add_contact`, `crm_add_deal` (value written naturally: "£2,500 + £250/month"), `crm_update_deal` (stage, value, owner, next action, dates, add a note; Closed Lost needs a reason), `crm_add_activity` / `crm_update_activity`, `crm_add_issue` / `crm_update_issue`, `crm_add_delivery` (won deals only) / `crm_update_delivery` |

Things to ask: "What's stale in the pipeline?", "Log a call with Kay at Kestrel Dental for tomorrow
at 10", "Move the Kestrel managed IT deal to Proposal Sent and note that she wants it before
Christmas", "Which High issues are still open?". Claude is told to check before closing a deal.
Notes are always added to, never replaced. After getting the switch, start a new chat in Claude so it
sees the CRM tools.

The CRM holds customers' personal data: anything Claude reads is sent to the person's own Claude
account. Only turn this on for people whose Claude use is approved for company data.

## Projects

Link an account, deal or delivery to existing projects (or make a new project from it, if you're
allowed to create projects). A project's Overview then shows a **Customers** box for people with CRM
access: the linked companies with their open deals, deliveries and issues.

## Importing the Excel tracker

**CRM → Overview → Import tracker** (or `/crm/import`).

1. Choose `Corvit_UK_Sales_Pipeline_Tracker.xlsx`. It's read in your browser; nothing is saved yet.
2. Check the rows on the **Pipeline**, **Delivery** and **Issues Log** sheets:
   - The tracker's example rows (Acme Retail Group / "Example row") are left out. Row 2 of each sheet
     is marked "maybe an example": untick it if it is.
   - Rows with errors (an unknown stage, a company name missing…) can't be imported; fix them in the
     workbook and choose it again.
   - Warnings (a price range, "TBC", a date that couldn't be read) are imported; worth a look after.
   - Untick anything you don't want.
3. Match the tracker's names ("Sam", "Priya"…) to ProjectHub people with CRM access.
   Give them CRM access first, or leave them unassigned and assign later.
4. **Import**. Everything is saved in one go: if anything fails, nothing is saved. Then a report shows
   what was added, what was matched, and every row that wasn't imported and why.

How rows are matched: companies by name (so "Northwind Ltd" and "Northwind Limited" are one
account), contacts by company + name. Deals, deliveries and issues are always **added**, so importing
the same workbook twice adds them twice: untick rows already in the CRM. The Summary and Legend sheets
are not imported (the CRM works out its own figures). The Flag column is not imported (the CRM
works out "stale" itself).

## Personal data (UK GDPR)

- The CRM holds business contact details (names, job titles, work emails and phones). Only people an
  admin has given CRM access can see them. Keep notes factual and business-related.
- **Deleting a contact erases them**: their name and details are also removed from the timeline
  (the history keeps only that "a contact's details were erased"). Use this for erasure requests.
- Data stays in your own Supabase project (choose an EU or UK region for it). Nothing goes to any
  other service. The Excel file is read in the browser and isn't uploaded anywhere.
- Free Supabase has **no downloadable backups**; see PLANS-AND-COSTS.md.

## Plans and costs

The CRM uses only what ProjectHub already uses (Supabase and your hosting) and adds no paid service.
Two plan limits matter for company use:

- **Vercel Hobby (free) is for personal, non-commercial use only.** Using the CRM for Corvit's
  business is commercial use, so Vercel's terms need **Vercel Pro**, or host ProjectHub yourself
  (Docker). This is a decision for you (it costs money), so nothing has been changed.
- **Supabase Free** pauses after a week without use and has no backups.

## For developers

- Database: `supabase/migrations/20261204120000_crm.sql` (tables, enums, RLS, triggers, RPCs
  `crm_dashboard`, `crm_report`, `crm_import`, `crm_remind_me`, `crm_similar_accounts`,
  `crm_project_customers`). Security checks: the CRM section of `supabase/tests/security-check.sql`.
- Server loading: `src/lib/crm/data.ts`. Browser saving: `src/lib/crm/client.ts`.
  Options, stale rules and values: `src/lib/crm/options.ts`, `values.ts`. Import: `import.ts` (tested).
  History wording: `history.ts`.
- UI: `src/app/(app)/crm/**`, `src/components/crm/**` (`crm-provider` holds the add/edit windows,
  delete confirmation and "deal won" prompt; `record-parts` holds Discuss, Email, project links,
  activity ticks; `pipeline-board` the drag-and-drop board; `import-wizard` the import).
- To add a field: add the column (and to `crm_log`'s labels in `history.ts`), add it to `FIELDS` in
  `crm-provider.tsx`, to the save function in `client.ts`, then show it on the record page.
