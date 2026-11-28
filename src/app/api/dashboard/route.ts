import { dashboard, loadSnapshot } from "@/lib/metrics";
import { handle } from "@/lib/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: Request) {
  return handle(async () => dashboard(await loadSnapshot(new URL(req.url).searchParams.get("asOf"))));
}
