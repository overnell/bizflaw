# Bizflaw

Bizflaw is a static dashboard and automated mining pipeline that surfaces real organizational and B2B problems from official public APIs and clean JSON feeds (Stack Exchange, Hacker News, GitHub Issues & Discussions, Lobste.rs, Dev.to, and Discourse communities) and scores them for product and consulting opportunity.

---

## Step-by-Step Setup Guide (All APIs & Keys)

### 1. Create a GitHub Repository and Push the Project
1. Sign in to [GitHub](https://github.com) and click **+** (top-right) → **New repository**.
2. Name the repository `bizflaw`, choose **Public** or **Private**, leave checkboxes unchecked, and click **Create repository**.
3. Push the project files (including `.github/workflows/radar.yml`):
   ```bash
   git init
   git add .
   git commit -m "Initial Bizflaw dashboard and miner"
   git branch -M main
   git remote add origin https://github.com/<your-username>/bizflaw.git
   git push -u origin main
   ```

---

### 2. LLM Scoring APIs (Gemini Primary + Groq Free Fallback)

#### A. Google Gemini API (`GEMINI_API_KEY` — Required for Primary Scoring)
1. Open [Google AI Studio](https://aistudio.google.com/) and sign in.
2. Click **Get API key** → **Create API key**, select or create a project, and copy the key (`AIza...`).
3. In your GitHub repository, open **Settings** → **Secrets and variables** → **Actions** → **New repository secret**.
4. Name: `GEMINI_API_KEY` · Value: paste your key → **Add secret**.

#### B. Groq API (`GROQ_API_KEY` — Optional Free Fallback)
Used automatically whenever Gemini hits rate limits, daily quotas, or transient errors.
1. Open [Groq Console](https://console.groq.com/) and sign in.
2. Go to **API Keys** → **Create API Key**, name it `bizflaw-miner`, and copy the key (`gsk_...`).
3. Add it to GitHub **Settings** → **Secrets and variables** → **Actions** → **New repository secret**:
   - Name: `GROQ_API_KEY` · Value: paste your key.
4. Check available models anytime at [Groq Models](https://console.groq.com/docs/models) (configured models in `miner/config.json` are checked automatically on startup).

---

### 3. Data Source APIs (Step-by-Step)

#### A. Zero-Key Official JSON Sources (Work Out of the Box!)
These sources require **no API key and no registration**:
- **UK Contracts Finder OCDS API** (`https://www.contractsfinder.service.gov.uk/Published/Notices/OCDS/Search`): Active public-sector software, EDI, portal, and automation RFPs with buyer names and real contract values.
- **Federal Register API** (`https://www.federalregister.gov/api/v1/documents.json`): New healthcare, privacy, security, and reporting rules/mandates creating compliance deadlines.
- **CISA KEV Catalog JSON** (`https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json`): Newly added exploited vulnerabilities with mandatory federal remediation due dates.
- **Paid Software Ecosystems** (`discuss.frappe.io`, `community.n8n.io`, `discourse.getdbt.com`): Public Discourse JSON endpoints capturing VAT, multi-entity accounting, EDI, QuickBooks/Xero/Shopify/HubSpot sync, and warehouse billing gaps.
- **Hacker News Algolia API** (`https://hn.algolia.com/api/v1`), **Lobste.rs JSON Feeds**, **Dev.to / Forem API**, and **Discourse Infrastructure Forums** (`discuss.hashicorp.com`, `community.grafana.com`, `discuss.kubernetes.io`).

#### B. SAM.gov Federal Procurement API (`SAM_GOV_API_KEY` — Optional, Free)
Without a key, `procurement` still fetches UK Contracts Finder RFPs automatically and skips SAM.gov cleanly. To include US Federal IT/software RFPs:
1. Create a free account at [SAM.gov](https://sam.gov) (via Login.gov).
2. Open your **Profile** → **Account Details** → click **Generate API Key** (under Public API Key).
3. In your GitHub repository, open **Settings** → **Secrets and variables** → **Actions** → **New repository secret**:
   - Name: `SAM_GOV_API_KEY` · Value: paste your key.

#### C. GitHub Issues REST + GitHub Discussions GraphQL (`GITHUB_TOKEN` — Automatic)
- Inside GitHub Actions, `GITHUB_TOKEN` is **created automatically by GitHub** and passed in `.github/workflows/radar.yml`—no setup needed.
- It powers both **GitHub Issues** (`/search/issues` + issue comments) and **GitHub Discussions GraphQL** (`https://api.github.com/graphql`, pulling OP + upvote counts + answered status + top 3 comments in one query).
- **Running locally**: Create a free fine-grained or classic read-only Personal Access Token (`public_repo` / read-only public access) at **GitHub → Settings → Developer settings → Personal access tokens**, and pass `GITHUB_TOKEN=ghp_... npm run miner`.

#### D. Stack Exchange API (`STACKEXCHANGE_KEY` — Optional, Free Quota Boost)
Without a key, Stack Exchange allows ~300 requests/day shared across GitHub Actions IPs (which can trigger `throttle_violation`). Registering a free app key raises your quota to **10,000 requests/day**:
1. Open [Stack Apps — Register For An App Key](https://stackapps.com/apps/oauth/register) and sign in with your Stack Exchange account.
2. Fill in:
   - **Application Name**: `Bizflaw Opportunity Miner`
   - **OAuth Domain**: `bizflaw.com` (or `localhost`)
   - Leave **Client Side Flow** unchecked and click **Register Your Application**.
3. Copy the **Key** value shown on the app summary page (you do **not** need the Client Secret).
4. In GitHub **Settings** → **Secrets and variables** → **Actions** → **New repository secret**:
   - Name: `STACKEXCHANGE_KEY` · Value: paste the Key.

---

### 4. Productizability Gate & Automated Market Reality Check

- **Strict B2B Filter**: Pre-filters drop server/CLI config troubleshooting and solo-creator/hobbyist posts. The LLM scorer only accepts opportunities that pass: *"Could 100+ companies pay $50–$500/mo for a standalone tool or integration that eliminates this exact workflow?"* and generates a `productIdea` and `targetPrice`.
- **Competitor & Pricing Reality Check (100% Free, Top 3 Items/Run)**: On the top newly scored items (`score >= 75`), tries Gemini Search Grounding first and automatically falls back on free-tier quota limits to live **Hacker News Algolia + GitHub Repositories** competitor lookups synthesized by your free **Groq** or standard **Gemini** key—classifying each opportunity as `Whitespace`, `Underserved Gap`, or `Crowded Market` with zero paid billing required.

---

### 5. Run the Miner & Deploy on Cloudflare Pages
1. In GitHub → **Actions** → **Bizflaw Nightly Miner** → click **Run workflow** (runs automatically twice daily at `7 6,18 * * *` UTC).
2. Connect your repo in **Cloudflare Dashboard → Workers & Pages → Create → Pages → Connect to Git** with:
   - **Build command**: `npm run build`
   - **Build output directory**: `dist`
3. Wait for auto-deploy on each data commit.

---

## Freshness, Context & Retention Policy (`/miner/config.json`)

- **Strict 14-Day Fetch Cutoff (`maxPostAgeDays: 14`)**: Every source filters by original creation date (`sort: 'creation'` on Stack Exchange, `created_at` post-fetch guard across all 10 sources) so years-old bumped threads never burn LLM quota.
- **Richer Ephemeral LLM Context + Engagement Signals**: Up to ~1,200 characters of post body + top 2–3 replies plus vote count, comment count, and solved/accepted-answer status are sent to the LLM during scoring (while stored records in `/public/data/opportunities.json` strip ephemeral fields and keep only `<= 300`-character plain-text excerpts with zero author names).
- **Tiered Board Retention (`retention`)**:
  - Score `< 70` (or `unscored`): retained for **15 days**.
  - Score `70–79`: retained for **21 days**.
  - Score `>= 80`: retained for **30 days** (with a `minRetainedItems: 10` safety floor).

---

## Local Commands

```bash
npm install
npm run dev                  # Static dashboard on http://localhost:3000
npm run build                # Build static site into /dist
npm run miner:dry            # Offline dry-run across all 10 source fixtures
GEMINI_API_KEY=... npm run miner
node --test miner/miner.test.js
npx tsx --test src/utils/radarLogic.test.ts
```

---

## Legal & Data Attribution Note

Bizflaw reads **official public APIs and clean public JSON endpoints only** and performs **no HTML scraping** and **no Reddit ingestion**. Persisted records exclude author usernames, store only **shortened plain-text excerpts (up to 300 characters)** alongside analytical metadata, and link directly back to each original discussion. All original content belongs to its respective authors.
