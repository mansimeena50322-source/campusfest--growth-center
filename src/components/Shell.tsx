"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bot, ChevronLeft, ChevronRight } from "lucide-react";
import { AppProvider, useApp } from "./store";
import { CopilotPanel } from "./Copilot";
import { Tag, fmtDate } from "./ui";

const NAV = [
  { href: "/", label: "Dashboard" },
  { href: "/deals", label: "Deals" },
  { href: "/plan", label: "Plan & Tasks" },
  { href: "/data", label: "Data & Rules" },
];
const PRESETS = [
  { d: "2025-01-31", l: "31 Jan" },
  { d: "2025-03-15", l: "Revised plan · 15 Mar" },
  { d: "2025-04-11", l: "Pre-fest · 11 Apr" },
  { d: "2025-04-20", l: "Final · 20 Apr" },
];
const shift = (d: string, n: number) => new Date(Date.parse(d + "T00:00:00Z") + n * 86400000).toISOString().slice(0, 10);

function TopBar() {
  const { asOf, setAsOf, showSim, setShowSim, copilotOpen, setCopilotOpen } = useApp();
  const path = usePathname();
  return (
    <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 px-5 py-2.5">
        <div>
          <div className="text-sm font-bold tracking-tight text-slate-900">CampusFest Growth Center</div>
          <div className="text-[11px] text-slate-500">Sponsorship · Mumbai · festival 12–13 Apr 2025</div>
        </div>
        <nav className="flex gap-1">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href}
              className={`rounded-lg px-3 py-1.5 text-sm font-medium ${path === n.href ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100"}`}>
              {n.label}
            </Link>
          ))}
        </nav>
        <div className="ml-auto flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-1 py-0.5">
            <span className="pl-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">As of</span>
            <button title="Previous day" onClick={() => setAsOf(shift(asOf, -1))} className="rounded p-1 text-slate-500 hover:bg-slate-100"><ChevronLeft size={14} /></button>
            <input type="date" value={asOf} min="2025-01-15" max="2025-12-31" onChange={(e) => e.target.value && setAsOf(e.target.value)}
              className="w-[8.5rem] rounded px-1 py-0.5 text-sm font-semibold text-slate-900 focus:outline-none" aria-label="As-of date" />
            <button title="Next day" onClick={() => setAsOf(shift(asOf, 1))} className="rounded p-1 text-slate-500 hover:bg-slate-100"><ChevronRight size={14} /></button>
          </div>
          <select value="" onChange={(e) => e.target.value && setAsOf(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-700" aria-label="Jump to date">
            <option value="">Jump to…</option>
            {PRESETS.map((p) => <option key={p.d} value={p.d}>{p.l}</option>)}
          </select>
          <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700">
            <input type="checkbox" checked={showSim} onChange={(e) => setShowSim(e.target.checked)} className="h-4 w-4 accent-orange-700" />
            Show <Tag kind="S" /> payments & budget
          </label>
          {!copilotOpen && (
            <button onClick={() => setCopilotOpen(true)} className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-700">
              <Bot size={15} /> Copilot
            </button>
          )}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-slate-100 bg-slate-50 px-5 py-1.5 text-[11px] text-slate-600">
        <span>Every figure respects the as-of cutoff: <b>end of {fmtDate(asOf)} IST</b>. Nothing later is visible.</span>
        <span className="flex items-center gap-1"><Tag kind="A" /> = original dataset (duplicates removed, latest version) + your edits</span>
        <span className="flex items-center gap-1"><Tag kind="S" /> = simulated overlay or assumption (no bank receipts or spend in the dataset)</span>
      </div>
    </header>
  );
}

export function Shell({ children }: { children: React.ReactNode }) {
  return (
    <AppProvider>
      <div className="flex min-h-screen bg-slate-50">
        <div className="min-w-0 flex-1">
          <TopBar />
          <main className="mx-auto max-w-[1500px] px-5 py-5">{children}</main>
        </div>
        <CopilotPanel />
      </div>
    </AppProvider>
  );
}
