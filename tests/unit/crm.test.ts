import { describe, expect, it } from "vitest";
import { isStaleDeal, isStaleDelivery, isHardware } from "@/lib/crm/options";
import { money, moneyShort, parseDealValue, totalValue, valueLabel } from "@/lib/crm/values";
import { analyseWorkbook, buildImport, guessPerson, nameKey, readDate, readStage, splitAccount, splitPerson } from "@/lib/crm/import";

const d = (s: string) => new Date(`${s}T00:00:00Z`);

describe("deal values", () => {
  it("keeps one-off and monthly amounts apart", () => {
    const v = parseDealValue("£2,500 one-off + £250/month");
    expect(v).toMatchObject({ one_off_value: 2500, recurring_value: 250, recurring_period: "month", value_note: "£2,500 one-off + £250/month", warning: null });
    expect(totalValue(v)).toBe(5500);
    expect(valueLabel(v)).toBe("£2,500 + £250/mo");
  });
  it("reads plain numbers as one-off amounts", () => {
    expect(parseDealValue(1340.72)).toMatchObject({ one_off_value: 1340.72, recurring_value: null, warning: null });
    expect(parseDealValue("£9,000")).toMatchObject({ one_off_value: 9000 });
  });
  it("flags ranges and TBC instead of guessing silently", () => {
    const range = parseDealValue("£700-£3,263");
    expect(range.one_off_value).toBe(700);
    expect(range.warning).toMatch(/range/i);
    expect(range.value_note).toBe("£700-£3,263");
    expect(parseDealValue("TBC")).toMatchObject({ one_off_value: null, warning: expect.stringMatching(/TBC/) });
    expect(parseDealValue(null)).toMatchObject({ one_off_value: null, warning: null });
  });
  it("understands other ways of writing recurring amounts", () => {
    expect(parseDealValue("£75 per month")).toMatchObject({ recurring_value: 75, recurring_period: "month" });
    expect(parseDealValue("£900 a year")).toMatchObject({ recurring_value: 900, recurring_period: "year" });
    expect(parseDealValue("£225 quarterly")).toMatchObject({ recurring_value: 225, recurring_period: "quarter" });
    expect(totalValue({ one_off_value: null, recurring_value: 225, recurring_period: "quarter", recurring_term_months: null })).toBe(900);
    expect(totalValue({ one_off_value: 100, recurring_value: 50, recurring_period: "month", recurring_term_months: 24 })).toBe(1300);
  });
  it("formats money", () => {
    expect(money(2500)).toBe("£2,500");
    expect(money(1340.72)).toBe("£1,340.72");
    expect(money(null)).toBe("—");
    expect(moneyShort(34500)).toBe("£35k");
    expect(moneyShort(1250)).toBe("£1.3k");
  });
});

describe("stale warnings (the tracker's Flag column)", () => {
  const now = d("2026-11-30");
  it("flags open deals not updated for more than 14 days", () => {
    expect(isStaleDeal({ stage: "Proposal Sent", updated_at: "2026-11-15T00:00:00Z" }, now)).toBe(true);
    expect(isStaleDeal({ stage: "Proposal Sent", updated_at: "2026-11-16T00:00:00Z" }, now)).toBe(false);
    expect(isStaleDeal({ stage: "Closed Won", updated_at: "2026-01-01T00:00:00Z" }, now)).toBe(false);
    expect(isStaleDeal({ stage: "Closed Lost", updated_at: "2026-01-01T00:00:00Z" }, now)).toBe(false);
  });
  it("flags deliveries not updated for more than 21 days unless Complete", () => {
    expect(isStaleDelivery({ stage: "Execution", updated_at: "2026-11-08T00:00:00Z" }, now)).toBe(true);
    expect(isStaleDelivery({ stage: "Execution", updated_at: "2026-11-09T00:00:00Z" }, now)).toBe(false);
    expect(isStaleDelivery({ stage: "Complete", updated_at: "2026-01-01T00:00:00Z" }, now)).toBe(false);
  });
  it("knows which engagements have hardware fields", () => {
    expect(isHardware("Hardware-Bundled")).toBe(true);
    expect(isHardware("Core - Assess/Managed IT")).toBe(false);
    expect(isHardware("Hardware-Attached Lane A")).toBe(false); // old name, converted on import
  });
});

describe("reading tracker cells", () => {
  it("matches company names however they're written", () => {
    expect(nameKey("Northwind Ltd")).toBe(nameKey("NORTHWIND LIMITED."));
    expect(nameKey("Chatoo & Son Opticians")).toBe(nameKey("Chatoo and Son Opticians"));
    expect(nameKey("Check Financial")).not.toBe(nameKey("Strive Mortgages"));
  });
  it("splits a deal name out of the account name", () => {
    expect(splitAccount("Northwind Ltd - FG-40F renewal")).toEqual({ account: "Northwind Ltd", title: "FG-40F renewal" });
    expect(splitAccount("Check Financial")).toEqual({ account: "Check Financial", title: null });
  });
  it("reads stages with or without the tracker's numbers", () => {
    expect(readStage("6b. Closed Lost").value).toBe("Closed Lost");
    expect(readStage("4. Proposal Sent").value).toBe("Proposal Sent");
    expect(readStage("Negotiation").value).toBe("Negotiation");
    expect(readStage("7. Celebrating").bad).toBe("Celebrating");
  });
  it("reads dates in every form the tracker uses", () => {
    expect(readDate(d("2026-09-03")).value).toBe("2026-09-03");
    expect(readDate("2026-08-20").value).toBe("2026-08-20");
    expect(readDate("29/11/2026").value).toBe("2026-11-29");
    expect(readDate(46000).value).toBe("2025-12-09");
    expect(readDate("31/02/2026")).toEqual({ value: null, bad: true });
    expect(readDate("soon")).toEqual({ value: null, bad: true });
  });
  it("splits contact names", () => {
    expect(splitPerson("K.Rashid")).toEqual({ first_name: "K.", last_name: "Rashid" });
    expect(splitPerson("L.O'Dell")).toEqual({ first_name: "L.", last_name: "O'Dell" });
    expect(splitPerson("Jamie Elvin")).toEqual({ first_name: "Jamie", last_name: "Elvin" });
  });
  it("matches tracker names to ProjectHub people only when it's clear", () => {
    const people = [
      { id: "1", name: "Sam Patel" },
      { id: "2", name: "Priya Patel" },
      { id: "3", name: "Jo Bloggs" },
    ];
    expect(guessPerson("Sam", people)).toBe("1");
    expect(guessPerson("jo bloggs", people)).toBe("3");
    expect(guessPerson("Patel", people)).toBeNull(); // two people
    expect(guessPerson("Alex", people)).toBeNull();
  });
});

// A small made-up workbook laid out like the real tracker.
const P_HEAD = ["Account Name", "Source", "Vertical", "Wedge Fit", "Contact Name", "Contact Role", "Qualification Status", "Stage", "Sales Owner", "Est. Deal Value (£)", "Date Entered Pipeline", "Last Updated", "Next Action", "Next Action Date", "Close Reason", "Flag", "Notes"];
const D_HEAD = ["Account Name", "Engagement Type", "Delivery Owner", "Handoff Complete Date", "Kickoff Call Date", "Delivery Stage", "Retainer Review Point Date", "Proposal Template Ver.", "SOW Template Ver.", "Distributor Used", "Order Date", "Confirmed Lead Time", "Installer", "Install Date", "Warranty Comm'd", "Last Updated", "Flag", "Notes"];
const I_HEAD = ["Date Logged", "Linked Account", "Severity", "Description", "Source", "Routed To", "Status", "Resolution Notes", "Date Resolved"];
const workbook = [
  {
    sheet: "Pipeline",
    data: [
      P_HEAD,
      ["Northwind LTD", "Partner/Referral", "Financial", "Core - Assess/Managed IT", "A.Smith", "Owner", "Qualified", "6b. Closed Lost", "Sam", "£2,500 one-off + £250/month", d("2026-09-03"), d("2026-10-14"), "Re-engage", d("2027-01-17"), "Timing", null, "Real deal on row 2"],
      ["Contoso Ltd - Router renewal", "Existing Base", "General SME", "Hardware-Bundled", "B.Jones", "CEO", "Qualified", "6. Closed Won", "Sam", 1340.72, d("2026-10-12"), d("2026-10-16"), null, null, null, null, "Paid"],
      ["CONTOSO LIMITED - Firewall renewal", "Existing Base", "General SME", "Hardware-Bundled", "B.Jones", "CEO", "Qualified", "4. Proposal Sent", "Sam", "£700-£3,263", d("2026-10-28"), d("2026-11-15"), "Chase PO", d("2026-11-23"), null, null, null],
      ["Fabrikam", "Smoke Signals", "Financial", null, null, null, "Qualified", "2. Qualified", "Pat", "TBC", d("2026-11-24"), d("2026-11-24"), null, null, null, null, null],
      ["Bad Stage Co", null, null, null, null, null, null, "9. Party", "Sam", null, null, null, null, null, null, null, null],
      [null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, "=formula", null],
    ],
  },
  {
    sheet: "Delivery",
    data: [
      D_HEAD,
      ["Acme Retail Group", "Hardware-Attached Lane A", "Sam", "2026-08-20", "2026-08-22", "Execution", null, "v1", "v1", "Comstor", "2026-08-21", "5 business days", "Sam", "2026-08-29", "N", "2026-08-22", null, "Example row - delete before real use."],
      ["Contoso Ltd", "Hardware-Bundled", "Sam", "2026-10-17", null, "Onboarding", "2027-10-01", null, null, "Exclusive Networks", null, null, null, null, "Y", "2026-10-20", null, null],
    ],
  },
  {
    sheet: "Issues Log",
    data: [I_HEAD, ["2026-08-19", "Acme Retail Group", "Medium", "Pricing delayed", "Delivery-Phase", "Sam", "In Progress", null, null], ["2026-11-01", "Northwind Ltd", "High", "Email outage", "Customer-Initiated", "Sam", "Open", null, null]],
  },
  { sheet: "Summary", data: [["ignored"]] },
];

describe("importing the tracker", () => {
  const a = analyseWorkbook(workbook);
  const byId = (id: string) => a.rows.find((r) => r.id === id)!;

  it("reads every data row (skipping blank ones) and ignores Summary", () => {
    expect(a.rows.map((r) => r.id)).toEqual([
      "Pipeline:2", "Pipeline:3", "Pipeline:4", "Pipeline:5", "Pipeline:6",
      "Delivery:2", "Delivery:3",
      "Issues Log:2", "Issues Log:3",
    ]);
    expect(a.missing).toEqual([]);
    expect(a.names).toEqual(["Pat", "Sam"]);
  });

  it("marks the example rows, and asks about row 2 when it looks real", () => {
    expect(byId("Delivery:2")).toMatchObject({ example: true, includeByDefault: false });
    expect(byId("Issues Log:2")).toMatchObject({ example: true, includeByDefault: false });
    expect(byId("Pipeline:2")).toMatchObject({ example: "maybe", includeByDefault: true });
  });

  it("refuses bad stages and explains odd values", () => {
    expect(byId("Pipeline:6").errors[0]).toMatch(/Stage "Party"/);
    expect(byId("Pipeline:6").includeByDefault).toBe(false);
    expect(byId("Pipeline:5").warnings.join(" ")).toMatch(/Source "Smoke Signals"/);
    expect(byId("Pipeline:5").warnings.join(" ")).toMatch(/TBC/);
    expect(byId("Pipeline:4").warnings.join(" ")).toMatch(/range/i);
  });

  it("builds companies once, with deals, contacts, deliveries and issues linked by id", () => {
    const include = new Set(a.rows.filter((r) => r.includeByDefault).map((r) => r.id));
    const plan = buildImport(a, include, { Sam: "user-sam", Pat: null });
    const names = plan.payload.accounts.map((x) => x.name).sort();
    expect(names).toEqual(["Contoso Ltd", "Fabrikam", "Northwind LTD"]);
    expect(plan.payload.accounts.find((x) => x.name === "Contoso Ltd")?.status).toBe("Active Customer");
    expect(plan.payload.accounts.find((x) => x.name === "Fabrikam")?.status).toBe("Prospect");
    expect(plan.counts).toEqual({ accounts: 3, contacts: 2, opportunities: 4, deliveries: 1, issues: 1 });
    const contoso = plan.payload.opportunities.filter((o) => o.account === plan.payload.accounts.find((x) => x.name === "Contoso Ltd")!.key);
    expect(contoso.map((o) => o.title)).toEqual(["Router renewal", "Firewall renewal"]);
    expect(plan.payload.deliveries[0]).toMatchObject({ opportunity: "Pipeline:3", engagement_type: "Hardware-Bundled", warranty_commissioned: "Y" });
    expect(plan.payload.opportunities[0]).toMatchObject({ one_off_value: 2500, recurring_value: 250, recurring_period: "month", stage: "Closed Lost", close_reason: "Timing", owner_id: "user-sam" });
    expect(plan.payload.opportunities.find((o) => o.account === nameKey("Fabrikam"))?.owner_id).toBeNull();
    expect(plan.payload.issues[0]).toMatchObject({ account: nameKey("Northwind Ltd"), severity: "High", assigned_to: "user-sam" });
  });

  it("never imports a row you untick, or a row with an error even if ticked", () => {
    const plan = buildImport(a, new Set(["Pipeline:6", "Issues Log:3"]), {});
    expect(plan.counts.opportunities).toBe(0);
    expect(plan.counts.issues).toBe(1);
    expect(plan.notes["Issues Log:3"][0]).toMatch(/added as a company of its own/);
  });
});

describe("CRM notifications", async () => {
  const { notificationHref, notificationSentence } = await import("@/lib/notification-links");
  const base = { project_id: null, task_id: null, conversation_id: null, message_id: null };
  const id = "c0000000-0000-4000-8000-000000000001";
  it("go to the record they're about", () => {
    expect(notificationHref({ ...base, kind: "crm_assigned", crm_type: "opportunity", crm_id: id })).toBe(`/crm/opportunities/${id}`);
    expect(notificationHref({ ...base, kind: "crm_due", crm_type: "activity", crm_id: id })).toBe(`/crm/activities?open=${id}`);
    expect(notificationHref({ ...base, kind: "crm_issue", crm_type: "issue", crm_id: id })).toBe(`/crm/issues?open=${id}`);
    expect(notificationHref({ ...base, kind: "crm_review", crm_type: "delivery", crm_id: id })).toBe(`/crm/delivery/${id}`);
  });
  it("never build a link from a bad id or type", () => {
    expect(notificationHref({ ...base, kind: "crm_assigned", crm_type: "opportunity", crm_id: "../../x" })).toBe("/crm");
    expect(notificationHref({ ...base, kind: "crm_assigned", crm_type: "nonsense", crm_id: id })).toBe("/crm");
  });
  it("read naturally, with or without someone behind them", () => {
    expect(notificationSentence({ kind: "crm_assigned", crm_type: "activity", title: "Call back" }, "Sam")).toBe("Sam assigned you an activity: Call back");
    expect(notificationSentence({ kind: "crm_due", crm_type: "activity", title: "Call back" }, null)).toBe("Due soon: Call back");
    expect(notificationSentence({ kind: "crm_due", crm_type: "opportunity", title: "Acme: send quote" }, null)).toBe("Next action due: Acme: send quote");
  });
});

describe("engagement types (the Wedge Fit options)", () => {
  it("are exactly the Wedge Fit options", async () => {
    const { ENGAGEMENT_TYPES, WEDGE_FITS } = await import("@/lib/crm/options");
    expect([...ENGAGEMENT_TYPES]).toEqual([...WEDGE_FITS]);
  });
  it("convert the tracker's older names on import, with a warning", () => {
    const old = (type: string) => ["Contoso Ltd", type, "Sam", null, null, "Onboarding", null, null, null, null, null, null, null, null, null, null, null, null];
    const a = analyseWorkbook([
      { sheet: "Delivery", data: [D_HEAD, ["Example row"], old("Assess"), old("Hardware-Attached Lane A"), old("Stretch - SOC/Protect"), old("Something else")] },
    ]);
    const row = (n: number) => a.rows.find((r) => r.id === `Delivery:${n}`)!;
    const types = [3, 4, 5, 6].map((n) => buildImport(a, new Set([`Delivery:${n}`]), {}).payload.deliveries[0]?.engagement_type ?? null);
    expect(types).toEqual(["Core - Assess/Managed IT", "Hardware-Bundled", "Stretch - SOC/Protect", null]);
    expect(row(3).warnings.join(" ")).toMatch(/older option.*Core - Assess\/Managed IT/);
    expect(row(6).warnings.join(" ")).toMatch(/isn't one of the tracker's options/);
  });
});
