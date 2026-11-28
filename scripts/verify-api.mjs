#!/usr/bin/env node
/**
 * End-to-end checks against a running Growth Center (default http://localhost:3000).
 *   BASE_URL=https://your-app.vercel.app npm run verify
 * 1) Phase-1 audited numbers at several as-of dates  2) point-in-time traps  3) mutations recalc  4) confirm workflow  5) reset.
 * WARNING: step 3-5 write to the database and finish with a reset to the original dataset.
 */
const BASE = process.env.BASE_URL || "http://localhost:3000";
let pass = 0;
const fails = [];
const eq = (label, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  ok ? pass++ : fails.push(`${label}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
  console.log(`${ok ? "✓" : "✗"} ${label}${ok ? "" : `  (got ${JSON.stringify(got)}, want ${JSON.stringify(want)})`}`);
};
const api = async (path, opts = {}) => {
  const r = await fetch(BASE + path, { ...opts, headers: { "content-type": "application/json" } });
  const j = await r.json();
  if (!r.ok && !opts.allowError) throw new Error(`${path} → ${r.status} ${j.error}`);
  return j;
};
const dash = (d) => api(`/api/dashboard?asOf=${d}`);

console.log(`Verifying ${BASE}\n— reset to original first`);
await api("/api/reset", { method: "POST", body: JSON.stringify({ passcode: process.env.RESET_PASSCODE }) });

// 1) Audit
const audit = await api("/api/audit");
const dd = Object.fromEntries(audit.dedup.map((r) => [r.source_table, [r.raw_rows, r.exact_duplicates, r.same_id_conflicts]]));
eq("dedup interactions 953 raw / 3 dup / 0 conflicts", dd["Sponsor interactions"], [953, 3, 0]);
eq("dedup qualification 434 / 1 / 0", dd["Brand qualification"], [434, 1, 0]);
eq("dedup opp history 230 / 2 / 0", dd["Opportunity history"], [230, 2, 0]);

// 2) Numbers at 11 Apr 2025 (pre-festival)
const d = await dash("2025-04-11");
const f = d.funnel.all;
eq("funnel 180→74→60→46→24", [f.prospects, f.brands_positive_reply, f.conversations, f.proposals, f.signed], [180, 74, 60, 46, 24]);
eq("confirmed ₹22.4L = ₹20.0L cash + ₹2.4L in-kind", [f.confirmed_value_inr, f.confirmed_cash_value_inr, f.confirmed_inkind_value_inr], [2240000, 2000000, 240000]);
eq("qualified 60 / 55, confirmed 24 / 28", [d.targets.qualified_actual, d.targets.qualified_goal, d.targets.confirmed_actual, d.targets.confirmed_goal], [60, 55, 24, 28]);
const warm = d.channels.groups.find((g) => g.group === "warm"), cold = d.channels.groups.find((g) => g.group === "cold");
eq("warm 48 attempts (13%) → 24 signed", [warm.attempts, warm.attempt_share_pct, warm.signed], [48, 13, 24]);
eq("cold 321 attempts (87%), 141 brands → 0 signed", [cold.attempts, cold.attempt_share_pct, cold.brands_touched_unique, cold.signed], [321, 87, 141, 0]);
eq("8 stalled, ₹7.2L, 4 over 30 days", [d.stalled.count, d.stalled.total_proposed_value_inr, d.stalled.over_30_days], [8, 720000, 4]);
eq("stall range 12.5–64.5 days", [d.stalled.deals.at(-1).days_in_stage, d.stalled.deals[0].days_in_stage], [12.5, 64.5]);
eq("benchmarks 2d win / 6d loss", [d.benchmarks.negotiating_to_confirmed_median_days, d.benchmarks.negotiating_to_lost_median_days], [2, 6]);
eq("simulated collected ₹17.25L of ₹20.0L", [d.cash.simulated.collected_inr, d.cash.simulated.invoiced_net_inr], [1725000, 2000000]);
eq("simulated overdue ₹2.75L in 5 milestones", [d.cash.simulated.overdue_inr, d.cash.simulated.overdue_milestones], [275000, 5]);
eq("simulated budget plan ₹1,31,000", d.budget.totals.season_plan_inr, 131000);

// Point-in-time traps
const m19 = await dash("2025-03-19"), m20 = await dash("2025-03-20");
eq("O006 counted on 19 Mar, gone on 20 Mar (withdrawn): signed drops by 1", m19.funnel.all.signed - m20.funnel.all.signed, 1);
eq("cold signed 1 → 0 across 20 Mar", [m19.funnel.cold.signed, m20.funnel.cold.signed], [1, 0]);
eq("O006 ₹40k refunded on 20 Mar [S]", [m19.cash.simulated.refunded_inr, m20.cash.simulated.refunded_inr], [0, 40000]);
const m14 = await dash("2025-03-14"), m15 = await dash("2025-03-15");
eq("target version switches 14→15 Mar (20 → 28)", [m14.targets.confirmed_goal, m15.targets.confirmed_goal], [20, 28]);
eq("15 Mar: 17 of 28 (60.7%)", [m15.targets.confirmed_actual, m15.targets.confirmed_pct], [17, 60.7]);
eq("15 Mar stalled >6d = O053, O038, O048", m15.stalled.deals.map((x) => x.opportunity_id), ["O053", "O038", "O048"]);
const a20 = await dash("2025-04-20");
eq("20 Apr: 7 deals past 30 days", a20.stalled.over_30_days, 7);
eq("no future leakage: 1 Feb has 0 confirmed", (await dash("2025-02-01")).funnel.all.signed, 0);

// 3) Mutations recalc
await api("/api/deals", { method: "PATCH", body: JSON.stringify({ asOf: "2025-04-11", opportunity_id: "O048", stage: "partner_confirmed", effective_at: "2025-04-05", confirmed_value_inr: 81000, note: "verify script" }) });
const after = await dash("2025-04-11");
eq("after confirming O048: 25 signed, ₹23.21L, 7 stalled", [after.funnel.all.signed, after.funnel.all.confirmed_value_inr, after.stalled.count], [25, 2321000, 7]);
eq("O048 invisible as confirmed on 4 Apr (before its effective date)", (await dash("2025-04-04")).funnel.all.signed, 24);
eq("O048 creates simulated milestones (invoiced ₹20.81L)", after.cash.simulated.invoiced_net_inr, 2081000);
await api("/api/deals", { method: "POST", body: JSON.stringify({ asOf: "2025-04-11", new_brand_name: "Verify Snacks", industry: "Food and beverage", sponsor_campaign_id: "SC02", support_type: "cash", proposed_value_inr: 120000, owner_name: "Riya Kapoor", created_at: "2025-04-01" }) });
const after2 = await dash("2025-04-11");
eq("new deal adds 1 opportunity and 1 warm prospect-free opp", [after2.funnel.all.opportunities, after2.funnel.warm.opportunities], [59, 26]);
await api("/api/budget", { method: "POST", body: JSON.stringify({ asOf: "2025-03-15", from_campaign_id: "SC01", to_campaign_id: "SC02", amount_inr: 4000, effective_date: "2025-03-15", reason: "verify" }) });
const b = (await dash("2025-04-11")).budget.campaigns;
eq("budget move SC01 → SC02 ₹4,000", [b.find((x) => x.sponsor_campaign_id === "SC01").adjusted_plan_inr, b.find((x) => x.sponsor_campaign_id === "SC02").adjusted_plan_inr], [20000, 24000]);
const tooMuch = await api("/api/budget", { method: "POST", allowError: true, body: JSON.stringify({ asOf: "2025-04-11", from_campaign_id: "SC01", to_campaign_id: "SC02", amount_inr: 999999, reason: "x" }) });
eq("over-allocation rejected", Boolean(tooMuch.error), true);
await api("/api/payments", { method: "POST", body: JSON.stringify({ asOf: "2025-04-11", milestone_id: "PM-O020-M2", event: "paid", event_at: "2025-04-10" }) });
eq("logging PM-O020-M2 paid adds ₹55k collected [S] (O048 invoices not yet due)", (await dash("2025-04-11")).cash.simulated.collected_inr, 1725000 + 55000);

// 4) Confirm workflow (dashboard alert → pending → confirm)
const stallAlert = after.alerts.find((x) => x.id === "stalled_negotiations");
const pend = await api("/api/actions", { method: "POST", body: JSON.stringify({ asOf: "2025-04-11", action_type: stallAlert.action.type, payload: stallAlert.action.payload }) });
const tasksBefore = (await api("/api/tasks")).tasks.length;
eq("pending action does not write", tasksBefore, 4);
await api("/api/actions", { method: "PATCH", body: JSON.stringify({ id: pend.id, decision: "confirm" }) });
eq("confirm creates 7 close-or-kill tasks", (await api("/api/tasks")).tasks.length, 11);
const again = await api("/api/actions", { method: "PATCH", allowError: true, body: JSON.stringify({ id: pend.id, decision: "confirm" }) });
eq("double-confirm rejected", Boolean(again.error), true);

// 5) Reset
await api("/api/reset", { method: "POST", body: JSON.stringify({ passcode: process.env.RESET_PASSCODE }) });
const r = await dash("2025-04-11");
eq("reset restores 24 signed / 8 stalled / ₹17.25L [S] / 4 tasks",
  [r.funnel.all.signed, r.stalled.count, r.cash.simulated.collected_inr, (await api("/api/tasks")).tasks.length], [24, 8, 1725000, 4]);
eq("raw dataset untouched after reset", (await api("/api/audit")).dedup.find((x) => x.source_table === "Sponsor interactions").raw_rows, 953);

console.log(`\n${pass} passed, ${fails.length} failed`);
if (fails.length) {
  console.log(fails.join("\n"));
  process.exit(1);
}
