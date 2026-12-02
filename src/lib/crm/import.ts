// Importing the Corvit UK Sales Pipeline Tracker (.xlsx) into the CRM.
// Pure functions (tested in tests/unit/crm-import.test.ts): they read the
// three data sheets, check every value against the tracker's own dropdowns,
// spot the example rows, group rows into companies without duplicates, and
// build what crm_import() (migration 26) saves in one go.
import {
  CLOSE_REASONS,
  DELIVERY_STAGES,
  DISTRIBUTORS,
  ENGAGEMENT_TYPES,
  OLD_ENGAGEMENT_TYPES,
  ISSUE_SOURCES,
  ISSUE_STATUSES,
  QUALIFICATIONS,
  SEVERITIES,
  SOURCES,
  STAGES,
  VERTICALS,
  WEDGE_FITS,
  YES_NO,
} from "@/lib/crm/options";
import { parseDealValue, type ParsedValue } from "@/lib/crm/values";

export type SheetData = { sheet: string; data: unknown[][] };
export type Person = { id: string; name: string };
export type SheetName = "Pipeline" | "Delivery" | "Issues Log";

export type PreviewRow = {
  id: string; // "Pipeline:5"
  sheet: SheetName;
  row: number; // the row number in Excel
  account: string;
  summary: string;
  errors: string[]; // can't be imported as it is
  warnings: string[]; // will be imported; worth a look
  example: boolean | "maybe";
  includeByDefault: boolean;
};

type Common = { id: string; accountName: string; accountKey: string };
type PipelineRow = Common & {
  title: string | null;
  source: string | null;
  vertical: string | null;
  wedge_fit: string | null;
  contactName: string | null;
  contactRole: string | null;
  qualification: string | null;
  stage: string | null;
  owner: string | null;
  value: ParsedValue;
  entered_on: string | null;
  updated_on: string | null;
  next_action: string | null;
  next_action_date: string | null;
  close_reason: string | null;
  notes: string | null;
};
type DeliveryRow = Common & {
  engagement_type: string | null;
  owner: string | null;
  handoff_date: string | null;
  kickoff_date: string | null;
  stage: string | null;
  retainer_review_date: string | null;
  proposal_template_ver: string | null;
  sow_template_ver: string | null;
  distributor: string | null;
  order_date: string | null;
  confirmed_lead_time: string | null;
  installer: string | null;
  install_date: string | null;
  warranty_commissioned: string | null;
  updated_on: string | null;
  notes: string | null;
};
type IssueRow = Common & {
  logged_on: string | null;
  severity: string | null;
  description: string | null;
  source: string | null;
  routed_to: string | null;
  status: string | null;
  resolution_notes: string | null;
  resolved_on: string | null;
};

export type Analysis = {
  rows: PreviewRow[];
  pipeline: PipelineRow[];
  deliveries: DeliveryRow[];
  issues: IssueRow[];
  /** Names used for owners / "Routed To", to match to ProjectHub people. */
  names: string[];
  /** Sheets that weren't found. */
  missing: SheetName[];
};

// ---------------------------------------------------------------------------
// Small readers
// ---------------------------------------------------------------------------
/** Same rule as the database's crm_name_key(): "Northwind Ltd" = "NORTHWIND LIMITED.". */
export function nameKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\b(ltd|limited|plc|llp|llc|inc|co|company|group|uk|the)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function text(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  if (v instanceof Date) return isoDate(v);
  const t = String(v).trim();
  return t ? t : null;
}

function isoDate(d: Date): string | null {
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
}

/** Dates arrive as real dates, "2026-08-20", "20/08/2026", or Excel day numbers. */
export function readDate(v: unknown): { value: string | null; bad: boolean } {
  if (v === null || v === undefined || v === "") return { value: null, bad: false };
  if (v instanceof Date) {
    const d = isoDate(v);
    return { value: d, bad: d === null };
  }
  if (typeof v === "number" && v > 20000 && v < 80000) {
    return { value: isoDate(new Date(Date.UTC(1899, 11, 30) + v * 86_400_000)), bad: false };
  }
  const t = String(v).trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(t);
  if (m) return valid(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})[/.](\d{1,2})[/.](\d{2,4})$/.exec(t);
  if (m) return valid(m[3].length === 2 ? 2000 + +m[3] : +m[3], +m[2], +m[1]);
  return { value: null, bad: true };
}

function valid(y: number, mo: number, d: number) {
  const date = new Date(Date.UTC(y, mo - 1, d));
  const ok = date.getUTCFullYear() === y && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d;
  return ok ? { value: date.toISOString().slice(0, 10), bad: false } : { value: null, bad: true };
}

function choice(v: unknown, options: readonly string[]): { value: string | null; bad: string | null } {
  const t = text(v);
  if (!t) return { value: null, bad: null };
  const found = options.find((o) => o.toLowerCase() === t.toLowerCase());
  return found ? { value: found, bad: null } : { value: null, bad: t };
}

/** "6b. Closed Lost" → "Closed Lost". */
export function readStage(v: unknown): { value: string | null; bad: string | null } {
  const t = text(v);
  if (!t) return { value: null, bad: null };
  return choice(t.replace(/^\s*\d+[a-z]?\.\s*/i, ""), STAGES);
}

/** "Northwind Ltd - FG-40F renewal" → company "Northwind Ltd", deal "FG-40F renewal". */
export function splitAccount(name: string): { account: string; title: string | null } {
  const m = /^(.+?)\s+[-–—]\s+(.+)$/.exec(name.trim());
  return m ? { account: m[1].trim(), title: m[2].trim() } : { account: name.trim(), title: null };
}

/** "K.Rashid" → K. / Rashid; "Jamie Elvin" → Jamie / Elvin. */
export function splitPerson(name: string): { first_name: string; last_name: string } {
  const t = name.trim().replace(/\s+/g, " ");
  const dot = /^([A-Za-z]{1,3}\.)\s*(.+)$/.exec(t);
  if (dot) return { first_name: dot[1], last_name: dot[2] };
  const i = t.lastIndexOf(" ");
  return i > 0 ? { first_name: t.slice(0, i), last_name: t.slice(i + 1) } : { first_name: t, last_name: "" };
}

/** Finds the ProjectHub person a tracker name means ("Sam" → Sam Patel). Only a single clear match counts. */
export function guessPerson(name: string, people: Person[]): string | null {
  const n = name.trim().toLowerCase();
  if (!n) return null;
  const exact = people.filter((p) => p.name.toLowerCase() === n);
  if (exact.length === 1) return exact[0].id;
  const first = people.filter((p) => p.name.toLowerCase().split(/\s+/)[0] === n || p.name.toLowerCase().split(/\s+/).includes(n));
  return first.length === 1 ? first[0].id : null;
}

// ---------------------------------------------------------------------------
// Reading the workbook
// ---------------------------------------------------------------------------
function findSheet(sheets: SheetData[], name: SheetName) {
  return sheets.find((s) => s.sheet.trim().toLowerCase() === name.toLowerCase());
}

// Columns by their heading (so moved columns still work).
function columns(header: unknown[]) {
  const map = new Map<string, number>();
  header.forEach((h, i) => {
    const t = text(h);
    if (t) map.set(t.toLowerCase().replace(/\s+/g, " "), i);
  });
  return (row: unknown[], ...names: string[]) => {
    for (const n of names) {
      const i = map.get(n.toLowerCase());
      if (i !== undefined) return row[i];
    }
    return null;
  };
}

// Blank, ignoring the tracker's Flag column (a formula on every row, even empty ones).
function blankChecker(header: unknown[]) {
  const flag = header.findIndex((h) => text(h)?.toLowerCase() === "flag");
  return (row: unknown[]) => row.every((c, i) => i === flag || c === null || c === undefined || String(c).trim() === "");
}

// The tracker's Legend says row 2 on each sheet is a filled-in example.
function exampleCheck(rowNumber: number, account: string, notes: string | null): boolean | "maybe" {
  if (/example row/i.test(notes ?? "") || /^acme retail group$/i.test(account)) return true;
  return rowNumber === 2 ? "maybe" : false;
}

export function analyseWorkbook(sheets: SheetData[]): Analysis {
  const out: Analysis = { rows: [], pipeline: [], deliveries: [], issues: [], names: [], missing: [] };
  const names = new Set<string>();
  const addName = (n: string | null) => n && names.add(n);

  // Pipeline ------------------------------------------------------------------
  const ps = findSheet(sheets, "Pipeline");
  if (!ps) out.missing.push("Pipeline");
  else if (ps.data.length) {
    const col = columns(ps.data[0]);
    const isBlank = blankChecker(ps.data[0]);
    ps.data.slice(1).forEach((row, i) => {
      const rowNumber = i + 2;
      if (isBlank(row)) return;
      const errors: string[] = [];
      const warnings: string[] = [];
      const fullName = text(col(row, "Account Name"));
      if (!fullName) {
        // A row with data but no company can't be placed.
        out.rows.push({ id: `Pipeline:${rowNumber}`, sheet: "Pipeline", row: rowNumber, account: "(no account name)", summary: "", errors: ["No account name"], warnings, example: false, includeByDefault: false });
        return;
      }
      const { account, title } = splitAccount(fullName);
      const pick = (label: string, v: unknown, options: readonly string[]) => {
        const c = choice(v, options);
        if (c.bad) warnings.push(`${label} "${c.bad}" isn't one of the tracker's options, so it's left blank`);
        return c.value;
      };
      const stage = readStage(col(row, "Stage"));
      if (stage.bad) errors.push(`Stage "${stage.bad}" isn't one of the pipeline stages`);
      const date = (label: string, v: unknown) => {
        const d = readDate(v);
        if (d.bad) warnings.push(`${label} "${text(v)}" isn't a date, so it's left blank`);
        return d.value;
      };
      const value = parseDealValue(col(row, "Est. Deal Value (£)", "Est. Deal Value", "Deal Value"));
      if (value.warning) warnings.push(`Value: ${value.warning}`);
      const owner = text(col(row, "Sales Owner"));
      addName(owner);
      const notes = text(col(row, "Notes"));
      const closeReason = pick("Close Reason", col(row, "Close Reason"), CLOSE_REASONS);
      if (stage.value === "Closed Lost" && !closeReason) warnings.push("Closed Lost without a close reason");
      const rec: PipelineRow = {
        id: `Pipeline:${rowNumber}`,
        accountName: account,
        accountKey: nameKey(account) || account.toLowerCase(),
        title,
        source: pick("Source", col(row, "Source"), SOURCES),
        vertical: pick("Vertical", col(row, "Vertical"), VERTICALS),
        wedge_fit: pick("Wedge Fit", col(row, "Wedge Fit"), WEDGE_FITS),
        contactName: text(col(row, "Contact Name")),
        contactRole: text(col(row, "Contact Role")),
        qualification: pick("Qualification Status", col(row, "Qualification Status"), QUALIFICATIONS),
        stage: stage.value ?? (stage.bad ? null : "Lead Sourced"),
        owner,
        value,
        entered_on: date("Date Entered Pipeline", col(row, "Date Entered Pipeline")),
        updated_on: date("Last Updated", col(row, "Last Updated")),
        next_action: text(col(row, "Next Action")),
        next_action_date: date("Next Action Date", col(row, "Next Action Date")),
        close_reason: closeReason,
        notes,
      };
      const example = exampleCheck(rowNumber, account, notes);
      out.pipeline.push(rec);
      out.rows.push({
        id: rec.id,
        sheet: "Pipeline",
        row: rowNumber,
        account,
        summary: [title, rec.stage, value.value_note ?? (value.one_off_value !== null ? `£${value.one_off_value}` : null)].filter(Boolean).join(" · "),
        errors,
        warnings,
        example,
        includeByDefault: errors.length === 0 && example !== true,
      });
    });
  }

  // Delivery ------------------------------------------------------------------
  const ds = findSheet(sheets, "Delivery");
  if (!ds) out.missing.push("Delivery");
  else if (ds.data.length) {
    const col = columns(ds.data[0]);
    const isBlank = blankChecker(ds.data[0]);
    ds.data.slice(1).forEach((row, i) => {
      const rowNumber = i + 2;
      if (isBlank(row)) return;
      const errors: string[] = [];
      const warnings: string[] = [];
      const account = text(col(row, "Account Name"));
      if (!account) {
        out.rows.push({ id: `Delivery:${rowNumber}`, sheet: "Delivery", row: rowNumber, account: "(no account name)", summary: "", errors: ["No account name"], warnings, example: false, includeByDefault: false });
        return;
      }
      const pick = (label: string, v: unknown, options: readonly string[]) => {
        const c = choice(v, options);
        if (c.bad) warnings.push(`${label} "${c.bad}" isn't one of the tracker's options, so it's left blank`);
        return c.value;
      };
      const date = (label: string, v: unknown) => {
        const d = readDate(v);
        if (d.bad) warnings.push(`${label} "${text(v)}" isn't a date, so it's left blank`);
        return d.value;
      };
      // Engagement types are the Wedge Fit options; the tracker's older names are converted.
      const engagement = (v: unknown) => {
        const old = OLD_ENGAGEMENT_TYPES[text(v) ?? ""];
        if (old) {
          warnings.push(`Engagement Type "${text(v)}" is an older option, so it's imported as "${old}"`);
          return old;
        }
        return pick("Engagement Type", v, ENGAGEMENT_TYPES);
      };
      const stage = choice(col(row, "Delivery Stage"), DELIVERY_STAGES);
      if (stage.bad) errors.push(`Delivery Stage "${stage.bad}" isn't one of the delivery stages`);
      const owner = text(col(row, "Delivery Owner"));
      addName(owner);
      const notes = text(col(row, "Notes"));
      const rec: DeliveryRow = {
        id: `Delivery:${rowNumber}`,
        accountName: account,
        accountKey: nameKey(account) || account.toLowerCase(),
        engagement_type: engagement(col(row, "Engagement Type")),
        owner,
        handoff_date: date("Handoff Complete Date", col(row, "Handoff Complete Date")),
        kickoff_date: date("Kickoff Call Date", col(row, "Kickoff Call Date")),
        stage: stage.value ?? (stage.bad ? null : "Onboarding"),
        retainer_review_date: date("Retainer Review Point Date", col(row, "Retainer Review Point Date")),
        proposal_template_ver: text(col(row, "Proposal Template Ver.", "Proposal Template Ver")),
        sow_template_ver: text(col(row, "SOW Template Ver.", "SOW Template Ver")),
        distributor: pick("Distributor Used", col(row, "Distributor Used"), DISTRIBUTORS),
        order_date: date("Order Date", col(row, "Order Date")),
        confirmed_lead_time: text(col(row, "Confirmed Lead Time")),
        installer: text(col(row, "Installer")),
        install_date: date("Install Date", col(row, "Install Date")),
        warranty_commissioned: pick("Warranty Comm'd", col(row, "Warranty Comm'd", "Warranty Commd"), YES_NO),
        updated_on: date("Last Updated", col(row, "Last Updated")),
        notes,
      };
      const example = exampleCheck(rowNumber, account, notes);
      out.deliveries.push(rec);
      out.rows.push({
        id: rec.id,
        sheet: "Delivery",
        row: rowNumber,
        account,
        summary: [rec.engagement_type, rec.stage].filter(Boolean).join(" · "),
        errors,
        warnings,
        example,
        includeByDefault: errors.length === 0 && example !== true,
      });
    });
  }

  // Issues Log ----------------------------------------------------------------
  const is = findSheet(sheets, "Issues Log");
  if (!is) out.missing.push("Issues Log");
  else if (is.data.length) {
    const col = columns(is.data[0]);
    const isBlank = blankChecker(is.data[0]);
    is.data.slice(1).forEach((row, i) => {
      const rowNumber = i + 2;
      if (isBlank(row)) return;
      const errors: string[] = [];
      const warnings: string[] = [];
      const account = text(col(row, "Linked Account"));
      const description = text(col(row, "Description"));
      if (!account) errors.push("No linked account");
      if (!description) errors.push("No description");
      const pick = (label: string, v: unknown, options: readonly string[]) => {
        const c = choice(v, options);
        if (c.bad) warnings.push(`${label} "${c.bad}" isn't one of the tracker's options, so it's left blank`);
        return c.value;
      };
      const date = (label: string, v: unknown) => {
        const d = readDate(v);
        if (d.bad) warnings.push(`${label} "${text(v)}" isn't a date, so it's left blank`);
        return d.value;
      };
      const severity = choice(col(row, "Severity"), SEVERITIES);
      if (severity.bad) errors.push(`Severity "${severity.bad}" isn't Critical, High, Medium or Low`);
      const routed = text(col(row, "Routed To"));
      addName(routed);
      const rec: IssueRow = {
        id: `Issues Log:${rowNumber}`,
        accountName: account ?? "",
        accountKey: account ? nameKey(account) || account.toLowerCase() : "",
        logged_on: date("Date Logged", col(row, "Date Logged")),
        severity: severity.value ?? (severity.bad ? null : "Medium"),
        description,
        source: pick("Source", col(row, "Source"), ISSUE_SOURCES),
        routed_to: routed,
        status: pick("Status", col(row, "Status"), ISSUE_STATUSES) ?? "Open",
        resolution_notes: text(col(row, "Resolution Notes")),
        resolved_on: date("Date Resolved", col(row, "Date Resolved")),
      };
      const example = exampleCheck(rowNumber, account ?? "", rec.description);
      out.issues.push(rec);
      out.rows.push({
        id: rec.id,
        sheet: "Issues Log",
        row: rowNumber,
        account: account ?? "(no account)",
        summary: [rec.severity, description?.slice(0, 80)].filter(Boolean).join(" · "),
        errors,
        warnings,
        example,
        includeByDefault: errors.length === 0 && example !== true,
      });
    });
  }

  out.names = Array.from(names).sort((a, b) => a.localeCompare(b));
  return out;
}

// ---------------------------------------------------------------------------
// What gets saved
// ---------------------------------------------------------------------------
export type ImportPayload = {
  accounts: { key: string; name: string; vertical: string | null; status: "Prospect" | "Active Customer"; owner_id: string | null }[];
  contacts: { key: string; account: string; first_name: string; last_name: string; role: string | null; owner_id: string | null }[];
  opportunities: Record<string, unknown>[];
  deliveries: Record<string, unknown>[];
  issues: Record<string, unknown>[];
};

export type Plan = {
  payload: ImportPayload;
  /** Rows that will be saved, and notes about how they were linked. */
  notes: Record<string, string[]>;
  counts: { accounts: number; contacts: number; opportunities: number; deliveries: number; issues: number };
};

export function buildImport(a: Analysis, include: Set<string>, people: Record<string, string | null>): Plan {
  const ok = (id: string) => include.has(id) && !a.rows.find((r) => r.id === id)?.errors.length;
  const pipeline = a.pipeline.filter((p) => ok(p.id));
  const deliveries = a.deliveries.filter((d) => ok(d.id));
  const issues = a.issues.filter((i) => ok(i.id) && i.accountKey);
  const notes: Record<string, string[]> = {};
  const note = (id: string, msg: string) => (notes[id] ??= []).push(msg);
  const person = (n: string | null) => (n ? (people[n] ?? null) : null);

  // Companies, once each.
  const accounts = new Map<string, ImportPayload["accounts"][number]>();
  const account = (key: string, name: string, vertical: string | null, owner: string | null) => {
    const existing = accounts.get(key);
    if (existing) {
      existing.vertical ??= vertical;
      existing.owner_id ??= person(owner);
      return key;
    }
    accounts.set(key, { key, name, vertical, status: "Prospect", owner_id: person(owner) });
    return key;
  };
  for (const p of pipeline) {
    account(p.accountKey, p.accountName, p.vertical, p.owner);
    if (p.stage === "Closed Won") accounts.get(p.accountKey)!.status = "Active Customer";
  }
  for (const d of deliveries) {
    if (!accounts.has(d.accountKey)) note(d.id, `"${d.accountName}" isn't on the Pipeline sheet, so it's added as a company of its own`);
    account(d.accountKey, d.accountName, null, d.owner);
    accounts.get(d.accountKey)!.status = "Active Customer";
  }
  for (const i of issues) {
    if (!accounts.has(i.accountKey)) note(i.id, `"${i.accountName}" isn't on the Pipeline or Delivery sheets, so it's added as a company of its own`);
    account(i.accountKey, i.accountName, null, null);
  }

  // Contacts, once per company and name.
  const contacts = new Map<string, ImportPayload["contacts"][number]>();
  for (const p of pipeline) {
    if (!p.contactName) continue;
    const key = `${p.accountKey}|${p.contactName.toLowerCase()}`;
    if (!contacts.has(key)) contacts.set(key, { key, account: p.accountKey, ...splitPerson(p.contactName), role: p.contactRole, owner_id: person(p.owner) });
  }

  const opportunities = pipeline.map((p) => ({
    key: p.id,
    account: p.accountKey,
    contact: p.contactName ? `${p.accountKey}|${p.contactName.toLowerCase()}` : undefined,
    title: p.title,
    source: p.source,
    vertical: p.vertical,
    wedge_fit: p.wedge_fit,
    qualification: p.qualification,
    stage: p.stage,
    owner_id: person(p.owner),
    one_off_value: p.value.one_off_value,
    recurring_value: p.value.recurring_value,
    recurring_period: p.value.recurring_period,
    value_note: p.value.value_note,
    entered_on: p.entered_on,
    updated_on: p.updated_on,
    next_action: p.next_action,
    next_action_date: p.next_action_date,
    close_reason: p.close_reason,
    notes: p.notes,
  }));

  // A delivery goes with its company's won deal, when there's exactly one free.
  const used = new Set<string>();
  const deliveryRows = deliveries.map((d) => {
    const won = pipeline.filter((p) => p.accountKey === d.accountKey && p.stage === "Closed Won" && !used.has(p.id));
    let opportunity: string | undefined;
    if (won.length === 1) {
      opportunity = won[0].id;
      used.add(opportunity);
      note(d.id, `Linked to the won deal on Pipeline row ${won[0].id.split(":")[1]}`);
    } else if (won.length > 1) {
      note(d.id, `${won.length} won deals for this company: link the right one after importing`);
    }
    return {
      account: d.accountKey,
      opportunity,
      engagement_type: d.engagement_type,
      owner_id: person(d.owner),
      handoff_date: d.handoff_date,
      kickoff_date: d.kickoff_date,
      stage: d.stage,
      retainer_review_date: d.retainer_review_date,
      proposal_template_ver: d.proposal_template_ver,
      sow_template_ver: d.sow_template_ver,
      distributor: d.distributor,
      order_date: d.order_date,
      confirmed_lead_time: d.confirmed_lead_time,
      installer: d.installer,
      install_date: d.install_date,
      warranty_commissioned: d.warranty_commissioned,
      notes: d.notes,
      updated_on: d.updated_on,
    };
  });

  const issueRows = issues.map((i) => ({
    account: i.accountKey,
    logged_on: i.logged_on,
    severity: i.severity,
    description: i.description,
    source: i.source,
    assigned_to: person(i.routed_to),
    status: i.status,
    resolution_notes: i.resolution_notes,
    resolved_on: i.resolved_on,
  }));

  const payload: ImportPayload = {
    accounts: Array.from(accounts.values()),
    contacts: Array.from(contacts.values()),
    opportunities,
    deliveries: deliveryRows,
    issues: issueRows,
  };
  return {
    payload,
    notes,
    counts: {
      accounts: payload.accounts.length,
      contacts: payload.contacts.length,
      opportunities: opportunities.length,
      deliveries: deliveryRows.length,
      issues: issueRows.length,
    },
  };
}
