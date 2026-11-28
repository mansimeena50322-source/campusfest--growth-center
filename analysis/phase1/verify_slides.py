"""Asserts every [A] and [S] figure printed on the 3 slides against a fresh recomputation."""
import sys
import os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pandas as pd
from engine import *
from overlays import build_payments, build_budget, cash_as_of

T, audit = load(sys.argv[1])
S = snapshot(T, "2025-04-11"); S15 = snapshot(T, "2025-03-15")
f = funnel(S); st = S["opp_state"]; I = S["interactions"]
ok = []
def chk(label, got, want):
    assert got == want, f"FAIL {label}: got {got}, want {want}"
    ok.append(label)

# audit
a = {r["table"]: r for r in audit}
chk("dup interactions", a["Sponsor interactions"]["exact_duplicates_removed"], 3)
chk("dup qual", a["Brand qualification"]["exact_duplicates_removed"], 1)
chk("dup opp hist", a["Opportunity history"]["exact_duplicates_removed"], 2)

# slide 1 funnel
for grp, ids, want in [("cold", COLD, (141, 24, 21, 0)), ("warm", WARM, (44, 36, 25, 24))]:
    gi = I[I.sponsor_campaign_id.isin(ids)]
    o = st[st.sponsor_campaign_id.isin(ids)]
    h = S["opp_hist_visible"]; h = h[h.opportunity_id.isin(o.index)]
    got = (gi[gi.event_type.isin(ROOT_TYPES)].brand_id.nunique(), gi[gi.event_type == "meeting_held"].brand_id.nunique(),
           h[h.stage.isin(["proposal_sent", "negotiating", "partner_confirmed"])].opportunity_id.nunique(),
           int((o.stage == "partner_confirmed").sum()))
    chk(f"{grp} funnel", got, want)
chk("warm cash deals/value", (f["opps_confirmed_cash"], f["confirmed_cash_value_inr"]), (20, 2_000_000))
chk("total confirmed value", f["confirmed_value_inr"], 2_240_000)
chk("in-kind", (f["opps_confirmed_inkind"], f["confirmed_inkind_value_inr"]), (4, 240_000))
chk("O006 withdrawn", st.loc["O006", "stage"], "withdrawn")
tv = targets_vs_actuals(S); chk("targets 11 Apr", (tv["confirmed_actual"], tv["confirmed_goal"], tv["qualified_actual"], tv["qualified_goal"]), (24, 28, 60, 55))
conf = st[st.stage == "partner_confirmed"].merge(T["brands"][["brand_id", "industry"]], on="brand_id")
g = conf.groupby("industry").confirmed_value_inr.agg(["count", "sum"])
chk("FMCG F&B+PC", (int(g.loc[["Food and beverage", "Personal care"], "count"].sum()), int(g.loc[["Food and beverage", "Personal care"], "sum"].sum())), (7, 750_000))
chk("Mobility", tuple(g.loc["Mobility"]), (5, 490_000))
chk("Consumer", tuple(g.loc["Consumer products"]), (5, 450_000))
chk("Media", tuple(g.loc["Media"]), (4, 285_000))
chk("Edu avg", round(g.loc["Education", "sum"] / g.loc["Education", "count"]), 88_333)
chk("Mumbai categories 16 of 24", int(g.loc[["Food and beverage", "Consumer products", "Personal care", "Media"], "count"].sum()), 16)
P = build_payments(T); c = cash_as_of(P, "2025-04-11")
chk("sim collected 11 Apr", (c["collected"], c["invoiced"]), (1_725_000, 2_000_000))
r = I[I.event_type.isin(ROOT_TYPES) & I.sponsor_campaign_id.isin(WARM)]
chk("warm brands 4.4/wk over 10 wks", round(r.brand_id.nunique() / 10, 1), 4.4)
ct, first = cycle_times(T)
I_all = T["interactions"]; ft = I_all[I_all.event_type.isin(ROOT_TYPES)].groupby("brand_id").occurred_at.min()
cc = first[first.partner_confirmed.notna()].join(T["opportunities"].set_index("opportunity_id")[["brand_id"]]).join(ft.rename("ft"), on="brand_id")
chk("first touch -> signed median 16d", int(((cc.partner_confirmed - cc.ft).dt.total_seconds() / 86400).median()), 16)
chk("neg->confirmed 2d, neg->lost 6d", (ct.negotiating_to_confirmed.dropna().unique().tolist(), ct.negotiating_to_lost.dropna().unique().tolist()), ([2.0], [6.0]))

# slide 2
ch = channel_table(S, T["campaigns"]).set_index("id")
chk("SC02 9 intros 8 deals 7.85L", (ch.loc["SC02", "attempts"], ch.loc["SC02", "opps_confirmed"], ch.loc["SC02", "confirmed_value_inr"]), (9, 8, 785_000))
chk("SC05 21 refs 9 deals 7.85L", (ch.loc["SC05", "attempts"], ch.loc["SC05", "opps_confirmed"], ch.loc["SC05", "confirmed_value_inr"]), (21, 9, 785_000))
chk("SC05 90% positive", round(100 * ch.loc["SC05", "positive_replies"] / ch.loc["SC05", "attempts"]), 90)
chk("SC04 7 of 7 won", (ch.loc["SC04", "opps_originated"], ch.loc["SC04", "opps_confirmed"]), (7, 7))
act = set(T["activations"].opportunity_id); cf = st[st.stage == "partner_confirmed"]
chk("activation avg 1.47L vs 0.86L", (round(cf[cf.index.isin(act)].confirmed_value_inr.mean() / 1e5, 2), round(cf[~cf.index.isin(act)].confirmed_value_inr.mean() / 1e5, 2)), (1.47, 0.86))
cold_att = int(ch.loc[list(COLD), "attempts"].sum()); all_att = int(ch.attempts.sum())
chk("cold 321 touches 87%", (cold_att, round(100 * cold_att / all_att)), (321, 87))
chk("7 opt-outs", int((I.event_type == "opt_out").sum()), 7)
neg = negotiating_aging(S); chk("8 stalled 7.2L", (len(neg), int(neg.proposed_value_inr.sum())), (8, 720_000))
chk("stall range", (neg.days_in_negotiating.min(), neg.days_in_negotiating.max()), (12.5, 64.5))
chk("max deal 2L", int(T["opp_history"].confirmed_value_inr.max()), 200_000)
B = build_budget(T); chk("cold tools 66k", int(B[B.group == "cold"].planned_inr.sum()), 66_000)

# slide 3
email = ch.loc["SC01"]; chk("email opt-out 3.1%", round(100 * 7 / email.attempts, 1), 3.1)
t15 = targets_vs_actuals(S15); chk("15 Mar 17/28", (t15["confirmed_actual"], t15["confirmed_goal"], round(t15["confirmed_pct"])), (17, 28, 61))
n15 = negotiating_aging(S15); n15 = n15[n15.days_in_negotiating > 6]
chk("15 Mar stalled >6d", sorted(n15.opportunity_id), ["O038", "O048", "O053"])

# extra: Brand Marketing Lead coverage of stalled brands
bml = T["contacts"][T["contacts"].job_title == "Brand Marketing Lead"].brand_id
print("stalled brands with a Brand Marketing Lead on file:", int(neg.merge(st[["brand_id"]], left_on="opportunity_id", right_index=True).brand_id.isin(bml).sum()), "of", len(neg))
print("primary contact titles:", T["opportunities"].merge(T["contacts"][["contact_id", "job_title"]], left_on="primary_contact_id", right_on="contact_id").job_title.value_counts().to_dict())
r_in = I[(I.event_type == "web_inbound")]; print("inbound form fills by week:", r_in.groupby(r_in.occurred_at.dt.to_period("W-SUN")).size().to_dict())
print(f"\nALL {len(ok)} CHECKS PASSED")
