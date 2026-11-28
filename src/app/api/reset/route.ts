import { resetToOriginal } from "@/lib/db";
import { body, handle } from "@/lib/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req: Request) {
  return handle(async () => {
    const b = await body(req);
    const pass = process.env.RESET_PASSCODE;
    if (pass && b.passcode !== pass) throw Object.assign(new Error("Wrong reset passcode"), { status: 403 });
    await resetToOriginal();
    return { ok: true, message: "All app edits cleared. Original dataset (raw_*) was never modified." };
  });
}
