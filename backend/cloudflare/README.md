# Private owner API — Musk Signal / Elon Info

The public publication is branded **The Musk Signal** and is hosted at **https://eloninfo.org**. The private Cloudflare Worker is named `musk-signal-owner-api` and is deployed separately from the static Pages site.

The Worker provides passcode authentication, owner-only run controls, delayed one-time runs, private health checks, recent GitHub Actions status, and aggregate readership totals. The public site does not link to the owner console. Its URL is `https://eloninfo.org/owner-console.html`; the API authorization is the security boundary, not the hidden URL or `robots.txt`.

## Existing Cloudflare KV namespace

This project is already configured to use the existing `ADMIN_KV` namespace ID supplied by the owner. Do not replace it unless you intentionally create a different namespace.

## Deploy the Worker from GitHub Actions (no terminal required)

1. In Cloudflare, create an API token from [Cloudflare API Tokens](https://dash.cloudflare.com/?to=/:account/api-tokens). Use the **Edit Cloudflare Workers** permission template and limit it to the account that hosts `eloninfo.org`.
2. Find your Cloudflare Account ID on the account overview page in the Cloudflare dashboard.
3. In GitHub, open [Eloninfo.org repository Actions secrets](https://github.com/ApexModdingProductions/Eloninfo.org/settings/secrets/actions). Add:
   - `CLOUDFLARE_API_TOKEN` — the token you just created.
   - `CLOUDFLARE_ACCOUNT_ID` — your Cloudflare Account ID.
4. Open the repository's **Actions** tab, select **Deploy Musk Signal owner API**, and click **Run workflow**. The workflow deploys from this directory (`backend/cloudflare`) and uses the Wrangler config beside this README.
5. When the deployment succeeds, open Workers & Pages in Cloudflare, select `musk-signal-owner-api`, and copy its `workers.dev` URL.

## Add the private Worker secrets

In Cloudflare, open **Workers & Pages → musk-signal-owner-api → Settings → Variables and Secrets**. Add these as **Secrets**, not plain variables:

- `ADMIN_PASSCODE`: your own strong passphrase (at least 14 characters). Never commit it or send it in chat.
- `SESSION_SECRET`: a unique random secret at least 32 characters long. Generate it with a password manager.
- `GITHUB_TOKEN`: a GitHub fine-grained personal access token scoped only to `ApexModdingProductions/Eloninfo.org`, with **Actions: Read and write** and **Metadata: Read-only** permissions.

The GitHub token is used only by the Worker to start the `daily-briefing.yml` workflow and read recent run status. The Worker never reads or exposes `NVIDIA_API_KEY`.

## Connect the public owner page to the Worker

1. Open `public/site-config.js` in GitHub.
2. Set `window.MUSK_SIGNAL_API_BASE` to the Worker URL you copied, for example `https://musk-signal-owner-api.YOUR-SUBDOMAIN.workers.dev`.
3. Commit the change. Cloudflare Pages will publish it.
4. Visit `https://eloninfo.org/owner-console.html` and sign in with the `ADMIN_PASSCODE` you configured.

The endpoint URL is public configuration. The passcode, session secret, and GitHub token are never written to `site-config.js`.

## Check that it works

Open `https://<your-worker>.workers.dev/api/health` in a browser. It returns JSON saying which secrets are configured (true/false only). Anything `false` needs to be added under Variables and Secrets.

## Backup scheduler

Every five minutes the Worker checks Eastern time. At the top of the midnight and noon hours it asks GitHub to run `daily-briefing.yml` once (marker stored in KV). This covers GitHub's delayed or skipped cron runs. Set `AUTO_EDITIONS = "false"` in `wrangler.toml` to turn it off. The `GITHUB_TOKEN` secret needs **Actions: Read and write**.

## Extra website origins

`https://eloninfo.org` and `https://www.eloninfo.org` are allowed automatically. Add others (for example a Pages preview URL) to `ALLOWED_ORIGINS`, comma separated.

## Security and analytics

- Owner sessions are signed, expire after six hours, and are stored in the current browser tab's `sessionStorage`.
- Failed passcode attempts are rate-limited.
- Public analytics records aggregate daily page/article counts only. It does not store names, emails, raw IP addresses, user-agent strings, or per-person browsing histories.
- The owner console is unlinked and marked noindex. For an additional security layer, place `/owner-console.html` behind Cloudflare Access.
- Keep the GitHub repository private if you do not want the Python source, Worker source, and GitHub Actions run logs to be publicly inspectable. The deployed website remains public through Cloudflare Pages.
