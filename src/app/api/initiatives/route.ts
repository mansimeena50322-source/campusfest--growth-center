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
    const initiatives = await sql`
      select i.*,
        (select count(*) from app_tasks t where t.initiative_id = i.id)::int as tasks_total,
        (select count(*) from app_tasks t where t.initiative_id = i.id and t.status = 'done')::int as tasks_done
      from app_initiatives i order by i.bet_rank nulls last, i.id`;
    return { initiatives };
  });
}

export async function POST(req: Request) {
  return handle(async () => {
    const b = await body(req);
    return runDirect("upsert_initiative", b, normaliseAsOf(b.asOf as string));
  });
}

export async function DELETE(req: Request) {
  return handle(async () => {
    await ensureReady();
    const id = new URL(req.url).searchParams.get("id");
    const sql = db();
    await sql`update app_tasks set initiative_id = null where initiative_id = ${id}`;
    await sql`delete from app_initiatives where id = ${id}`;
    await sql`insert into app_change_log (actor, action, detail) values ('user', 'delete_initiative', ${sql.json({ id })})`;
    return { deleted: id };
  });
}
