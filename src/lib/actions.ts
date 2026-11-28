/**
 * Every write in the app goes through here: validate → (optionally) park as a pending action → execute in a transaction.
 * The copilot can only PROPOSE actions; a human must press Confirm before execute() runs.
 */
import { randomUUID } from "crypto";
import { db, ensureReady } from "./db";
import { ALL_STAGES, isIsoDate } from "./constants";

/* eslint-disable @typescript-eslint/no-explicit-any */
export class ActionError extends Error {
  status = 400;
}
const fail = (m: string): never => {
  throw new ActionError(m);
};

export const ACTION_TYPES = [
  "create_tasks",
  "update_task",
  "delete_task",
  "move_deal_stage",
  "create_deal",
  "reallocate_budget",
  "delete_budget_move",
  "log_payment",
  "upsert_initiative",
] as const;
export type ActionType = (typeof ACTION_TYPES)[number];

const PRIORITIES = ["low", "medium", "high", "urgent"];
const TASK_STATUS = ["todo", "in_progress", "blocked", "done"];
const str = (v: any, max = 500) => (typeof v === "string" ? v.trim().slice(0, max) : v == null ? null : String(v).slice(0, max));
const toTs = (v: any, hhmm = "12:00:00"): string | null => {
  if (typeof v !== "string") return null;
  const s: string = v.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s) && isIsoDate(s)) return `${s} ${hhmm}`;
  if (/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2})?$/.test(s)) return (s.replace("T", " ") + ":00").slice(0, 19);
  return null;
};
const inr = (n: number) => "₹" + Math.round(n).toLocaleString("en-IN");

async function exists(table: "v_opportunities" | "app_initiatives" | "v_campaigns" | "app_tasks" | "v_brands", id: any) {
  const sql = db();
  const col = { v_opportunities: "opportunity_id", app_initiatives: "id", v_campaigns: "sponsor_campaign_id", app_tasks: "id", v_brands: "brand_id" }[table];
  const r = await sql`select 1 from ${sql(table)} where ${sql(col)} = ${String(id)} limit 1`;
  return r.length > 0;
}

/** Validates and normalises a payload. Returns the cleaned payload plus a human summary for the confirm card. */
export async function validateAction(type: ActionType, p: any, asOf: string): Promise<{ payload: any; summary: string; details: string[] }> {
  await ensureReady();
  const sql = db();
  p = p ?? {};
  switch (type) {
    case "create_tasks": {
      const tasks = Array.isArray(p.tasks) ? p.tasks : fail("tasks must be a non-empty array");
      if (tasks.length === 0 || tasks.length > 50) fail("between 1 and 50 tasks per action");
      const clean = [];
      for (const t of tasks) {
        const title = str(t.title, 200) || fail("every task needs a title");
        const due = t.due_date == null || t.due_date === "" ? null : isIsoDate(t.due_date) ? t.due_date : fail(`due_date must be YYYY-MM-DD (got ${t.due_date})`);
        const priority = t.priority ? (PRIORITIES.includes(t.priority) ? t.priority : fail(`priority must be one of ${PRIORITIES.join(", ")}`)) : "medium";
        const status = t.status ? (TASK_STATUS.includes(t.status) ? t.status : fail(`status must be one of ${TASK_STATUS.join(", ")}`)) : "todo";
        if (t.opportunity_id && !(await exists("v_opportunities", t.opportunity_id))) fail(`opportunity ${t.opportunity_id} does not exist`);
        if (t.initiative_id && !(await exists("app_initiatives", t.initiative_id))) fail(`initiative ${t.initiative_id} does not exist`);
        if (t.sponsor_campaign_id && !(await exists("v_campaigns", t.sponsor_campaign_id))) fail(`campaign ${t.sponsor_campaign_id} does not exist`);
        clean.push({ title, description: str(t.description, 2000), owner: str(t.owner, 80), due_date: due, priority, status,
          opportunity_id: t.opportunity_id ?? null, initiative_id: t.initiative_id ?? null, sponsor_campaign_id: t.sponsor_campaign_id ?? null });
      }
      return {
        payload: { tasks: clean, source: p.source ?? "manual" },
        summary: `Create ${clean.length} task${clean.length > 1 ? "s" : ""}`,
        details: clean.map((t) => `${t.title} · ${t.owner ?? "unassigned"} · due ${t.due_date ?? "—"} · ${t.priority}`),
      };
    }
    case "update_task": {
      if (!(await exists("app_tasks", p.task_id))) fail(`task ${p.task_id} does not exist`);
      const f: any = {};
      if (p.title !== undefined) f.title = str(p.title, 200) || fail("title cannot be empty");
      if (p.description !== undefined) f.description = str(p.description, 2000);
      if (p.owner !== undefined) f.owner = str(p.owner, 80);
      if (p.due_date !== undefined) f.due_date = p.due_date === null || p.due_date === "" ? null : isIsoDate(p.due_date) ? p.due_date : fail("due_date must be YYYY-MM-DD");
      if (p.status !== undefined) f.status = TASK_STATUS.includes(p.status) ? p.status : fail(`status must be one of ${TASK_STATUS.join(", ")}`);
      if (p.priority !== undefined) f.priority = PRIORITIES.includes(p.priority) ? p.priority : fail(`priority must be one of ${PRIORITIES.join(", ")}`);
      if (p.opportunity_id !== undefined) f.opportunity_id = p.opportunity_id || null;
      if (p.initiative_id !== undefined) f.initiative_id = p.initiative_id || null;
      if (Object.keys(f).length === 0) fail("nothing to update");
      return { payload: { task_id: Number(p.task_id), fields: f }, summary: `Update task #${p.task_id}`, details: Object.entries(f).map(([k, v]) => `${k} → ${v}`) };
    }
    case "delete_task": {
      if (!(await exists("app_tasks", p.task_id))) fail(`task ${p.task_id} does not exist`);
      return { payload: { task_id: Number(p.task_id) }, summary: `Delete task #${p.task_id}`, details: [] };
    }
    case "move_deal_stage": {
      const id = str(p.opportunity_id, 40) || fail("opportunity_id is required");
      const stage = (ALL_STAGES as readonly string[]).includes(p.stage) ? p.stage : fail(`stage must be one of ${ALL_STAGES.join(", ")}`);
      const at = toTs(p.effective_at ?? asOf) ?? fail("effective_at must be YYYY-MM-DD or YYYY-MM-DD HH:MM");
      const [o] = await sql`select * from v_opportunities where opportunity_id = ${id}`;
      if (!o) fail(`opportunity ${id} does not exist`);
      if (at < o.created_at) fail(`effective date ${at} is before the deal was created (${o.created_at})`);
      const [cur] = await sql`select * from opp_state(${at.slice(0, 10)}::date) where opportunity_id = ${id}`;
      const proposed = p.proposed_value_inr != null ? Number(p.proposed_value_inr) : Number(cur?.proposed_value_inr ?? 0);
      if (!Number.isFinite(proposed) || proposed < 0) fail("proposed_value_inr must be a positive number");
      let confirmed = 0;
      if (stage === "partner_confirmed") {
        confirmed = p.confirmed_value_inr != null ? Number(p.confirmed_value_inr) : proposed;
        if (!Number.isFinite(confirmed) || confirmed <= 0) fail("confirmed_value_inr must be > 0 for partner_confirmed");
      }
      const owner = str(p.owner_name, 80) ?? cur?.owner_name ?? null;
      return {
        payload: { opportunity_id: id, stage, effective_at: at, proposed_value_inr: proposed, confirmed_value_inr: confirmed, owner_name: owner, note: str(p.note, 500) },
        summary: `Move ${id} ${o.brand_name}: ${cur?.stage ?? "—"} → ${stage} (effective ${at})`,
        details: [
          `Proposed ${inr(proposed)}${stage === "partner_confirmed" ? ` · confirmed ${inr(confirmed)}` : ""}`,
          `Owner ${owner ?? "—"} · ${o.support_type}`,
          "Saved as a new dated version; the original dataset is untouched.",
        ],
      };
    }
    case "create_deal": {
      let brandId = str(p.brand_id, 40);
      let brandName = null as string | null;
      let newBrand = null as any;
      if (brandId) {
        const [b] = await sql`select * from v_brands where brand_id = ${brandId}`;
        if (!b) fail(`brand ${brandId} does not exist`);
        brandName = b.brand_name;
      } else {
        const name = str(p.new_brand_name, 120) || fail("brand_id or new_brand_name is required");
        const [n] = await sql`select count(*)::int as n from app_brands`;
        brandId = `NB${String(n.n + 1).padStart(3, "0")}`;
        brandName = name;
        newBrand = { brand_id: brandId, brand_name: name, industry: str(p.industry, 60) ?? "Unknown", owner_name: str(p.owner_name, 80) };
      }
      const cid = str(p.sponsor_campaign_id, 10);
      let cname = null;
      if (cid) {
        const [c] = await sql`select campaign_name from v_campaigns where sponsor_campaign_id = ${cid}`;
        if (!c) fail(`campaign ${cid} does not exist`);
        cname = c.campaign_name;
      }
      const support = p.support_type === "in_kind" ? "in_kind" : p.support_type === "cash" || p.support_type == null ? "cash" : fail("support_type must be cash or in_kind");
      const value = Number(p.proposed_value_inr);
      if (!Number.isFinite(value) || value <= 0) fail("proposed_value_inr must be > 0");
      const stage = p.stage ? ((ALL_STAGES as readonly string[]).includes(p.stage) ? p.stage : fail("invalid stage")) : "prospecting";
      const created = toTs(p.created_at ?? asOf, "09:00:00") ?? fail("created_at must be YYYY-MM-DD");
      const [m] = await sql`select coalesce(max(substring(opportunity_id from 2)::int), 0) as n from app_opportunities where opportunity_id ~ '^N[0-9]+$'`;
      const oid = `N${String(Number(m.n) + 1).padStart(3, "0")}`;
      return {
        payload: { opportunity_id: oid, opportunity_name: str(p.opportunity_name, 160) ?? `${brandName} festival partnership`, brand_id: brandId,
          brand_name: brandName, new_brand: newBrand, sponsor_campaign_id: cid, originating_campaign_name: cname, support_type: support,
          proposed_value_inr: value, stage, created_at: created, owner_name: str(p.owner_name, 80),
          confirmed_value_inr: stage === "partner_confirmed" ? Number(p.confirmed_value_inr ?? value) : 0 },
        summary: `Create deal ${oid} for ${brandName}${newBrand ? " (new brand)" : ""}`,
        details: [`${support} · ${inr(value)} · stage ${stage}`, `Campaign ${cname ?? "none"} · owner ${p.owner_name ?? "—"} · created ${created}`],
      };
    }
    case "reallocate_budget": {
      const from = str(p.from_campaign_id, 10);
      const to = str(p.to_campaign_id, 10);
      if (!from && !to) fail("from_campaign_id or to_campaign_id is required");
      if (from && !(await exists("v_campaigns", from))) fail(`campaign ${from} does not exist`);
      if (to && !(await exists("v_campaigns", to))) fail(`campaign ${to} does not exist`);
      if (from && from === to) fail("from and to must differ");
      const amount = Number(p.amount_inr);
      if (!Number.isFinite(amount) || amount <= 0) fail("amount_inr must be > 0");
      const eff = isIsoDate(p.effective_date ?? asOf) ? (p.effective_date ?? asOf) : fail("effective_date must be YYYY-MM-DD");
      if (from) {
        const [r] = await sql`
          select coalesce((select sum(planned_inr) from sim_budget_lines where sponsor_campaign_id = ${from} and recognised_at >= f_cut(${eff}::date)), 0)
               - coalesce((select sum(amount_inr) from app_budget_moves where from_campaign_id = ${from}), 0)
               + coalesce((select sum(amount_inr) from app_budget_moves where to_campaign_id = ${from}), 0) as remaining`;
        if (amount > Number(r.remaining)) fail(`only ${inr(Number(r.remaining))} of ${from}'s simulated plan remains after ${eff}`);
      }
      return {
        payload: { from_campaign_id: from, to_campaign_id: to, amount_inr: amount, effective_date: eff, reason: str(p.reason, 500) },
        summary: `Reallocate ${inr(amount)} ${from ? `from ${from}` : ""} ${to ? `to ${to}` : "(release)"} effective ${eff}`,
        details: [p.reason ? `Reason: ${p.reason}` : "", "Simulated budget [S]: changes the remaining plan, not historical spend."].filter(Boolean),
      };
    }
    case "delete_budget_move": {
      const [r] = await sql`select id from app_budget_moves where id = ${Number(p.id)}`;
      if (!r) fail(`budget move ${p.id} does not exist`);
      return { payload: { id: Number(p.id) }, summary: `Undo budget move #${p.id}`, details: [] };
    }
    case "log_payment": {
      const mid = str(p.milestone_id, 40) || fail("milestone_id is required");
      const [m] = await sql`select * from v_payment_schedule where milestone_id = ${mid}`;
      if (!m) fail(`milestone ${mid} does not exist (only confirmed cash deals have milestones)`);
      const ev = ["paid", "unpaid", "written_off"].includes(p.event) ? p.event : fail("event must be paid, unpaid or written_off");
      const at = toTs(p.event_at ?? asOf) ?? fail("event_at must be YYYY-MM-DD");
      return {
        payload: { milestone_id: mid, event: ev, event_at: at, note: str(p.note, 500) },
        summary: `Log ${mid} as ${ev} on ${at.slice(0, 10)} (${inr(m.amount_inr)})`,
        details: ["Payment logs override the simulated schedule [S] for this milestone."],
      };
    }
    case "upsert_initiative": {
      const id = str(p.id, 20) || `I${Date.now().toString(36).toUpperCase()}`;
      const name = str(p.name, 160);
      const [ex] = await sql`select * from app_initiatives where id = ${id}`;
      if (!ex && !name) fail("name is required for a new initiative");
      const f = {
        id,
        name: name ?? ex.name,
        bet_rank: p.bet_rank !== undefined ? (p.bet_rank === null ? null : Number(p.bet_rank)) : ex?.bet_rank ?? null,
        verdict: p.verdict !== undefined ? str(p.verdict, 40) : ex?.verdict ?? null,
        owner: p.owner !== undefined ? str(p.owner, 80) : ex?.owner ?? null,
        status: p.status !== undefined ? str(p.status, 40) : ex?.status ?? "planned",
        budget_inr: p.budget_inr !== undefined ? Number(p.budget_inr) || 0 : ex?.budget_inr ?? 0,
        start_date: p.start_date !== undefined ? (isIsoDate(p.start_date) ? p.start_date : null) : ex?.start_date ?? null,
        end_date: p.end_date !== undefined ? (isIsoDate(p.end_date) ? p.end_date : null) : ex?.end_date ?? null,
        kpi: p.kpi !== undefined ? str(p.kpi, 300) : ex?.kpi ?? null,
        notes: p.notes !== undefined ? str(p.notes, 2000) : ex?.notes ?? null,
        linked_campaign_ids: Array.isArray(p.linked_campaign_ids) ? p.linked_campaign_ids.map(String) : ex?.linked_campaign_ids ?? [],
      };
      return { payload: f, summary: `${ex ? "Update" : "Create"} initiative ${id}: ${f.name}`, details: [`Owner ${f.owner ?? "—"} · status ${f.status} · budget ${inr(f.budget_inr)} [S]`] };
    }
    default:
      return fail(`unknown action type ${type}`);
  }
}

/** Runs a validated payload. Called directly by UI forms, or after a human confirms a pending action. */
export async function executeAction(type: ActionType, p: any, actor: string): Promise<any> {
  const sql = db();
  return sql.begin(async (tx: any) => {
    let result: any;
    switch (type) {
      case "create_tasks": {
        const ids: number[] = [];
        for (const t of p.tasks) {
          const [r] = await tx`insert into app_tasks (title, description, owner, due_date, status, priority, opportunity_id, initiative_id, sponsor_campaign_id, source)
            values (${t.title}, ${t.description}, ${t.owner}, ${t.due_date}, ${t.status}, ${t.priority}, ${t.opportunity_id}, ${t.initiative_id},
                    ${t.sponsor_campaign_id}, ${p.source ?? actor}) returning id`;
          ids.push(r.id);
        }
        result = { created_task_ids: ids };
        break;
      }
      case "update_task": {
        const [r] = await tx`update app_tasks set ${tx(p.fields)}, updated_at = now() where id = ${p.task_id} returning *`;
        result = { task: r };
        break;
      }
      case "delete_task": {
        await tx`delete from app_tasks where id = ${p.task_id}`;
        result = { deleted_task_id: p.task_id };
        break;
      }
      case "move_deal_stage": {
        const hid = `APP-H-${randomUUID().slice(0, 8)}`;
        await tx`insert into app_opp_history (history_id, opportunity_id, stage, proposed_value_inr, confirmed_value_inr, owner_name, effective_at, note, source)
          values (${hid}, ${p.opportunity_id}, ${p.stage}, ${p.proposed_value_inr}, ${p.confirmed_value_inr}, ${p.owner_name}, ${p.effective_at}, ${p.note}, ${actor})`;
        result = { history_id: hid, opportunity_id: p.opportunity_id, stage: p.stage, effective_at: p.effective_at };
        break;
      }
      case "create_deal": {
        if (p.new_brand) {
          await tx`insert into app_brands (brand_id, brand_name, industry, owner_name, created_at)
            values (${p.new_brand.brand_id}, ${p.new_brand.brand_name}, ${p.new_brand.industry}, ${p.new_brand.owner_name}, ${p.created_at})`;
        }
        await tx`insert into app_opportunities (opportunity_id, opportunity_name, brand_id, brand_name, originating_campaign_name, sponsor_campaign_id, support_type, created_at)
          values (${p.opportunity_id}, ${p.opportunity_name}, ${p.brand_id}, ${p.brand_name}, ${p.originating_campaign_name}, ${p.sponsor_campaign_id}, ${p.support_type}, ${p.created_at})`;
        const hid = `APP-H-${randomUUID().slice(0, 8)}`;
        await tx`insert into app_opp_history (history_id, opportunity_id, stage, proposed_value_inr, confirmed_value_inr, owner_name, effective_at, note, source)
          values (${hid}, ${p.opportunity_id}, ${p.stage}, ${p.proposed_value_inr}, ${p.confirmed_value_inr}, ${p.owner_name}, ${p.created_at}::timestamp + interval '3 hours', 'created in app', ${actor})`;
        result = { opportunity_id: p.opportunity_id, brand_id: p.brand_id };
        break;
      }
      case "reallocate_budget": {
        const [r] = await tx`insert into app_budget_moves (from_campaign_id, to_campaign_id, amount_inr, effective_date, reason, source)
          values (${p.from_campaign_id}, ${p.to_campaign_id}, ${p.amount_inr}, ${p.effective_date}, ${p.reason}, ${actor}) returning id`;
        result = { budget_move_id: r.id };
        break;
      }
      case "delete_budget_move": {
        await tx`delete from app_budget_moves where id = ${p.id}`;
        result = { deleted_budget_move_id: p.id };
        break;
      }
      case "log_payment": {
        const [r] = await tx`insert into app_payment_events (milestone_id, event, event_at, note, source)
          values (${p.milestone_id}, ${p.event}, ${p.event_at}, ${p.note}, ${actor}) returning id`;
        result = { payment_event_id: r.id };
        break;
      }
      case "upsert_initiative": {
        await tx`insert into app_initiatives (id, name, bet_rank, verdict, owner, status, budget_inr, start_date, end_date, kpi, notes, linked_campaign_ids, source)
          values (${p.id}, ${p.name}, ${p.bet_rank}, ${p.verdict}, ${p.owner}, ${p.status}, ${p.budget_inr}, ${p.start_date}, ${p.end_date}, ${p.kpi}, ${p.notes},
                  ${p.linked_campaign_ids}::text[], ${actor})
          on conflict (id) do update set name = excluded.name, bet_rank = excluded.bet_rank, verdict = excluded.verdict, owner = excluded.owner,
            status = excluded.status, budget_inr = excluded.budget_inr, start_date = excluded.start_date, end_date = excluded.end_date,
            kpi = excluded.kpi, notes = excluded.notes, linked_campaign_ids = excluded.linked_campaign_ids, updated_at = now()`;
        result = { initiative_id: p.id };
        break;
      }
    }
    await tx`insert into app_change_log (actor, action, detail) values (${actor}, ${type}, ${tx.json({ payload: p, result })})`;
    return result;
  });
}

export async function runDirect(type: ActionType, payload: any, asOf: string, actor = "user") {
  const v = await validateAction(type, payload, asOf);
  const result = await executeAction(type, v.payload, actor);
  return { summary: v.summary, result };
}

export type PendingAction = { id: string; action_type: ActionType; summary: string; details: string[]; payload: any; status: string };

export async function proposeAction(type: ActionType, payload: any, asOf: string, origin: "copilot" | "dashboard"): Promise<PendingAction> {
  if (!(ACTION_TYPES as readonly string[]).includes(type)) fail(`unknown action type ${type}`);
  const v = await validateAction(type, { ...payload, source: origin }, asOf);
  const id = `act_${randomUUID().slice(0, 12)}`;
  const sql = db();
  await sql`insert into app_pending_actions (id, action_type, payload, summary) values (${id}, ${type}, ${sql.json({ ...v.payload, _details: v.details, _origin: origin })}, ${v.summary})`;
  return { id, action_type: type, summary: v.summary, details: v.details, payload: v.payload, status: "pending" };
}

export async function resolveAction(id: string, decision: "confirm" | "cancel") {
  await ensureReady();
  const sql = db();
  const [a] = await sql`select * from app_pending_actions where id = ${id}`;
  if (!a) fail(`action ${id} not found`);
  if (a.status !== "pending") fail(`action ${id} is already ${a.status}`);
  if (decision === "cancel") {
    await sql`update app_pending_actions set status = 'cancelled', resolved_at = now() where id = ${id}`;
    return { id, status: "cancelled", summary: a.summary };
  }
  const { _details, _origin, ...payload } = a.payload;
  const result = await executeAction(a.action_type, payload, _origin === "copilot" ? "copilot (confirmed by user)" : "dashboard (confirmed by user)");
  await sql`update app_pending_actions set status = 'done', resolved_at = now(), result = ${sql.json(result)} where id = ${id}`;
  return { id, status: "done", summary: a.summary, result };
}
