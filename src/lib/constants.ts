export const WARM = new Set(["SC02", "SC04", "SC05"]);
export const COLD = new Set(["SC01", "SC03", "SC06"]);
export const ROOT_TYPES = new Set(["outreach_sent", "introduction_received", "web_inbound"]);
export const OPEN_STAGES = ["prospecting", "contacted", "proposal_sent", "negotiating"] as const;
export const ALL_STAGES = ["prospecting", "contacted", "proposal_sent", "negotiating", "partner_confirmed", "lost", "withdrawn"] as const;
export type Stage = (typeof ALL_STAGES)[number];

export const EVENT_START = "2025-04-12 10:00:00";
export const DEFAULT_AS_OF = "2025-04-11"; // last day before the festival
export const DATE_MIN = "2025-01-15";
export const DATE_MAX = "2025-12-31";

/** Threshold rules from the strategy deck (slide 3). All are [S] planning assumptions, editable here. */
export const RULES = {
  stallDays: 6, // every lost 2025 deal died at day 6 of Negotiating; every won deal closed in 2 days
  stallCriticalDays: 14,
  coldShareMax: 0.5,
  warmProspectsPerWeekBase: 2,
  positiveReplyMin: 0.7,
  optOutMax: 0.02,
  overdueCashAlertInr: 100000,
  coverageMin: 1.5,
};

export const TEAM = ["Riya Kapoor", "Kabir Shah", "Meera Iyer", "Arjun Verma", "Nisha Rao"];

export function groupOf(campaignId: string | null | undefined): "warm" | "cold" | "other" {
  if (!campaignId) return "other";
  if (WARM.has(campaignId)) return "warm";
  if (COLD.has(campaignId)) return "cold";
  return "other";
}

export function isIsoDate(s: unknown): s is string {
  return typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s + "T00:00:00Z"));
}

export function normaliseAsOf(s: string | null | undefined): string {
  if (!isIsoDate(s)) return DEFAULT_AS_OF;
  if (s < DATE_MIN) return DATE_MIN;
  if (s > DATE_MAX) return DATE_MAX;
  return s;
}
