// The CRM's choices: exactly the dropdowns from the Corvit UK Sales Pipeline
// Tracker (and the database's enums in migration 26). Plain lists, so the
// screens, the importer and the tests all use the same ones.

export const ACCOUNT_STATUSES = ["Prospect", "Active Customer", "Former Customer", "Inactive"] as const;
export const VERTICALS = ["Financial", "Retail", "Education", "Manufacturing", "General SME", "Healthcare", "Other"] as const;
export const SOURCES = ["Existing Base", "Partner/Referral", "Cold Outbound", "RFP/Tender", "Inbound/Web"] as const;
export const WEDGE_FITS = ["Core - Assess/Managed IT", "Hardware-Bundled", "Stretch - SOC/Protect", "Software Solution", "Public Sector RFP"] as const;
export const QUALIFICATIONS = ["Not Qualified", "Qualified", "Stretch Lead"] as const;
export const STAGES = ["Lead Sourced", "Qualified", "Discovery Call", "Proposal Sent", "Negotiation", "Closed Won", "Closed Lost"] as const;
export const OPEN_STAGES = STAGES.slice(0, 5);
export const CLOSE_REASONS = ["Price", "Timing", "Competitor", "No Budget", "No Decision Maker", "Scope Mismatch", "Other"] as const;
export const PERIODS = ["month", "quarter", "year"] as const;
export const ACTIVITY_TYPES = ["Call", "Meeting", "Email", "Follow-up", "Task", "Internal discussion", "Other"] as const;
export const ACTIVITY_STATUSES = ["Pending", "Completed", "Cancelled"] as const;
/** A delivery's engagement type uses the same options as a deal's Wedge Fit (migration 27). */
export const ENGAGEMENT_TYPES = WEDGE_FITS;
/** The tracker's older engagement names, and what each became (same as migration 27). */
export const OLD_ENGAGEMENT_TYPES: Record<string, (typeof WEDGE_FITS)[number]> = {
  Assess: "Core - Assess/Managed IT",
  "Managed IT / Protect / D&R Retainer": "Core - Assess/Managed IT",
  "Recover & Evolve": "Core - Assess/Managed IT",
  "Hardware-Attached Lane A": "Hardware-Bundled",
  "Hardware-Attached Lane B": "Hardware-Bundled",
};
export const DELIVERY_STAGES = ["Onboarding", "Execution", "Review", "Complete", "Steady-State (Retainer)"] as const;
export const DISTRIBUTORS = ["Comstor", "Exclusive Networks", "N/A"] as const;
export const YES_NO = ["Y", "N", "N/A"] as const;
export const SEVERITIES = ["Critical", "High", "Medium", "Low"] as const;
export const ISSUE_SOURCES = ["Customer-Initiated", "Delivery-Phase", "Sales/Delivery Conflict", "Hardware/Install"] as const;
export const ISSUE_STATUSES = ["Open", "In Progress", "Resolved"] as const;

export type AccountStatus = (typeof ACCOUNT_STATUSES)[number];
export type Vertical = (typeof VERTICALS)[number];
export type Source = (typeof SOURCES)[number];
export type WedgeFit = (typeof WEDGE_FITS)[number];
export type Qualification = (typeof QUALIFICATIONS)[number];
export type Stage = (typeof STAGES)[number];
export type CloseReason = (typeof CLOSE_REASONS)[number];
export type Period = (typeof PERIODS)[number];
export type ActivityType = (typeof ACTIVITY_TYPES)[number];
export type ActivityStatus = (typeof ACTIVITY_STATUSES)[number];
export type EngagementType = (typeof ENGAGEMENT_TYPES)[number];
export type DeliveryStage = (typeof DELIVERY_STAGES)[number];
export type Distributor = (typeof DISTRIBUTORS)[number];
export type YesNo = (typeof YES_NO)[number];
export type Severity = (typeof SEVERITIES)[number];
export type IssueSource = (typeof ISSUE_SOURCES)[number];
export type IssueStatus = (typeof ISSUE_STATUSES)[number];

export const PERIOD_LABEL: Record<Period, string> = { month: "a month", quarter: "a quarter", year: "a year" };
export const PERIOD_SHORT: Record<Period, string> = { month: "/mo", quarter: "/qtr", year: "/yr" };

/** The tracker numbers its stages ("6b. Closed Lost"); the CRM shows the name. */
export const STAGE_NUMBER: Record<Stage, string> = {
  "Lead Sourced": "1",
  Qualified: "2",
  "Discovery Call": "3",
  "Proposal Sent": "4",
  Negotiation: "5",
  "Closed Won": "6",
  "Closed Lost": "6b",
};

export const isClosed = (stage: string) => stage === "Closed Won" || stage === "Closed Lost";
/** Hardware details (distributor, order, installer, warranty) apply to Hardware-Bundled engagements. */
export const isHardware = (engagement: string | null | undefined) => engagement === "Hardware-Bundled";

/** The tracker's warning thresholds. */
export const STALE_DEAL_DAYS = 14;
export const STALE_DELIVERY_DAYS = 21;

export function daysSince(iso: string, now = new Date()): number {
  return Math.floor((now.getTime() - new Date(iso).getTime()) / 86_400_000);
}

/** "WARNING STALE" on the Pipeline sheet: open and not updated for more than 14 days. */
export function isStaleDeal(d: { stage: string; updated_at: string }, now = new Date()): boolean {
  return !isClosed(d.stage) && daysSince(d.updated_at, now) > STALE_DEAL_DAYS;
}

/** "WARNING STALE" on the Delivery sheet: not Complete and not updated for more than 21 days. */
export function isStaleDelivery(d: { stage: string; updated_at: string }, now = new Date()): boolean {
  return d.stage !== "Complete" && daysSince(d.updated_at, now) > STALE_DELIVERY_DAYS;
}

/** Colours for badges (theme-safe Tailwind classes). */
export const STAGE_TONE: Record<Stage, string> = {
  "Lead Sourced": "bg-slate-500/15 text-slate-700 dark:text-slate-300",
  Qualified: "bg-sky-500/15 text-sky-700 dark:text-sky-300",
  "Discovery Call": "bg-indigo-500/15 text-indigo-700 dark:text-indigo-300",
  "Proposal Sent": "bg-violet-500/15 text-violet-700 dark:text-violet-300",
  Negotiation: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
  "Closed Won": "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  "Closed Lost": "bg-rose-500/15 text-rose-700 dark:text-rose-300",
};
export const SEVERITY_TONE: Record<Severity, string> = {
  Critical: "bg-red-600 text-white",
  High: "bg-orange-500/20 text-orange-700 dark:text-orange-300",
  Medium: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
  Low: "bg-slate-500/15 text-slate-700 dark:text-slate-300",
};
export const STATUS_TONE: Record<AccountStatus, string> = {
  Prospect: "bg-sky-500/15 text-sky-700 dark:text-sky-300",
  "Active Customer": "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  "Former Customer": "bg-slate-500/15 text-slate-700 dark:text-slate-300",
  Inactive: "bg-slate-500/10 text-muted-foreground",
};
