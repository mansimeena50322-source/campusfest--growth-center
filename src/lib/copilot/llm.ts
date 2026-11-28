/**
 * LLM adapters with an identical tool-calling loop. Default: Anthropic Claude (best tool-use reliability).
 * Alternative: Google Gemini (free tier). The model only ever sees tool RESULTS; all maths happens in tools.
 */
import Anthropic from "@anthropic-ai/sdk";
import type { ToolDef } from "./tools";

/* eslint-disable @typescript-eslint/no-explicit-any */
export type Msg = { role: "user" | "assistant"; content: string };
export type Exec = (name: string, input: any) => Promise<{ result: any; isError: boolean }>;
type Provider = { name: "anthropic" | "gemini"; model: string };

const MAX_STEPS = 8;

function provider(): Provider | null {
  const want = (process.env.LLM_PROVIDER ?? "").toLowerCase().trim();
  const a: Provider | null = process.env.ANTHROPIC_API_KEY ? { name: "anthropic", model: process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5" } : null;
  const g: Provider | null = process.env.GEMINI_API_KEY ? { name: "gemini", model: process.env.GEMINI_MODEL || "gemini-flash-latest" } : null;
  if (want === "gemini" && g) return g;
  if (want === "anthropic" && a) return a;
  return a ?? g;
}

export function providerInfo() {
  const p = provider();
  return { configured: Boolean(p), provider: p?.name ?? null, model: p?.model ?? null };
}

function normalise(history: Msg[]): Msg[] {
  const out: Msg[] = [];
  for (const m of history.slice(-24)) {
    const content = String(m.content ?? "").trim();
    if (!content || (m.role !== "user" && m.role !== "assistant")) continue;
    if (out.length === 0 && m.role !== "user") continue;
    const last = out[out.length - 1];
    if (last && last.role === m.role) last.content += "\n\n" + content;
    else out.push({ role: m.role, content });
  }
  if (out.length === 0 || out[out.length - 1].role !== "user") throw Object.assign(new Error("The last message must be from the user."), { status: 400 });
  return out;
}

const resultText = (r: any) => {
  const s = JSON.stringify(r);
  return s.length > 60000 ? s.slice(0, 60000) + '…"[truncated]"' : s;
};

async function runAnthropic(p: Provider, system: string, history: Msg[], tools: ToolDef[], exec: Exec) {
  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY, baseURL: process.env.ANTHROPIC_BASE_URL || undefined });
  const messages: any[] = history.map((m) => ({ role: m.role, content: m.content }));
  const apiTools = tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.parameters }));
  for (let step = 0; step < MAX_STEPS; step++) {
    const last = step === MAX_STEPS - 1;
    const resp: any = await client.messages.create({
      model: p.model,
      max_tokens: 4096,
      system,
      tools: apiTools as any,
      ...(last ? { tool_choice: { type: "none" } } : {}),
      messages,
    } as any);
    messages.push({ role: "assistant", content: resp.content });
    const uses = (resp.content ?? []).filter((b: any) => b.type === "tool_use");
    if (resp.stop_reason !== "tool_use" || uses.length === 0) {
      return { text: (resp.content ?? []).filter((b: any) => b.type === "text").map((b: any) => b.text).join("\n").trim(), steps: step + 1 };
    }
    const results = [];
    for (const u of uses) {
      const r = await exec(u.name, u.input);
      results.push({ type: "tool_result", tool_use_id: u.id, content: resultText(r.result), ...(r.isError ? { is_error: true } : {}) });
    }
    messages.push({ role: "user", content: results });
  }
  return { text: "I hit the tool-step limit before finishing. Please ask a narrower question.", steps: MAX_STEPS };
}

async function runGemini(p: Provider, system: string, history: Msg[], tools: ToolDef[], exec: Exec) {
  const base = process.env.GEMINI_BASE_URL || "https://generativelanguage.googleapis.com/v1beta";
  const url = `${base}/models/${encodeURIComponent(p.model)}:generateContent`;
  const contents: any[] = history.map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] }));
  const functionDeclarations = tools.map((t) => ({ name: t.name, description: t.description, parameters: t.parameters }));
  for (let step = 0; step < MAX_STEPS; step++) {
    const last = step === MAX_STEPS - 1;
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY ?? "" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents,
        tools: [{ functionDeclarations }],
        toolConfig: { functionCallingConfig: { mode: last ? "NONE" : "AUTO" } },
        generationConfig: { temperature: 0.2, maxOutputTokens: 4096 },
      }),
    });
    const json: any = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(`Gemini API error ${res.status}: ${json?.error?.message ?? res.statusText}`), { status: 502 });
    const cand = json.candidates?.[0];
    const parts: any[] = cand?.content?.parts ?? [];
    contents.push(cand?.content ?? { role: "model", parts: [] }); // keep parts verbatim (thought signatures must round-trip)
    const calls = parts.filter((x) => x.functionCall);
    if (calls.length === 0) {
      const text = parts.filter((x) => typeof x.text === "string" && !x.thought).map((x) => x.text).join("").trim();
      return { text: text || `The model returned no text (finish reason: ${cand?.finishReason ?? "unknown"}).`, steps: step + 1 };
    }
    const responses = [];
    for (const c of calls) {
      const r = await exec(c.functionCall.name, c.functionCall.args ?? {});
      responses.push({ functionResponse: { name: c.functionCall.name, ...(c.functionCall.id ? { id: c.functionCall.id } : {}), response: { result: JSON.parse(resultText(r.result).replace(/…"\[truncated\]"$/, "")) } } });
    }
    contents.push({ role: "user", parts: responses });
  }
  return { text: "I hit the tool-step limit before finishing. Please ask a narrower question.", steps: MAX_STEPS };
}

export async function runAgent(system: string, history: Msg[], tools: ToolDef[], exec: Exec) {
  const p = provider();
  if (!p) {
    throw Object.assign(
      new Error("The AI copilot is not configured. Set ANTHROPIC_API_KEY (recommended) or GEMINI_API_KEY in the deployment's environment variables, then redeploy."),
      { status: 503 },
    );
  }
  const msgs = normalise(history);
  try {
    const out = p.name === "anthropic" ? await runAnthropic(p, system, msgs, tools, exec) : await runGemini(p, system, msgs, tools, exec);
    return { ...out, provider: p.name, model: p.model };
  } catch (e: any) {
    if (e?.status && e.status < 500 && e.status !== 400) throw e;
    const msg = e?.error?.error?.message ?? e?.message ?? String(e);
    throw Object.assign(new Error(`${p.name} request failed: ${msg}`), { status: e?.status === 400 ? 400 : 502 });
  }
}
