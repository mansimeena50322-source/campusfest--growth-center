"""
SIMULATED OVERLAY TABLES — clearly labelled assumptions layered on top of the untouched source data.

(a) sim_payment_milestones: how confirmed CASH partnerships would turn into bank receipts.
    Terms   : M1 = 50% invoiced at signing, due signing+7d.
              M2 = 50% due at T-14 (2025-03-29 18:00 IST) or signing+7d if signed later.
    Payer profile (one per opportunity, seeded hash => reproducible):
              prompt 60% (pays 0-5d after due) | standard 25% (6-15d) | slow 10% (16-35d) | default 5% (M1 paid, M2 never)
    In-kind deals generate no cash milestones. Withdrawn deals: unpaid milestones cancelled at withdrawal,
    paid milestones refunded at withdrawal (conservative).
    Point-in-time: a milestone exists only once its invoice date <= cutoff; it counts as collected only if
    paid_at <= cutoff and not refunded by cutoff.

(b) sim_budget_spend: a lean 12-week outreach budget (plan vs actual) per sponsor campaign, weekly rows,
    recognised at week_end. Line items are illustrative, not sourced prices.
"""
import sys, hashlib
import os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np, pandas as pd
from engine import load, WARM

T2_EVENT = pd.Timestamp("2025-04-12 10:00:00")
M2_DUE = pd.Timestamp("2025-03-29 18:00:00")   # T-14 days
PROFILES = [("prompt", 0.60, (0, 5)), ("standard", 0.25, (6, 15)), ("slow", 0.10, (16, 35)), ("default", 0.05, None)]


def u(*keys):
    h = hashlib.sha256("|".join(map(str, keys)).encode()).hexdigest()
    return int(h[:12], 16) / float(16 ** 12)


def payer_profile(oid):
    x, acc = u("profile", oid), 0.0
    for name, p, rng in PROFILES:
        acc += p
        if x < acc:
            return name, rng
    return PROFILES[-1][0], PROFILES[-1][2]


def build_payments(T):
    h = T["opp_history"].sort_values(["opportunity_id", "effective_at"])
    o = T["opportunities"].set_index("opportunity_id")
    rows = []
    for oid, g in h.groupby("opportunity_id"):
        conf = g[g.stage == "partner_confirmed"]
        if conf.empty or o.loc[oid, "support_type"] != "cash":
            continue
        signed_at = conf.effective_at.iloc[0]
        value = int(conf.confirmed_value_inr.iloc[0])
        after = g[(g.effective_at > signed_at) & (g.stage.isin(["withdrawn", "lost"]))]
        withdrawn_at = after.effective_at.iloc[0] if len(after) else pd.NaT
        prof, lag_rng = payer_profile(oid)
        for m, pct in (("M1_on_signing", 0.5), ("M2_pre_event_T-14", 0.5)):
            due = signed_at + pd.Timedelta(days=7) if m.startswith("M1") else max(M2_DUE, signed_at + pd.Timedelta(days=7))
            if prof == "default":
                paid = due + pd.Timedelta(days=int(1 + 5 * u("lag", oid, m))) if m.startswith("M1") else pd.NaT
            else:
                lo, hi = lag_rng
                paid = due + pd.Timedelta(days=int(lo + (hi - lo + 1) * u("lag", oid, m)))
            cancelled = refunded = pd.NaT
            if pd.notna(withdrawn_at):
                if pd.notna(paid) and paid <= withdrawn_at:
                    refunded = withdrawn_at
                else:
                    paid, cancelled = pd.NaT, withdrawn_at
            rows.append({
                "milestone_id": f"PM-{oid}-{m[:2]}", "opportunity_id": oid, "brand_id": o.loc[oid, "brand_id"],
                "brand_name": o.loc[oid, "brand_name"], "milestone": m, "pct": pct, "amount_inr": int(value * pct),
                "invoiced_at": signed_at, "due_at": due, "paid_at": paid, "cancelled_at": cancelled, "refunded_at": refunded,
                "payer_profile": prof, "data_source": "SIMULATED",
            })
    return pd.DataFrame(rows)


def cash_as_of(P, as_of):
    c = pd.Timestamp(as_of).normalize() + pd.Timedelta(days=1)
    v = P[P.invoiced_at < c].copy()
    collected = v[(v.paid_at < c) & ~(v.refunded_at < c)]
    cancelled = v[v.cancelled_at < c]
    refunded = v[v.refunded_at < c]
    open_ = v[~v.index.isin(collected.index) & ~v.index.isin(cancelled.index) & ~v.index.isin(refunded.index)]
    overdue = open_[open_.due_at < c]
    return {"invoiced": int(v.amount_inr.sum() - cancelled.amount_inr.sum() - refunded.amount_inr.sum()),
            "collected": int(collected.amount_inr.sum()), "outstanding": int(open_.amount_inr.sum()),
            "overdue": int(overdue.amount_inr.sum()), "overdue_milestones": len(overdue),
            "refunded": int(refunded.amount_inr.sum()), "cancelled": int(cancelled.amount_inr.sum())}


BUDGET_LINES = [  # (campaign, line_item, planned_per_week, one_off_week_index, one_off_amount, actual_multiplier)
    ("SC01", "Email sequencing tool + contact data enrichment", 1000, 0, 12000, 1.00),
    ("SC03", "LinkedIn premium seats (2)", 3000, None, 0, 1.00),
    ("SC06", "Re-engagement email tool share", 500, None, 0, 1.00),
    ("SC02", "Alumni & partner intro mixer + thank-you gifts", 0, 2, 20000, 0.90),
    ("SC05", "Creator referral honoraria", 2000, None, 0, 1.00),
    ("SC04", "Partner page hosting + promoted posts", 1500, 0, 3000, 0.95),
]


def build_budget(T):
    weeks = pd.date_range("2025-01-20", periods=12, freq="7D")
    names = T["campaigns"].set_index("sponsor_campaign_id").campaign_name
    rows = []
    for cid, item, wk, one_i, one_amt, mult in BUDGET_LINES:
        for i, ws in enumerate(weeks):
            plan = wk + (one_amt if one_i == i else 0)
            if plan == 0:
                continue
            rows.append({"budget_line_id": f"BL-{cid}-W{i+1:02d}", "sponsor_campaign_id": cid, "campaign_name": names[cid],
                         "group": "warm" if cid in WARM else "cold", "line_item": item, "week_start": ws.date(),
                         "recognised_at": (ws + pd.Timedelta(days=6, hours=18)), "planned_inr": int(plan),
                         "actual_spend_inr": int(round(plan * mult, -2)), "data_source": "SIMULATED"})
    return pd.DataFrame(rows)


if __name__ == "__main__":
    T, _ = load(sys.argv[1])
    out = sys.argv[2]
    P = build_payments(T)
    P.to_csv(f"{out}/sim_payment_milestones.csv", index=False)
    B = build_budget(T)
    B.to_csv(f"{out}/sim_budget_spend.csv", index=False)
    pd.set_option("display.width", 250); pd.set_option("display.max_rows", 100)
    print(P[["opportunity_id", "brand_name", "milestone", "amount_inr", "invoiced_at", "due_at", "paid_at", "cancelled_at", "refunded_at", "payer_profile"]].to_string(index=False))
    print("\nprofiles:", P.drop_duplicates("opportunity_id").payer_profile.value_counts().to_dict())
    for d in ["2025-03-15", "2025-03-19", "2025-03-20", "2025-03-29", "2025-04-11", "2025-04-20"]:
        print(d, cash_as_of(P, d))
    print("\nbudget by campaign:\n", B.groupby(["group", "campaign_name"])[["planned_inr", "actual_spend_inr"]].sum().to_string())
    print("totals:", B.planned_inr.sum(), B.actual_spend_inr.sum())
