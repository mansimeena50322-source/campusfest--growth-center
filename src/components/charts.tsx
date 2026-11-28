"use client";
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis, LabelList } from "recharts";
import { fmtDay, lakh } from "./ui";

/* eslint-disable @typescript-eslint/no-explicit-any */
// Validated 2-slot categorical palette (blue/orange pass CVD + normal-vision checks); orange < 3:1 → legend, labels and tables always present.
export const WARM = "#257de0";
export const COLD = "#f47230";
const AXIS = { fontSize: 11, fill: "#64748b" };
const GRID = "#eef2f7";

const tooltipStyle = { fontSize: 12, borderRadius: 8, border: "1px solid #e2e8f0", boxShadow: "0 4px 12px rgba(15,23,42,.08)" };

export function FunnelChart({ warm, cold }: { warm: any; cold: any }) {
  const data = [
    { stage: "Prospects", warm: warm.prospects, cold: cold.prospects },
    { stage: "Conversations", warm: warm.conversations, cold: cold.conversations },
    { stage: "Proposals", warm: warm.proposals, cold: cold.proposals },
    { stage: "Negotiation", warm: warm.reached_negotiation, cold: cold.reached_negotiation },
    { stage: "Signed", warm: warm.signed, cold: cold.signed },
  ];
  return (
    <ResponsiveContainer width="100%" height={250}>
      <BarChart data={data} layout="vertical" margin={{ left: 8, right: 36, top: 4, bottom: 4 }} barGap={2} barCategoryGap="22%">
        <CartesianGrid horizontal={false} stroke={GRID} />
        <XAxis type="number" tick={AXIS} axisLine={false} tickLine={false} />
        <YAxis type="category" dataKey="stage" tick={AXIS} width={92} axisLine={false} tickLine={false} />
        <Tooltip contentStyle={tooltipStyle} cursor={{ fill: "#f1f5f9" }} />
        <Legend wrapperStyle={{ fontSize: 12 }} />
        <Bar dataKey="warm" name="Warm channels (SC02, SC04, SC05)" fill={WARM} radius={[0, 4, 4, 0]} maxBarSize={14} minPointSize={2}>
          <LabelList dataKey="warm" position="right" style={{ fontSize: 11, fill: "#334155" }} />
        </Bar>
        <Bar dataKey="cold" name="Cold channels (SC01, SC03, SC06)" fill={COLD} radius={[0, 4, 4, 0]} maxBarSize={14} minPointSize={2}>
          <LabelList dataKey="cold" position="right" style={{ fontSize: 11, fill: "#334155" }} />
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

export function ShareChart({ groups }: { groups: any[] }) {
  const w = groups.find((g) => g.group === "warm");
  const c = groups.find((g) => g.group === "cold");
  const data = [
    { metric: "Share of outreach attempts", warm: w?.attempt_share_pct ?? 0, cold: c?.attempt_share_pct ?? 0 },
    { metric: "Share of confirmed value", warm: w?.confirmed_value_share_pct ?? 0, cold: c?.confirmed_value_share_pct ?? 0 },
  ];
  return (
    <ResponsiveContainer width="100%" height={180}>
      <BarChart data={data} layout="vertical" margin={{ left: 8, right: 40, top: 4, bottom: 4 }} barGap={2}>
        <CartesianGrid horizontal={false} stroke={GRID} />
        <XAxis type="number" domain={[0, 100]} tick={AXIS} unit="%" axisLine={false} tickLine={false} />
        <YAxis type="category" dataKey="metric" tick={AXIS} width={150} axisLine={false} tickLine={false} />
        <Tooltip contentStyle={tooltipStyle} formatter={(v: any) => `${v}%`} cursor={{ fill: "#f1f5f9" }} />
        <Legend wrapperStyle={{ fontSize: 12 }} />
        <Bar dataKey="warm" name="Warm" fill={WARM} radius={[0, 4, 4, 0]} maxBarSize={16}>
          <LabelList dataKey="warm" position="right" formatter={(v: any) => `${v}%`} style={{ fontSize: 11, fill: "#334155" }} />
        </Bar>
        <Bar dataKey="cold" name="Cold" fill={COLD} radius={[0, 4, 4, 0]} maxBarSize={16}>
          <LabelList dataKey="cold" position="right" formatter={(v: any) => `${v}%`} style={{ fontSize: 11, fill: "#334155" }} />
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

export function TouchesChart({ weeks }: { weeks: any[] }) {
  const data = weeks.map((w) => ({ ...w, label: fmtDay(w.week_start) }));
  return (
    <ResponsiveContainer width="100%" height={210}>
      <LineChart data={data} margin={{ left: -10, right: 12, top: 6, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke={GRID} />
        <XAxis dataKey="label" tick={AXIS} axisLine={false} tickLine={false} interval="preserveStartEnd" />
        <YAxis tick={AXIS} axisLine={false} tickLine={false} allowDecimals={false} />
        <Tooltip contentStyle={tooltipStyle} labelFormatter={(l) => `Week of ${l}`} />
        <Legend wrapperStyle={{ fontSize: 12 }} />
        <Line type="monotone" dataKey="warm_touches" name="Warm touches" stroke={WARM} strokeWidth={2} dot={{ r: 3 }} activeDot={{ r: 5 }} />
        <Line type="monotone" dataKey="cold_touches" name="Cold touches" stroke={COLD} strokeWidth={2} dot={{ r: 3 }} activeDot={{ r: 5 }} />
      </LineChart>
    </ResponsiveContainer>
  );
}

export function CollectedChart({ weeks }: { weeks: any[] }) {
  const data = weeks.map((w) => ({ label: fmtDay(w.week_start), cum: w.cumulative_collected_inr_sim }));
  return (
    <ResponsiveContainer width="100%" height={170}>
      <LineChart data={data} margin={{ left: 6, right: 12, top: 6, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke={GRID} />
        <XAxis dataKey="label" tick={AXIS} axisLine={false} tickLine={false} interval="preserveStartEnd" />
        <YAxis tick={AXIS} axisLine={false} tickLine={false} tickFormatter={(v) => lakh(v, 1)} width={52} />
        <Tooltip contentStyle={tooltipStyle} formatter={(v: any) => [lakh(v), "Cumulative collected (simulated)"]} labelFormatter={(l) => `Week of ${l}`} />
        <Line type="stepAfter" dataKey="cum" name="Cumulative collected [S]" stroke={WARM} strokeWidth={2} strokeDasharray="5 3" dot={false} activeDot={{ r: 5 }} />
      </LineChart>
    </ResponsiveContainer>
  );
}

export function ConfirmationsChart({ weeks }: { weeks: any[] }) {
  const data = weeks.map((w) => ({ label: fmtDay(w.week_start), n: w.new_confirmations }));
  return (
    <ResponsiveContainer width="100%" height={140}>
      <BarChart data={data} margin={{ left: -18, right: 8, top: 14, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke={GRID} />
        <XAxis dataKey="label" tick={AXIS} axisLine={false} tickLine={false} interval="preserveStartEnd" />
        <YAxis tick={AXIS} axisLine={false} tickLine={false} allowDecimals={false} />
        <Tooltip contentStyle={tooltipStyle} formatter={(v: any) => [v, "New confirmations"]} labelFormatter={(l) => `Week of ${l}`} cursor={{ fill: "#f1f5f9" }} />
        <Bar dataKey="n" fill="#0f6b63" radius={[4, 4, 0, 0]} maxBarSize={18} />
      </BarChart>
    </ResponsiveContainer>
  );
}
