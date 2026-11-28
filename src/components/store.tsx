"use client";
import React, { createContext, useCallback, useContext, useEffect, useState } from "react";

export const DEFAULT_AS_OF = "2025-04-11";

type Ctx = {
  asOf: string;
  setAsOf: (d: string) => void;
  version: number;
  bump: () => void;
  showSim: boolean;
  setShowSim: (b: boolean) => void;
  copilotOpen: boolean;
  setCopilotOpen: (b: boolean) => void;
  askCopilot: (q: string) => void;
  pendingQuestion: string | null;
  clearPendingQuestion: () => void;
};

const AppCtx = createContext<Ctx | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [asOf, setAsOfState] = useState(DEFAULT_AS_OF);
  const [version, setVersion] = useState(0);
  const [showSim, setShowSimState] = useState(true);
  const [copilotOpen, setCopilotOpen] = useState(true);
  const [pendingQuestion, setPendingQuestion] = useState<string | null>(null);

  useEffect(() => {
    try {
      const url = new URL(window.location.href).searchParams.get("asOf");
      const saved = url || localStorage.getItem("cf.asOf");
      if (saved && /^\d{4}-\d{2}-\d{2}$/.test(saved)) setAsOfState(saved);
      const sim = localStorage.getItem("cf.showSim");
      if (sim === "0") setShowSimState(false);
      if (window.innerWidth < 1100) setCopilotOpen(false);
    } catch {}
  }, []);

  const setAsOf = useCallback((d: string) => {
    setAsOfState(d);
    try {
      localStorage.setItem("cf.asOf", d);
    } catch {}
  }, []);
  const setShowSim = useCallback((b: boolean) => {
    setShowSimState(b);
    try {
      localStorage.setItem("cf.showSim", b ? "1" : "0");
    } catch {}
  }, []);
  const bump = useCallback(() => setVersion((v) => v + 1), []);
  const askCopilot = useCallback((q: string) => {
    setCopilotOpen(true);
    setPendingQuestion(q);
  }, []);

  return (
    <AppCtx.Provider value={{ asOf, setAsOf, version, bump, showSim, setShowSim, copilotOpen, setCopilotOpen, askCopilot, pendingQuestion, clearPendingQuestion: () => setPendingQuestion(null) }}>
      {children}
    </AppCtx.Provider>
  );
}

export function useApp() {
  const c = useContext(AppCtx);
  if (!c) throw new Error("useApp outside AppProvider");
  return c;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
export function useApi<T = any>(path: string | null, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const load = useCallback(async () => {
    if (!path) return;
    setLoading(true);
    try {
      const r = await fetch(path, { cache: "no-store" });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? `HTTP ${r.status}`);
      setData(j);
      setError(null);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, ...deps]);
  useEffect(() => {
    load();
  }, [load]);
  return { data, error, loading, reload: load };
}

export async function send(path: string, method: "POST" | "PATCH" | "DELETE", body?: unknown) {
  const r = await fetch(path, { method, headers: { "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error ?? `HTTP ${r.status}`);
  return j;
}
