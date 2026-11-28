"use client";
import { useState } from "react";
import { RotateCcw } from "lucide-react";
import { send, useApi, useApp } from "@/components/store";
import { Btn, Card, ErrorBox, Loading, Table, Tag } from "@/components/ui";

/* eslint-disable @typescript-eslint/no-explicit-any */
const RULES = [
  ["R1 Blank rows", "Fully blank spreadsheet rows are ignored."],
  ["R2 Deduplication", "Rows sharing a stable ID AND an identical payload are import retries: keep one (SQL DISTINCT ON id). The audit below counts them live and flags any same-ID conflict (none exist)."],
  ["R3 Versioning", "Brand qualification, opportunity history and targets are full-state versions. Use the single LATEST version with effective_at ≤ cutoff (ties: highest history ID). Never sum versions. App edits are added as NEW versions, so the same rule applies to them."],
  ["R4 Static records", "Brands, contacts and opportunities exist only from created_at ≤ cutoff."],
  ["R5 Events", "Interactions count only when occurred_at ≤ cutoff. Planned campaign dates are plans, not actuals."],
  ["Cutoff", "An as-of date D means the end of D in Asia/Kolkata: visible ⇔ timestamp < D + 1 day 00:00 IST. Every KPI, chart, deal view and copilot tool uses it."],
];
const DEFS = [
  ["Prospects", "Distinct brands with ≥1 outreach root event (outreach_sent, introduction_received, web_inbound)."],
  ["Conversations", "Distinct brands with a meeting_held."],
  ["Proposals", "Opportunities that ever reached proposal_sent, negotiating or partner_confirmed by the cutoff."],
  ["Signed", "Opportunities whose latest stage is partner_confirmed (a later withdrawal removes it, e.g. O006 on 20 Mar)."],
  ["Confirmed value", "Sum of confirmed_value_inr on latest versions, split cash vs in-kind. Not proof of payment."],
  ["Cash collected", "Never taken from the dataset (it has no receipts). Comes from the simulated payment schedule plus payments logged in the app."],
  ["Warm / cold", "Warm = SC02 Warm Partner Introductions, SC04 Partner Interest Form, SC05 Creator Network Referrals. Cold = SC01, SC03, SC06."],
  ["Stall", "More than 6 days in Negotiating (2025: every won deal closed in 2 days; every lost deal died at day 6)."],
];

export default function DataPage() {
  const { version, bump } = useApp();
  const { data, error } = useApi("/api/audit", [version]);
  const { data: meta } = useApi("/api/meta");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function reset() {
    let passcode: string | null = null;
    if (meta?.reset_protected) passcode = window.prompt("Reset passcode");
    else if (!window.confirm("Reset all app edits (deals, stage moves, tasks, initiatives, budget moves, payment logs) to the original dataset?")) return;
    setBusy(true);
    try {
      const r = await send("/api/reset", "POST", { passcode });
      setMsg(r.message);
      try { sessionStorage.removeItem("cf.chat"); } catch {}
      bump();
    } catch (e: any) {
      setMsg(e.message);
    } finally {
      setBusy(false);
    }
  }
  if (error) return <ErrorBox error={error} />;
  if (!data) return <Loading />;
  return (
    <div className="space-y-4">
      <Card title="Reset to original dataset" sub="Clears every app_* table and re-seeds the default plan. The raw_* tables, holding the original workbook loaded verbatim, are protected by database triggers and are never modified."
        right={<Btn kind="danger" onClick={reset} disabled={busy}><RotateCcw size={14} /> Reset to original dataset</Btn>}>
        {msg && <p className="text-sm text-teal-800">{msg}</p>}
      </Card>
      <div className="grid gap-4 xl:grid-cols-2">
        <Card title="Live dedup audit on the raw layer" tag="A" sub="Computed in SQL from the untouched raw tables on every load.">
          <Table head={["Source table", "ID field", "Raw rows", "Distinct IDs", "Duplicates", "Conflicts"]}>
            {data.dedup.map((r: any) => (
              <tr key={r.source_table}><td className="px-2 py-1.5">{r.source_table}</td><td className="px-2 py-1.5 text-xs">{r.id_field}</td><td className="px-2 py-1.5">{r.raw_rows}</td><td className="px-2 py-1.5">{r.distinct_ids}</td>
                <td className={`px-2 py-1.5 ${r.exact_duplicates ? "font-semibold text-amber-800" : ""}`}>{r.exact_duplicates}</td><td className="px-2 py-1.5">{r.same_id_conflicts}</td></tr>
            ))}
          </Table>
        </Card>
        <Card title="Data layers">
          <ul className="space-y-1.5 text-sm text-slate-700">
            <li><b>raw_*</b>: the original Challenge B workbook, row for row (duplicates kept). Read-only. <Tag kind="A" short /></li>
            <li><b>v_* views and as-of functions</b> (<code>opp_state(d)</code>, <code>qual_state(d)</code>, <code>interactions_at(d)</code>, <code>target_at(d)</code>): dedup + latest version + cutoff. <Tag kind="A" short /></li>
            <li><b>app_*</b>: your edits (deals, dated stage versions, tasks, initiatives, budget moves, payment logs, pending copilot actions). Merged into the views. <Tag kind="A" short /></li>
            <li><b>sim_budget_lines</b> + <b>v_payment_schedule</b>: simulated overlays (seeded, reproducible). <Tag kind="S" short /></li>
          </ul>
          <Table head={["App / sim table", "Rows"]} className="mt-3">
            {data.layers.map((l: any) => <tr key={l.t}><td className="px-2 py-1 text-xs">{l.t}</td><td className="px-2 py-1">{l.n}</td></tr>)}
          </Table>
        </Card>
      </div>
      <div className="grid gap-4 xl:grid-cols-2">
        <Card title="Data rules (applied in SQL)">
          <dl className="space-y-2 text-sm">{RULES.map(([k, v]) => <div key={k}><dt className="font-semibold text-slate-900">{k}</dt><dd className="text-slate-600">{v}</dd></div>)}</dl>
        </Card>
        <Card title="Metric definitions">
          <dl className="space-y-2 text-sm">{DEFS.map(([k, v]) => <div key={k}><dt className="font-semibold text-slate-900">{k}</dt><dd className="text-slate-600">{v}</dd></div>)}</dl>
          <div className="mt-3 rounded-lg border border-dashed border-orange-300 bg-orange-50 p-3 text-xs text-orange-900">
            <b>Simulated payment schedule:</b> 50% invoiced at signing (due +7 days), 50% due at T-14 (29 Mar 2025, or +7 days if signed later). Payer behaviour is seeded per deal: prompt 60% (0–5 days late), standard 25% (6–15), slow 10% (16–35), default 5% (second half never paid). In-kind deals are never invoiced. Withdrawn deals: unpaid instalments are cancelled and paid ones refunded.
          </div>
        </Card>
      </div>
      <Card title="Change log (latest 40)">
        <Table head={["#", "When (UTC)", "Actor", "Action", "Detail"]}>
          {data.change_log.map((c: any) => (
            <tr key={c.id}><td className="px-2 py-1 text-xs">{c.id}</td><td className="px-2 py-1 text-xs">{String(c.at).slice(0, 19)}</td><td className="px-2 py-1 text-xs">{c.actor}</td><td className="px-2 py-1 text-xs">{c.action}</td>
              <td className="max-w-xl truncate px-2 py-1 font-mono text-[11px] text-slate-500">{JSON.stringify(c.detail?.result ?? c.detail)}</td></tr>
          ))}
        </Table>
      </Card>
    </div>
  );
}
