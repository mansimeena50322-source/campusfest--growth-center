import { dealDetail, loadSnapshot } from "@/lib/metrics";
import { handle } from "@/lib/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: Request) {
  return handle(async () => {
    const q = new URL(req.url).searchParams;
    const s = await loadSnapshot(q.get("asOf"));
    const d = await dealDetail(s, q.get("id") ?? "");
    if (!d) throw Object.assign(new Error(`Deal ${q.get("id")} is not visible as of ${s.asOf} (it may not exist yet at this date).`), { status: 404 });
    return { as_of: s.asOf, ...d };
  });
}
