# Upload the clean Musk Signal project to GitHub (no terminal)

This guide replaces the contents of your **existing** `ApexModdingProductions/Eloninfo.org` repository while keeping the repository itself and its saved GitHub secrets.

## Before you begin

- Keep the repository named `ElonInfo` and keep its `main` branch.
- Do **not** delete the GitHub repository itself.
- Do **not** delete the `NVIDIA_API_KEY` secret. It is stored separately in GitHub Settings and is not part of the files in this package.
- Make the repository **Private** first so newsroom source and workflow logs are not public. The published website stays public at `https://eloninfo.org`.

Useful pages:

- [Open the Eloninfo.org repository](https://github.com/ApexModdingProductions/Eloninfo.org)
- [Open repository visibility settings](https://github.com/ApexModdingProductions/Eloninfo.org/settings)
- [Open repository Actions secrets](https://github.com/ApexModdingProductions/Eloninfo.org/settings/secrets/actions)
- [Download GitHub Desktop](https://desktop.github.com/)

## Recommended replacement method: GitHub Desktop

This is safer than trying to delete dozens of files one at a time in the GitHub website.

1. Install and open [GitHub Desktop](https://desktop.github.com/) and sign in to the GitHub account that owns `ApexModdingProductions/Eloninfo.org`.
2. Choose **File → Clone repository**. Select `ApexModdingProductions/Eloninfo.org`, choose a folder on your computer, and click **Clone**.
3. Download and extract this clean-start ZIP into a separate folder. The extracted folder should contain `.github`, `backend`, `public`, `scripts`, `tests`, `README.md`, and `requirements.txt`.
4. In File Explorer, open the cloned `ElonInfo` folder. Turn on **View → Show → Hidden items** so you can see the hidden `.git` folder and the new `.github` folder.
5. Delete the old files and folders from the cloned `ElonInfo` folder, but **keep the hidden `.git` folder**. Do not delete the `.git` folder; it keeps the local folder connected to your existing GitHub repository.
6. Copy all files and folders from the extracted clean ZIP into the cloned `ElonInfo` folder. Include the hidden `.github` folder. Do not copy any `.git` folder from the ZIP (the ZIP does not contain one).
7. Return to GitHub Desktop. It should show many changed, added, and deleted files. Enter the summary `Replace with clean Musk Signal newsroom` and click **Commit to main**.
8. Click **Push origin**. This uploads the clean project to the existing repository.

The old generated article files are intentionally not included. The new `public/data/news.json` starts empty so the first new briefing creates a fresh edition.

## Keep the Cloudflare Pages site pointed at the right folder

After the GitHub upload, open [Cloudflare Workers & Pages](https://dash.cloudflare.com/?to=/:account/workers-and-pages), select the existing **ElonInfo** Pages project, then open **Settings → Builds & deployments → Build configuration**.

Set:

| Setting | Value |
|---|---|
| Production branch | `main` |
| Root directory | repository root (blank or `/`) |
| Build command | **Leave completely blank** |
| Build output directory | `public` |

Remove the old `pip install -r requirements.txt` and `npx wrangler deploy` commands from Pages. Pages only publishes the static `public/` folder. The newsroom Python and private API deploy through separate GitHub Actions workflows.

## What to run after upload

1. In GitHub, open **Actions → Daily Musk Signal briefing → Run workflow** to create the first edition.
2. After the public site deploys, check [https://eloninfo.org](https://eloninfo.org).
3. The image-only refresh workflow is **Actions → Refresh Musk Signal Images → Run workflow**.
4. The private Worker deploy is **Actions → Deploy Musk Signal owner API → Run workflow**. Before running it, follow `backend/cloudflare/README.md` to add `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` secrets.

The existing `ADMIN_KV` namespace ID you supplied is already in `backend/cloudflare/wrangler.toml`. Do not create another KV namespace unless you intentionally want to change it.
