import dataset from "../../data/source/sponsor_dataset.json";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Tx = any;

const TABLES: Record<string, string> = {
  event: "raw_event",
  targets: "raw_targets",
  brands: "raw_brands",
  contacts: "raw_contacts",
  campaigns: "raw_campaigns",
  interactions: "raw_interactions",
  qualification: "raw_qualification",
  opportunities: "raw_opportunities",
  opp_history: "raw_opp_history",
  activations: "raw_activations",
};

/** Load the original workbook rows verbatim (duplicates included) into raw_* tables. */
export async function seedRaw(tx: Tx) {
  const tables = (dataset as any).tables as Record<string, { columns: string[]; rows: Record<string, unknown>[] }>;
  for (const [key, table] of Object.entries(TABLES)) {
    const t = tables[key];
    const cols = ["row_no", ...t.columns];
    for (let i = 0; i < t.rows.length; i += 400) {
      const chunk = t.rows.slice(i, i + 400).map((r) => Object.fromEntries(cols.map((c) => [c, r[c] ?? null])));
      await tx`insert into ${tx(table)} ${tx(chunk, cols)}`;
    }
  }
}

/** SIMULATED lean outreach budget (same rules as Phase 1 overlays.py). */
const BUDGET_LINES: [string, string, number, number | null, number, number][] = [
  ["SC01", "Email sequencing tool + contact data enrichment", 1000, 0, 12000, 1.0],
  ["SC03", "LinkedIn premium seats (2)", 3000, null, 0, 1.0],
  ["SC06", "Re-engagement email tool share", 500, null, 0, 1.0],
  ["SC02", "Alumni & partner intro mixer + thank-you gifts", 0, 2, 20000, 0.9],
  ["SC05", "Creator referral honoraria", 2000, null, 0, 1.0],
  ["SC04", "Partner page hosting + promoted posts", 1500, 0, 3000, 0.95],
];

function addDays(iso: string, days: number) {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function budgetLines() {
  const rows: Record<string, unknown>[] = [];
  for (const [cid, item, wk, oneI, oneAmt, mult] of BUDGET_LINES) {
    for (let i = 0; i < 12; i++) {
      const ws = addDays("2025-01-20", 7 * i);
      const plan = wk + (oneI === i ? oneAmt : 0);
      if (plan === 0) continue;
      rows.push({
        budget_line_id: `BL-${cid}-W${String(i + 1).padStart(2, "0")}`,
        sponsor_campaign_id: cid,
        line_item: item,
        week_start: ws,
        recognised_at: `${addDays(ws, 6)} 18:00:00`,
        planned_inr: plan,
        actual_spend_inr: Math.round((plan * mult) / 100) * 100,
        data_source: "SIMULATED",
      });
    }
  }
  return rows;
}

/** The five ranked bets from the strategy deck, as trackable initiatives (budgets are planning assumptions). */
export const DEFAULT_INITIATIVES = [
  { id: "B1", name: "Sponsor & alumni referral engine", bet_rank: 1, verdict: "double_down", owner: "Riya Kapoor", status: "active",
    budget_inr: 30000, start_date: "2025-01-20", end_date: "2025-03-14",
    kpi: "≥0.5 intros per ask; ≥75% intro→meeting", linked_campaign_ids: ["SC02"],
    notes: "Ask every confirmed sponsor + alumni board for 2 named intros. Scale at ≥0.5 intros/ask by W3; stop <0.25 by W4." },
  { id: "B2", name: "Fast-pay close desk", bet_rank: 2, verdict: "double_down", owner: "Kabir Shah", status: "active",
    budget_inr: 0, start_date: "2025-01-20", end_date: "2025-04-11",
    kpi: "Deals >6 days in Negotiating closed within 7 days; invoices paid by due date",
    linked_campaign_ids: ["SC01", "SC03", "SC06"],
    notes: "Close-or-kill in 7 days for any deal >6 days in Negotiating; ≤10% off for full payment within a week. Scale if ≥2 of first 4 close." },
  { id: "B3", name: "Creator referral network", bet_rank: 3, verdict: "double_down", owner: "Nisha Rao", status: "active",
    budget_inr: 10000, start_date: "2025-01-20", end_date: "2025-03-14",
    kpi: "≥70% positive replies; ≥1 deal per 4 referrals", linked_campaign_ids: ["SC05"],
    notes: "Pay creators 5% of cash only after it is collected. Stop intake if <50% positive replies." },
  { id: "B4", name: "Priced tiers & activation add-ons", bet_rank: 4, verdict: "test_first", owner: "Meera Iyer", status: "planned",
    budget_inr: 35000, start_date: "2025-01-20", end_date: "2025-03-21",
    kpi: "Avg cash deal ≥₹1.1L; add-on attach ≥30%", linked_campaign_ids: ["SC04"],
    notes: "A/B public price tiers + sampling/booth add-on + pay-at-signing link vs 'contact us'. Gate at W5." },
  { id: "B5", name: "Scale mass cold outbound", bet_rank: 5, verdict: "reject", owner: "Kabir Shah", status: "stopped",
    budget_inr: 0, start_date: null, end_date: null,
    kpi: "Guardrail: warm pipeline coverage ≥1.5× by W5; opt-outs ≤2%", linked_campaign_ids: ["SC01", "SC03", "SC06"],
    notes: "Rejected: 2025 cold = 87% of touches, 0 deals. Keep a 20-brand LinkedIn intro-path holdout only." },
];

export const DEFAULT_TASKS = [
  { title: "Send referral asks to every confirmed sponsor (2 named intros each)", owner: "Riya Kapoor", due_date: "2025-03-18",
    status: "todo", priority: "high", initiative_id: "B1", sponsor_campaign_id: "SC02" },
  { title: "Set up pay-at-signing links and invoice template", owner: "Kabir Shah", due_date: "2025-03-17",
    status: "in_progress", priority: "high", initiative_id: "B2", sponsor_campaign_id: null },
  { title: "Onboard 5 more creator partners on fee-on-collection terms", owner: "Nisha Rao", due_date: "2025-03-21",
    status: "todo", priority: "medium", initiative_id: "B3", sponsor_campaign_id: "SC05" },
  { title: "Draft priced tier sheet (₹50k / ₹1L / ₹2L + sampling add-on)", owner: "Meera Iyer", due_date: "2025-03-20",
    status: "todo", priority: "medium", initiative_id: "B4", sponsor_campaign_id: "SC04" },
];

export async function seedSimAndDefaults(tx: Tx, opts: { onlyIfEmpty: boolean }) {
  const [b] = await tx`select count(*)::int as n from sim_budget_lines`;
  if (b.n === 0) {
    const rows = budgetLines();
    await tx`insert into sim_budget_lines ${tx(rows)}`;
  }
  const [i] = await tx`select count(*)::int as n from app_initiatives`;
  if (!opts.onlyIfEmpty || i.n === 0) {
    if (i.n === 0) {
      for (const ini of DEFAULT_INITIATIVES) {
        await tx`insert into app_initiatives (id, name, bet_rank, verdict, owner, status, budget_inr, start_date, end_date, kpi,
                   linked_campaign_ids, notes, source)
                 values (${ini.id}, ${ini.name}, ${ini.bet_rank}, ${ini.verdict}, ${ini.owner}, ${ini.status}, ${ini.budget_inr},
                   ${ini.start_date}, ${ini.end_date}, ${ini.kpi}, ${ini.linked_campaign_ids}::text[], ${ini.notes}, 'plan')`;
      }
    }
  }
  const [t] = await tx`select count(*)::int as n from app_tasks`;
  if (t.n === 0 && (!opts.onlyIfEmpty || i.n === 0)) {
    for (const task of DEFAULT_TASKS) {
      await tx`insert into app_tasks (title, owner, due_date, status, priority, initiative_id, sponsor_campaign_id, source)
               values (${task.title}, ${task.owner}, ${task.due_date}, ${task.status}, ${task.priority}, ${task.initiative_id},
                 ${task.sponsor_campaign_id}, 'plan')`;
    }
  }
}
