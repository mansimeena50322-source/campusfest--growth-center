"use client";
import { useState } from "react";
import Link from "next/link";
import { AlertTriangle, MessageSquare } from "lucide-react";
import { useApi, useApp, send } from "@/components/store";
import { Btn, Card, ErrorBox, GroupDot, Loading, Severity, Stat, Table, Tag, fmtDate, fmtDay, inr, lakh, pct } from "@/components/ui";
import { CollectedChart, ConfirmationsChart, FunnelChart, ShareChart, TouchesChart } from "@/components/charts";
import { ActionCard, type Pending } from "@/components/ActionCard";

/* eslint-disable @typescript-eslint/no-explicit-any */
function Progress({ label, actual, goal, p }: { label: string; actual: number; goal: number; p: number | null }) {
  const w = Math.min(100, p ?? 0);
  return (
    <div>
      <div className="flex justify-between text-xs"><span className="font-medium text-slate-700">{label}</span><span className="tabular-nums text-slate-600">{actual} / {goal} · {pct(p)}</span></div>
      <div className="mt-1 h-2.5 rounded-full bg-slate-100"><div className={`h-2.5 rounded-full ${(p ?? 0) >= 100 ? "bg-teal-700" : "bg-slate-800"}`} style={{ width: `${w}%` }} /></div>
    </div>
  );
}

function Alerts({ alerts, asOf }: { alerts: any[]; asOf: string }) {
  const [pending, setPending] = useState<Record<string, Pending>>({});
  const [err, setErr] = useState<string | null>(null);
  const { askCopilot } = useApp();
  async function propose(a: any) {
    try {
      const p = await send("/api/actions", "POST", { asOf, action_type: a.action.type, payload: a.action.payload });
      setPending((x) => ({ ...x, [a.id]: p }));
    } catch (e: any) {
      setErr(e.message);
    }
  }
  if (!alerts.length) return <p className="text-sm text-slate-500">No rule is firing at this date.</p>;
  return (
    <div className="space-y-2.5">
      {err && <ErrorBox error={err} />}
      {alerts.map((a) => (
        <div key={a.id} className="rounded-lg border border-slate-200 p-3">
          <div className="flex flex-wrap items-center gap-2">
            <Severity s={a.severity} /><Tag kind={a.tag} short /><span className="text-[11px] text-slate-500">{a.bet}</span>
          </div>
          <p className="mt-1 text-sm font-semibold text-slate-900">{a.title}</p>
          <p className="text-xs text-slate-600">{a.detail}</p>
          {a.evidence?.length > 0 && (
            <details className="mt-1 text-xs text-slate-600">
              <summary className="cursor-pointer text-slate-500">Evidence ({a.evidence.length})</summary>
              <ul className="mt-1 list-disc pl-5">{a.evidence.map((e: string, i: number) => <li key={i}>{e}</li>)}</ul>
            </details>
          )}
          <div className="mt-2 flex flex-wrap gap-2">
            {a.action && !pending[a.id] && <Btn size="sm" kind="primary" onClick={() => propose(a)}>{a.action.label}</Btn>}
            <Btn size="sm" kind="ghost" onClick={() => askCopilot(`Explain this alert and what to do: "${a.title}"`)}><MessageSquare size={12} /> Ask copilot</Btn>
          </div>
          {pending[a.id] && <div className="mt-2"><ActionCard action={pending[a.id]} /></div>}
        </div>
      ))}
    </div>
  );
}

export default function Dashboard() {
  const { asOf, version, showSim } = useApp();
  const { data: d, error, loading } = useApi(`/api/dashboard?asOf=${asOf}`, [version]);
  if (error) return <ErrorBox error={error} />;
  if (!d) return <Loading label="Loading the dashboard…" />;
  const f = d.funnel.all, t = d.targets, c = d.cash, warm = d.channels.groups.find((g: any) => g.group === "warm"), cold = d.channels.groups.find((g: any) => g.group === "cold");

  return (
    <div className={`space-y-4 transition-opacity ${loading ? "opacity-60" : ""}`}>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Stat label="Prospects (brands touched)" value={f.prospects} sub={`${f.outreach_attempts} outreach attempts`} tag="A" />
        <Stat label="Conversations (met)" value={f.conversations} sub={`${pct(f.conversion_pct.prospect_to_conversation)} of prospects`} tag="A" />
        <Stat label="Proposals" value={f.proposals} sub={`${f.open_pipeline_deals} open deals · ${lakh(f.open_pipeline_value_inr)}`} tag="A" />
        <Stat label="Signed partnerships" value={<>{f.signed}<span className="text-base font-normal text-slate-500"> / {t.confirmed_goal ?? "—"}</span></>}
          sub={`${f.signed_cash_deals} cash · ${f.signed_inkind_deals} in-kind · ${t.target_version ?? ""}`} tag="A" tone={(t.confirmed_pct ?? 0) >= 100 ? "good" : "default"} />
        <Stat label="Confirmed value" value={lakh(f.confirmed_value_inr)} sub={`cash ${lakh(f.confirmed_cash_value_inr)} · not bank receipts`} tag="A" />
        {showSim ? (
          <Stat label="Cash collected (simulated)" value={lakh(c.simulated.collected_inr)} sub={`${pct(c.simulated.collection_rate_pct)} of invoiced · overdue ${lakh(c.simulated.overdue_inr)}`} tag="S" />
        ) : (
          <div className="flex items-center justify-center rounded-xl border border-dashed border-slate-300 p-3 text-center text-xs text-slate-500">Simulated cash hidden</div>
        )}
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <Card title={<><AlertTriangle size={15} className="text-amber-700" /> Scale / change / stop alerts</>} className="xl:row-span-2"
          sub="Rules from the strategy deck (slide 3), evaluated at the as-of date. Actions need your confirmation.">
          <Alerts alerts={d.alerts} asOf={asOf} />
        </Card>
        <Card title="Funnel: warm vs cold" tag="A" className="xl:col-span-2"
          sub={`All channels: ${f.prospects} prospects → ${f.conversations} conversations → ${f.proposals} proposals → ${f.signed} signed (${pct(f.conversion_pct.prospect_to_signed)}). Cash collected is simulated; see the cash panel.`}>
          <FunnelChart warm={d.funnel.warm} cold={d.funnel.cold} />
        </Card>
        <Card title="Warm vs cold: effort vs outcome" tag="A" className="xl:col-span-2"
          sub={`Warm: ${warm.attempts} attempts → ${warm.signed} signed (${lakh(warm.confirmed_value_inr)}). Cold: ${cold.attempts} attempts → ${cold.signed} signed.`}>
          <ShareChart groups={d.channels.groups} />
        </Card>
      </div>

      <Card title="Channel performance" tag="A" sub={d.channels.note}>
        <Table head={["Campaign", "Group", "Attempts", "Share", "Brands", "Positive reply", "Met", "Opps", "Signed", "Win rate", "Confirmed", "Per attempt", "Open pipeline", "Opt-outs"]}>
          {d.channels.campaigns.map((r: any) => (
            <tr key={r.sponsor_campaign_id} className="hover:bg-slate-50">
              <td className="px-2 py-1.5"><span className="font-medium text-slate-900">{r.campaign}</span> <span className="text-xs text-slate-400">{r.sponsor_campaign_id}</span></td>
              <td className="px-2 py-1.5"><GroupDot g={r.group} /></td>
              <td className="px-2 py-1.5">{r.attempts}</td><td className="px-2 py-1.5">{pct(r.attempt_share_pct)}</td>
              <td className="px-2 py-1.5">{r.brands_touched}</td><td className="px-2 py-1.5">{pct(r.positive_reply_rate_pct)}</td>
              <td className="px-2 py-1.5">{r.brands_met}</td><td className="px-2 py-1.5">{r.opportunities}</td>
              <td className={`px-2 py-1.5 font-semibold ${r.signed === 0 ? "text-red-700" : "text-teal-800"}`}>{r.signed}</td>
              <td className="px-2 py-1.5">{pct(r.win_rate_closed_pct)}</td><td className="px-2 py-1.5">{lakh(r.confirmed_value_inr)}</td>
              <td className="px-2 py-1.5">{inr(r.inr_confirmed_per_attempt)}</td>
              <td className="px-2 py-1.5">{r.open} · {lakh(r.open_value_inr)}</td><td className="px-2 py-1.5">{r.opt_outs}</td>
            </tr>
          ))}
          {d.channels.groups.map((g: any) => (
            <tr key={g.group} className="bg-slate-50 font-semibold">
              <td className="px-2 py-1.5">All {g.group} (unique brands)</td><td className="px-2 py-1.5"><GroupDot g={g.group} /></td>
              <td className="px-2 py-1.5">{g.attempts}</td><td className="px-2 py-1.5">{pct(g.attempt_share_pct)}</td><td className="px-2 py-1.5">{g.brands_touched_unique}</td>
              <td className="px-2 py-1.5">{pct(g.positive_reply_rate_pct)}</td><td className="px-2 py-1.5">{g.conversations}</td><td className="px-2 py-1.5">{g.opportunities}</td>
              <td className="px-2 py-1.5">{g.signed}</td><td className="px-2 py-1.5">{pct(g.win_rate_closed_pct)}</td><td className="px-2 py-1.5">{lakh(g.confirmed_value_inr)}</td>
              <td className="px-2 py-1.5">{inr(g.inr_confirmed_per_attempt)}</td><td className="px-2 py-1.5">{g.open_pipeline_deals} · {lakh(g.open_pipeline_value_inr)}</td><td className="px-2 py-1.5" />
            </tr>
          ))}
        </Table>
      </Card>

      <div className="grid gap-4 xl:grid-cols-3">
        <Card title={`Deal aging: stuck >${d.stalled.min_days} days in Negotiating`} tag="A" className="xl:col-span-2"
          sub={`${d.stalled.count} deals · ${lakh(d.stalled.total_proposed_value_inr)} proposed · ${d.stalled.over_30_days} over 30 days · earliest since ${fmtDate(d.stalled.earliest_stall_since)}. Benchmark: won deals left Negotiating in ${d.benchmarks.negotiating_to_confirmed_median_days ?? "—"} days, lost deals in ${d.benchmarks.negotiating_to_lost_median_days ?? "—"}.`}>
          {d.stalled.count === 0 ? <p className="text-sm text-slate-500">No deal is past the stall threshold at this date.</p> : (
            <Table head={["Deal", "Brand", "Origin", "Owner", "Proposed", "In stage since", "Days", "Severity", "BML on file"]}>
              {d.stalled.deals.map((r: any) => (
                <tr key={r.opportunity_id} className="hover:bg-slate-50">
                  <td className="px-2 py-1.5"><Link href={`/deals?id=${r.opportunity_id}`} className="font-medium text-sky-800 underline-offset-2 hover:underline">{r.opportunity_id}</Link></td>
                  <td className="px-2 py-1.5">{r.brand_name}</td><td className="px-2 py-1.5"><GroupDot g={r.group} /> <span className="text-xs text-slate-500">{r.campaign}</span></td>
                  <td className="px-2 py-1.5">{r.owner}</td><td className="px-2 py-1.5">{inr(r.proposed_value_inr)}</td><td className="px-2 py-1.5">{fmtDay(r.in_stage_since)}</td>
                  <td className="px-2 py-1.5 font-semibold">{r.days_in_stage}</td><td className="px-2 py-1.5"><Severity s={r.severity} /></td>
                  <td className="px-2 py-1.5 text-xs">{r.brand_marketing_lead_on_file ? "Yes, escalate" : "No"}</td>
                </tr>
              ))}
            </Table>
          )}
        </Card>
        <Card title="Targets vs actuals" tag="A" sub={t.target_version ? `${t.target_version} (effective ${fmtDate(t.target_effective_at)})` : "No target in force"}>
          {t.target_version && (
            <div className="space-y-4">
              <Progress label="Confirmed partnerships" actual={t.confirmed_actual} goal={t.confirmed_goal} p={t.confirmed_pct} />
              <Progress label="Qualified brands" actual={t.qualified_actual} goal={t.qualified_goal} p={t.qualified_pct} />
              <div className="rounded-lg bg-slate-50 p-2.5 text-xs text-slate-700">
                Gap <b>{t.confirmed_gap}</b> deals · <b>{t.days_to_event}</b> days to festival · need <b>{t.deals_needed_per_week ?? "—"}</b> deals per week
              </div>
              <div>
                <p className="mb-1 text-xs font-medium text-slate-600">New confirmations per week</p>
                <ConfirmationsChart weeks={d.weekly.weeks} />
              </div>
            </div>
          )}
        </Card>
      </div>

      {showSim ? (
        <div className="grid gap-4 xl:grid-cols-3">
          <Card title="Cash: confirmed vs collected" tag="AS" className="xl:col-span-2" sub={c.disclaimer}>
            <div className="grid gap-3 md:grid-cols-4">
              <Stat label="Confirmed cash value" value={lakh(c.actual.confirmed_cash_value_inr)} sub={`${c.actual.confirmed_cash_deals} cash deals (+${lakh(c.actual.confirmed_inkind_value_inr)} in-kind)`} tag="A" />
              <Stat label="Invoiced (net)" value={lakh(c.simulated.invoiced_net_inr)} sub={`refunded ${lakh(c.simulated.refunded_inr)} · cancelled ${lakh(c.simulated.cancelled_inr)}`} tag="S" />
              <Stat label="Collected" value={lakh(c.simulated.collected_inr)} sub={`before festival ${lakh(c.simulated.collected_before_festival_inr)}`} tag="S" />
              <Stat label="Overdue" value={lakh(c.simulated.overdue_inr)} sub={`${c.simulated.overdue_milestones} invoices`} tag="S" tone={c.simulated.overdue_inr > 0 ? "bad" : "default"} />
            </div>
            <div className="mt-3 grid gap-3 md:grid-cols-2">
              <div><p className="mb-1 text-xs font-medium text-slate-600">Cumulative collected by week <Tag kind="S" short /></p><CollectedChart weeks={d.weekly.weeks} /></div>
              <div>
                <p className="mb-1 text-xs font-medium text-slate-600">Overdue invoices <Tag kind="S" short /></p>
                {c.simulated.overdue_list.length === 0 ? <p className="text-sm text-slate-500">None.</p> : (
                  <Table head={["Milestone", "Brand", "Amount", "Days late"]}>
                    {c.simulated.overdue_list.map((p: any) => (
                      <tr key={p.milestone_id}><td className="px-2 py-1 text-xs">{p.milestone_id}</td><td className="px-2 py-1">{p.brand_name}</td><td className="px-2 py-1">{inr(p.amount_inr)}</td><td className="px-2 py-1">{p.days_overdue}</td></tr>
                    ))}
                  </Table>
                )}
              </div>
            </div>
          </Card>
          <Card title="Outreach budget & ROI" tag="S" sub={d.budget.note}>
            <Table head={["Campaign", "Plan", "Spent", "₹ confirmed per ₹1"]}>
              {d.budget.campaigns.map((b: any) => (
                <tr key={b.sponsor_campaign_id}>
                  <td className="px-2 py-1.5"><GroupDot g={b.group} /> <span className="text-xs">{b.campaign}</span></td>
                  <td className="px-2 py-1.5 text-xs">{inr(b.adjusted_plan_inr)}{b.adjusted_plan_inr !== b.season_plan_inr && <span className="block text-[10px] text-orange-800">was {inr(b.season_plan_inr)}</span>}</td>
                  <td className="px-2 py-1.5 text-xs">{inr(b.spend_to_date_inr)}</td>
                  <td className={`px-2 py-1.5 text-xs font-semibold ${b.confirmed_value_per_inr_spent ? "text-teal-800" : "text-red-700"}`}>{b.confirmed_value_per_inr_spent ?? 0}</td>
                </tr>
              ))}
            </Table>
            <p className="mt-2 text-xs text-slate-600">Spent to date {inr(d.budget.totals.spend_to_date_inr)}: warm {inr(d.budget.totals.warm_spend_inr)}, cold {inr(d.budget.totals.cold_spend_inr)}. Reallocate on <Link href="/plan" className="underline">Plan & Tasks</Link>.</p>
          </Card>
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-slate-300 p-4 text-center text-sm text-slate-500">Simulated payments & budget are hidden. Turn on the toggle in the header to show them.</div>
      )}

      <div className="grid gap-4 xl:grid-cols-3">
        <Card title="Weekly outreach: warm vs cold touches" tag="A" className="xl:col-span-2" sub="Warm sourcing dried up in the final weeks while cold volume continued.">
          <TouchesChart weeks={d.weekly.weeks} />
        </Card>
        <Card title="Confirmed value by industry" tag="A">
          <Table head={["Industry", "Deals", "Signed", "Value", "Avg"]}>
            {d.industries.industries.map((r: any) => (
              <tr key={r.industry}><td className="px-2 py-1 text-xs">{r.industry}</td><td className="px-2 py-1">{r.opportunities}</td><td className="px-2 py-1">{r.signed}</td><td className="px-2 py-1">{lakh(r.confirmed_value_inr)}</td><td className="px-2 py-1 text-xs">{inr(r.avg_deal_inr)}</td></tr>
            ))}
          </Table>
        </Card>
      </div>

      <Card title="Owners" tag="A">
        <Table head={["Owner", "Open deals", "Open value", "In negotiation", "Signed", "Confirmed value"]}>
          {d.owners.owners.map((r: any) => (
            <tr key={r.owner}><td className="px-2 py-1.5">{r.owner}</td><td className="px-2 py-1.5">{r.open_deals}</td><td className="px-2 py-1.5">{lakh(r.open_value_inr)}</td><td className="px-2 py-1.5">{r.negotiating}</td><td className="px-2 py-1.5">{r.signed}</td><td className="px-2 py-1.5">{lakh(r.confirmed_value_inr)}</td></tr>
          ))}
        </Table>
      </Card>
    </div>
  );
}
