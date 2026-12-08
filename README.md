# Bizflaw

Bizflaw is a static dashboard and nightly data-mining pipeline that surfaces real organizational and B2B problems from public technical discussions (Stack Exchange, Hacker News, and GitHub Issues) and scores them for consulting and product opportunity.

---

## Click-by-Click Setup Guide (Beginner Friendly)

### 1. Create a GitHub Repository and Upload the Project
1. Sign in to [GitHub](https://github.com) and click **+** (top-right) → **New repository**.
2. Name the repository `bizflaw`, choose **Public** or **Private**, leave all checkboxes unchecked, and click **Create repository**.
3. Upload the project files (including the hidden `.github/workflows/radar.yml` folder):
   - **Using Git locally** (recommended so `.github/` is included):
     ```bash
     git init
     git add .
     git commit -m "Initial Bizflaw dashboard and miner"
     git branch -M main
     git remote add origin https://github.com/<your-username>/bizflaw.git
     git push -u origin main
     ```

### 2. Get a Free Gemini API Key & Add It as a GitHub Secret
1. Open [Google AI Studio](https://aistudio.google.com/) and sign in with your Google account.
2. Click **Get API key** → **Create API key**, then copy the generated key.
3. Back in your GitHub repository, click the **Settings** tab.
4. In the left sidebar, click **Secrets and variables** → **Actions**.
5. Click **New repository secret**.
6. Set **Name** to `GEMINI_API_KEY` (exact spelling), paste your key into **Secret**, and click **Add secret**.
   - *(Note: `GITHUB_TOKEN` is provided automatically by GitHub Actions—you do not need to create it.)*

### 2b. (Optional) Add a Free Groq Fallback Key (`GROQ_API_KEY`) & Stack Exchange Key (`STACKEXCHANGE_KEY`)
Groq is completely optional and is only used automatically as a fallback if Gemini fails, hits rate limits, or runs out of daily quota.

1. Open [Groq Console](https://console.groq.com/) and sign in.
2. Go to **API Keys** → **Create API Key**, copy the generated key.
3. In your GitHub repository, open **Settings** → **Secrets and variables** → **Actions** → **New repository secret**.
4. Set **Name** to `GROQ_API_KEY`, paste your key into **Secret**, and click **Add secret**.
   - If you skip this step, the miner simply skips Groq silently.
5. Optionally, if you register a Stack Apps key, add it as `STACKEXCHANGE_KEY` in the same **Actions** secrets panel to raise Stack Exchange API quota.

### 3. Run the Nightly Miner Workflow Manually
1. In your GitHub repository, click the **Actions** tab.
2. In the left sidebar, click **Bizflaw Nightly Miner**.
3. Click the **Run workflow** dropdown on the right → click the green **Run workflow** button.
4. Wait ~1–2 minutes for the job to finish. When new items are found, the workflow commits updated `/public/data/opportunities.json` and `/miner/seen.json` files back to your repository automatically.
5. After this first manual run, the workflow also runs automatically twice daily via cron (`7 6,18 * * *` UTC).

### 4. Deploy the Static Dashboard on Cloudflare Pages
1. Sign in to the [Cloudflare Dashboard](https://dash.cloudflare.com/) and open **Workers & Pages** → **Create** → **Pages** → **Connect to Git**.
2. Select your `bizflaw` GitHub repository and click **Begin setup**.
3. Configure the build settings with these exact values:
   - **Framework preset**: `Vite` (or `None`)
   - **Build command**: `npm run build`
   - **Build output directory**: `dist`
4. Leave environment variables empty (the frontend is 100% static with no API keys) and click **Save and Deploy**.
5. Whenever the nightly GitHub Action commits fresh data to `/public/data/opportunities.json`, Cloudflare Pages automatically rebuilds and publishes the updated board.

---

## Local Commands

```bash
# Install dependencies
npm install

# Run the static dashboard locally
npm run dev

# Build static site into /dist
npm run build

# Dry-run the miner pipeline using local fixtures (no network, no API keys)
npm run miner:dry

# Run the real miner pipeline (requires GEMINI_API_KEY and/or GROQ_API_KEY env var)
GEMINI_API_KEY=your_key npm run miner

# Run unit tests
node --test miner/miner.test.js
npx tsx --test src/utils/radarLogic.test.ts
```

---

## Customizing Sources & Models (`/miner/config.json`)

All pipeline behavior is controlled from `/miner/config.json`:

- **Providers, Models & Pacing (`llm`)**:
  - `providers`: Ordered list of `{ provider, model }` entries (default: `gemini/gemini-4-hydrogen` → `gemini/gemini-3.1-flash-lite` → `groq/openai/gpt-oss-120b` → `groq/openai/gpt-oss-20b`). Unavailable models are automatically skipped at startup.
  - `maxLlmCallsPerRun`, `itemsPerCall`, `delayBetweenCallsMs`, `maxRetries`, `requestTimeoutMs`, `circuitBreakerThreshold`: Adjust batching, timeouts, and per-model circuit-breaker behavior without changing code.
- **Total Run Time Budget (`totalTimeBudgetMinutes`)**: Stops scoring gracefully if the run approaches the budget (default `8` minutes) and saves collected results.
- **Stack Exchange (`sources.stackexchange`)**: Queries up to `maxSitesPerRun` (default `2`) sites per run rotating daily across `sites` (`serverfault`, `security`, `pm`, `dba`, `softwareengineering`, `workplace`).
- **Hacker News (`sources.hackernews.painPhrases`)**: Edit the search phrases matched against recent Ask HN stories and comments.
- **GitHub (`sources.github.queries`)**: Edit GitHub REST issue search queries targeting enterprise/workflow pain.
- **Scoring Prompt (`/miner/prompt.md`)**: Edit the system instructions used when evaluating items (keeping the JSON schema fields aligned with `/miner/score.js`).

---

## Legal & Data Attribution Note

Bizflaw reads **official public APIs only** (Stack Exchange API, Hacker News Algolia API, and GitHub REST API) and performs **no HTML scraping** and **no Reddit ingestion**. Records exclude author usernames, store only **shortened plain-text excerpts (up to 300 characters)** alongside analytical metadata, and link directly back to each original public discussion. All original discussion content belongs to its respective authors. Before using collected data or derived outputs for any paid or commercial service, review and comply with each upstream platform's current Terms of Service and API license terms.
