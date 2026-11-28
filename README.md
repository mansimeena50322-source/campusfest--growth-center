# CampusFest Growth Center: Challenge B, Sponsorship Growth

**Goal:** collect as much sponsorship cash as possible before the festival.
**Live app:** `https://campusfest-growth-center-2fbj.vercel.app` (see [`DEPLOY.md`](DEPLOY.md)).
**City:** Mumbai. **Author:** Mansi Meena 22EX23016

| Headline | Value | Tag |
|---|---|---|
| Ambitious stretch: cash collected before the festival | **₹41.1L** (44 deals) | [S] |
| Realistic base case | **₹22.0L** (30 deals) | [S] |
| 2025 baseline: confirmed cash-type value | ₹20.0L (20 cash deals) + ₹2.4L in-kind (4 deals) | [A] |
| 2025 baseline: cash collected before the festival | ₹17.25L (86%) | [S] |

**Tags used everywhere** (slides, dashboard and copilot):
- **[A] Actual** means computed from the original Challenge B dataset after the cleaning rules in §3.
- **[S] Simulated / Assumption** means it comes from a simulated overlay table (§6) or is a planning assumption (§7–8).
- Any metric that mixes an [A] input with an [S] input is tagged [S].

---

## Contents
1. Deliverables
2. City choice
3. Data rules (deduplication, versioning, as-of cutoff, attribution)
4. Verified audit: cleaned counts and anomalies found
5. Key findings (as of 11 Apr 2025, the last day before the festival)
6. Simulated overlay tables (payments, budget)
7. Funnel model: base and stretch, with full math
8. Prioritization framework (Cash-ICE-S) and contribution bridge
9. Experiment design and thresholds
10. The Growth Center app (architecture, copilot, testing, setup)
11. Tools used
12. Known limitations
13. Reproducing every number
14. Sources

---

## 1. Deliverables

| # | Deliverable | Where |
|---|---|---|
| 1 | 3-slide strategy deck (PDF) | Claude Slides deck → export to PDF; `Mansi Meena` is on slide 1 |
| 2 | Working Growth Center: dashboard, deal & campaign manager, AI copilot | Live link: `[https://<your-app>.vercel.app](https://campusfest-growth-center-2fbj.vercel.app)` · code: this repository · deploy guide: [`DEPLOY.md`](DEPLOY.md) |
| 3 | This README | `README.md` |
| 4 | Reproducible analysis | Phase 1 audit scripts in `analysis/phase1/`; app checks in `scripts/verify-api.mjs` (34 end-to-end assertions) |

---

## 2. City choice: Mumbai

1. **Sponsors are close by.**
   - Hindustan Unilever, Godrej Consumer Products and Marico are all headquartered in Mumbai.
   - Mumbai is widely called India's advertising capital; many agencies, and media networks such as Viacom18, are based there.
   - Brand budgets and the agency planners who spend them are in one city.
2. **It fits the categories that bought in 2025 [A].**
   - Food and beverage, consumer products, personal care and media made **16 of 24** confirmed deals.
   - Those deals were worth **₹14.85L of ₹22.4L** (66%).
   - Mobility and education, which lean more towards Bengaluru, made 8 of 24.
3. **Decision-makers can be reached fast.**
   - Every won deal left Negotiating in exactly **2 days** [A].
   - Closing that fast needs in-person access to brand and agency decision-makers within days.
4. **Festival scale is proven.** IIT Bombay's Mood Indigo reports attendance of 150,000+ (2022), so sponsors already pay to reach Mumbai campus audiences.

The dataset itself contains no city field. Points 1, 3 and 4 come from public sources (§14); only the category mix is [A].

---

## 3. Data rules (applied in this order)

The original workbook `Sponsor_Dataset.xlsx` is **never modified**. It is the truth layer. All logic is in `scripts/engine.py`, which is the reference spec for the Phase 2 SQL views.

| Rule | What it does | Why |
|---|---|---|
| **R1** | Drop fully blank spreadsheet rows. | The xlsx tabs contain empty trailing rows. |
| **R2 Deduplication** | Collapse rows with an **identical stable ID and identical payload** (`interaction_id`, `history_id`). Same ID with a different payload is flagged, never silently dropped (0 found). | Import retries, per the Read-me. Distinct attempts to the same brand or contact are kept. |
| **R3 Versioning** | For brand qualification, opportunity history and targets, keep the **single latest version per entity with `effective_at` ≤ cutoff**. Ties go to the highest `history_id` (0 ties exist). Never sum history rows. | Histories are full-state versions. |
| **R4 Static records** | Brands, contacts and opportunities are visible only once `created_at` ≤ cutoff. | No future entities in past snapshots. |
| **R5 Interactions** | Visible only once `occurred_at` ≤ cutoff. Planned campaign dates are plans, never actuals. | No future leakage. |
| **Cutoff** | `as_of_date` D means **end of day D in Asia/Kolkata**. A row is visible iff its timestamp is before (D + 1 day) 00:00 IST. All source timestamps are IST. | Read-me definition. |

### Population and stage definitions

These are different populations and are never mixed.

| Metric | Definition |
|---|---|
| Outreach attempt | A root touch event: `outreach_sent`, `introduction_received` or `web_inbound` (one per `attempt_id`). Delivery, reply, meeting and opt-out events hang off a root. |
| **Prospects** | Distinct brands with ≥1 root touch by the cutoff. |
| Positive reply | `replied` with outcome `positive`. Not qualification, per the Read-me. |
| **Conversations** | Distinct brands with ≥1 `meeting_held` (outcome `attended`). |
| Qualified brands | Brands whose latest qualification version is `qualified`. This is the target's definition. |
| Opportunities | `created_at` ≤ cutoff. One brand can have several (Beardo has 2). |
| **Proposals** | Opportunities whose visible history has reached `proposal_sent`, `negotiating` or `partner_confirmed` (cumulative). |
| **Signed deals** | Opportunities whose **latest** stage is `partner_confirmed`. This is the target's definition, so a later `withdrawn` removes the deal. |
| Confirmed value | Sum of `confirmed_value_inr` on the latest versions, split by `support_type` into cash and in-kind. |
| **Cash collected** | **Never taken from the dataset.** It contains no receipts; values are "not proof of bank receipt". It comes only from the simulated payment table (§6). |
| Warm channels | SC02 Warm Partner Introductions, SC04 Partner Interest Form, SC05 Creator Network Referrals |
| Cold channels | SC01 Brand Discovery Email, SC03 Brand Leader LinkedIn, SC06 Past Conversation Revival |
| Attribution | Interactions belong to their own campaign. Opportunities belong to `originating_campaign` (stable, never overwritten). Qualification belongs to the latest version's source campaign. |

---

## 4. Verified audit

### 4.1 Row counts

| Table | Raw rows | Exact duplicates removed | Clean rows | Same-ID conflicts |
|---|---:|---:|---:|---:|
| Event | 1 | 0 | 1 | n/a |
| Targets (versions) | 2 | 0 | 2 | n/a |
| Brands | 180 | 0 | 180 | 0 |
| Sponsor contacts | 270 | 0 | 270 | 0 |
| Sponsor campaigns | 6 | 0 | 6 | 0 |
| **Sponsor interactions** | 953 | **3** (SI00001, SI00019, SI00110) | 950 | 0 |
| **Brand qualification (versions)** | 434 | **1** (BQ0003) | 433 | 0 |
| Partner opportunities | 58 | 0 | 58 | 0 |
| **Opportunity history (versions)** | 230 | **2** (OH00001, OH00015) | 228 | 0 |
| Sponsor activations | 3 | 0 | 3 | 0 |

### 4.2 Traps and anomalies found (each handled in the engine)

1. **Confirmed, then withdrawn.**
   - Cobalt Learning (O006) was confirmed on 25 Feb (₹80k) and withdrawn on 20 Mar.
   - It counts as confirmed only for as-of dates from 25 Feb to 19 Mar.
   - It was the **only** deal from a cold channel ever to be confirmed.
2. **One brand, two opportunities.**
   - Beardo (A001) has O001, confirmed at ₹2L, and O002, an "additional sampling activation" at ₹30k that was lost on 3 Apr.
   - Partnerships are counted per opportunity, as the target defines them.
3. **4 confirmed deals are in-kind** (₹2.4L): O005, O024, O025, O026. They are excluded from all cash figures.
4. **10 qualification changes happen after the festival starts** (all to `dormant`).
   - Between the 11 Apr and 20 Apr snapshots, `unreviewed` falls from 18 to 8 and `dormant` rises from 53 to 63.
5. **2 interactions occur on or after the festival start** (Kindred Pantry, 13 Apr). They are visible only for as-of dates from 13 Apr.
6. **5 brands were touched by both warm and cold campaigns.**
   - Brand counts must be unique within each group: cold is 141 unique brands.
   - Summing per-campaign brand counts would give 148, which is wrong. I made this mistake in a first pass and fixed it in `group_table`.
7. **The proposed value changes between versions.**
   - 12 opportunities gain ₹10k when they enter Negotiating.
   - Lost versions revert to the earlier value.
   - Pipeline value therefore always uses the latest version.
8. **15 opportunities belong to brands whose latest qualification is not `qualified`** (all from cold channels).
   - Qualification and opportunity stage are independent records, as the Read-me states.
   - This is also why the cold "Proposals" count (21) can exceed what the meeting count alone would suggest.
9. **All 58 opportunities name a Partnerships Manager as primary contact.**
   - None of the 90 Brand Marketing Leads on file is used, even though **all 8 stalled brands have one**.
   - This supports the escalation step in bet #2.
10. **Opt-outs are clean.** All 7 opt-outs came from Brand Discovery Email, and no contact received outreach after opting out.

---

## 5. Key findings [A]

All figures are as of **11 Apr 2025**, end of day IST, the last day before the festival. Deal states do not change between 11 Apr and 20 Apr; the last opportunity version is dated 3 Apr.

### 5.1 Funnel

| Stage | All | Conversion |
|---|---:|---:|
| Brands in research | 180 | |
| Prospects (brands touched) / attempts | 180 / 369 | |
| Brands with a positive reply | 74 | 41.1% of prospects |
| Conversations (brands met) | 60 | 33.3% of prospects |
| Qualified brands | 60 | |
| Opportunities (brands) | 58 (57) | |
| Proposals | 46 | 76.7% of conversations |
| Reached Negotiating | 39 | |
| **Signed (latest stage = confirmed)** | **24** | 52.2% of proposals |
| Confirmed value | ₹22.4L | 20 cash deals = ₹20.0L; 4 in-kind = ₹2.4L |
| Lost / withdrawn / open | 7 / 1 / 26 | Open pipeline ₹14.4L, all from cold channels |

### 5.2 Warm vs cold

| | Warm (SC02, SC04, SC05) | Cold (SC01, SC03, SC06) |
|---|---:|---:|
| Outreach attempts (share) | 48 (**13.0%**) | 321 (**87.0%**) |
| Unique brands touched | 44 | 141 |
| Positive-reply rate per attempt | **89.6%** | 11.2% |
| Brands met | 36 | 24 |
| Opportunities | 25 | 33 |
| Proposals | 25 | 21 |
| **Signed** | **24** | **0**. Its one confirmation, O006, withdrew. |
| Win rate on closed deals | 96.0% (24 of 25) | 0% (0 of 7) |
| Confirmed value | **₹22.4L (100%)** | ₹0 |
| Confirmed ₹ per attempt | ₹46,667 | ₹0 |

### 5.3 By campaign

| Campaign | Group | Attempts | Share | Brands | Positive-reply rate | Met | Opps | Signed | Confirmed ₹ | Signed per 100 attempts |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Brand Discovery Email | cold | 223 | 60.4% | 91 | 6.3% | 7 | 11 | 0 | 0 | 0 |
| Brand Leader LinkedIn | cold | 54 | 14.6% | 37 | 25.9% | 10 | 12 | 0 | 0 | 0 |
| Past Conversation Revival | cold | 44 | 11.9% | 20 | 18.2% | 7 | 10 | 0 | 0 | 0 |
| Warm Partner Introductions | warm | 9 | 2.4% | 8 | 100% | 8 | 9 | 8 | ₹7.85L | 88.9 |
| Creator Network Referrals | warm | 21 | 5.7% | 19 | 90.5% | 15 | 9 | 9 | ₹7.85L | 42.9 |
| Partner Interest Form | warm | 18 | 4.9% | 17 | 83.3% | 13 | 7 | 7 | ₹6.70L | 38.9 |

**Warm sourcing collapsed late in the season** [A]:
- Warm root touches per week were 4, 5, 4, 7, 5, 6, 8, 6, then 2, 1, 0 and 0 in the last four weeks.
- Cold kept going over those same four weeks: 26, 25, 18 and 6 a week (25–35 a week before that).

### 5.4 Targets vs actuals (point in time)

| As-of date | Target version in force | Qualified brands: actual / goal | Signed deals: actual / goal |
|---|---|---|---|
| 14 Mar 2025 | Launch plan (40 / 20) | 53 / 40 (132.5%) | 17 / 20 (85.0%) |
| 15 Mar 2025 | Revised plan (55 / 28) | 55 / 55 (100.0%) | 17 / 28 (60.7%) |
| 11 Apr 2025 | Revised plan | **60 / 55 (109.1%)** | **24 / 28 (85.7%)** |
| 20 Apr 2025 | Revised plan | 60 / 55 | 24 / 28 |

The 15 Mar count of 17 still includes O006, which was withdrawn on 20 Mar.

### 5.5 Deals stalled in Negotiating, as of 11 Apr

| Opp | Brand | Origin | Owner | Proposed | In Negotiating since | Days |
|---|---|---|---|---:|---|---:|
| O053 | Evergreen Living | Past Conversation Revival | Nisha Rao | ₹90k | 6 Feb | 64.5 |
| O038 | Daybreak Pantry | Past Conversation Revival | Nisha Rao | ₹90k | 23 Feb | 47.5 |
| O048 | Evergreen Pantry | Brand Discovery Email | Riya Kapoor | ₹90k | 4 Mar | 38.5 |
| O027 | Bramble Works | Brand Discovery Email | Riya Kapoor | ₹70k | 10 Mar | 32.5 |
| O058 | Fable Pantry | Brand Leader LinkedIn | Meera Iyer | ₹90k | 13 Mar | 29.5 |
| O028 | Cedar Pantry | Brand Leader LinkedIn | Riya Kapoor | ₹1.1L | 18 Mar | 24.5 |
| O033 | Cedar Living | Brand Discovery Email | Riya Kapoor | ₹90k | 21 Mar | 21.5 |
| O043 | Daybreak Living | Brand Leader LinkedIn | Meera Iyer | ₹90k | 30 Mar | 12.5 |

- **There are 8 deals worth ₹7.2L, all from cold channels.**
- **Correction to the brief's "8 deals stalled >30 days":**
  - On 11 Apr, **4** deals had been stalled more than 30 days.
  - **7** reach that mark by 20 Apr.
  - All 8 are more than 6× the 2-day time it took a won deal to leave Negotiating.
- **Benchmark:** every won deal left Negotiating in exactly 2.0 days, and every lost deal was marked lost after exactly 6.0 days. So more than 6 days in Negotiating is the stall threshold used throughout.

### 5.6 Cycle times and deal sizes

**Stage durations (median days):**

| From → to | Median days |
|---|---:|
| prospecting → contacted | 2.5 |
| contacted → proposal | 3.0 |
| proposal → negotiating | 3.0 |
| negotiating → confirmed | 2.0 |
| opportunity created → confirmed | **10.1** |
| first touch → confirmed | **16.1** |

**Deal sizes:**
- Confirmed deals: average ₹93,333, median ₹92,500, range ₹35k–₹2L.
- Cash deals only: average **₹1,00,000**, median ₹95,000.
- Deals linked to an attendee-campaign activation (n=3) average ₹1.47L, against ₹0.86L for the rest. This is correlational; the dataset says activations do not establish uplift.

**Confirmed deals by industry:**

| Industry | Deals | Value | Cash |
|---|---:|---:|---:|
| Food and beverage | 6 | ₹5.5L | ₹3.9L |
| Mobility | 5 | ₹4.9L | ₹4.45L |
| Consumer products | 5 | ₹4.5L | ₹4.5L |
| Media | 4 | ₹2.85L | ₹2.5L |
| Education | 3 | ₹2.65L | ₹2.65L |
| Personal care | 1 | ₹2.0L | ₹2.0L |

---

## 6. Simulated overlay tables [S]

Both tables are **separate** from the source data, carry `data_source = 'SIMULATED'`, and respect the same as-of cutoff. Code: `scripts/overlays.py`.

### 6a. `sim_payment_milestones`: from confirmed value to bank receipt

**Terms**
- **M1**: 50% invoiced at signing, due 7 days after signing.
- **M2**: 50% due at **T−14** (29 Mar 2025, 18:00). For a deal signed after that, M2 is due 7 days after signing.

**Payer behaviour.** Each opportunity gets one profile, assigned by a seeded SHA-256 hash of its ID so results are reproducible:

| Profile | Share | Pays |
|---|---:|---|
| Prompt | 60% | 0–5 days after the due date |
| Standard | 25% | 6–15 days after |
| Slow | 10% | 16–35 days after |
| Default | 5% | Pays M1; never pays M2 |

**Other rules**
- **In-kind deals** create no milestones.
- **Withdrawn deals:** unpaid milestones are cancelled and paid milestones refunded on the withdrawal date (conservative).
- **Point in time:** a milestone exists only once invoiced by the cutoff. It counts as collected only if paid by the cutoff and not refunded by then.

**Results:**

| As of | Invoiced (net) | Collected | Outstanding | Overdue |
|---|---:|---:|---:|---:|
| 15 Mar | ₹13.25L | ₹3.98L | ₹9.28L | ₹2.08L |
| 19 Mar | ₹15.0L | ₹5.78L (incl. O006 M1 ₹40k) | ₹9.23L | ₹0.53L |
| 20 Mar | ₹14.2L | ₹6.23L (O006 refunded) | ₹7.98L | ₹0 |
| **11 Apr** | **₹20.0L** | **₹17.25L (86.3%)** | ₹2.75L (5 milestones) | ₹2.75L |
| 20 Apr | ₹20.0L | ₹18.93L | ₹1.08L (2 defaults) | ₹1.08L |

The two defaults are O020 Bramble Devices and O023 Bramble Living (M2 unpaid).

### 6b. `sim_budget_spend`: lean 12-week outreach budget

Weekly rows from 20 Jan, plan vs actual, recognised at week end.

| Campaign | Line item | Plan | Actual |
|---|---|---:|---:|
| Brand Discovery Email | Email tool + contact data | ₹24,000 | ₹24,000 |
| Brand Leader LinkedIn | 2 LinkedIn premium seats | ₹36,000 | ₹36,000 |
| Past Conversation Revival | Email tool share | ₹6,000 | ₹6,000 |
| Warm Partner Introductions | Alumni/partner mixer + gifts | ₹20,000 | ₹18,000 |
| Creator Network Referrals | Creator honoraria | ₹24,000 | ₹24,000 |
| Partner Interest Form | Hosting + promoted posts | ₹21,000 | ₹19,700 |
| **Total** | | **₹1,31,000** | **₹1,27,700** |

- Cold took ₹66k of spend and produced ₹0 confirmed.
- Warm took ₹61.7k actual spend for ₹22.4L confirmed: about ₹36 confirmed per ₹1 spent [S], because the spend side is simulated.

---

## 7. Funnel model for the next edition [S]

Rates are 2025 warm actuals with haircuts. In-kind deals are held at 4, the 2025 level. A rescued stalled deal is worth ₹81k: the ₹90k average proposal less a 10% fast-pay discount.

| Stage | 2025 cold [A] | 2025 warm [A] | **Base** | **Stretch** |
|---|---:|---:|---:|---:|
| Prospects (warm brands) | 141 | 44 | 64 | 80 |
| Conversations | 24 (17%) | 36 (82%) | 64 × 75% = **48** | 80 × 80% = **64** |
| Proposals | 21 | 25 (69%) | 48 × 2/3 = **32** | 64 × 68.75% = **44** |
| Signed | 0 | 24 (96%) | 32 × 87.5% = **28** | 44 × 90.9% = **40** |
| + Stalled deals rescued | n/a | n/a | 2 | 4 |
| Cash deals × average | 0 | 20 × ₹1.00L | 24 × ₹1.00L + 2 × ₹0.81L | 36 × ₹1.15L + 4 × ₹0.81L |
| Signed cash value | ₹0 | ₹20.0L | **₹25.62L** | **₹44.64L** |
| Collected before the festival | ₹0 | ₹17.25L (86%, [S]) | × 86% = **₹22.03L** | × 92% = **₹41.07L** |

**Timing constraint**
- First touch to signature takes a median of 16 days [A].
- The last signing on standard terms is T−14.
- So **every warm prospect must be sourced by T−30** (about W8).
- Deals signed after T−14 pay 100% at signing.

**Capacity**
- 3 deal owners handled 58 opportunities in 2025 [A].
- The stretch needs about 48 (44 proposals plus 4 rescues).
- No new hires are needed once cold outreach is cut; only a 0.5 FTE referral desk is added.

**What must be true for the stretch:**
- ≥10 warm prospects a week to W8 (2025: 4.4).
- Win rate ≥85% (2025 warm: 96%).
- Average cash deal ≥₹1.1L through activation add-ons.
- ≥90% of invoices paid by T−0 (2025: 86% [S]).

---

## 8. Prioritization framework: Cash-ICE-S

**Score = Base pre-festival cash (₹L) × Confidence × Speed ÷ Effort**

| Factor | Meaning |
|---|---|
| Confidence | Strength of the 2025 evidence: 0.9 = large n, direct; 0.7 = direct but small n; 0.5 = indirect |
| Speed | Share of the bet's cash that lands before T−0 |
| Effort | Incremental person-weeks |

It is a RICE variant built for time-to-cash. Bets are ranked on the **base** case so we rank on what we can defend; stretch is shown as upside.

| Rank | Bet | Verdict | Base ₹L | Stretch ₹L | C | S | E (pw) | Score |
|---:|---|---|---:|---:|---:|---:|---:|---:|
| 1 | Sponsor and alumni referral engine | **Double down** | 2.58 | 4.52 | 0.7 | 0.8 | 4 | 0.361 |
| 2 | Fast-pay close desk (stalled-deal rescue + payment terms) | **Double down, starts day 1** | 1.39 | 5.46 | 0.5 | 1.0 | 2 | 0.348 |
| 3 | Creator referral network (5% fee on collected cash) | **Double down** | 2.58 | 3.87 | 0.7 | 0.8 | 5 | 0.289 |
| 4 | Priced tiers + activation add-ons + pay-at-signing link | **Test, then scale** (gate at W5) | 1.29 | 7.87 | 0.5 | 0.9 | 4 | 0.145 |
| 5 | Scale mass cold outbound | **Reject** | 0 | 0 | 0.9 | 0.5 | 10 | 0 |

**Contribution bridge (pre-festival cash, ₹L)**

Each extra warm prospect yields 0.375 cash deals in the base case (24 ÷ 64). At ₹1.00L and 86% collected, that is ₹0.3225L per prospect.

| Component | Base | Stretch |
|---|---:|---:|
| Core: 44 warm prospects at base economics | 14.19 | 14.19 |
| #1 Referral engine (+8 / +14 prospects) | 2.58 | 4.52 |
| #3 Creator network (+8 / +12) | 2.58 | 3.87 |
| #4 Partner page volume (+4 / +10) | 1.29 | 3.23 |
| #4 Deal-size lift from ₹1.00L to ₹1.15L (36 deals) | n/a | 4.64 |
| #2 Stalled rescues (2 / 4 × ₹0.81L × collection rate) | 1.39 | 2.98 |
| #2 Collection lift from 86% to 92% | n/a | 2.48 |
| Focus gain from rejecting #5 (warm yield 0.375 → 0.45) | n/a | 5.16 |
| **Total** | **22.03** | **41.07** |

**Overlap and dependencies**
- **#1 and #3** can reach the same brands. They are deduplicated by `brand_id`, with first-touch credit.
- **#4** depends on #2's payment links.
- **#2** needs finance sign-off for the discount.
- **#5's savings** (₹66k [S] and about 10 person-weeks) fund #1–#4.

**Deprioritised, with reasons**
- **A ₹10L+ title sponsor:** no 2025 deal exceeded ₹2L, and the sales cycle would be longer.
- **More in-kind barter:** it is not cash.
- **Paid ads for inbound:** not until #4's page converts.

**Budget and timeline**

| Bet | Spend [S] | Team | Timing |
|---|---|---|---|
| #1 Referral engine | ₹30k perks | 0.5 FTE referral desk | Asks W1–2; intros to W8 |
| #2 Fast-pay close desk | ₹0 spend (discount ≤10%) | 1 owner, 2 pw | Day 1 to W3; terms all season |
| #3 Creator network | 5% of collected cash + ₹10k setup | 0.5 FTE | W1–W8 |
| #4 Priced tiers | ₹35k promotion and kit | 4 pw | Build W1–2; gate W5 |
| #5 Cold outbound | Stopped in W1 | n/a | 20-brand LinkedIn holdout as a guardrail |

---

## 9. Experiment design and thresholds

The full scale / change / stop table is on slide 3. Every threshold starts as an [S] assumption and is re-set weekly from live data.

**Leading indicators**

| Bet | Leading indicator |
|---|---|
| #1 | Intros per ask; intro → meeting rate |
| #2 | Deals more than 6 days in Negotiating; on-time payment rate |
| #3 | Positive-reply rate (2025: 90.5%) |
| #4 | Average cash deal; add-on attach rate |
| #5 (guardrail) | Warm pipeline coverage: open warm proposal value ÷ gap to target, ≥1.5× by W5 |

**Replay proof.** With the as-of date set to 15 Mar 2025, the dashboard would already have flagged:
- 17 of 28 deals signed (61%).
- O053, O038 and O048 stuck more than 6 days in Negotiating.
- Cold channels at 84.7% of attempts with one confirmation (O006), which withdrew 5 days later.

---

## 10. The Growth Center app

### 10.1 What it does

| Rubric area | How the app covers it |
|---|---|
| **Measure** | KPI tiles; funnel by warm/cold; targets vs actuals (target version in force at the date); confirmed value [A]; simulated invoicing and collection [S]; simulated budget, spend and ROI [S]; weekly trend; breakdowns by industry and owner. |
| **Diagnose** | Warm-vs-cold effort-vs-outcome chart; channel table (attempt share, positive-reply rate, win rate, ₹ per attempt, opt-outs); deal-aging tracker (days in stage, benchmark vs the 2-day win and 6-day loss pattern, Brand Marketing Lead on file); overdue invoices [S]. |
| **Decide** | An alert engine encodes the slide-3 scale/change/stop thresholds. Each alert carries evidence (deal IDs) and a one-click proposed action. |
| **Execute** | Full create/edit for deals (new deal, dated stage moves, owner and value changes); payment logging per milestone; tasks (owner, deadline, status, priority); the 5 bets as initiatives (owner, status, budget); budget reallocation with undo; **Reset to original dataset**. Every change persists to Postgres and recalculates every view and copilot answer immediately. |
| **Copilot** | A tool-calling analyst over the live database (§10.4), with a Confirm/Cancel workflow for every write. |

A global **As-of date** picker (with Jump-to presets) drives every query. The header shows the `[A] Actual` / `[S] Simulated` legend, and a toggle shows or hides the simulated payments and budget.

### 10.2 Architecture

```
Browser (Next.js 16 App Router + React 19 + Tailwind 4 + Recharts 3)
   │  fetch /api/* with ?asOf=YYYY-MM-DD
   ▼
Next.js route handlers (Node.js runtime on Vercel)
   ├─ lib/metrics.ts     aggregations (port of the Phase-1 Python engine)
   ├─ lib/actions.ts     validate → (pending) → execute every write, in a transaction, with a change log
   └─ lib/copilot/*      tool definitions, Claude/Gemini adapters, system prompt, safe calculator
   │  postgres.js (prepare:false, max_pipeline:1 for Supabase's transaction pooler)
   ▼
Supabase Postgres
   raw_*   original workbook, verbatim (duplicates kept) — UPDATE/DELETE/TRUNCATE blocked by triggers
   v_*     dedup views + union with app edits
   opp_state(d), qual_state(d), interactions_at(d), target_at(d), opp_versions_at(d)   ← as-of SQL functions
   v_payment_schedule   simulated milestones (same seeded hash as Phase-1 Python; verified 42/42 identical)
   app_*   user edits (stage moves stored as NEW dated versions), tasks, initiatives, budget moves, pending actions, change log
   sim_budget_lines     simulated budget
   RLS enabled on every table, no policies, anon/authenticated grants revoked (only the server connection can read/write)
```

**First-run setup is automatic.** The first request takes a transaction-scoped advisory lock, then:
1. creates the schema;
2. loads `data/source/sponsor_dataset.json` (a verbatim conversion of `Sponsor_Dataset.xlsx`, duplicates kept) into `raw_*`;
3. seeds the simulated budget and the default plan.

It is safe under concurrent first requests (tested), and the database version is tracked in `meta`.

**Edits never overwrite history.** Moving a deal's stage inserts a new version in `app_opp_history` with an effective date. The same latest-version-at-cutoff rule then applies to dataset and app versions alike, so editing at 11 Apr does not change what 15 Mar shows.

### 10.3 API

| Route | Methods | Purpose |
|---|---|---|
| `/api/dashboard?asOf=` | GET | Full metric bundle (funnel, targets, channels, stalls, cash, budget, weekly, breakdowns, alerts) |
| `/api/deals` | GET / POST / PATCH | List deals at a date / create a deal / add a dated stage version |
| `/api/deal?id=&asOf=` | GET | One deal: versions, payments, interactions, contacts, tasks |
| `/api/payments` | POST | Log a milestone as paid, unpaid or written off (overrides the simulation) |
| `/api/tasks`, `/api/initiatives`, `/api/budget` | GET / POST / PATCH / DELETE | Execution records |
| `/api/actions` | GET / POST / PATCH | Pending actions: propose (from alerts) and confirm or cancel |
| `/api/copilot` | POST | Copilot turn: `{ asOf, messages }` → `{ reply, tool_calls, pending_actions }` |
| `/api/audit`, `/api/meta`, `/api/reset` | GET / GET / POST | Live dedup audit and layer counts; reference data; reset app edits |

### 10.4 Copilot design (built to avoid made-up numbers)

**Model.** Claude Sonnet 5.5 (`claude-sonnet-5-5`) through the Anthropic API by default, chosen for reliable multi-step tool use. Gemini is a drop-in alternative (`LLM_PROVIDER=gemini`). Both adapters run the same loop: up to 8 tool steps, with the final step forced to answer in text.

**25 deterministic tools** read the live database at the active as-of date. A question can override the date, e.g. "as of 15 Mar".

| Group | Tools |
|---|---|
| Metrics | `get_overview`, `get_funnel`, `get_channel_performance`, `get_targets`, `get_stage_benchmarks`, `get_alerts` |
| Deals and brands | `get_stalled_deals`, `list_deals`, `get_deal`, `find_brand` |
| Money and trends | `get_cash_status`, `get_budget`, `get_weekly_trend`, `get_breakdown`, `compare_dates` |
| Execution records | `list_tasks`, `list_initiatives` |
| Helpers | `calculate` (a safe arithmetic parser, so the model never does maths itself) and `describe_data` (the schema, definitions and an explicit **NOT available** list) |

**Writes only as proposals.** The six `propose_*` tools (create tasks, update task, move deal stage, create deal, reallocate budget, log payment) are validated server-side, then saved as *pending*. The UI shows a **Confirm / Cancel** card, and nothing is written until Confirm. Confirming twice is rejected. After a decision, the chat records it so follow-up answers re-query the changed data.

**Honest uncertainty.** These rules are enforced in the system prompt and backed by the tool outputs:
- **Cash.** `get_cash_status` returns a disclaimer that the dataset holds no bank receipts. It returns confirmed value [A] and simulated collections [S] as separate objects.
- **Out-of-schema questions** (NPS, demographics, loss reasons, contract terms, real spend). `describe_data` lists what is missing, and the copilot must say so rather than estimate.
- **Transparency.** Every answer shows its tool trace ("Computed with N database tool calls"), and answers cite IDs (O053, SC01, PM-O020-M2, task #12).

### 10.5 Testing performed

| Test | Result |
|---|---|
| SQL layer vs Phase-1 Python (dedup audit, stage counts, stall days, target versions) | Identical |
| Simulated payment schedule, SQL vs Python | 42 / 42 milestones identical; ₹17.25L collected at 11 Apr |
| `scripts/verify-api.mjs`, 34 end-to-end assertions (numbers at 4 dates; O006 confirm→withdraw trap; target-version switch; no future leakage; edits recalculate; back-dated versions; budget over-allocation rejected; pending action writes nothing; confirm creates exactly the proposed tasks; double-confirm rejected; reset restores everything; raw untouched) | 34 / 34 pass |
| Browser workflow (Playwright): alert → Confirm → tasks appear; copilot proposal → Cancel writes nothing; stage move in the deal drawer updates the KPIs; reset | Pass, no console errors |
| Fresh database + 3 concurrent first requests (Supabase-like roles present) | Seeds once; anon/authenticated have no privileges |
| Copilot loop through the official Anthropic SDK and the Gemini REST format, run against a local stand-in API that replays scripted tool calls (cash disclaimer, multi-step stall → propose tasks, NPS refusal path, calculator, Gemini thought-signature round-trip) | Pass |

**Not tested here:** a live Claude or Gemini model, because no API key was available in the build environment. Run the Phase 3 QA script on your deployment before submitting.

### 10.6 Setup

**Local development:**
```bash
npm install
cp .env.example .env.local      # set DATABASE_URL (any Postgres 15+) and ANTHROPIC_API_KEY or GEMINI_API_KEY
npm run dev                     # http://localhost:3000 — the first request creates tables and loads the dataset
BASE_URL=http://localhost:3000 npm run verify   # 34 checks (writes test data, then resets)
```

**Production (Supabase + Vercel, free tiers):** see [`DEPLOY.md`](DEPLOY.md).

**Environment variables:**

| Variable | Required | Notes |
|---|---|---|
| `DATABASE_URL` | yes | Supabase *transaction pooler* URI (port 6543) |
| `LLM_PROVIDER` | no | `anthropic` (default when its key exists) or `gemini` |
| `ANTHROPIC_API_KEY` / `ANTHROPIC_MODEL` | one provider | model defaults to `claude-sonnet-5-5` |
| `GEMINI_API_KEY` / `GEMINI_MODEL` | one provider | model defaults to `gemini-flash-latest`; set it to a model listed in AI Studio |
| `RESET_PASSCODE` | no | protects the reset button; leave empty for reviewers |

### 10.7 Repository map

```
src/lib/schema.ts        all SQL (tables, triggers, views, as-of functions, payment schedule, audit view, lockdown)
src/lib/db.ts            connection, auto-setup, reset
src/lib/seed.ts          raw load, simulated budget, default initiatives & tasks
src/lib/metrics.ts       metrics engine (funnel, channels, targets, stalls, cash, budget, weekly, alerts, deals)
src/lib/actions.ts       validated writes + pending/confirm workflow + change log
src/lib/copilot/         tools.ts, llm.ts (Claude/Gemini), prompt.ts, calc.ts
src/app/                 pages (/, /deals, /plan, /data) and API routes
data/source/             Sponsor_Dataset.xlsx (original) + verbatim JSON seed
scripts/                 convert_xlsx.py, verify-api.mjs
analysis/phase1/         Python audit engine, overlays, funnel model, slide checks
```

## 11. Tools used

| Tool / service | Version / plan | Used for |
|---|---|---|
| Next.js, React, Tailwind CSS, Recharts, lucide-react | 16.4 · 19.3 · 4.3 · 3.11 · 1.82 | Web app and charts (open source) |
| postgres.js | 4.1 | Postgres driver (pooler-safe settings) |
| Supabase | Free tier | Postgres database |
| Vercel | Hobby (free) | Hosting |
| Anthropic API, `@anthropic-ai/sdk` | Claude Sonnet 5.5, SDK 1.14 | Copilot (pay-as-you-go; a review costs very little) |
| Google Gemini API | AI Studio free tier | Alternative copilot provider |
| Python 3.13, pandas 3.0, openpyxl | Free | Phase 1 audit, overlays, model, slide checks |
| PostgreSQL 16 (local), Playwright | Free | Local testing and screenshot QA during the build |
| Claude (Anthropic) | Claude app | Analysis, strategy drafting, deck and code generation; every figure verified by scripts |

**Reused vs written.** No templates were reused. All code was written for this project on top of the open-source libraries above. The chart palette (blue/orange) was checked with a colour-vision-deficiency validator.

## 12. Known limitations

- **The dataset is synthetic** (fictional CampusFest 2025). Some patterns are unusually clean (fixed 2-day and 6-day exits, tiered values), so real-world variance will be higher.
- **Warm samples are small.** Warm Partner Introductions has n = 9 intros, which is why base rates are haircut (win 87.5% vs 96%; conversation 75% vs 82%).
- **Collections and budget are simulated.** Payer profiles are seeded-random, not empirical. Any metric using them is [S]. Logged payments override the simulation per milestone.
- **The contribution model pools warm yield across sources.** Per source, the 2025 rates are 100% / 47% / 41% brand → signed. Pooling understates intros and overstates inbound; it was chosen for robustness at small n.
- **The focus gain is a hypothesis:** that freed cold capacity lifts warm conversion. It is tracked, not assumed proven.
- **The deal-size lift rests on thin evidence:** 3 activation-linked deals, correlational only.
- **Cold "Proposals" include opportunities without a logged meeting**, so the cold conversation → proposal rate (88%) overstates engagement.
- **No authentication.** It's a public demo by design so reviewers can test. Reset is open unless `RESET_PASSCODE` is set.
- **Tasks and initiatives are live records**, not time-travelled. "Overdue" is judged against the as-of date.
- **Deals created in the app have no interaction history**, so they add to opportunities but not to prospects or conversations.
- **Budget reallocation changes the remaining simulated plan only**, never historical spend.
- **The copilot's wording comes from an LLM.** Numbers come from tools, but phrasing and recommendations can vary between runs. It was tested against a stand-in API here, not a live model (§10.5).
- **Free-tier limits.** Supabase can pause idle projects, and LLM free tiers have rate limits.
- **The city rationale uses public sources**, because the dataset has no location field.
- **Timestamps are naive IST**, per the Read-me. No daylight-saving issues apply.

## 13. Reproducing every number

**Phase 1 (Python):**
```bash
python3 -I analysis/phase1/engine.py        data/source/Sponsor_Dataset.xlsx            # §4.1 audit table
python3 -I analysis/phase1/analyze.py       data/source/Sponsor_Dataset.xlsx            # §5 funnel, channels, stalls by date
python3 -I analysis/phase1/overlays.py      data/source/Sponsor_Dataset.xlsx /tmp/out/  # §6 simulated CSVs
python3 -I analysis/phase1/model.py         data/source/Sponsor_Dataset.xlsx            # §7–8 model, bridge, scores
python3 -I analysis/phase1/verify_slides.py data/source/Sponsor_Dataset.xlsx            # 34 assertions on slide figures
```

**The app:** `BASE_URL=<app url> npm run verify` runs the same figures end to end through the live API.

---

## 14. Sources

- Hindustan Unilever, Godrej Consumer and Marico head offices in Mumbai: housing.com, "Top FMCG companies in Mumbai"; Tofler, "Top 10 FMCG companies in India".
- Mumbai as India's advertising capital: Tofler, "Top 10 advertising companies in Mumbai"; Built In, "Media companies in Mumbai" (Viacom18 HQ).
- Mood Indigo attendance 150,000+ (2022): Wikipedia, "Mood Indigo (festival)".
- All [A] figures: `Sponsor_Dataset.xlsx` (CampusFest 2025, fictional).
