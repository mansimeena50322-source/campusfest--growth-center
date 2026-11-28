import { NextResponse } from "next/server";
import { ActionError } from "./actions";

export function ok(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { "cache-control": "no-store" } });
}

export async function handle(fn: () => Promise<unknown>) {
  try {
    return ok(await fn());
  } catch (e: unknown) {
    const err = e as Error & { status?: number };
    const status = e instanceof ActionError ? 400 : err.status ?? 500;
    if (status >= 500) console.error(err);
    return ok({ error: err.message ?? "Unexpected error" }, status);
  }
}

export async function body(req: Request): Promise<Record<string, unknown>> {
  try {
    return (await req.json()) as Record<string, unknown>;
  } catch {
    return {};
  }
}
