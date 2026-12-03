# The Musk Signal — Elon Info

**Public brand:** The Musk Signal  
**Project / domain identity:** Elon Info · [eloninfo.org](https://eloninfo.org)  
**Private backend Worker:** `musk-signal-owner-api`

This repository is a clean, source-led Elon Musk news publication. Visitors see only the editorial website. The newsroom engine, automation, tests, and Cloudflare Worker source are kept outside the `public/` directory so Cloudflare Pages publishes only the public site.

## Clean repository layout

```text
.
├── public/                         # The only directory deployed by Cloudflare Pages
│   ├── index.html                  # Public Musk Signal front page
│   ├── article.html                # Full story pages
│   ├── archive.html                # Searchable story archive
│   ├── owner-console.html          # Unlinked, passcode-protected owner page
│   ├── styles.css                  # Original Musk Signal visual system (preserved)
│   ├── styles-newsroom.css         # Articles, images, cards, archive styling
│   ├── app.js / article.js / archive.js
│   ├── owner-console.js / owner-console.css
│   ├── site-config.js / analytics.js
│   ├── assets/                     # Brand art, fallbacks, cached WebP images
│   └── data/                       # Published index and individual article JSON
├── scripts/                        # Private Python news and image workers
├── backend/cloudflare/              # Private owner API Worker source/config
├── .github/workflows/               # Newsroom, image refresh, Worker deployment
├── tests/                           # Python and Worker tests
└── requirements.txt
```

There is intentionally **no** `settings.html`, no owner-console link in the public navigation, and no root-level `wrangler.toml`. The Worker has its own Wrangler configuration at `backend/cloudflare/wrangler.toml`.

## Important: clean-start upload

1. Keep the existing GitHub repository `ApexModdingProductions/ElonInfo` and its `main` branch.
2. You can remove the old tracked files and upload the contents of this package. Upload the ZIP's **contents**, not the ZIP file itself. The repository root must contain `.github/`, `backend/`, `public/`, `scripts/`, `tests/`, and `requirements.txt`.
3. GitHub repository secrets are stored in repository settings, not in the files. Deleting/replacing repository files does **not** delete your existing `NVIDIA_API_KEY` secret. Do not remove or expose it.
4. The new `public/data/news.json` starts empty intentionally. The first successful newsroom run creates fresh stories and article JSON. Old generated stories from the previous repository are not carried into this clean start.

## Cloudflare Pages configuration — important

Your existing Cloudflare Pages project is **ElonInfo**, serving the domain `https://eloninfo.org`. Keep that project and its custom domain. After replacing the GitHub files, open Cloudflare:

[Open Cloudflare Workers & Pages](https://dash.cloudflare.com/?to=/:account/workers-and-pages)

Select the **ElonInfo Pages project → Settings → Builds & deployments → Build configuration** and set:

| Setting | Value |
|---|---|
| Framework preset | None / no framework |
| Production branch | `main` |
| Root directory | `/` (repository root / leave blank if blank means root) |
| Build command | **Blank — remove `pip install -r requirements.txt` and `npx wrangler deploy`** |
| Build output directory | `public` |

This is a static HTML/CSS/JavaScript site; Pages does not need a Python or Wrangler build command. The Python dependencies are installed inside GitHub Actions for the newsroom. The private API Worker is deployed separately by the `Deploy Musk Signal owner API` GitHub workflow. Cloudflare's documentation says to leave the build command blank when no build step is required and to deploy the configured output directory. See [Pages build configuration](https://developers.cloudflare.com/pages/configuration/build-configuration/) and [Pages Git integration](https://developers.cloudflare.com/pages/get-started/git-integration/).

**Do not put `npx wrangler deploy` in the Pages build command.** That was the source of the earlier `src/index.js` deployment error. The only Wrangler config is in `backend/cloudflare/`, used by its separate workflow.

## GitHub Actions setup

Open [Repository Actions secrets](https://github.com/ApexModdingProductions/ElonInfo/settings/secrets/actions). Keep the existing secret:

- `NVIDIA_API_KEY` — already used by the newsroom. Leave it as-is.

If GitHub asks, enable Actions for the repository. In **Settings → Actions → General → Workflow permissions**, allow workflows to have read and write permissions so the news and image workflows can commit generated public data and images.

### First edition

1. Open the repository's **Actions** tab.
2. Select **Daily Musk Signal briefing**.
3. Click **Run workflow** on `main`.
4. The Python newsroom discovers current reports, groups related coverage, and processes individual story case studies sequentially.
5. The workflow publishes `public/data/news.json`, `public/data/articles/*.json`, and locally cached images under `public/assets/news/`.

After the first successful run, Cloudflare Pages automatically publishes the updated `public/` output from the main branch.

### Publishing schedule

The workflow is scheduled twice daily at midnight and noon in `America/New_York`. It uses UTC cron triggers for both Eastern Standard Time and Eastern Daylight Time, then checks the New York timezone in Python. GitHub may delay scheduled jobs; exact-to-the-minute execution is not guaranteed.

The run targets up to seven new full articles (one lead story plus six supporting cards), uses recent archive stories where available, and retains older articles. If the initial clean run cannot find seven evidence-supported stories, the site displays the available stories rather than inventing filler.

### Article standard

Each full article targets approximately 1,400–1,700 words over 8–10 substantive sections, with a 1,200-word minimum. The AI must not pad thin reporting; weakly supported candidates are skipped. Sources and publication dates are included in each article. “Corroborated” is reserved for at least two distinct publisher domains represented in the supplied source set; this is automated triage, not a guarantee of truth.

### Image refresh without AI

After stories have been published, open **Actions → Refresh Musk Signal Images → Run workflow**. This repairs publisher-image URLs, downloads usable images as optimized local WebP files, updates article image metadata, and uses category artwork when a publisher blocks or lacks a usable image. It does not call NVIDIA.

## Private owner console deployment

The owner page is `https://eloninfo.org/owner-console.html`. It is intentionally absent from public navigation. The actual controls and diagnostics require a passcode-protected session from the Cloudflare Worker. Follow [backend/cloudflare/README.md](backend/cloudflare/README.md) for the GUI-first Worker deployment steps.

In brief:

1. Create a Cloudflare API token using the **Edit Cloudflare Workers** template and find your Cloudflare Account ID.
2. Add GitHub Actions secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`.
3. Run **Actions → Deploy Musk Signal owner API → Run workflow**.
4. In the Cloudflare Worker settings, add secret values `ADMIN_PASSCODE`, `SESSION_SECRET`, and `GITHUB_TOKEN`.
5. Set `window.MUSK_SIGNAL_API_BASE` in `public/site-config.js` to the deployed Worker `workers.dev` URL and commit it.
6. Sign in at `/owner-console.html`.

Your existing `NVIDIA_API_KEY` is separate and is never used by the owner Worker.

## Privacy recommendation

Because this project has private owner operations and GitHub Actions logs, make the GitHub repository **Private** before uploading this clean package. This does not make the publication private: Cloudflare Pages will continue serving the public website at `eloninfo.org`, and Cloudflare Pages Git integration supports private GitHub repositories. Open [Repository Settings → General](https://github.com/ApexModdingProductions/ElonInfo/settings), scroll to **Danger Zone → Change repository visibility**, choose **Make private**, and confirm. Keep the repository private so Python source, Worker source, workflow files, and operational run logs are not publicly browsable.

The owner console is not in public navigation and has no stored passcode in its HTML or JavaScript. `robots.txt` is not a security feature; the Worker API enforces authentication. Cloudflare Access can be added as an extra gate if desired.

## Run tests

```bash
python -m pip install -r requirements.txt
python -m unittest discover -s tests -v
node --test tests/worker.test.mjs
```

The GitHub Actions newsroom has bounded fetch/API timeouts and a fixed overall Python processing budget. One malformed model response is repaired once; if that candidate still fails, the run records the failure and continues to the next story.
