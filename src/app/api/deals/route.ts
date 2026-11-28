import { dealRows, loadSnapshot } from "@/lib/metrics";
import { runDirect } from "@/lib/actions";
import { body, handle } from "@/lib/http";
import { normaliseAsOf } from "@/lib/constants";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: Request) {
  return handle(async () => {
    const s = await loadSnapshot(new URL(req.url).searchParams.get("asOf"));
    return { as_of: s.asOf, deals: dealRows(s) };
  });
}

/** POST { asOf, ...create_deal payload } creates a deal. PATCH { asOf, ...move_deal_stage payload } adds a dated stage version. */
export async function POST(req: Request) {
  return handle(async () => {
    const b = await body(req);
    return runDirect("create_deal", b, normaliseAsOf(b.asOf as string));
  });
}

export async function PATCH(req: Request) {
  return handle(async () => {
    const b = await body(req);
    return runDirect("move_deal_stage", b, normaliseAsOf(b.asOf as string));
  });
}
