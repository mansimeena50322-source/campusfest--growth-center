import { budget, loadSnapshot } from "@/lib/metrics";
import { runDirect } from "@/lib/actions";
import { body, handle } from "@/lib/http";
import { normaliseAsOf } from "@/lib/constants";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: Request) {
  return handle(async () => budget(await loadSnapshot(new URL(req.url).searchParams.get("asOf"))));
}

export async function POST(req: Request) {
  return handle(async () => {
    const b = await body(req);
    return runDirect("reallocate_budget", b, normaliseAsOf(b.asOf as string));
  });
}

export async function DELETE(req: Request) {
  return handle(async () => runDirect("delete_budget_move", { id: new URL(req.url).searchParams.get("id") }, normaliseAsOf(null)));
}
