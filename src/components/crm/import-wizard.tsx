"use client";

// Importing the sales tracker (Corvit_UK_Sales_Pipeline_Tracker.xlsx).
// The workbook is read here in the browser; only the rows you choose are sent,
// to ProjectHub's own database, in one step that saves all or nothing.
import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, CheckCircle2, FileSpreadsheet, Loader2, Upload } from "lucide-react";
import { cn } from "@/lib/utils";
import { analyseWorkbook, buildImport, guessPerson, type Analysis, type SheetData, type SheetName } from "@/lib/crm/import";
import { db, problem } from "@/lib/crm/client";
import { Button } from "@/components/ui/button";
import { useCrm } from "@/components/crm/crm-provider";

const MAX_BYTES = 10 * 1024 * 1024;
const SHEETS: SheetName[] = ["Pipeline", "Delivery", "Issues Log"];

type Result = { accounts_new: number; accounts_matched: number; contacts_new: number; contacts_matched: number; opportunities: number; deliveries: number; issues: number };

export function ImportWizard({ existingDeals }: { existingDeals: number }) {
  const router = useRouter();
  const { people } = useCrm();
  const [fileName, setFileName] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const [readError, setReadError] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [include, setInclude] = useState<Set<string>>(new Set());
  const [owners, setOwners] = useState<Record<string, string | null>>({});
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [tab, setTab] = useState<SheetName>("Pipeline");

  async function read(file: File) {
    setReadError(null);
    setAnalysis(null);
    setResult(null);
    setSaveError(null);
    if (!/\.xlsx$/i.test(file.name)) return setReadError("Choose an Excel workbook (.xlsx).");
    if (file.size > MAX_BYTES) return setReadError("That file is over 10 MB, which is far bigger than the tracker should be.");
    setReading(true);
    setFileName(file.name);
    try {
      const { default: readXlsxFile } = await import("read-excel-file/universal");
      const sheets = (await readXlsxFile(await file.arrayBuffer())) as unknown as SheetData[];
      const a = analyseWorkbook(sheets);
      if (a.missing.length === SHEETS.length) {
        setReadError("This workbook has no Pipeline, Delivery or Issues Log sheet, so it doesn't look like the sales tracker.");
      } else {
        setAnalysis(a);
        setInclude(new Set(a.rows.filter((r) => r.includeByDefault).map((r) => r.id)));
        setOwners(Object.fromEntries(a.names.map((n) => [n, guessPerson(n, people)])));
        setTab(SHEETS.find((s) => !a.missing.includes(s)) ?? "Pipeline");
      }
    } catch {
      setReadError("Couldn't read that workbook. Check it opens in Excel and isn't password-protected.");
    } finally {
      setReading(false);
    }
  }

  const plan = useMemo(() => (analysis ? buildImport(analysis, include, owners) : null), [analysis, include, owners]);

  async function save() {
    if (!plan) return;
    setSaving(true);
    setSaveError(null);
    const { data, error } = await db().rpc("crm_import", { p_data: plan.payload as never });
    setSaving(false);
    if (error) {
      setSaveError(`${problem(error, "The import failed.")} Nothing was saved, so you can fix it and try again.`);
      return;
    }
    setResult(data as unknown as Result);
    router.refresh();
  }

  if (result && analysis && plan) {
    const skipped = analysis.rows.filter((r) => !include.has(r.id) || r.errors.length);
    return (
      <div className="space-y-4" aria-live="polite">
        <div className="flex items-start gap-3 rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4">
          <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-emerald-600" />
          <div className="text-sm">
            <p className="font-semibold">Import complete</p>
            <ul className="mt-1 space-y-0.5">
              <li>Accounts: {result.accounts_new} added, {result.accounts_matched} matched to existing ones</li>
              <li>Contacts: {result.contacts_new} added, {result.contacts_matched} matched to existing ones</li>
              <li>Opportunities: {result.opportunities} added</li>
              <li>Delivery records: {result.deliveries} added</li>
              <li>Issues: {result.issues} added</li>
            </ul>
          </div>
        </div>
        <ReportList title={`Not imported (${skipped.length})`} rows={skipped.map((r) => ({ id: r.id, head: `${r.sheet} row ${r.row}: ${r.account || "(no company)"}`, lines: r.errors.length ? r.errors : [r.example ? "Example row, left out" : "Left out by you"] }))} />
        <ReportList title="Notes on what was imported" rows={Object.entries(plan.notes).map(([id, lines]) => {
          const r = analysis.rows.find((x) => x.id === id);
          return { id, head: r ? `${r.sheet} row ${r.row}: ${r.account}` : id, lines };
        })} />
        <ReportList title="Warnings" rows={analysis.rows.filter((r) => include.has(r.id) && !r.errors.length && r.warnings.length).map((r) => ({ id: r.id, head: `${r.sheet} row ${r.row}: ${r.account}`, lines: r.warnings }))} />
        <div className="flex flex-wrap gap-2">
          <Link href="/crm/opportunities" className="inline-flex h-9 items-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground">
            See the pipeline
          </Link>
          <Button variant="outline" onClick={() => window.print()}>
            Print this report
          </Button>
        </div>
      </div>
    );
  }

  const rows = analysis?.rows.filter((r) => r.sheet === tab) ?? [];

  return (
    <div className="space-y-5">
      <section aria-labelledby="step-1" className="rounded-xl border border-border bg-card p-4">
        <h2 id="step-1" className="mb-1 text-sm font-semibold">1. Choose the workbook</h2>
        <p className="mb-3 text-sm text-muted-foreground">
          The file is read in your browser. Nothing is saved until you press Import, and then only the rows you leave ticked.
        </p>
        <label className={cn("flex cursor-pointer flex-col items-center gap-2 rounded-lg border-2 border-dashed border-border p-6 text-center text-sm hover:bg-accent/40", reading && "pointer-events-none opacity-60")}>
          {reading ? <Loader2 className="size-6 animate-spin" /> : fileName ? <FileSpreadsheet className="size-6 text-muted-foreground" /> : <Upload className="size-6 text-muted-foreground" />}
          <span>{fileName ? `${fileName} · choose another` : "Choose Corvit_UK_Sales_Pipeline_Tracker.xlsx"}</span>
          <input
            type="file"
            accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            className="sr-only"
            aria-label="Workbook"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) void read(f);
            }}
          />
        </label>
        {readError && (
          <p role="alert" className="mt-2 text-sm text-destructive">
            {readError}
          </p>
        )}
      </section>

      {analysis && plan && (
        <>
          <section aria-labelledby="step-2" className="rounded-xl border border-border bg-card p-4">
            <h2 id="step-2" className="mb-1 text-sm font-semibold">2. Check the rows</h2>
            <p className="mb-3 text-sm text-muted-foreground">
              Example rows (the tracker&apos;s filled-in samples) are left out. Rows with errors can&apos;t be imported until they&apos;re fixed in the workbook. Untick anything else you don&apos;t want.
            </p>
            {analysis.missing.length > 0 && (
              <p className="mb-3 flex items-center gap-2 rounded-md bg-amber-500/10 px-3 py-2 text-sm">
                <AlertTriangle className="size-4 shrink-0 text-amber-600" /> No {analysis.missing.join(" or ")} sheet found; that part is skipped.
              </p>
            )}
            <div role="tablist" aria-label="Sheets" className="mb-3 flex flex-wrap gap-1">
              {SHEETS.filter((s) => !analysis.missing.includes(s)).map((s) => {
                const all = analysis.rows.filter((r) => r.sheet === s);
                const on = all.filter((r) => include.has(r.id) && !r.errors.length).length;
                return (
                  <button key={s} type="button" role="tab" aria-selected={tab === s} onClick={() => setTab(s)} className={cn("rounded-full border border-border px-3 py-1 text-sm", tab === s ? "border-primary bg-primary/10 font-medium" : "hover:bg-accent")}>
                    {s} · {on} of {all.length}
                  </button>
                );
              })}
            </div>
            {rows.length === 0 ? (
              <p className="text-sm text-muted-foreground">No rows on this sheet.</p>
            ) : (
              <div className="relative max-h-[28rem] overflow-auto rounded-lg border border-border">
                <table className="w-full min-w-[640px] text-sm">
                  <thead className="sticky top-0 bg-card">
                    <tr>
                      <th className="w-10 border-b border-border px-2 py-2 text-left">
                        <span className="sr-only">Import</span>
                      </th>
                      <th className="border-b border-border px-2 py-2 text-left text-xs font-medium text-muted-foreground">Row</th>
                      <th className="border-b border-border px-2 py-2 text-left text-xs font-medium text-muted-foreground">Company</th>
                      <th className="border-b border-border px-2 py-2 text-left text-xs font-medium text-muted-foreground">Details</th>
                      <th className="border-b border-border px-2 py-2 text-left text-xs font-medium text-muted-foreground">Checks</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => {
                      const bad = r.errors.length > 0;
                      const on = include.has(r.id) && !bad;
                      return (
                        <tr key={r.id} className={cn(!on && "text-muted-foreground", bad && "bg-red-500/5")}>
                          <td className="border-b border-border px-2 py-2 align-top">
                            <input
                              type="checkbox"
                              aria-label={`Import ${r.sheet} row ${r.row}`}
                              checked={on}
                              disabled={bad}
                              onChange={() =>
                                setInclude((cur) => {
                                  const next = new Set(cur);
                                  if (next.has(r.id)) next.delete(r.id);
                                  else next.add(r.id);
                                  return next;
                                })
                              }
                            />
                          </td>
                          <td className="border-b border-border px-2 py-2 align-top tabular-nums">{r.row}</td>
                          <td className="border-b border-border px-2 py-2 align-top font-medium">
                            {r.account || "—"}
                            {r.example === true && <span className="ml-2 rounded-full bg-muted px-2 py-0.5 text-[11px] font-normal">Example</span>}
                            {r.example === "maybe" && <span className="ml-2 rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-normal">Row 2: maybe an example</span>}
                          </td>
                          <td className="border-b border-border px-2 py-2 align-top">{r.summary}</td>
                          <td className="border-b border-border px-2 py-2 align-top text-xs">
                            {r.errors.map((e) => (
                              <p key={e} className="text-destructive">
                                ✕ {e}
                              </p>
                            ))}
                            {r.warnings.map((w) => (
                              <p key={w} className="text-amber-700 dark:text-amber-400">
                                ⚠ {w}
                              </p>
                            ))}
                            {!r.errors.length && !r.warnings.length && <span className="text-emerald-700 dark:text-emerald-400">✓ OK</span>}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {analysis.names.length > 0 && (
            <section aria-labelledby="step-3" className="rounded-xl border border-border bg-card p-4">
              <h2 id="step-3" className="mb-1 text-sm font-semibold">3. Match the people</h2>
              <p className="mb-3 text-sm text-muted-foreground">
                The tracker names owners and who issues are routed to. Match each to a ProjectHub person with CRM access, or leave it unassigned.
              </p>
              <ul className="grid gap-2 sm:grid-cols-2">
                {analysis.names.map((n) => (
                  <li key={n} className="flex items-center gap-2 text-sm">
                    <span className="w-32 shrink-0 truncate font-medium" title={n}>
                      {n}
                    </span>
                    <span aria-hidden>→</span>
                    <select aria-label={`ProjectHub person for ${n}`} value={owners[n] ?? ""} onChange={(e) => setOwners((o) => ({ ...o, [n]: e.target.value || null }))} className="h-8 min-w-0 flex-1 rounded-md border border-border bg-background px-2">
                      <option value="">Nobody (unassigned)</option>
                      {people.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section aria-labelledby="step-4" className="rounded-xl border border-border bg-card p-4">
            <h2 id="step-4" className="mb-1 text-sm font-semibold">{analysis.names.length > 0 ? "4" : "3"}. Import</h2>
            <p className="text-sm">
              This will add or match <strong>{plan.counts.accounts}</strong> accounts and <strong>{plan.counts.contacts}</strong> contacts, and add <strong>{plan.counts.opportunities}</strong> opportunities, <strong>{plan.counts.deliveries}</strong> delivery records and <strong>{plan.counts.issues}</strong> issues.
            </p>
            <p className="mt-1 text-xs text-muted-foreground">Companies already in the CRM are matched by name (“Ltd” and “Limited” count as the same), so they aren&apos;t duplicated.</p>
            {existingDeals > 0 && (
              <p className="mt-2 flex items-start gap-2 rounded-md bg-amber-500/10 px-3 py-2 text-sm">
                <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" />
                The CRM already has {existingDeals} {existingDeals === 1 ? "deal" : "deals"}. Importing adds deals, deliveries and issues as new records; it doesn&apos;t update existing ones. If you&apos;ve imported this workbook before, untick the rows already in the CRM.
              </p>
            )}
            {saveError && (
              <p role="alert" className="mt-2 text-sm text-destructive">
                {saveError}
              </p>
            )}
            <Button className="mt-3" disabled={saving || plan.counts.accounts + plan.counts.opportunities + plan.counts.deliveries + plan.counts.issues === 0} onClick={() => void save()}>
              {saving && <Loader2 className="size-4 animate-spin" />} Import
            </Button>
          </section>
        </>
      )}
    </div>
  );
}

function ReportList({ title, rows }: { title: string; rows: { id: string; head: string; lines: string[] }[] }) {
  if (!rows.length) return null;
  return (
    <section className="rounded-xl border border-border bg-card p-4" aria-label={title}>
      <h2 className="mb-2 text-sm font-semibold">{title}</h2>
      <ul className="space-y-1.5 text-sm">
        {rows.map((r) => (
          <li key={r.id}>
            <span className="font-medium">{r.head}</span>
            <ul className="text-xs text-muted-foreground">
              {r.lines.map((l) => (
                <li key={l}>{l}</li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </section>
  );
}
