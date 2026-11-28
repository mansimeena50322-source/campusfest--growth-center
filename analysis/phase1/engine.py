"""
CampusFest sponsorship metrics engine (Challenge B) — reference implementation.

Every metric is computed from a point-in-time snapshot:
  cutoff(as_of_date) = end of that calendar day in Asia/Kolkata (all source timestamps are IST).
  A row is visible iff its event/effective/created timestamp < as_of_date + 1 day.

Cleaning rules (applied before any snapshot):
  R1  Drop fully blank spreadsheet rows.
  R2  Deduplicate import retries: rows with identical stable ID AND identical payload are collapsed to one.
      (Audit asserts there are no same-ID/different-payload conflicts; if any appeared they would be flagged, not silently dropped.)
  R3  Versioned histories (brand qualification, opportunity history, targets) are full-state versions:
      keep the single latest version per entity with effective_at <= cutoff (tie-break: highest history_id). Never sum history rows.
  R4  Static records (brands, contacts, opportunities) are visible only once created_at <= cutoff.
  R5  Interactions are visible only once occurred_at <= cutoff. Planned campaign dates are plans, never actuals.

This file is the spec the Growth Center app's SQL views/tool functions are ported from.
"""
import sys, json
import pandas as pd

WARM = {"SC02", "SC04", "SC05"}   # Warm Partner Introductions, Partner Interest Form, Creator Network Referrals
COLD = {"SC01", "SC03", "SC06"}   # Brand Discovery Email, Brand Leader LinkedIn, Past Conversation Revival
ROOT_TYPES = {"outreach_sent", "introduction_received", "web_inbound"}
EVENT_START = pd.Timestamp("2025-04-12 10:00:00")

SHEETS = {
    "event": "Event", "targets": "Targets", "brands": "Brands", "contacts": "Sponsor contacts",
    "campaigns": "Sponsor campaigns", "interactions": "Sponsor interactions",
    "qualification": "Brand qualification", "opportunities": "Partner opportunities",
    "opp_history": "Opportunity history", "activations": "Sponsor activations",
}
PKEY = {"brands": "brand_id", "contacts": "contact_id", "campaigns": "sponsor_campaign_id",
        "interactions": "interaction_id", "qualification": "history_id", "opportunities": "opportunity_id",
        "opp_history": "history_id", "activations": "activation_id"}


def load(path):
    raw = pd.read_excel(path, sheet_name=None)
    T, audit = {}, []
    for key, sheet in SHEETS.items():
        df = raw[sheet].dropna(how="all").copy()
        n_raw = len(df)
        n_after = n_raw
        conflicts = 0
        if key in PKEY:
            pk = PKEY[key]
            df = df.drop_duplicates()                       # R2: identical payload
            n_after = len(df)
            conflicts = int(df[pk].duplicated().sum())      # same id, different payload
        T[key] = df.reset_index(drop=True)
        audit.append({"table": sheet, "raw_rows": n_raw, "exact_duplicates_removed": n_raw - n_after,
                      "clean_rows": n_after, "same_id_conflicts": conflicts})
    return T, audit


def cutoff_of(as_of):
    return pd.Timestamp(as_of).normalize() + pd.Timedelta(days=1)   # exclusive upper bound = next midnight IST


def latest_version(df, entity, cutoff):
    v = df[df.effective_at < cutoff].sort_values(["effective_at", "history_id"])
    return v.groupby(entity, as_index=False).tail(1).set_index(entity)


def snapshot(T, as_of):
    c = cutoff_of(as_of)
    S = {}
    S["cutoff"] = c
    S["brands"] = T["brands"][T["brands"].created_at < c]
    S["contacts"] = T["contacts"][T["contacts"].created_at < c]
    S["interactions"] = T["interactions"][T["interactions"].occurred_at < c]
    S["opps"] = T["opportunities"][T["opportunities"].created_at < c].set_index("opportunity_id")
    S["qual"] = latest_version(T["qualification"], "brand_id", c)
    oh = latest_version(T["opp_history"], "opportunity_id", c)
    S["opp_state"] = S["opps"].join(oh[["stage", "proposed_value_inr", "confirmed_value_inr", "owner_name", "effective_at", "history_id"]], how="left")
    S["opp_hist_visible"] = T["opp_history"][T["opp_history"].effective_at < c]
    tv = T["targets"][T["targets"].effective_at < c].sort_values("effective_at")
    S["target"] = tv.iloc[-1].to_dict() if len(tv) else None
    S["activations"] = T["activations"][T["activations"].linked_at < c]
    return S


def ever_reached(S, stages):
    h = S["opp_hist_visible"]
    return set(h[h.stage.isin(stages)].opportunity_id)


def funnel(S):
    I = S["interactions"]
    roots = I[I.event_type.isin(ROOT_TYPES)]
    replied = I[I.event_type == "replied"]
    pos = replied[replied.outcome == "positive"]
    met = I[(I.event_type == "meeting_held")]
    st = S["opp_state"]
    reached_prop = ever_reached(S, ["proposal_sent", "negotiating", "partner_confirmed"])
    reached_neg = ever_reached(S, ["negotiating", "partner_confirmed"])
    conf = st[st.stage == "partner_confirmed"]
    conf_cash = conf[conf.support_type == "cash"]
    return {
        "brands_in_research": len(S["brands"]),
        "brands_touched": roots.brand_id.nunique(),
        "outreach_attempts": len(roots),
        "brands_replied": replied.brand_id.nunique(),
        "brands_positive_reply": pos.brand_id.nunique(),
        "brands_meeting_held": met.brand_id.nunique(),
        "brands_qualified": int((S["qual"].qualification_status == "qualified").sum()),
        "opportunities_created": len(st),
        "brands_with_opportunity": st.brand_id.nunique(),
        "opps_reached_proposal": len(reached_prop),
        "opps_reached_negotiation": len(reached_neg),
        "opps_confirmed": len(conf),
        "opps_confirmed_cash": len(conf_cash),
        "opps_confirmed_inkind": len(conf) - len(conf_cash),
        "confirmed_value_inr": int(conf.confirmed_value_inr.sum()),
        "confirmed_cash_value_inr": int(conf_cash.confirmed_value_inr.sum()),
        "confirmed_inkind_value_inr": int(conf.confirmed_value_inr.sum() - conf_cash.confirmed_value_inr.sum()),
        "opps_lost": int((st.stage == "lost").sum()),
        "opps_withdrawn": int((st.stage == "withdrawn").sum()),
        "open_pipeline_opps": int(st.stage.isin(["prospecting", "contacted", "proposal_sent", "negotiating"]).sum()),
        "open_pipeline_value_inr": int(st[st.stage.isin(["prospecting", "contacted", "proposal_sent", "negotiating"])].proposed_value_inr.sum()),
        "stage_counts": st.stage.value_counts().to_dict(),
        "qualification_counts": S["qual"].qualification_status.value_counts().to_dict(),
    }


def targets_vs_actuals(S):
    f = funnel(S)
    t = S["target"]
    if t is None:
        return None
    return {
        "target_version": t["target_version"], "effective_at": str(t["effective_at"]),
        "qualified_goal": int(t["qualified_brands_goal"]), "qualified_actual": f["brands_qualified"],
        "qualified_pct": round(100 * f["brands_qualified"] / t["qualified_brands_goal"], 1),
        "confirmed_goal": int(t["confirmed_partnerships_goal"]), "confirmed_actual": f["opps_confirmed"],
        "confirmed_pct": round(100 * f["opps_confirmed"] / t["confirmed_partnerships_goal"], 1),
    }


def channel_table(S, campaigns):
    I = S["interactions"]
    roots = I[I.event_type.isin(ROOT_TYPES)]
    st = S["opp_state"]
    q = S["qual"]
    rows = []
    for _, cp in campaigns.iterrows():
        cid = cp.sponsor_campaign_id
        r = roots[roots.sponsor_campaign_id == cid]
        ci = I[I.sponsor_campaign_id == cid]
        rep = ci[ci.event_type == "replied"]
        pos = rep[rep.outcome == "positive"]
        mtg = ci[ci.event_type == "meeting_held"]
        o = st[st.sponsor_campaign_id == cid]
        conf = o[o.stage == "partner_confirmed"]
        rows.append({
            "campaign": cp.campaign_name, "id": cid, "group": "warm" if cid in WARM else "cold",
            "attempts": len(r), "brands_touched": r.brand_id.nunique(),
            "replies": len(rep), "positive_replies": len(pos), "brands_positive": pos.brand_id.nunique(),
            "meetings_held": len(mtg), "brands_met": mtg.brand_id.nunique(),
            "qualified_brands(latest src)": int(((q.sponsor_campaign_id == cid) & (q.qualification_status == "qualified")).sum()),
            "opps_originated": len(o), "opps_confirmed": len(conf),
            "opps_lost_or_withdrawn": int(o.stage.isin(["lost", "withdrawn"]).sum()),
            "opps_open": int(o.stage.isin(["prospecting", "contacted", "proposal_sent", "negotiating"]).sum()),
            "confirmed_value_inr": int(conf.confirmed_value_inr.sum()),
            "confirmed_cash_inr": int(conf[conf.support_type == "cash"].confirmed_value_inr.sum()),
        })
    df = pd.DataFrame(rows)
    tot_att = df.attempts.sum()
    df["attempt_share_%"] = (100 * df.attempts / tot_att).round(1)
    df["pos_reply_rate_%"] = (100 * df.positive_replies / df.attempts).round(1)
    df["confirmed_per_100_attempts"] = (100 * df.opps_confirmed / df.attempts).round(2)
    df["brand_to_confirmed_%"] = (100 * df.opps_confirmed / df.brands_touched).round(1)
    closed = df.opps_confirmed + df.opps_lost_or_withdrawn
    df["win_rate_closed_%"] = (100 * df.opps_confirmed / closed.where(closed > 0)).round(1)
    df["inr_confirmed_per_attempt"] = (df.confirmed_value_inr / df.attempts).round(0)
    return df


def group_table(ch, S=None):
    g = ch.groupby("group")[["attempts", "brands_touched", "replies", "positive_replies", "meetings_held", "brands_met",
                             "qualified_brands(latest src)", "opps_originated", "opps_confirmed", "opps_lost_or_withdrawn",
                             "opps_open", "confirmed_value_inr", "confirmed_cash_inr"]].sum()
    if S is not None:   # brand counts must be unique per group, not summed across campaigns (5 brands touched by both)
        I = S["interactions"]
        for grp, ids in (("warm", WARM), ("cold", COLD)):
            gi = I[I.sponsor_campaign_id.isin(ids)]
            g.loc[grp, "brands_touched"] = gi[gi.event_type.isin(ROOT_TYPES)].brand_id.nunique()
            g.loc[grp, "brands_met"] = gi[gi.event_type == "meeting_held"].brand_id.nunique()
    g["attempt_share_%"] = (100 * g.attempts / g.attempts.sum()).round(1)
    g["pos_reply_rate_%"] = (100 * g.positive_replies / g.attempts).round(1)
    g["confirmed_per_100_attempts"] = (100 * g.opps_confirmed / g.attempts).round(2)
    g["brand_to_confirmed_%"] = (100 * g.opps_confirmed / g.brands_touched).round(1)
    closed = g.opps_confirmed + g.opps_lost_or_withdrawn
    g["win_rate_closed_%"] = (100 * g.opps_confirmed / closed).round(1)
    g["inr_confirmed_per_attempt"] = (g.confirmed_value_inr / g.attempts).round(0)
    g["confirmed_value_share_%"] = (100 * g.confirmed_value_inr / g.confirmed_value_inr.sum()).round(1)
    return g


def negotiating_aging(S):
    st = S["opp_state"]
    neg = st[st.stage == "negotiating"].copy()
    neg["negotiating_since"] = neg["effective_at"]
    neg["days_in_negotiating"] = ((S["cutoff"] - neg["negotiating_since"]).dt.total_seconds() / 86400).round(1)
    return neg.reset_index()[["opportunity_id", "brand_name", "originating_campaign_name", "support_type", "owner_name",
                              "proposed_value_inr", "negotiating_since", "days_in_negotiating"]].sort_values("negotiating_since")


def cycle_times(T):
    h = T["opp_history"].sort_values(["opportunity_id", "effective_at"])
    o = T["opportunities"].set_index("opportunity_id")
    first = h.pivot_table(index="opportunity_id", columns="stage", values="effective_at", aggfunc="min")
    first = first.join(o[["created_at", "support_type", "sponsor_campaign_id"]])
    def d(a, b):
        return ((first[b] - first[a]).dt.total_seconds() / 86400)
    out = pd.DataFrame({
        "created_to_confirmed": ((first["partner_confirmed"] - first["created_at"]).dt.total_seconds() / 86400),
        "prospecting_to_contacted": d("prospecting", "contacted"),
        "contacted_to_proposal": d("contacted", "proposal_sent"),
        "proposal_to_negotiating": d("proposal_sent", "negotiating"),
        "negotiating_to_confirmed": d("negotiating", "partner_confirmed"),
        "negotiating_to_lost": d("negotiating", "lost"),
    })
    out["group"] = first.sponsor_campaign_id.map(lambda x: "warm" if x in WARM else "cold")
    return out, first


if __name__ == "__main__":
    path = sys.argv[1]
    T, audit = load(path)
    print(pd.DataFrame(audit).to_string(index=False))
