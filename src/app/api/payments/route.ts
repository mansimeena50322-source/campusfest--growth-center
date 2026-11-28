import { runDirect } from "@/lib/actions";
import { body, handle } from "@/lib/http";
import { normaliseAsOf } from "@/lib/constants";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** POST { asOf, milestone_id, event: paid|unpaid|written_off, event_at, note } */
export async function POST(req: Request) {
  return handle(async () => {
    const b = await body(req);
    return runDirect("log_payment", b, normaliseAsOf(b.asOf as string));
  });
}
