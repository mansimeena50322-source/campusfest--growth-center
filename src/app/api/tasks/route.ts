import { db, ensureReady } from "@/lib/db";
import { runDirect } from "@/lib/actions";
import { body, handle } from "@/lib/http";
import { normaliseAsOf } from "@/lib/constants";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  return handle(async () => {
    await ensureReady();
    const sql = db();
    const tasks = await sql`
      select t.*, o.brand_name, i.name as initiative_name
      from app_tasks t
      left join v_opportunities o on o.opportunity_id = t.opportunity_id
      left join app_initiatives i on i.id = t.initiative_id
      order by case t.status when 'done' then 1 else 0 end, t.due_date nulls last, t.id`;
    return { tasks };
  });
}

export async function POST(req: Request) {
  return handle(async () => {
    const b = await body(req);
    return runDirect("create_tasks", { tasks: [b] }, normaliseAsOf(b.asOf as string));
  });
}

export async function PATCH(req: Request) {
  return handle(async () => {
    const b = await body(req);
    const { asOf, id, ...fields } = b;
    return runDirect("update_task", { task_id: id, ...fields }, normaliseAsOf(asOf as string));
  });
}

export async function DELETE(req: Request) {
  return handle(async () => {
    const id = new URL(req.url).searchParams.get("id");
    return runDirect("delete_task", { task_id: id }, normaliseAsOf(null));
  });
}
