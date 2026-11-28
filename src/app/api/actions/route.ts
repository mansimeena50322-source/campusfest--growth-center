import { db, ensureReady } from "@/lib/db";
import { ACTION_TYPES, ActionError, ActionType, proposeAction, resolveAction } from "@/lib/actions";
import { body, handle } from "@/lib/http";
import { normaliseAsOf } from "@/lib/constants";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  return handle(async () => {
    await ensureReady();
    const sql = db();
    return { actions: await sql`select * from app_pending_actions order by created_at desc limit 50` };
  });
}

/** POST { action_type, payload, asOf } parks an action for confirmation (used by dashboard alert buttons). */
export async function POST(req: Request) {
  return handle(async () => {
    const b = await body(req);
    const t = b.action_type as ActionType;
    if (!(ACTION_TYPES as readonly string[]).includes(t)) throw new ActionError(`unknown action_type ${t}`);
    return proposeAction(t, b.payload, normaliseAsOf(b.asOf as string), "dashboard");
  });
}

/** PATCH { id, decision: confirm|cancel } */
export async function PATCH(req: Request) {
  return handle(async () => {
    const b = await body(req);
    const d = b.decision === "confirm" ? "confirm" : b.decision === "cancel" ? "cancel" : null;
    if (!d) throw new ActionError("decision must be confirm or cancel");
    return resolveAction(String(b.id), d);
  });
}
