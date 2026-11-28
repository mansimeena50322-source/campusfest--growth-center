# Deploy the Growth Center (about 20 minutes, ₹0 to a few dollars)

You need **three free accounts** (GitHub, Supabase, Vercel) and **one AI key**:

- **Anthropic** (recommended): the copilot is built and tuned for Claude.
- **Gemini**: a free alternative.

There are **no SQL scripts to run**. On first load, the app creates its own tables and loads the original dataset.

Menu names in these dashboards change from time to time. If a label below doesn't match exactly, look for the closest one.

---

## 1. Get an AI key

**Option A: Claude (recommended)**
1. Go to https://console.anthropic.com and sign up.
2. Under **Billing**, add a small credit balance. A review uses very little.
3. Under **API keys**, create a key and copy it. It starts with `sk-ant-`.

**Option B: Gemini (free tier)**
1. Go to https://aistudio.google.com/apikey and create an API key.
2. Copy it. Free tiers have rate limits, so test before the review.

## 2. Put the code on GitHub

1. Unzip `campusfest-growth-center.zip`.
2. On GitHub, click **New repository**:
   - Name it `campusfest-growth-center`.
   - Make it **Public**.
   - Create it without a README.
3. On the empty repo page, click **uploading an existing file**.
4. Drag in **everything inside** the unzipped folder, including `src`, `data`, `scripts`, `package.json` and the rest.
5. Click **Commit changes**.

If you use git instead:
```bash
cd campusfest-growth-center
git init && git add . && git commit -m "Growth Center"
git branch -M main
git remote add origin https://github.com/<you>/campusfest-growth-center.git
git push -u origin main
```

Never upload a `.env` file containing keys. Only `.env.example` (no secrets) belongs in the repo.

## 3. Create the Supabase database

1. Go to https://supabase.com → **New project**.
2. Name it `campusfest`.
3. Set a database password **with letters and numbers only** (special characters need URL-encoding later). Save the password.
4. For region, choose **Mumbai (ap-south-1)** if it's offered, or the closest one.
5. Wait for the project to finish starting.
6. Click **Connect** at the top of the project page and pick the **Transaction pooler** connection string (port **6543**). It looks like this:
   ```
   postgresql://postgres.abcdefgh:[YOUR-PASSWORD]@aws-0-ap-south-1.pooler.supabase.com:6543/postgres
   ```
7. Replace `[YOUR-PASSWORD]` with your password. This full line is your **`DATABASE_URL`**.

## 4. Deploy on Vercel

1. Go to https://vercel.com and sign in with GitHub.
2. Click **Add New → Project** and import `campusfest-growth-center`. Vercel detects Next.js automatically.
3. Open **Environment Variables** and add:

   | Name | Value |
   |---|---|
   | `DATABASE_URL` | the Supabase line from step 3 |
   | `LLM_PROVIDER` | `anthropic` (or `gemini`) |
   | `ANTHROPIC_API_KEY` | your `sk-ant-…` key (if using Claude) |
   | `ANTHROPIC_MODEL` | `claude-sonnet-5-5` (optional; the default) |
   | `GEMINI_API_KEY` | your key (only if using Gemini) |
   | `GEMINI_MODEL` | a model name shown in AI Studio, e.g. `gemini-flash-latest` (only if using Gemini) |
   | `RESET_PASSCODE` | leave **empty** so reviewers can reset; set it to protect the button |

4. Click **Deploy**. When it finishes, copy the production link: `https://campusfest-growth-center.vercel.app` or similar.
5. Optional, for speed: under **Settings → Functions**, set the region to **Mumbai (bom1)** so it sits next to the database. Then redeploy.

## 5. First load and check

1. Open the link. The **first** load creates the tables and loads the dataset, which takes about 5–15 seconds.
2. Go to **Data & Rules**. You should see:
   - Sponsor interactions: 953 raw rows, 3 duplicates, 0 conflicts
   - Brand qualification: 434 rows, 1 duplicate
   - Opportunity history: 230 rows, 2 duplicates
3. On the **Dashboard** (as of 11 Apr 2025) you should see:
   - 180 prospects
   - 24 of 28 signed
   - ₹22.4L confirmed [Actual]
   - ₹17.25L collected [Simulated]
   - 8 deals stalled in Negotiating
4. In the **Copilot**, ask "How much cash have we collected?". It should say the dataset has no bank receipts, then give ₹22.4L confirmed and ₹17.25L simulated collected.
5. Open the link in an **incognito window**. It must load without any login.
   - If Vercel asks you to log in, go to **Settings → Deployment Protection**.
   - Make sure the production domain is public, and share the production link, not a preview link.

Optional automated check (needs Node 20+ on your computer). It runs 34 tests, writes test data, then resets:
```bash
BASE_URL=https://<your-app>.vercel.app npm run verify
```

## 6. Before and during review

- Free Supabase projects can **pause after a period of inactivity**. Open the app the day before and the morning of review. If it's paused, click **Restore** in Supabase.
- After your own testing, press **Reset to original dataset** on the Data & Rules page so reviewers start clean.

## Troubleshooting

| Symptom | Fix |
|---|---|
| "DATABASE_URL is not set" | Add it in Vercel → Settings → Environment Variables, then **Redeploy**. |
| "password authentication failed" / "Tenant or user not found" | Use the **Transaction pooler** string (port 6543), with your password replacing `[YOUR-PASSWORD]` (no brackets). |
| Page loads but shows an error after a long wait | The Supabase project is paused. Restore it. |
| Copilot says "not configured" | Add `ANTHROPIC_API_KEY` (or `GEMINI_API_KEY` + `LLM_PROVIDER=gemini`), then redeploy. |
| Copilot: "anthropic request failed: … credit" | Add credit in the Anthropic console, or switch to Gemini. |
| Copilot: Gemini "model not found" | Set `GEMINI_MODEL` to a model listed in AI Studio. |
| Want to start completely fresh | In the Supabase SQL editor, run the statement below, then reload the app. It rebuilds itself. |

Statement for a completely fresh start:
```sql
drop table if exists meta, raw_event, raw_targets, raw_brands, raw_contacts, raw_campaigns, raw_interactions,
  raw_qualification, raw_opportunities, raw_opp_history, raw_activations, app_brands, app_opportunities, app_opp_history,
  app_payment_events, app_initiatives, app_tasks, app_budget_moves, app_pending_actions, app_change_log, sim_budget_lines cascade;
```
