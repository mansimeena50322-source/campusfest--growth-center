"use client";
import React from "react";

export const inr = (n: number | null | undefined) => (n == null ? "—" : "₹" + Math.round(n).toLocaleString("en-IN"));
export const lakh = (n: number | null | undefined, d = 2) => {
  if (n == null) return "—";
  if (n === 0) return "₹0";
  const v = n / 1e5;
  return "₹" + (Number.isInteger(v) ? v.toFixed(1) : v.toFixed(d).replace(/0$/, "")) + "L";
};
export const pct = (n: number | null | undefined) => (n == null ? "—" : `${n}%`);
export const fmtDate = (s: string | null | undefined) => {
  if (!s) return "—";
  const d = new Date(s.slice(0, 10) + "T00:00:00Z");
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
};
export const fmtDay = (s: string | null | undefined) => {
  if (!s) return "—";
  const d = new Date(s.slice(0, 10) + "T00:00:00Z");
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
};
export const stageLabel = (s: string | null | undefined) =>
  ({ prospecting: "Prospecting", contacted: "Contacted", proposal_sent: "Proposal sent", negotiating: "Negotiating",
     partner_confirmed: "Confirmed", lost: "Lost", withdrawn: "Withdrawn" } as Record<string, string>)[s ?? ""] ?? s ?? "—";

export function Tag({ kind, short = false }: { kind: "A" | "S"; short?: boolean }) {
  return kind === "A" ? (
    <span title="Actual: original dataset (deduplicated, latest version at the as-of date) plus edits made in this app"
      className="inline-flex items-center rounded border border-teal-700/30 bg-teal-50 px-1.5 py-px text-[10px] font-semibold uppercase tracking-wide text-teal-800">
      {short ? "A" : "Actual"}
    </span>
  ) : (
    <span title="Simulated overlay or planning assumption (the dataset has no bank receipts or spend)"
      className="inline-flex items-center rounded border border-dashed border-orange-700/50 bg-orange-50 px-1.5 py-px text-[10px] font-semibold uppercase tracking-wide text-orange-800">
      {short ? "S" : "Simulated"}
    </span>
  );
}

export function Card({ title, tag, right, children, className = "", sub }: {
  title?: React.ReactNode; tag?: "A" | "S" | "AS"; right?: React.ReactNode; children: React.ReactNode; className?: string; sub?: React.ReactNode;
}) {
  return (
    <section className={`rounded-xl border border-slate-200 bg-white p-4 shadow-sm ${className}`}>
      {(title || right) && (
        <header className="mb-3 flex items-start justify-between gap-3">
          <div>
            <h2 className="flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-900">
              {title}
              {tag === "A" && <Tag kind="A" />}
              {tag === "S" && <Tag kind="S" />}
              {tag === "AS" && (<><Tag kind="A" /><Tag kind="S" /></>)}
            </h2>
            {sub && <p className="mt-0.5 text-xs text-slate-500">{sub}</p>}
          </div>
          {right}
        </header>
      )}
      {children}
    </section>
  );
}

export function Stat({ label, value, sub, tag, tone = "default" }: { label: string; value: React.ReactNode; sub?: React.ReactNode; tag: "A" | "S"; tone?: "default" | "good" | "bad" }) {
  return (
    <div className={`rounded-xl border bg-white p-3 shadow-sm ${tag === "S" ? "border-dashed border-orange-300" : "border-slate-200"}`}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-slate-500">{label}</span>
        <Tag kind={tag} short />
      </div>
      <div className={`mt-1 text-2xl font-semibold tabular-nums ${tone === "bad" ? "text-red-700" : tone === "good" ? "text-teal-800" : "text-slate-900"}`}>{value}</div>
      {sub && <div className="mt-0.5 text-xs text-slate-500">{sub}</div>}
    </div>
  );
}

export function Btn({ children, onClick, kind = "secondary", disabled, type = "button", size = "md", title }: {
  children: React.ReactNode; onClick?: () => void; kind?: "primary" | "secondary" | "danger" | "ghost"; disabled?: boolean; type?: "button" | "submit"; size?: "sm" | "md"; title?: string;
}) {
  const k = {
    primary: "bg-slate-900 text-white hover:bg-slate-700 border-slate-900",
    secondary: "bg-white text-slate-800 hover:bg-slate-50 border-slate-300",
    danger: "bg-white text-red-700 hover:bg-red-50 border-red-300",
    ghost: "bg-transparent text-slate-600 hover:bg-slate-100 border-transparent",
  }[kind];
  return (
    <button type={type} title={title} disabled={disabled} onClick={onClick}
      className={`inline-flex items-center gap-1.5 rounded-lg border font-medium transition disabled:cursor-not-allowed disabled:opacity-50 ${size === "sm" ? "px-2 py-1 text-xs" : "px-3 py-1.5 text-sm"} ${k}`}>
      {children}
    </button>
  );
}

export function Severity({ s }: { s: string }) {
  const m: Record<string, string> = {
    critical: "bg-red-50 text-red-800 border-red-200",
    warning: "bg-amber-50 text-amber-900 border-amber-200",
    info: "bg-slate-50 text-slate-700 border-slate-200",
    over_30_days: "bg-red-50 text-red-800 border-red-200",
    over_14_days: "bg-amber-50 text-amber-900 border-amber-200",
    over_6_days: "bg-yellow-50 text-yellow-900 border-yellow-200",
  };
  const label: Record<string, string> = { critical: "● Critical", warning: "▲ Warning", info: "Info", over_30_days: "● >30 days", over_14_days: "▲ >14 days", over_6_days: "△ >6 days" };
  return <span className={`inline-flex whitespace-nowrap rounded border px-1.5 py-px text-[11px] font-semibold ${m[s] ?? m.info}`}>{label[s] ?? s}</span>;
}

export function StagePill({ stage }: { stage: string }) {
  const m: Record<string, string> = {
    partner_confirmed: "bg-teal-50 text-teal-800 border-teal-200",
    negotiating: "bg-amber-50 text-amber-900 border-amber-200",
    proposal_sent: "bg-sky-50 text-sky-800 border-sky-200",
    contacted: "bg-slate-50 text-slate-700 border-slate-200",
    prospecting: "bg-slate-50 text-slate-600 border-slate-200",
    lost: "bg-red-50 text-red-800 border-red-200",
    withdrawn: "bg-red-50 text-red-800 border-red-200",
  };
  return <span className={`inline-flex whitespace-nowrap rounded border px-1.5 py-px text-[11px] font-medium ${m[stage] ?? m.contacted}`}>{stageLabel(stage)}</span>;
}

export function GroupDot({ g }: { g: string }) {
  return (
    <span className="inline-flex items-center gap-1 text-xs text-slate-700">
      <span className="inline-block h-2 w-2 rounded-full" style={{ background: g === "warm" ? "#257de0" : g === "cold" ? "#f47230" : "#94a3b8" }} />
      {g}
    </span>
  );
}

export function Loading({ label = "Loading…" }: { label?: string }) {
  return <div className="animate-pulse py-8 text-center text-sm text-slate-400">{label}</div>;
}

export function ErrorBox({ error }: { error: string }) {
  return <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>;
}

export function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
      {label}
      {children}
    </label>
  );
}

export const inputCls = "rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-900 focus:border-slate-500 focus:outline-none";

export function Table({ head, children, className = "" }: { head: React.ReactNode[]; children: React.ReactNode; className?: string }) {
  return (
    <div className={`overflow-x-auto ${className}`}>
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b border-slate-200 text-xs text-slate-500">
            {head.map((h, i) => (
              <th key={i} className="whitespace-nowrap px-2 py-1.5 font-medium">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 tabular-nums">{children}</tbody>
      </table>
    </div>
  );
}
