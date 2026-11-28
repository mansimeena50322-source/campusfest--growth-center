import { db, ensureReady } from "@/lib/db";
import { handle } from "@/lib/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  return handle(async () => {
    await ensureReady();
    const sql = db();
    const [dedup, layers, log, meta] = await Promise.all([
      sql`select * from v_dedup_audit`,
      sql`select 'app_opportunities' as t, count(*)::int as n from app_opportunities union all
          select 'app_opp_history', count(*)::int from app_opp_history union all
          select 'app_brands', count(*)::int from app_brands union all
          select 'app_tasks', count(*)::int from app_tasks union all
          select 'app_initiatives', count(*)::int from app_initiatives union all
          select 'app_budget_moves', count(*)::int from app_budget_moves union all
          select 'app_payment_events', count(*)::int from app_payment_events union all
          select 'app_pending_actions', count(*)::int from app_pending_actions union all
          select 'sim_budget_lines', count(*)::int from sim_budget_lines union all
          select 'v_payment_schedule (sim)', count(*)::int from v_payment_schedule`,
      sql`select id, at, actor, action, detail from app_change_log order by id desc limit 40`,
      sql`select key, value from meta`,
    ]);
    return { dedup, layers, change_log: log, meta };
  });
}
