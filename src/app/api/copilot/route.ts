import { body, handle } from "@/lib/http";
import { normaliseAsOf } from "@/lib/constants";
import { ensureReady } from "@/lib/db";
import { runAgent, type Msg } from "@/lib/copilot/llm";
import { executeTool, TOOLS, type ToolCtx } from "@/lib/copilot/tools";
import { systemPrompt } from "@/lib/copilot/prompt";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

/* eslint-disable @typescript-eslint/no-explicit-any */
export async function POST(req: Request) {
  return handle(async () => {
    await ensureReady();
    const b = await body(req);
    const asOf = normaliseAsOf(b.asOf as string);
    const messages = (Array.isArray(b.messages) ? b.messages : []) as Msg[];
    const ctx: ToolCtx = { asOf, pending: [], cache: new Map() };
    const trace: { name: string; input: any; ok: boolean; ms: number; error?: string }[] = [];
    const exec = async (name: string, input: any) => {
      const t0 = Date.now();
      try {
        const result = await executeTool(name, input, ctx);
        const isError = Boolean(result && typeof result === "object" && "error" in result && Object.keys(result).length <= 3);
        trace.push({ name, input, ok: !isError, ms: Date.now() - t0, ...(isError ? { error: String(result.error) } : {}) });
        return { result, isError };
      } catch (e: any) {
        trace.push({ name, input, ok: false, ms: Date.now() - t0, error: e.message });
        return { result: { error: e.message }, isError: true };
      }
    };
    const out = await runAgent(systemPrompt(asOf), messages, TOOLS, exec);
    return { as_of: asOf, reply: out.text, tool_calls: trace, pending_actions: ctx.pending, provider: out.provider, model: out.model, steps: out.steps };
  });
}
