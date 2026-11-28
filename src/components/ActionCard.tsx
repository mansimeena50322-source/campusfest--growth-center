"use client";
import { useState } from "react";
import { Check, X } from "lucide-react";
import { send, useApp } from "./store";

/* eslint-disable @typescript-eslint/no-explicit-any */
export type Pending = { id: string; action_type: string; summary: string; details: string[]; status?: string };

export function ActionCard({ action, onResolved }: { action: Pending; onResolved?: (status: "done" | "cancelled", result: any) => void }) {
  const { bump } = useApp();
  const initial = action.status === "done" || action.status === "cancelled" ? action.status : "pending";
  const [state, setState] = useState<"pending" | "busy" | "done" | "cancelled" | "error">(initial);
  const [msg, setMsg] = useState<string | null>(null);

  async function decide(decision: "confirm" | "cancel") {
    setState("busy");
    try {
      const r = await send("/api/actions", "PATCH", { id: action.id, decision });
      setState(r.status);
      if (r.status === "done") {
        const res = r.result ?? {};
        setMsg(
          res.created_task_ids ? `Created task${res.created_task_ids.length > 1 ? "s" : ""} #${res.created_task_ids.join(", #")}` :
          res.history_id ? `Saved version ${res.history_id}` :
          res.budget_move_id ? `Budget move #${res.budget_move_id} saved` :
          res.opportunity_id ? `Deal ${res.opportunity_id} created` :
          res.payment_event_id ? `Payment log #${res.payment_event_id} saved` : "Done",
        );
        bump();
      }
      onResolved?.(r.status, r.result);
    } catch (e: any) {
      setState("error");
      setMsg(e.message);
    }
  }

  return (
    <div className={`rounded-lg border p-3 text-sm ${state === "done" ? "border-teal-300 bg-teal-50" : state === "cancelled" ? "border-slate-200 bg-slate-50 opacity-70" : "border-amber-300 bg-amber-50"}`}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-wide text-amber-900">
          {state === "done" ? "Confirmed" : state === "cancelled" ? "Cancelled" : "Needs your confirmation"}
        </span>
        <span className="text-[10px] text-slate-500">{action.id}</span>
      </div>
      <p className="mt-1 font-medium text-slate-900">{action.summary}</p>
      {action.details?.length > 0 && (
        <ul className="mt-1 max-h-40 list-disc space-y-0.5 overflow-y-auto pl-5 text-xs text-slate-700">
          {action.details.map((d, i) => <li key={i}>{d}</li>)}
        </ul>
      )}
      {(state === "pending" || state === "busy" || state === "error") && (
        <div className="mt-2 flex gap-2">
          <button disabled={state === "busy"} onClick={() => decide("confirm")}
            className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-3 py-1 text-xs font-semibold text-white hover:bg-slate-700 disabled:opacity-50">
            <Check size={14} /> Confirm
          </button>
          <button disabled={state === "busy"} onClick={() => decide("cancel")}
            className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
            <X size={14} /> Cancel
          </button>
        </div>
      )}
      {msg && <p className={`mt-1 text-xs ${state === "error" ? "text-red-700" : "text-teal-800"}`}>{msg}</p>}
    </div>
  );
}
