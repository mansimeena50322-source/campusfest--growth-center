/**
 * Metrics engine (TypeScript port of the Phase 1 Python engine).
 * SQL does the data hygiene (dedup, latest version, as-of cutoff) in opp_state / qual_state / interactions_at /
 * v_payment_schedule. This module only aggregates those clean, point-in-time rows. Every number returned carries a tag:
 *   "A" = Actual (original dataset + user edits), "S" = Simulated overlay or planning assumption.
 */
import { db, ensureReady } from "./db";
import { COLD, EVENT_START, OPEN_STAGES, ROOT_TYPES, RULES, WARM, groupOf, normaliseAsOf } from "./constants";

/* eslint-disable @typescript-eslint/no-explicit-any */
export type Row = Record<string, any>;
export type Group = "all" | "warm" | "cold";

export interface Snapshot {
  asOf: string;
  cutoff: string;
  cutMs: number;
  event: Row;
  target: Row | null;
  campaigns: Row[];
  brands: Row[];
  contacts: Row[];
  interactions: Row[];
  qual: Row[];
  opps: Row[];
  versions: Row[];
  payments: Row[];
  budgetLines: Row[];
  budgetMoves: Row[];
  activations: Row[];
}

const DAY = 86_400_000;
export const ms = (ts: string) => Date.parse(ts.replace(" ", "T") + "Z");
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
const round = (x: number, d = 1) => (Number.isFinite(x) ? Math.round(x * 10 ** d) / 10 ** d : null);
const pct = (n: number, d: number) => (d > 0 ? round((100 * n) / d, 1) : null);
const uniq = (a: unknown[]) => new Set(a).size;
const median = (a: number[]) => {
  if (!a.length) return null;
  const s = [...a].sort((x, y) => x - y);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export async function loadSnapshot(asOfInput?: string | null): Promise<Snapshot> {
  await ensureReady();
  const sql = db();
  const asOf = normaliseAsOf(asOfInput);
  const d = asOf;
  const [event, target, campaigns, brands, contacts, interactions, qual, opps, versions, payments, budgetLines, budgetMoves, activations] =
    await Promise.all([
      sql`select * from raw_event limit 1`,
      sql`select * from target_at(${d}::date)`,
      sql`select * from v_campaigns order by sponsor_campaign_id`,
      sql`select * from v_brands where created_at < f_cut(${d}::date)`,
      sql`select * from v_contacts where created_at < f_cut(${d}::date)`,
      sql`select * from interactions_at(${d}::date)`,
      sql`select * from qual_state(${d}::date)`,
      sql`select * from opp_state(${d}::date)`,
      sql`select * from opp_versions_at(${d}::date) order by opportunity_id, effective_at, src_rank, seq, history_id`,
      sql`select * from v_payment_schedule where invoiced_at < f_cut(${d}::date) order by milestone_id`,
      sql`select * from sim_budget_lines order by sponsor_campaign_id, week_start`,
      sql`select * from app_budget_moves where effective_date <= ${d}::date order by id`,
      sql`select distinct on (activation_id) * from raw_activations where linked_at < f_cut(${d}::date) order by activation_id, row_no`,
    ]);
  const cutMs = Date.parse(asOf + "T00:00:00Z") + DAY;
  return {
    asOf,
    cutoff: new Date(cutMs).toISOString().slice(0, 19).replace("T", " "),
    cutMs,
    event: event[0] ?? {},
    target: target[0] ?? null,
    campaigns: [...campaigns],
    brands: [...brands],
    contacts: [...contacts],
    interactions: [...interactions],
    qual: [...qual],
    opps: [...opps],
    versions: [...versions],
    payments: [...payments],
    budgetLines: [...budgetLines],
    budgetMoves: [...budgetMoves],
    activations: [...activations],
  };
}

const inGroup = (group: Group, cid: string | null) => group === "all" || groupOf(cid) === group;

/* ───────────────────────────── Funnel ───────────────────────────── */
export function funnel(s: Snapshot, group: Group = "all") {
  const I = s.interactions.filter((r) => inGroup(group, r.sponsor_campaign_id));
  const roots = I.filter((r) => ROOT_TYPES.has(r.event_type));
  const replied = I.filter((r) => r.event_type === "replied");
  const positive = replied.filter((r) => r.outcome === "positive");
  const met = I.filter((r) => r.event_type === "meeting_held");
  const opps = s.opps.filter((o) => inGroup(group, o.sponsor_campaign_id));
  const ids = new Set(opps.map((o) => o.opportunity_id));
  const reached = (stages: string[]) =>
    uniq(s.versions.filter((v) => ids.has(v.opportunity_id) && stages.includes(v.stage)).map((v) => v.opportunity_id));
  const conf = opps.filter((o) => o.stage === "partner_confirmed");
  const confCash = conf.filter((o) => o.support_type === "cash");
  const open = opps.filter((o) => (OPEN_STAGES as readonly string[]).includes(o.stage));
  const qualified = s.qual.filter((q) => q.qualification_status === "qualified" && inGroup(group, q.sponsor_campaign_id));
  const prospects = uniq(roots.map((r) => r.brand_id));
  const conversations = uniq(met.map((r) => r.brand_id));
  const proposals = reached(["proposal_sent", "negotiating", "partner_confirmed"]);
  const out = {
    group,
    tag: "A",
    brands_in_research: group === "all" ? s.brands.length : null,
    prospects,
    outreach_attempts: roots.length,
    brands_replied: uniq(replied.map((r) => r.brand_id)),
    brands_positive_reply: uniq(positive.map((r) => r.brand_id)),
    positive_replies: positive.length,
    conversations,
    qualified_brands: qualified.length,
    opportunities: opps.length,
    proposals,
    reached_negotiation: reached(["negotiating", "partner_confirmed"]),
    signed: conf.length,
    signed_cash_deals: confCash.length,
    signed_inkind_deals: conf.length - confCash.length,
    confirmed_value_inr: sum(conf.map((o) => o.confirmed_value_inr ?? 0)),
    confirmed_cash_value_inr: sum(confCash.map((o) => o.confirmed_value_inr ?? 0)),
    confirmed_inkind_value_inr: sum(conf.filter((o) => o.support_type !== "cash").map((o) => o.confirmed_value_inr ?? 0)),
    lost: opps.filter((o) => o.stage === "lost").length,
    withdrawn: opps.filter((o) => o.stage === "withdrawn").length,
    open_pipeline_deals: open.length,
    open_pipeline_value_inr: sum(open.map((o) => o.proposed_value_inr ?? 0)),
    stage_counts: Object.fromEntries(
      ["prospecting", "contacted", "proposal_sent", "negotiating", "partner_confirmed", "lost", "withdrawn"].map((st) => [
        st,
        opps.filter((o) => o.stage === st).length,
      ]),
    ),
    conversion_pct: {
      prospect_to_conversation: pct(conversations, prospects),
      conversation_to_proposal: pct(proposals, conversations),
      proposal_to_signed: pct(conf.length, proposals),
      prospect_to_signed: pct(conf.length, prospects),
      positive_reply_rate_per_attempt: pct(positive.length, roots.length),
    },
  };
  return out;
}

/* ───────────────────────────── Targets ───────────────────────────── */
export function targets(s: Snapshot) {
  const f = funnel(s);
  const t = s.target;
  const daysToEvent = Math.max(0, (ms(EVENT_START) - s.cutMs) / DAY);
  if (!t) return { tag: "A", target_version: null, note: "No target version is effective at this date." };
  const gap = Math.max(0, t.confirmed_partnerships_goal - f.signed);
  return {
    tag: "A",
    target_version: t.target_version,
    target_effective_at: t.effective_at,
    qualified_goal: t.qualified_brands_goal,
    qualified_actual: f.qualified_brands,
    qualified_pct: pct(f.qualified_brands, t.qualified_brands_goal),
    confirmed_goal: t.confirmed_partnerships_goal,
    confirmed_actual: f.signed,
    confirmed_pct: pct(f.signed, t.confirmed_partnerships_goal),
    confirmed_gap: gap,
    days_to_event: round(daysToEvent, 1),
    deals_needed_per_week: daysToEvent >= 7 ? round(gap / (daysToEvent / 7), 1) : null,
  };
}

/* ───────────────────────────── Channels ───────────────────────────── */
export function channels(s: Snapshot) {
  const totalAttempts = s.interactions.filter((r) => ROOT_TYPES.has(r.event_type)).length;
  const rows = s.campaigns.map((c) => {
    const cid = c.sponsor_campaign_id;
    const ci = s.interactions.filter((r) => r.sponsor_campaign_id === cid);
    const roots = ci.filter((r) => ROOT_TYPES.has(r.event_type));
    const rep = ci.filter((r) => r.event_type === "replied");
    const pos = rep.filter((r) => r.outcome === "positive");
    const mtg = ci.filter((r) => r.event_type === "meeting_held");
    const optOuts = ci.filter((r) => r.event_type === "opt_out").length;
    const o = s.opps.filter((x) => x.sponsor_campaign_id === cid);
    const conf = o.filter((x) => x.stage === "partner_confirmed");
    const closedLost = o.filter((x) => x.stage === "lost" || x.stage === "withdrawn").length;
    const qualified = s.qual.filter((q) => q.sponsor_campaign_id === cid && q.qualification_status === "qualified").length;
    const confirmedValue = sum(conf.map((x) => x.confirmed_value_inr ?? 0));
    return {
      sponsor_campaign_id: cid,
      campaign: c.campaign_name,
      channel: c.channel,
      group: groupOf(cid),
      owner: c.owner_name,
      attempts: roots.length,
      attempt_share_pct: pct(roots.length, totalAttempts),
      brands_touched: uniq(roots.map((r) => r.brand_id)),
      replies: rep.length,
      positive_replies: pos.length,
      positive_reply_rate_pct: pct(pos.length, roots.length),
      meetings_held: mtg.length,
      brands_met: uniq(mtg.map((r) => r.brand_id)),
      qualified_brands: qualified,
      opt_outs: optOuts,
      opt_out_rate_pct: pct(optOuts, roots.length),
      opportunities: o.length,
      signed: conf.length,
      lost_or_withdrawn: closedLost,
      open: o.filter((x) => (OPEN_STAGES as readonly string[]).includes(x.stage)).length,
      open_value_inr: sum(o.filter((x) => (OPEN_STAGES as readonly string[]).includes(x.stage)).map((x) => x.proposed_value_inr ?? 0)),
      confirmed_value_inr: confirmedValue,
      confirmed_cash_inr: sum(conf.filter((x) => x.support_type === "cash").map((x) => x.confirmed_value_inr ?? 0)),
      signed_per_100_attempts: roots.length ? round((100 * conf.length) / roots.length, 2) : null,
      win_rate_closed_pct: pct(conf.length, conf.length + closedLost),
      inr_confirmed_per_attempt: roots.length ? Math.round(confirmedValue / roots.length) : null,
      tag: "A",
    };
  });
  const groups = (["warm", "cold"] as const).map((g) => {
    const f = funnel(s, g);
    const r = rows.filter((x) => x.group === g);
    const closed = sum(r.map((x) => x.signed + x.lost_or_withdrawn));
    return {
      group: g,
      campaigns: r.map((x) => x.campaign),
      attempts: f.outreach_attempts,
      attempt_share_pct: pct(f.outreach_attempts, totalAttempts),
      brands_touched_unique: f.prospects,
      positive_reply_rate_pct: f.conversion_pct.positive_reply_rate_per_attempt,
      conversations: f.conversations,
      opportunities: f.opportunities,
      proposals: f.proposals,
      signed: f.signed,
      win_rate_closed_pct: pct(f.signed, closed),
      confirmed_value_inr: f.confirmed_value_inr,
      confirmed_value_share_pct: null as number | null,
      open_pipeline_deals: f.open_pipeline_deals,
      open_pipeline_value_inr: f.open_pipeline_value_inr,
      inr_confirmed_per_attempt: f.outreach_attempts ? Math.round(f.confirmed_value_inr / f.outreach_attempts) : null,
      tag: "A",
    };
  });
  const totalValue = sum(groups.map((g) => g.confirmed_value_inr));
  groups.forEach((g) => (g.confirmed_value_share_pct = pct(g.confirmed_value_inr, totalValue)));
  const appOpps = s.opps.filter((o) => groupOf(o.sponsor_campaign_id) === "other");
  return {
    campaigns: rows,
    groups,
    total_attempts: totalAttempts,
    note: "Brand counts are unique within each group (5 brands were touched by both warm and cold campaigns), so campaign rows do not sum to group totals.",
    unattributed_app_deals: appOpps.length,
  };
}

/* ───────────────────────────── Stage benchmarks & aging ───────────────────────────── */
export function benchmarks(s: Snapshot) {
  const by = new Map<string, Row[]>();
  for (const v of s.versions) (by.get(v.opportunity_id) ?? by.set(v.opportunity_id, []).get(v.opportunity_id)!).push(v);
  const negToWin: number[] = [];
  const negToLoss: number[] = [];
  const createdToWin: number[] = [];
  const created = new Map(s.opps.map((o) => [o.opportunity_id, o.created_at]));
  for (const [oid, vs] of by) {
    const first = (st: string) => vs.find((v) => v.stage === st)?.effective_at as string | undefined;
    const neg = first("negotiating");
    const win = first("partner_confirmed");
    const loss = first("lost");
    if (neg && win && ms(win) > ms(neg)) negToWin.push((ms(win) - ms(neg)) / DAY);
    if (neg && loss && ms(loss) > ms(neg)) negToLoss.push((ms(loss) - ms(neg)) / DAY);
    if (win && created.get(oid)) createdToWin.push((ms(win) - ms(created.get(oid)!)) / DAY);
  }
  return {
    tag: "A",
    negotiating_to_confirmed_median_days: round(median(negToWin) ?? NaN, 1),
    negotiating_to_lost_median_days: round(median(negToLoss) ?? NaN, 1),
    created_to_confirmed_median_days: round(median(createdToWin) ?? NaN, 1),
    sample_sizes: { won: negToWin.length, lost: negToLoss.length },
    stall_rule_days: RULES.stallDays,
  };
}

export function stalledDeals(s: Snapshot, minDays: number = RULES.stallDays, stage = "negotiating") {
  const bml = new Set(s.contacts.filter((c) => c.job_title === "Brand Marketing Lead").map((c) => c.brand_id));
  const rows = s.opps
    .filter((o) => o.stage === stage && o.stage_since)
    .map((o) => {
      const days = round((s.cutMs - ms(o.stage_since)) / DAY, 1) ?? 0;
      return {
        opportunity_id: o.opportunity_id,
        brand_name: o.brand_name,
        brand_id: o.brand_id,
        campaign: o.originating_campaign_name,
        group: groupOf(o.sponsor_campaign_id),
        owner: o.owner_name,
        support_type: o.support_type,
        proposed_value_inr: o.proposed_value_inr,
        stage,
        in_stage_since: o.stage_since,
        days_in_stage: days,
        severity: days > 30 ? "over_30_days" : days > RULES.stallCriticalDays ? "over_14_days" : days > minDays ? "over_6_days" : "ok",
        brand_marketing_lead_on_file: bml.has(o.brand_id),
      };
    })
    .filter((r) => r.days_in_stage > minDays)
    .sort((a, b) => b.days_in_stage - a.days_in_stage);
  return {
    tag: "A",
    as_of: s.asOf,
    stage,
    min_days: minDays,
    count: rows.length,
    total_proposed_value_inr: sum(rows.map((r) => r.proposed_value_inr ?? 0)),
    over_30_days: rows.filter((r) => r.days_in_stage > 30).length,
    earliest_stall_since: rows.length ? rows[rows.length - 1].in_stage_since : null,
    deals: rows,
  };
}

/* ───────────────────────────── Cash (Actual vs Simulated) ───────────────────────────── */
export function milestoneStatus(p: Row, cutMs: number) {
  if (p.refunded_at && ms(p.refunded_at) < cutMs) return "refunded";
  if (p.cancelled_at && ms(p.cancelled_at) < cutMs) return "cancelled";
  if (p.paid_at && ms(p.paid_at) < cutMs) return "paid";
  if (p.written_off) return "written_off";
  if (ms(p.due_at) < cutMs) return "overdue";
  return "scheduled";
}

export function cash(s: Snapshot) {
  const f = funnel(s);
  const P: Row[] = s.payments.map((p): Row => ({ ...p, status: milestoneStatus(p, s.cutMs) }));
  const amt = (rows: Row[]) => sum(rows.map((r) => r.amount_inr));
  const collected = P.filter((p) => p.status === "paid");
  const cancelled = P.filter((p) => p.status === "cancelled");
  const refunded = P.filter((p) => p.status === "refunded");
  const open = P.filter((p) => ["overdue", "scheduled", "written_off"].includes(p.status));
  const overdue = P.filter((p) => p.status === "overdue" || p.status === "written_off");
  const invoicedNet = amt(P) - amt(cancelled) - amt(refunded);
  const preFest = collected.filter((p) => ms(p.paid_at) < ms(EVENT_START));
  return {
    disclaimer:
      "The original dataset records proposed and confirmed partnership values only; it contains NO bank receipts. 'Confirmed value' is [A] Actual. Every 'collected/invoiced/overdue' figure comes from the SIMULATED payment schedule (50% due 7 days after signing, 50% due at T-14 = 29 Mar 2025, seeded payer behaviour) plus any payments users logged in the app.",
    actual: {
      tag: "A",
      confirmed_deals: f.signed,
      confirmed_value_inr: f.confirmed_value_inr,
      confirmed_cash_deals: f.signed_cash_deals,
      confirmed_cash_value_inr: f.confirmed_cash_value_inr,
      confirmed_inkind_deals: f.signed_inkind_deals,
      confirmed_inkind_value_inr: f.confirmed_inkind_value_inr,
      open_pipeline_value_inr: f.open_pipeline_value_inr,
    },
    simulated: {
      tag: "S",
      invoiced_net_inr: invoicedNet,
      collected_inr: amt(collected),
      collected_before_festival_inr: amt(preFest),
      collection_rate_pct: pct(amt(collected), invoicedNet),
      outstanding_inr: amt(open),
      overdue_inr: amt(overdue),
      overdue_milestones: overdue.length,
      refunded_inr: amt(refunded),
      cancelled_inr: amt(cancelled),
      overdue_list: overdue.map((p) => ({
        milestone_id: p.milestone_id,
        opportunity_id: p.opportunity_id,
        brand_name: s.opps.find((o) => o.opportunity_id === p.opportunity_id)?.brand_name ?? null,
        amount_inr: p.amount_inr,
        due_at: p.due_at,
        days_overdue: round((s.cutMs - ms(p.due_at)) / DAY, 1),
        payer_profile: p.payer_profile,
      })),
    },
  };
}

/* ───────────────────────────── Budget (Simulated) ───────────────────────────── */
export function budget(s: Snapshot) {
  const ch = channels(s).campaigns;
  const rows = s.campaigns.map((c) => {
    const cid = c.sponsor_campaign_id;
    const lines = s.budgetLines.filter((l) => l.sponsor_campaign_id === cid);
    const season = sum(lines.map((l) => l.planned_inr));
    const plannedToDate = sum(lines.filter((l) => ms(l.recognised_at) < s.cutMs).map((l) => l.planned_inr));
    const spend = sum(lines.filter((l) => ms(l.recognised_at) < s.cutMs).map((l) => l.actual_spend_inr));
    const out = sum(s.budgetMoves.filter((m) => m.from_campaign_id === cid).map((m) => m.amount_inr));
    const inn = sum(s.budgetMoves.filter((m) => m.to_campaign_id === cid).map((m) => m.amount_inr));
    const k = ch.find((x) => x.sponsor_campaign_id === cid)!;
    return {
      sponsor_campaign_id: cid,
      campaign: c.campaign_name,
      group: groupOf(cid),
      season_plan_inr: season,
      reallocated_out_inr: out,
      reallocated_in_inr: inn,
      adjusted_plan_inr: season - out + inn,
      remaining_plan_inr: Math.max(0, season - plannedToDate) - out + inn,
      planned_to_date_inr: plannedToDate,
      spend_to_date_inr: spend,
      confirmed_value_inr: k.confirmed_value_inr,
      confirmed_value_per_inr_spent: spend > 0 ? round(k.confirmed_value_inr / spend, 1) : null,
      cost_per_meeting_inr: k.meetings_held > 0 ? Math.round(spend / k.meetings_held) : null,
      cost_per_signed_deal_inr: k.signed > 0 ? Math.round(spend / k.signed) : null,
      tag: "S",
    };
  });
  return {
    tag: "S",
    note: "Budget and spend are SIMULATED (the dataset has no spend data). Confirmed value is [A]; any ratio that uses spend is [S].",
    campaigns: rows,
    totals: {
      season_plan_inr: sum(rows.map((r) => r.season_plan_inr)),
      spend_to_date_inr: sum(rows.map((r) => r.spend_to_date_inr)),
      warm_spend_inr: sum(rows.filter((r) => r.group === "warm").map((r) => r.spend_to_date_inr)),
      cold_spend_inr: sum(rows.filter((r) => r.group === "cold").map((r) => r.spend_to_date_inr)),
    },
    moves: s.budgetMoves,
  };
}

/* ───────────────────────────── Trends & breakdowns ───────────────────────────── */
export function weekly(s: Snapshot) {
  const start = Date.parse("2025-01-20T00:00:00Z");
  const weeks: Row[] = [];
  const firstConf = new Map<string, string>();
  for (const v of s.versions) if (v.stage === "partner_confirmed" && !firstConf.has(v.opportunity_id)) firstConf.set(v.opportunity_id, v.effective_at);
  const collectedPaid = s.payments.filter((p) => milestoneStatus(p, s.cutMs) === "paid");
  let cum = 0;
  for (let w = start; w < s.cutMs; w += 7 * DAY) {
    const end = Math.min(w + 7 * DAY, s.cutMs);
    const inW = (ts: string) => ms(ts) >= w && ms(ts) < end;
    const roots = s.interactions.filter((r) => ROOT_TYPES.has(r.event_type) && inW(r.occurred_at));
    const collected = sum(collectedPaid.filter((p) => inW(p.paid_at)).map((p) => p.amount_inr));
    cum += collected;
    weeks.push({
      week_start: new Date(w).toISOString().slice(0, 10),
      warm_touches: roots.filter((r) => WARM.has(r.sponsor_campaign_id)).length,
      cold_touches: roots.filter((r) => COLD.has(r.sponsor_campaign_id)).length,
      warm_new_brands: uniq(roots.filter((r) => WARM.has(r.sponsor_campaign_id)).map((r) => r.brand_id)),
      new_confirmations: [...firstConf.values()].filter(inW).length,
      collected_inr_sim: collected,
      cumulative_collected_inr_sim: cum,
    });
    if (weeks.length > 60) break;
  }
  return { tags: { touches: "A", confirmations: "A", collected: "S" }, weeks };
}

export function industries(s: Snapshot) {
  const ind = new Map(s.brands.map((b) => [b.brand_id, b.industry ?? "Unknown"]));
  const groups = new Map<string, Row>();
  for (const o of s.opps) {
    const k = ind.get(o.brand_id) ?? "Unknown";
    const g = groups.get(k) ?? { industry: k, opportunities: 0, signed: 0, confirmed_value_inr: 0, confirmed_cash_inr: 0 };
    g.opportunities += 1;
    if (o.stage === "partner_confirmed") {
      g.signed += 1;
      g.confirmed_value_inr += o.confirmed_value_inr ?? 0;
      if (o.support_type === "cash") g.confirmed_cash_inr += o.confirmed_value_inr ?? 0;
    }
    groups.set(k, g);
  }
  const brandsBy = new Map<string, number>();
  for (const b of s.brands) brandsBy.set(b.industry, (brandsBy.get(b.industry) ?? 0) + 1);
  return {
    tag: "A",
    industries: [...groups.values()]
      .map((g): Row => ({ ...g, brands: brandsBy.get(g.industry) ?? 0, avg_deal_inr: g.signed ? Math.round(g.confirmed_value_inr / g.signed) : null }))
      .sort((a, b) => b.confirmed_value_inr - a.confirmed_value_inr),
  };
}

export function owners(s: Snapshot) {
  const m = new Map<string, Row>();
  for (const o of s.opps) {
    const k = o.owner_name ?? "Unassigned";
    const r = m.get(k) ?? { owner: k, open_deals: 0, open_value_inr: 0, negotiating: 0, signed: 0, confirmed_value_inr: 0 };
    if ((OPEN_STAGES as readonly string[]).includes(o.stage)) {
      r.open_deals += 1;
      r.open_value_inr += o.proposed_value_inr ?? 0;
    }
    if (o.stage === "negotiating") r.negotiating += 1;
    if (o.stage === "partner_confirmed") {
      r.signed += 1;
      r.confirmed_value_inr += o.confirmed_value_inr ?? 0;
    }
    m.set(k, r);
  }
  return { tag: "A", owners: [...m.values()].sort((a, b) => b.confirmed_value_inr - a.confirmed_value_inr) };
}

/* ───────────────────────────── Alerts (slide-3 rules) ───────────────────────────── */
export type Alert = {
  id: string;
  severity: "critical" | "warning" | "info";
  bet: string;
  title: string;
  detail: string;
  tag: "A" | "S";
  evidence: string[];
  action?: { type: string; label: string; payload: Row };
};

function addDaysIso(iso: string, d: number) {
  return new Date(Date.parse(iso + "T00:00:00Z") + d * DAY).toISOString().slice(0, 10);
}

export function alerts(s: Snapshot): Alert[] {
  const out: Alert[] = [];
  const beforeEvent = s.cutMs <= ms(EVENT_START);
  const stall = stalledDeals(s);
  if (stall.count > 0) {
    out.push({
      id: "stalled_negotiations",
      severity: stall.deals.some((d) => d.days_in_stage > RULES.stallCriticalDays) ? "critical" : "warning",
      bet: "#2 Fast-pay close desk",
      title: `${stall.count} deal${stall.count > 1 ? "s" : ""} stuck >${RULES.stallDays} days in Negotiating (₹${(stall.total_proposed_value_inr / 1e5).toFixed(2)}L proposed)`,
      detail: `Won deals left Negotiating in ${benchmarks(s).negotiating_to_confirmed_median_days ?? "?"} days and lost deals in ${benchmarks(s).negotiating_to_lost_median_days ?? "?"}. ${stall.over_30_days} of these are past 30 days.`,
      tag: "A",
      evidence: stall.deals.map((d) => `${d.opportunity_id} ${d.brand_name} · ${d.days_in_stage}d · ${d.owner}`),
      action: {
        type: "create_tasks",
        label: `Create ${stall.count} close-or-kill tasks`,
        payload: {
          tasks: stall.deals.map((d) => ({
            title: `Close-or-kill: ${d.brand_name} (${d.opportunity_id}), ${d.days_in_stage}d in Negotiating`,
            description: `Offer fast-pay terms (≤10% off for 100% payment within 7 days)${d.brand_marketing_lead_on_file ? "; loop in the Brand Marketing Lead on file" : ""}. Mark lost if no decision in 7 days.`,
            owner: d.owner,
            due_date: addDaysIso(s.asOf, 7),
            priority: d.days_in_stage > RULES.stallCriticalDays ? "urgent" : "high",
            opportunity_id: d.opportunity_id,
            initiative_id: "B2",
          })),
        },
      },
    });
  }
  const ch = channels(s);
  const cold = ch.groups.find((g) => g.group === "cold")!;
  if (cold.attempts >= 50 && (cold.attempt_share_pct ?? 0) / 100 > RULES.coldShareMax && cold.signed === 0) {
    const sc01 = budget(s).campaigns.find((b) => b.sponsor_campaign_id === "SC01");
    const amount = Math.max(1000, Math.round((sc01?.remaining_plan_inr ?? 0) / 1000) * 1000);
    out.push({
      id: "cold_share",
      severity: "critical",
      bet: "#5 Reject cold outbound",
      title: `Cold channels: ${cold.attempt_share_pct}% of outreach, ${cold.signed} signed deals`,
      detail: `Warm channels made ${ch.groups.find((g) => g.group === "warm")!.attempt_share_pct}% of attempts and produced ${ch.groups.find((g) => g.group === "warm")!.confirmed_value_share_pct ?? 0}% of confirmed value.`,
      tag: "A",
      evidence: ch.campaigns.filter((c) => c.group === "cold").map((c) => `${c.campaign}: ${c.attempts} attempts → ${c.signed} signed`),
      action: beforeEvent && amount > 0
        ? {
            type: "reallocate_budget",
            label: `Move ₹${amount.toLocaleString("en-IN")} remaining from Brand Discovery Email to Warm Partner Introductions`,
            payload: { from_campaign_id: "SC01", to_campaign_id: "SC02", amount_inr: amount, effective_date: s.asOf,
                       reason: "Cold email: 0 signed deals; warm intros: highest signed per attempt" },
          }
        : undefined,
    });
  }
  const t = targets(s);
  if ("confirmed_gap" in t && (t.confirmed_gap ?? 0) > 0) {
    out.push({
      id: "target_gap",
      severity: (t.confirmed_pct ?? 0) < 70 ? "critical" : "warning",
      bet: "Target",
      title: `${t.confirmed_actual} of ${t.confirmed_goal} target partnerships (${t.confirmed_pct}%), gap ${t.confirmed_gap}`,
      detail: !beforeEvent ? "Festival has started; gap is final unless deals close on site." : t.deals_needed_per_week != null ? `${t.days_to_event} days to the festival → ${t.deals_needed_per_week} deals per week needed.` : `Only ${t.days_to_event} days to the festival: ${t.confirmed_gap} deals still needed, so focus on deals already in Negotiating.`,
      tag: "A",
      evidence: [`Target version: ${t.target_version}`],
    });
  }
  if (beforeEvent) {
    const recent = s.interactions.filter((r) => ROOT_TYPES.has(r.event_type) && WARM.has(r.sponsor_campaign_id) && ms(r.occurred_at) >= s.cutMs - 7 * DAY);
    const n = uniq(recent.map((r) => r.brand_id));
    if (n < RULES.warmProspectsPerWeekBase) {
      out.push({
        id: "warm_pace",
        severity: "warning",
        bet: "#1 Referral engine / #3 Creator network",
        title: `Only ${n} new warm prospect${n === 1 ? "" : "s"} in the last 7 days (need ≥${RULES.warmProspectsPerWeekBase})`,
        detail: "Warm channels produced every confirmed deal; sourcing must continue until ~T-30 for cash to land before the festival.",
        tag: "A",
        evidence: recent.map((r) => `${r.campaign_name}: ${r.brand_name}`),
        action: {
          type: "create_tasks",
          label: "Create referral-ask tasks",
          payload: {
            tasks: [
              { title: "Ask 5 confirmed sponsors for 2 named intros each", owner: "Riya Kapoor", due_date: addDaysIso(s.asOf, 3), priority: "high", initiative_id: "B1", sponsor_campaign_id: "SC02" },
              { title: "Request 1 brand referral from each active creator partner", owner: "Nisha Rao", due_date: addDaysIso(s.asOf, 3), priority: "high", initiative_id: "B3", sponsor_campaign_id: "SC05" },
            ],
          },
        },
      });
    }
  }
  const c = cash(s);
  if (c.simulated.overdue_inr > 0) {
    out.push({
      id: "overdue_payments",
      severity: c.simulated.overdue_inr >= RULES.overdueCashAlertInr ? "critical" : "warning",
      bet: "#2 Fast-pay close desk",
      title: `₹${(c.simulated.overdue_inr / 1e5).toFixed(2)}L overdue across ${c.simulated.overdue_milestones} invoices [S]`,
      detail: "From the simulated payment schedule, not bank data.",
      tag: "S",
      evidence: c.simulated.overdue_list.map((p) => `${p.milestone_id} ${p.brand_name} ₹${p.amount_inr.toLocaleString("en-IN")} · ${p.days_overdue}d late`),
      action: {
        type: "create_tasks",
        label: `Create ${c.simulated.overdue_list.length} payment-chase tasks`,
        payload: {
          tasks: c.simulated.overdue_list.map((p) => ({
            title: `Chase payment ${p.milestone_id} (${p.brand_name}, ₹${p.amount_inr.toLocaleString("en-IN")})`,
            owner: "Kabir Shah",
            due_date: addDaysIso(s.asOf, 2),
            priority: "high",
            opportunity_id: p.opportunity_id,
            initiative_id: "B2",
          })),
        },
      },
    });
  }
  for (const k of ch.campaigns) {
    if (k.attempts >= 20 && (k.opt_out_rate_pct ?? 0) / 100 > RULES.optOutMax) {
      out.push({ id: `opt_out_${k.sponsor_campaign_id}`, severity: "warning", bet: "#5 Reject cold outbound",
        title: `${k.campaign}: opt-out rate ${k.opt_out_rate_pct}% (> ${RULES.optOutMax * 100}% stop rule)`,
        detail: `${k.opt_outs} opt-outs on ${k.attempts} attempts.`, tag: "A", evidence: [] });
    }
    if (k.group === "warm" && k.attempts >= 8 && (k.positive_reply_rate_pct ?? 100) / 100 < RULES.positiveReplyMin) {
      out.push({ id: `pos_reply_${k.sponsor_campaign_id}`, severity: "warning", bet: "#1 / #3",
        title: `${k.campaign}: positive-reply rate ${k.positive_reply_rate_pct}% (< ${RULES.positiveReplyMin * 100}% change rule)`,
        detail: "Tighten the referral brief to FMCG, consumer and mobility brands.", tag: "A", evidence: [] });
    }
  }
  return out.sort((a, b) => ["critical", "warning", "info"].indexOf(a.severity) - ["critical", "warning", "info"].indexOf(b.severity));
}

/* ───────────────────────────── Deals ───────────────────────────── */
export function dealRows(s: Snapshot) {
  const ind = new Map(s.brands.map((b) => [b.brand_id, b.industry]));
  return s.opps
    .map((o) => {
      const pays: Row[] = s.payments.filter((p) => p.opportunity_id === o.opportunity_id).map((p): Row => ({ ...p, status: milestoneStatus(p, s.cutMs) }));
      return {
        opportunity_id: o.opportunity_id,
        opportunity_name: o.opportunity_name,
        brand_id: o.brand_id,
        brand_name: o.brand_name,
        industry: ind.get(o.brand_id) ?? null,
        campaign: o.originating_campaign_name,
        sponsor_campaign_id: o.sponsor_campaign_id,
        group: groupOf(o.sponsor_campaign_id),
        support_type: o.support_type,
        stage: o.stage,
        proposed_value_inr: o.proposed_value_inr,
        confirmed_value_inr: o.confirmed_value_inr,
        owner: o.owner_name,
        created_at: o.created_at,
        stage_since: o.stage_since,
        days_in_stage: o.stage_since ? round((s.cutMs - ms(o.stage_since)) / DAY, 1) : null,
        source: o.source,
        collected_inr_sim: sum(pays.filter((p) => p.status === "paid").map((p) => p.amount_inr)),
        overdue_inr_sim: sum(pays.filter((p) => p.status === "overdue").map((p) => p.amount_inr)),
      };
    })
    .sort((a, b) => a.opportunity_id.localeCompare(b.opportunity_id));
}

export async function dealDetail(s: Snapshot, id: string) {
  const o = s.opps.find((x) => x.opportunity_id === id);
  if (!o) return null;
  const sql = db();
  const tasks = await sql`select * from app_tasks where opportunity_id = ${id} order by due_date nulls last, id`;
  return {
    deal: dealRows(s).find((d) => d.opportunity_id === id),
    versions: s.versions.filter((v) => v.opportunity_id === id),
    payments: s.payments.filter((p) => p.opportunity_id === id).map((p): Row => ({ ...p, status: milestoneStatus(p, s.cutMs) })),
    interactions: s.interactions.filter((r) => r.brand_id === o.brand_id).sort((a, b) => ms(a.occurred_at) - ms(b.occurred_at)),
    qualification: s.qual.find((q) => q.brand_id === o.brand_id) ?? null,
    contacts: s.contacts.filter((c) => c.brand_id === o.brand_id),
    activations: s.activations.filter((a) => a.opportunity_id === id),
    tasks: [...tasks],
  };
}

/* ───────────────────────────── Dashboard bundle ───────────────────────────── */
export function dashboard(s: Snapshot) {
  return {
    as_of: s.asOf,
    cutoff: s.cutoff,
    event: s.event,
    funnel: { all: funnel(s, "all"), warm: funnel(s, "warm"), cold: funnel(s, "cold") },
    targets: targets(s),
    channels: channels(s),
    benchmarks: benchmarks(s),
    stalled: stalledDeals(s),
    cash: cash(s),
    budget: budget(s),
    weekly: weekly(s),
    industries: industries(s),
    owners: owners(s),
    alerts: alerts(s),
  };
}
