# The Musk Signal (Elon Info)

Elon Musk news at **12:00 AM and 12:00 PM Eastern**, with every story showing **who is covering it and where the coverage leans**. Live at [eloninfo.org](https://eloninfo.org).

## What visitors see

- One **headliner** card, then **six or more** story cards below it (no upper limit; the page loads 12 at a time).
- Every card has a bias block: overall lean, tone toward Musk, a left-to-right bar of the outlets covering it, which side is covering it most, and the outlets themselves.
- Each story page has the full outlet table (lean, tone, framing note, link), AI-flagged loaded wording, and a short briefing.
- Filter by company (Tesla, SpaceX, xAI, Other) and by coverage lean (Left, Center, Right).

## How it works

```text
GitHub Actions (daily-briefing.yml, midnight + noon ET)   <- also kicked by the Worker as a backup
  1. Discover   Google News RSS (one query per outlet across the spectrum) + publisher feeds + GDELT
  2. Cluster    group reports about the same event, one report per outlet
  3. Evidence   resolve Google links to publisher pages, fetch article text and images
  4. Analyse    NVIDIA model writes the summary + bias reading; outlet leans come from a lookup table
  5. Publish    public/data/news.json + public/data/articles/*.json, committed to main
Cloudflare Pages serves public/ (no build command).
Cloudflare Worker (backend/cloudflare) = owner console API, analytics, backup scheduler.
```

### How bias is decided

- **Outlet lean** (Left / Lean Left / Center / Lean Right / Right): a lookup table in `scripts/media_bias.py`, informed by public ratings (AllSides, Ad Fontes, Media Bias/Fact Check). It is an approximation. Outlets not in the table show as **Unrated**, never guessed. Edit the table to disagree with a rating.
- **Coverage split and "covered most by"**: counted from those outlet ratings, so it is deterministic.
- **Overall lean, tone toward Musk, framing note, loaded wording, per-outlet framing**: the NVIDIA model reads the collected headlines and excerpts. Loaded phrases are kept only if they really appear in the supplied text.
- If the AI is down, cards still publish with outlet-based lean and no tone ("Not assessed").

## Setup (already done on your side; for reference)

1. Repo secret `NVIDIA_API_KEY` (Settings > Secrets and variables > Actions).
2. Settings > Actions > General > Workflow permissions: **Read and write**.
3. Cloudflare Pages: build command **blank**, output directory **public**.
4. Worker: secrets `CLOUDFLARE_API_TOKEN` + `CLOUDFLARE_ACCOUNT_ID` in GitHub; `ADMIN_PASSCODE`, `SESSION_SECRET`, `GITHUB_TOKEN` in the Worker. See [backend/cloudflare/README.md](backend/cloudflare/README.md).
5. Put the Worker URL in `public/site-config.js` (`MUSK_SIGNAL_API_BASE`), or paste it on the owner console login the first time.

## Schedule

GitHub cron runs at :17 past hours 4, 5, 6 and 16, 17, 18 UTC. The Python script maps each tick to Eastern time and publishes **once per midnight/noon window**, skipping the rest, so winter/summer time and GitHub delays are both covered. The Worker also dispatches the workflow at the top of each window as a backup. Manual runs (Actions tab or owner console) always run.

## Troubleshooting

| Symptom | Cause / fix |
|---|---|
| Run fails at "Check NVIDIA API and models" with a 401/403 | `NVIDIA_API_KEY` secret is missing or wrong. |
| Warning "model ... is not usable" | The early-access model is down; the script falls back to `nvidia/nemotron-3-super-120b-a12b` automatically. Change `NVIDIA_MODEL` / `NVIDIA_FALLBACK_MODEL` in the workflow if needed. |
| Cards show "Not assessed" tone | AI was unavailable for that run; outlet-based lean is still shown. |
| Push fails in "Commit and publish" | Set Workflow permissions to Read and write. |
| Owner console says it cannot reach the Worker | Open `<worker-url>/api/health`; it lists which secrets are missing. |
| Site shows "first briefing is being prepared" | Run Actions > Daily Musk Signal briefing > Run workflow. |

## Tests

```bash
python -m pip install -r requirements.txt
python -m unittest discover -s tests -v
node --test tests/worker.test.mjs
```
These also run on every push via `.github/workflows/tests.yml`.
