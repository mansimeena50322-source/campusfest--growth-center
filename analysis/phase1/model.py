"""Next-edition funnel model + strategy contribution bridge + Cash-ICE-S ranking. All inputs printed with their tag."""
import sys
import os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pandas as pd
from engine import *
from overlays import build_payments, cash_as_of

T, _ = load(sys.argv[1])
S = snapshot(T, "2025-04-11")
P = build_payments(T)
base_cash_2025 = cash_as_of(P, "2025-04-11")
print("[ACTUAL] 2025 cash-type confirmed:", funnel(S)["confirmed_cash_value_inr"], " [SIM] collected pre-fest:", base_cash_2025)
sim_rate_2025 = base_cash_2025["collected"] / base_cash_2025["invoiced"]
print(f"[SIM] 2025 pre-fest collection rate = {sim_rate_2025:.4f}")

stalled = negotiating_aging(S)
stalled_avg = stalled.proposed_value_inr.mean()
rescue_value = stalled_avg * 0.9
print(f"[ACTUAL] stalled n={len(stalled)} total={stalled.proposed_value_inr.sum()} avg={stalled_avg}  -> rescued deal value after 10% fast-pay discount = {rescue_value}")

SCEN = {
    #             prospects conv   prop     win      inkind avg_cash  rescued collect
    "base":    dict(p=64, conv=0.75, prop=2/3,   win=0.875,  inkind=4, avg=100000, resc=2, coll=0.86),
    "stretch": dict(p=80, conv=0.80, prop=0.6875, win=40/44, inkind=4, avg=115000, resc=4, coll=0.92),
}
out = {}
for k, s in SCEN.items():
    conv = s["p"] * s["conv"]; prop = conv * s["prop"]; signed = prop * s["win"]
    cash_deals = signed - s["inkind"]
    signed_cash = cash_deals * s["avg"] + s["resc"] * rescue_value
    collected = signed_cash * s["coll"]
    out[k] = dict(prospects=s["p"], conversations=conv, proposals=prop, signed_warm=signed, rescued=s["resc"],
                  signed_total=signed + s["resc"], cash_deals=cash_deals + s["resc"], signed_cash_inr=signed_cash,
                  collected_prefest_inr=collected, prospect_to_signed=signed / s["p"])
print(pd.DataFrame(out).round(3).to_string())

# ---- contribution bridge (pre-fest collected cash, INR lakh) ----
L = 1e5
b, st = SCEN["base"], SCEN["stretch"]
yield_base = (b["p"] * b["conv"] * b["prop"] * b["win"] - b["inkind"]) / b["p"]        # cash deals per warm prospect (base)
yield_str = (st["p"] * st["conv"] * st["prop"] * st["win"] - st["inkind"]) / st["p"]
per_prospect_base = yield_base * b["avg"] * b["coll"] / L
print(f"\nbase cash deals / warm prospect = {yield_base:.4f}; collected per prospect = Rs {per_prospect_base:.4f}L")
print(f"stretch cash deals / warm prospect = {yield_str:.4f}")
vol = {"core_2025_warm": (44, 44), "S2_referral_engine": (8, 14), "S3_creator_network": (8, 12), "S4_partner_page": (4, 10)}
assert sum(v[0] for v in vol.values()) == b["p"] and sum(v[1] for v in vol.values()) == st["p"]
bridge_b = {k: v[0] * per_prospect_base for k, v in vol.items()}
bridge_b["S1_fastpay_rescue"] = b["resc"] * rescue_value * b["coll"] / L
bridge_s = {k: v[1] * per_prospect_base for k, v in vol.items()}
bridge_s["S5_focus_dividend(conv lift)"] = st["p"] * (yield_str - yield_base) * b["avg"] * b["coll"] / L
cash_deals_s = st["p"] * yield_str
bridge_s["S4_dealsize_lift"] = cash_deals_s * (st["avg"] - b["avg"]) * b["coll"] / L
bridge_s["S1_collection_lift"] = cash_deals_s * st["avg"] * (st["coll"] - b["coll"]) / L
bridge_s["S1_fastpay_rescue"] = st["resc"] * rescue_value * st["coll"] / L
print("\nBASE bridge (Rs L):", {k: round(v, 2) for k, v in bridge_b.items()}, " total", round(sum(bridge_b.values()), 3),
      " check", round(out["base"]["collected_prefest_inr"] / L, 3))
print("STRETCH bridge (Rs L):", {k: round(v, 2) for k, v in bridge_s.items()}, " total", round(sum(bridge_s.values()), 3),
      " check", round(out["stretch"]["collected_prefest_inr"] / L, 3))

per = {
    "S1 Fast-Pay Close Desk": (bridge_b["S1_fastpay_rescue"], bridge_s["S1_fastpay_rescue"] + bridge_s["S1_collection_lift"], 0.5, 1.0, 2),
    "S2 Sponsor & Alumni Referral Engine": (bridge_b["S2_referral_engine"], bridge_s["S2_referral_engine"], 0.7, 0.8, 4),
    "S3 Creator Referral Network": (bridge_b["S3_creator_network"], bridge_s["S3_creator_network"], 0.7, 0.8, 5),
    "S4 Partner Page + Tiers & Activation Bundles": (bridge_b["S4_partner_page"], bridge_s["S4_partner_page"] + bridge_s["S4_dealsize_lift"], 0.5, 0.9, 4),
    "S5 Scale mass cold outbound (REJECT)": (0.0, 0.0, 0.9, 0.5, 10),
}
rows = []
for k, (bv, sv, conf, speed, eff) in per.items():
    rows.append(dict(strategy=k, base_L=round(bv, 2), stretch_L=round(sv, 2), confidence=conf, speed=speed, effort_pw=eff,
                     score=round(bv * conf * speed / eff, 3)))
R = pd.DataFrame(rows).sort_values("score", ascending=False)
print("\nCash-ICE-S = base Rs L x confidence x speed / effort (person-weeks)\n", R.to_string(index=False))
print("focus dividend (stretch, Rs L):", round(bridge_s["S5_focus_dividend(conv lift)"], 2))

# ---- what the dashboard would have shown on 15 Mar 2025 ----
S15 = snapshot(T, "2025-03-15")
print("\nAS OF 2025-03-15:", targets_vs_actuals(S15))
print(negotiating_aging(S15).to_string(index=False))
I = T["interactions"]; r = I[I.event_type.isin(ROOT_TYPES) & (I.occurred_at < pd.Timestamp("2025-03-16"))]
r = r.assign(g=r.sponsor_campaign_id.map(lambda x: "warm" if x in WARM else "cold"))
print("attempt share to 15 Mar:", (r.g.value_counts(normalize=True) * 100).round(1).to_dict(), " confirmed by group:",
      S15["opp_state"][S15["opp_state"].stage == "partner_confirmed"].sponsor_campaign_id.map(lambda x: "warm" if x in WARM else "cold").value_counts().to_dict())
print("cash_as_of 15 Mar [SIM]:", cash_as_of(P, "2025-03-15"))
# industry cash
conf = S["opp_state"][S["opp_state"].stage == "partner_confirmed"].merge(T["brands"][["brand_id", "industry"]], on="brand_id")
print("\nindustry confirmed:\n", conf.groupby("industry").agg(n=("brand_id", "count"), value=("confirmed_value_inr", "sum"),
      cash=("confirmed_value_inr", lambda s: s[conf.loc[s.index, "support_type"] == "cash"].sum())).to_string())
