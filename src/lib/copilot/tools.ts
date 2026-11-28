/**
 * Copilot tools. Read tools run deterministic SQL + TypeScript against the LIVE database at the requested as-of date.
 * Write tools never write: they create a pending action that a human must Confirm in the UI.
 */
import { db } from "../db";
import {
  benchmarks, cash, channels, dealDetail, dealRows, funnel, industries, loadSnapshot, owners, stalledDeals, targets, weekly, budget, alerts,
  type Snapshot,
} from "../metrics";
import { proposeAction, type ActionType, type PendingAction } from "../actions";
import { calculate } from "./calc";
import { RULES, normaliseAsOf } from "../constants";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Schema = { type: "object"; properties: Record<string, any>; required?: string[] };
export type ToolDef = { name: string; description: string; parameters: Schema };

const asOf = { type: "string", description: "Point-in-time date YYYY-MM-DD (end of day IST). Omit to use the date selected in the app." };
const S = (properties: Record<string, any>, required: string[] = []): Schema => ({ type: "object", properties, required });

export const TOOLS: ToolDef[] = [
  { name: "get_overview", description: "Headline KPIs at a date: funnel, targets vs actuals, confirmed value [A], simulated cash [S], and active alerts. Good first call.", parameters: S({ as_of: asOf }) },
  { name: "get_funnel", description: "Funnel counts and conversion rates (prospects, conversations, proposals, signed, values) for all channels, warm channels (SC02, SC04, SC05) or cold channels (SC01, SC03, SC06).", parameters: S({ as_of: asOf, group: { type: "string", enum: ["all", "warm", "cold"] } }) },
  { name: "get_channel_performance", description: "Per-campaign and warm-vs-cold performance: attempts, share of outreach, positive-reply rate, meetings, opportunities, signed deals, win rate, confirmed value, opt-outs.", parameters: S({ as_of: asOf }) },
  { name: "get_targets", description: "Target version in force at the date and actual vs goal for qualified brands and confirmed partnerships, gap, days to festival, required pace.", parameters: S({ as_of: asOf }) },
  { name: "get_stalled_deals", description: "Deals sitting in a stage longer than min_days (default 6 = the day every lost 2025 deal died). Returns IDs, brand, owner, days in stage, value.", parameters: S({ as_of: asOf, min_days: { type: "number" }, stage: { type: "string", enum: ["prospecting", "contacted", "proposal_sent", "negotiating"] } }) },
  { name: "list_deals", description: "List opportunities with filters. Returns ID, brand, campaign, group, stage, values, owner, days in stage, simulated collected.", parameters: S({ as_of: asOf, stage: { type: "string" }, group: { type: "string", enum: ["warm", "cold", "other"] }, sponsor_campaign_id: { type: "string" }, owner: { type: "string" }, support_type: { type: "string", enum: ["cash", "in_kind"] }, industry: { type: "string" }, min_value_inr: { type: "number" }, sort_by: { type: "string", enum: ["value", "days_in_stage", "created_at", "id"] }, limit: { type: "number" } }) },
  { name: "get_deal", description: "Full detail for one opportunity: stage history (versions), payments [S], brand interactions, qualification, contacts, linked tasks.", parameters: S({ as_of: asOf, opportunity_id: { type: "string" } }, ["opportunity_id"]) },
  { name: "find_brand", description: "Search brands by (partial) name or ID; returns brand IDs, industry, latest qualification and their opportunities.", parameters: S({ as_of: asOf, query: { type: "string" } }, ["query"]) },
  { name: "get_cash_status", description: "Cash position. Separates confirmed partnership value [A] (no bank proof) from SIMULATED invoicing/collection [S]: collected, outstanding, overdue list.", parameters: S({ as_of: asOf }) },
  { name: "get_budget", description: "SIMULATED outreach budget [S] by campaign: season plan, reallocations, spend to date, value per rupee, cost per meeting/deal.", parameters: S({ as_of: asOf }) },
  { name: "get_weekly_trend", description: "Week-by-week warm vs cold touches, new warm brands, new confirmations [A] and simulated collections [S].", parameters: S({ as_of: asOf }) },
  { name: "get_breakdown", description: "Breakdown of opportunities, signed deals and confirmed value by industry or by owner.", parameters: S({ as_of: asOf, by: { type: "string", enum: ["industry", "owner"] } }, ["by"]) },
  { name: "get_stage_benchmarks", description: "Median days negotiating→confirmed, negotiating→lost, created→confirmed from visible history.", parameters: S({ as_of: asOf }) },
  { name: "get_alerts", description: "Rule-based alerts (scale/change/stop thresholds from the strategy) currently firing, with evidence and suggested actions.", parameters: S({ as_of: asOf }) },
  { name: "compare_dates", description: "Compare headline metrics between two dates (funnel, targets, confirmed value, simulated collected) with deltas.", parameters: S({ date_a: { type: "string" }, date_b: { type: "string" } }, ["date_a", "date_b"]) },
  { name: "list_tasks", description: "Execution tasks (live records, not time-travelled) with optional filters.", parameters: S({ status: { type: "string", enum: ["todo", "in_progress", "blocked", "done"] }, owner: { type: "string" }, opportunity_id: { type: "string" }, initiative_id: { type: "string" } }) },
  { name: "list_initiatives", description: "The growth initiatives (the 5 ranked bets) with owner, status, budget [S], KPI and task progress.", parameters: S({}) },
  { name: "calculate", description: "Evaluate an arithmetic expression exactly (+ - * / % ^ parentheses, sum(), avg(), min(), max(), round(x,d)). Use for ANY arithmetic not already returned by a tool.", parameters: S({ expression: { type: "string" } }, ["expression"]) },
  { name: "describe_data", description: "What data exists, metric definitions, Actual vs Simulated tags, and what is NOT in the data. Call before answering questions that may be outside the schema.", parameters: S({}) },
  { name: "propose_create_tasks", description: "PROPOSE creating tasks (does not write). The user must press Confirm. Use for follow-ups, close-or-kill, payment chasing, referral asks.", parameters: S({ tasks: { type: "array", items: { type: "object", properties: { title: { type: "string" }, description: { type: "string" }, owner: { type: "string" }, due_date: { type: "string", description: "YYYY-MM-DD" }, priority: { type: "string", enum: ["low", "medium", "high", "urgent"] }, opportunity_id: { type: "string" }, initiative_id: { type: "string" }, sponsor_campaign_id: { type: "string" } }, required: ["title"] } } }, ["tasks"]) },
  { name: "propose_update_task", description: "PROPOSE updating one task (status, owner, due date, priority, title). Requires user confirmation.", parameters: S({ task_id: { type: "number" }, status: { type: "string", enum: ["todo", "in_progress", "blocked", "done"] }, owner: { type: "string" }, due_date: { type: "string" }, priority: { type: "string", enum: ["low", "medium", "high", "urgent"] }, title: { type: "string" } }, ["task_id"]) },
  { name: "propose_move_deal_stage", description: "PROPOSE moving a deal to a new stage as a new dated version (original data untouched). Requires user confirmation.", parameters: S({ opportunity_id: { type: "string" }, stage: { type: "string", enum: ["prospecting", "contacted", "proposal_sent", "negotiating", "partner_confirmed", "lost", "withdrawn"] }, effective_date: { type: "string", description: "YYYY-MM-DD; defaults to the as-of date" }, confirmed_value_inr: { type: "number" }, proposed_value_inr: { type: "number" }, note: { type: "string" } }, ["opportunity_id", "stage"]) },
  { name: "propose_create_deal", description: "PROPOSE creating a new opportunity for an existing brand_id or a new brand name. Requires user confirmation.", parameters: S({ brand_id: { type: "string" }, new_brand_name: { type: "string" }, industry: { type: "string" }, sponsor_campaign_id: { type: "string" }, support_type: { type: "string", enum: ["cash", "in_kind"] }, proposed_value_inr: { type: "number" }, owner_name: { type: "string" }, stage: { type: "string" } }, ["proposed_value_inr"]) },
  { name: "propose_budget_reallocation", description: "PROPOSE moving remaining SIMULATED budget between sponsor campaigns (e.g. away from cold email). Requires user confirmation.", parameters: S({ from_campaign_id: { type: "string" }, to_campaign_id: { type: "string" }, amount_inr: { type: "number" }, effective_date: { type: "string" }, reason: { type: "string" } }, ["from_campaign_id", "to_campaign_id", "amount_inr", "reason"]) },
  { name: "propose_log_payment", description: "PROPOSE logging a payment milestone (e.g. PM-O020-M2) as paid, unpaid or written_off on a date. Requires user confirmation.", parameters: S({ milestone_id: { type: "string" }, event: { type: "string", enum: ["paid", "unpaid", "written_off"] }, event_date: { type: "string" }, note: { type: "string" } }, ["milestone_id", "event"]) },
];

export const DATA_CATALOG = {
  dataset: "CampusFest 2025 (fictional) sponsor acquisition data, 15 Jan–20 Apr 2025; festival 12–13 Apr 2025. Currency INR. Timestamps IST.",
  tags: { A: "Actual: original dataset (deduplicated, latest version as of the date) plus edits users made in this app", S: "Simulated overlay or planning assumption" },
  available: {
    brands: "180 target brands (industry, owner)", contacts: "270 contacts (job title: Partnerships Manager / Brand Marketing Lead)",
    sponsor_campaigns: "6 acquisition campaigns. Warm: SC02 Warm Partner Introductions, SC04 Partner Interest Form, SC05 Creator Network Referrals. Cold: SC01 Brand Discovery Email, SC03 Brand Leader LinkedIn, SC06 Past Conversation Revival",
    interactions: "outreach_sent, delivered, replied (positive/neutral/not_interested/wrong_contact), meeting_booked, meeting_held, opt_out, introduction_received, web_inbound",
    brand_qualification: "versioned status: unreviewed, engaged, qualified, unqualified, dormant",
    opportunities: "58 opportunities (cash or in_kind) with versioned stage history and proposed/confirmed INR values",
    targets: "Launch plan (15 Jan: 40 qualified, 20 confirmed) and revised plan (15 Mar: 55 qualified, 28 confirmed)",
    activations: "3 links between confirmed sponsors and attendee campaigns (association only, not causal uplift)",
    app_records: "tasks, initiatives (5 bets), budget moves, payment logs, deals/stage moves created in this app",
    simulated: "payment milestones (50% at signing+7d, 50% at T-14) and a lean outreach budget by campaign",
  },
  definitions: {
    prospects: "distinct brands with ≥1 outreach root (outreach_sent / introduction_received / web_inbound)",
    conversations: "distinct brands with a meeting_held", proposals: "opportunities that ever reached proposal_sent or later",
    signed: "opportunities whose LATEST stage is partner_confirmed (a later withdrawal removes it)",
    stall: `more than ${RULES.stallDays} days in Negotiating (2025: wins closed in 2 days, losses died at day 6)`,
    as_of: "a date means end of that day IST; nothing after it is visible",
  },
  NOT_available: [
    "Bank receipts / real cash collected (only confirmed values; collections are simulated)",
    "Real outreach spend or budget (simulated)",
    "Sponsor satisfaction, NPS, renewal intent or feedback",
    "Attendee demographics, footfall or ticket data (separate attendee dataset is not loaded here)",
    "Reasons why a deal was lost or withdrawn",
    "Contract terms, deliverables, invoices or GST",
    "Contact emails/phone numbers, company size, revenue or marketing budgets of brands",
    "City/location of brands or the festival (the city choice is a strategy assumption)",
    "Competitor festivals or market benchmarks",
  ],
};

const pick = (o: any, keys: string[]) => Object.fromEntries(keys.filter((k) => o[k] !== undefined).map((k) => [k, o[k]]));

export interface ToolCtx {
  asOf: string;
  pending: PendingAction[];
  cache: Map<string, Snapshot>;
}

async function snap(ctx: ToolCtx, d?: string) {
  const k = normaliseAsOf(d ?? ctx.asOf);
  if (!ctx.cache.has(k)) ctx.cache.set(k, await loadSnapshot(k));
  return ctx.cache.get(k)!;
}

async function propose(ctx: ToolCtx, type: ActionType, payload: any) {
  const a = await proposeAction(type, payload, ctx.asOf, "copilot");
  ctx.pending.push(a);
  return {
    status: "PENDING_USER_CONFIRMATION",
    pending_action_id: a.id,
    summary: a.summary,
    details: a.details,
    instruction: "Nothing has been written yet. Tell the user a Confirm / Cancel card is shown and that the change happens only after they press Confirm.",
  };
}

export async function executeTool(name: string, input: any, ctx: ToolCtx): Promise<any> {
  input = input ?? {};
  switch (name) {
    case "get_overview": {
      const s = await snap(ctx, input.as_of);
      const c = cash(s);
      return { as_of: s.asOf, funnel_all: funnel(s), targets: targets(s), cash_actual: c.actual, cash_simulated: pick(c.simulated, ["tag", "invoiced_net_inr", "collected_inr", "collected_before_festival_inr", "collection_rate_pct", "outstanding_inr", "overdue_inr", "overdue_milestones"]), alerts: alerts(s).map((a) => pick(a, ["severity", "title", "tag"])), disclaimer: c.disclaimer };
    }
    case "get_funnel": {
      const s = await snap(ctx, input.as_of);
      return { as_of: s.asOf, ...funnel(s, input.group ?? "all") };
    }
    case "get_channel_performance": {
      const s = await snap(ctx, input.as_of);
      return { as_of: s.asOf, ...channels(s) };
    }
    case "get_targets": {
      const s = await snap(ctx, input.as_of);
      return { as_of: s.asOf, ...targets(s) };
    }
    case "get_stalled_deals": {
      const s = await snap(ctx, input.as_of);
      return { ...stalledDeals(s, input.min_days ?? RULES.stallDays, input.stage ?? "negotiating"), benchmarks: benchmarks(s) };
    }
    case "list_deals": {
      const s = await snap(ctx, input.as_of);
      let rows = dealRows(s);
      if (input.stage) rows = rows.filter((r) => r.stage === input.stage);
      if (input.group) rows = rows.filter((r) => r.group === input.group);
      if (input.sponsor_campaign_id) rows = rows.filter((r) => r.sponsor_campaign_id === input.sponsor_campaign_id);
      if (input.owner) rows = rows.filter((r) => (r.owner ?? "").toLowerCase().includes(String(input.owner).toLowerCase()));
      if (input.support_type) rows = rows.filter((r) => r.support_type === input.support_type);
      if (input.industry) rows = rows.filter((r) => (r.industry ?? "").toLowerCase().includes(String(input.industry).toLowerCase()));
      if (input.min_value_inr) rows = rows.filter((r) => (r.confirmed_value_inr || r.proposed_value_inr || 0) >= input.min_value_inr);
      const sorters: Record<string, (a: any, b: any) => number> = {
        value: (a, b) => (b.confirmed_value_inr || b.proposed_value_inr) - (a.confirmed_value_inr || a.proposed_value_inr),
        days_in_stage: (a, b) => (b.days_in_stage ?? 0) - (a.days_in_stage ?? 0),
        created_at: (a, b) => a.created_at.localeCompare(b.created_at),
        id: (a, b) => a.opportunity_id.localeCompare(b.opportunity_id),
      };
      rows.sort(sorters[input.sort_by ?? "id"] ?? sorters.id);
      const total = rows.length;
      const limit = Math.min(Math.max(Number(input.limit) || 60, 1), 100);
      return { as_of: s.asOf, tag: "A (collected_inr_sim is S)", total_matching: total, returned: Math.min(total, limit),
        deals: rows.slice(0, limit).map((r) => pick(r, ["opportunity_id", "brand_name", "industry", "campaign", "group", "support_type", "stage", "proposed_value_inr", "confirmed_value_inr", "owner", "days_in_stage", "collected_inr_sim", "source"])) };
    }
    case "get_deal": {
      const s = await snap(ctx, input.as_of);
      const d = await dealDetail(s, String(input.opportunity_id ?? "").toUpperCase());
      if (!d) return { as_of: s.asOf, error: `Opportunity ${input.opportunity_id} is not visible as of ${s.asOf} (wrong ID, or created later).` };
      return { as_of: s.asOf, ...d, interactions: d.interactions.map((r: any) => pick(r, ["occurred_at", "campaign_name", "event_type", "outcome", "contact_name", "interaction_id"])) };
    }
    case "find_brand": {
      const s = await snap(ctx, input.as_of);
      const q = String(input.query ?? "").toLowerCase();
      const hits = s.brands.filter((b) => b.brand_name.toLowerCase().includes(q) || b.brand_id.toLowerCase() === q).slice(0, 15);
      return { as_of: s.asOf, matches: hits.map((b) => ({ ...pick(b, ["brand_id", "brand_name", "industry", "owner_name", "source"]),
        qualification: s.qual.find((x) => x.brand_id === b.brand_id)?.qualification_status ?? null,
        opportunities: s.opps.filter((o) => o.brand_id === b.brand_id).map((o) => pick(o, ["opportunity_id", "stage", "proposed_value_inr", "confirmed_value_inr", "originating_campaign_name"])) })) };
    }
    case "get_cash_status": {
      const s = await snap(ctx, input.as_of);
      return { as_of: s.asOf, ...cash(s) };
    }
    case "get_budget": {
      const s = await snap(ctx, input.as_of);
      return { as_of: s.asOf, ...budget(s) };
    }
    case "get_weekly_trend": {
      const s = await snap(ctx, input.as_of);
      return { as_of: s.asOf, ...weekly(s) };
    }
    case "get_breakdown": {
      const s = await snap(ctx, input.as_of);
      return { as_of: s.asOf, ...(input.by === "owner" ? owners(s) : industries(s)) };
    }
    case "get_stage_benchmarks": {
      const s = await snap(ctx, input.as_of);
      return { as_of: s.asOf, ...benchmarks(s) };
    }
    case "get_alerts": {
      const s = await snap(ctx, input.as_of);
      return { as_of: s.asOf, alerts: alerts(s).map((a) => ({ ...pick(a, ["id", "severity", "bet", "title", "detail", "tag", "evidence"]), suggested_action: a.action ? pick(a.action, ["type", "label"]) : null })) };
    }
    case "compare_dates": {
      const [a, b] = [await snap(ctx, input.date_a), await snap(ctx, input.date_b)];
      const row = (s: Snapshot) => {
        const f = funnel(s), t = targets(s) as any, c = cash(s);
        return { as_of: s.asOf, prospects: f.prospects, conversations: f.conversations, proposals: f.proposals, signed: f.signed,
          qualified_brands: f.qualified_brands, confirmed_value_inr_A: f.confirmed_value_inr, confirmed_goal: t.confirmed_goal ?? null,
          target_version: t.target_version, open_pipeline_value_inr: f.open_pipeline_value_inr, stalled_over_6d: stalledDeals(s).count,
          collected_inr_S: c.simulated.collected_inr };
      };
      const ra = row(a), rb = row(b);
      const delta = Object.fromEntries(Object.keys(ra).filter((k) => typeof (ra as any)[k] === "number").map((k) => [k, (rb as any)[k] - (ra as any)[k]]));
      return { a: ra, b: rb, delta_b_minus_a: delta };
    }
    case "list_tasks": {
      const sql = db();
      const rows = await sql`select t.id, t.title, t.owner, t.due_date, t.status, t.priority, t.opportunity_id, t.initiative_id, t.source, o.brand_name
        from app_tasks t left join v_opportunities o on o.opportunity_id = t.opportunity_id order by t.id`;
      let r = [...rows];
      if (input.status) r = r.filter((x) => x.status === input.status);
      if (input.owner) r = r.filter((x) => (x.owner ?? "").toLowerCase().includes(String(input.owner).toLowerCase()));
      if (input.opportunity_id) r = r.filter((x) => x.opportunity_id === input.opportunity_id);
      if (input.initiative_id) r = r.filter((x) => x.initiative_id === input.initiative_id);
      return { note: "Tasks are live records (not filtered by as-of date).", count: r.length, tasks: r };
    }
    case "list_initiatives": {
      const sql = db();
      return { initiatives: await sql`select i.*, (select count(*) from app_tasks t where t.initiative_id = i.id)::int as tasks_total,
        (select count(*) from app_tasks t where t.initiative_id = i.id and t.status = 'done')::int as tasks_done from app_initiatives i order by bet_rank nulls last` };
    }
    case "calculate": {
      try {
        return { expression: input.expression, result: calculate(String(input.expression ?? "")) };
      } catch (e: any) {
        return { expression: input.expression, error: e.message };
      }
    }
    case "describe_data":
      return DATA_CATALOG;
    case "propose_create_tasks":
      return propose(ctx, "create_tasks", { tasks: input.tasks });
    case "propose_update_task":
      return propose(ctx, "update_task", input);
    case "propose_move_deal_stage":
      return propose(ctx, "move_deal_stage", { ...input, effective_at: input.effective_date });
    case "propose_create_deal":
      return propose(ctx, "create_deal", input);
    case "propose_budget_reallocation":
      return propose(ctx, "reallocate_budget", input);
    case "propose_log_payment":
      return propose(ctx, "log_payment", { ...input, event_at: input.event_date });
    default:
      return { error: `Unknown tool ${name}` };
  }
}
