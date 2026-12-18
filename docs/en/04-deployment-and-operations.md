# 04 — Deployment and operations

[Index](../../README.md) · [Português](../pt-BR/04-implantacao-e-operacao.md) · Previous: [Product and experience](03-product-and-experience.md) · Next: [Technical reference](05-technical-reference.md)

## 1. Prerequisites

| Item | Requirement |
|---|---|
| Cloudflare account | The free plan is enough to start (Workers, Durable Objects SQLite and cron) |
| GitHub account | The `site-factory` repository is **private** |
| Node.js | 22.18 or newer, on your computer only |
| Git | Required on the computer/CI so bootstrap can download `redoma/` and `deps/` (the repository does not version them) |
| Domain (optional) | Any domain already hosted on Cloudflare (e.g. `example.com`); without a domain, use `*.workers.dev` |
| Google Cloud account (optional) | Only for Google sign-in |
| AI provider (optional) | OpenAI, OpenRouter, Groq or compatible; only for the builder agent |

> **Important:** never paste tokens or keys into repository files, screenshots, issues or chats. Tokens already exposed must be revoked and replaced.

## 2. Cloudflare token

1. Sign in at `https://dash.cloudflare.com` with the account that owns the domain.
2. Open **My Profile → API Tokens → Create Token**.
3. Use the **Edit Cloudflare Workers** template (covers deploying the Worker and routes) or build a token with:
   - Account → **Workers Scripts: Edit** (required to deploy and store Worker secrets);
   - Account → **Account Settings: Read** (required to validate the account);
   - Zone → **Workers Routes: Edit** (optional, to attach a custom domain);
   - Zone → **Zone: Read** (optional, so the wizard can find zones and DNS records).
4. Copy the value once and store it safely (password manager).
5. The **Account ID** appears in the dashboard URL (`dash.cloudflare.com/<account-id>/...`) or under **Workers & Pages**; the wizard also discovers it from the token.

This token is **not** the Global API Key and must only be used in the local wizard or GitHub Secrets.

## 3. Deploying and configuring: two equivalent ways

The project can be **deployed and configured in two ways**, and the configurator always shows an **environment radio button** to make clear where it is running:

| Environment (radio) | Where it runs | How it deploys | Where you configure | How it handles secrets |
|---|---|---|---|---|
| **Local (localhost)** | Node wizard at `127.0.0.1:4321` on your computer (`node sandbox/setup.ts`) | Validates the Cloudflare token, deploys and stores Worker secrets through the API | Wizard screens and later `/admin` | Credentials stay in memory during the wizard; never in repository files |
| **Cloudflare (Create Application)** | Worker already published by Cloudflare from the connected repository | Cloudflare runs `npm ci`/`npm run deploy` (the build downloads Redoma) | The Worker's own `/setup` page and later `/admin` | You set Worker secrets in the Cloudflare dashboard; `/setup` never asks for a Cloudflare token |

The selected environment **does not change what can be configured** (administrator, password and/or Google sign-in, sites, store, payments, providers): everything lives in SQLite in the Durable Object (or the local database in development). The radio only adapts instructions, fields and the deployment path.

### A. Deploy through the terminal/GitHub Actions (Local environment)

In the repository, under **Settings → Secrets and variables → Actions**, create:

| Name | Content |
|---|---|
| `CLOUDFLARE_API_TOKEN` | Token created in section 2 |
| `CLOUDFLARE_ACCOUNT_ID` | Cloudflare account ID |

Add `.github/workflows/deploy.yml` (file planned for Phase 5; until then use manual/Cloudflare Git deploy):

```yaml
name: deploy
on:
  push:
    branches: [main]
  workflow_dispatch:
jobs:
  deploy:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: "22"
      - run: npm ci
      - run: npm run test
      - run: npm run deploy
        env:
          CLOUDFLARE_API_TOKEN: ${{ secrets.CLOUDFLARE_API_TOKEN }}
          CLOUDFLARE_ACCOUNT_ID: ${{ secrets.CLOUDFLARE_ACCOUNT_ID }}
```

Every push to `main` runs the Redoma tests and only then deploys. `npm ci` runs the `preinstall` script (`scripts/bootstrap.mjs`), which downloads `redoma/` and `deps/` from the public `Moljud-Open-Source/Redoma` repository before installing dependencies.

### B. Deploy through Cloudflare with the connected repository (Cloudflare / Create Application environment)

In the Cloudflare dashboard, under **Workers & Pages → Create → Connect to Git** (Create Application), pick the private `site-factory` repository and keep the suggested deploy command (`npm run deploy`). Cloudflare runs `npm ci` — the `preinstall` (`scripts/bootstrap.mjs`) downloads `redoma/` and `deps/` from the public Redoma repository — and then runs checks/tests before publishing. Nothing needs to run on your computer.

After the first deploy, open `https://<address>/` and click **Configure** (`/setup`) to create the first administrator. The `/setup` page has the **Cloudflare (Create Application)** radio selected and explains where to set Worker secrets in the Cloudflare dashboard. If you prefer the local wizard later, the terminal path still works.

### C. Deploy and configure with the local wizard (Local environment)

```bash
npm install   # downloads Redoma (redoma/ and deps/) via preinstall and installs dependencies
npm run test
node sandbox/setup.ts   # opens the wizard at http://127.0.0.1:4321
```

The wizard starts with the **Local (localhost)** radio selected and asks for: Cloudflare token/Account ID, how to sign in to the backoffice (email and password or Google), panel address and a summary before deploying. For unattended deploy (used by the wizard from the selected environment):

```bash
npm run deploy
```

To run without interactive login:

```powershell
$env:CLOUDFLARE_API_TOKEN = "<token>"
$env:CLOUDFLARE_ACCOUNT_ID = "<account-id>"
npm run deploy
```

The initial address will be `https://site-factory.<your-subdomain>.workers.dev`.

### D. Separate sandbox/staging Worker (optional, recommended)

Besides the production Worker `site-factory`, the project has a separate deployment target for testing and staging:

```bash
npm run deploy:sandbox:check                    # simulates deployment (dry-run); publishes nothing
npm run deploy:sandbox                          # deploys to the separate Worker site-factory-sandbox
npm run deploy:sandbox -- --name meu-worker-testes
npm run deploy:sandbox -- --dry-run             # same as deploy:sandbox:check
npm run secret:sandbox -- list                  # lists sandbox secrets
npm run secret:sandbox -- set FACTORY_MASTER_KEY
npm run secret:sandbox -- set FACTORY_SETUP_TOKEN
npm run secret:sandbox -- remove NAME
```

The default name is derived from the production Worker with the `-sandbox` suffix (it can also be set through `FACTORY_SANDBOX_WORKER_NAME`). The script uses the same code, build and `wrangler.jsonc` as the project and changes only the published Worker name; before deploying, it runs Redoma checks (`deploy:check`, skipped only with `-- --skip-checks`). Each secret value is prompted by Wrangler in the terminal/standard input and never passed as an argument or written to a repository file.

After the first sandbox deploy, add its own secrets (its own `FACTORY_MASTER_KEY`; optional `FACTORY_SETUP_TOKEN`) and open `https://<sandbox-address>/setup` to create the first sandbox administrator.

**Why this is good:**

- **True data and secret isolation:** on Cloudflare each Worker name has its own Durable Object SQLite, its own secrets, its own address (`https://site-factory-sandbox.<your-subdomain>.workers.dev`), administrators, sites, orders, customers, sessions and analytics. Testing in the sandbox cannot put production data or secrets at risk.
- **End-to-end testing without fear:** validate deploy, `/setup`, login, store, checkout, webhooks, Google OAuth and schema/migration changes in an environment that matches production without touching real data.
- **No VPS and no new repository:** it remains a Cloudflare Worker from the same project, deployed by the same flow; free-plan limits still apply to your Cloudflare account as a whole.
- **`workers.dev` is enough:** no extra domain is needed for testing.
- **It is not the payment `mode: sandbox`:** the per-site mode (`sandbox`/`production`) switches the provider environment and that site's credentials, but does not isolate database, secrets or sessions; the separate Worker provides that isolation.

**Caveats:**

- The environment radio in section 3 defines how you configure (Local × Cloudflare Create Application); the sandbox Worker is a separate deployment target. Production remains `npm run deploy`.
- To test experimental code, run `npm run deploy:sandbox` from the branch/worktree containing that code (by default the script deploys the current directory contents).
- In Google Cloud, also register `https://<sandbox-address>/auth/google/callback`; for payment providers, use the sandbox webhook URL and credentials (the `/api/payments/webhook/<provider>/<siteId>` URL shown in the sandbox backoffice) — never point a sandbox webhook at the production address.
- The script refuses to deploy if `wrangler.jsonc` declares R2 (`r2_buckets`), because the same bucket would be shared with production; the MVP does not use R2. If the app starts using files, the sandbox will need its own bucket.
- Sandbox secrets are independent: rotating or revoking one in the sandbox does not affect production (and vice versa). For full isolation, use a sandbox-only `FACTORY_MASTER_KEY`; it only needs to stay stable inside the sandbox.
- The local wizard (Phase 4), once implemented, will reuse the same naming/target functions and may offer a Sandbox option; until then, use the commands above.

## 4. Worker secrets

| Name | Purpose | Where it lives | Set by |
|---|---|---|---|
| `CLOUDFLARE_API_TOKEN` | Deploy through GitHub Actions | GitHub Secrets | You (GitHub UI) |
| `CLOUDFLARE_ACCOUNT_ID` | Identify the account at deploy time | GitHub Secrets | You |
| `FACTORY_MASTER_KEY` | Encrypt/decrypt credentials stored in the database (AI, Google, customer Google and payment providers) | Worker secret | Local wizard (random) or you (Cloudflare dashboard in Create Application mode) |
| `FACTORY_SETUP_TOKEN` | Protect creation of the first administrator | Worker secret | Local wizard (random) or you |
| `ai_api_key_enc` | AI provider key, encrypted with AES-GCM | Database (`settings`) | Backoffice → AI and context |
| `google_client_secret_enc` | Google OAuth Client Secret, encrypted | Database (`settings`) | Wizard/Settings |
| `site_payments.credentials_enc` | Payment provider credentials per site (e.g. access token, secret key, webhook secret), encrypted per site | Database (`site_payments`) | Backoffice → Site → Store and payments (per site) |

None of them goes into the repository. The local wizard uses the Cloudflare token in memory only; afterwards you may revoke it if you are not using GitHub Actions. Payment credentials are **not Worker secrets**: each site keeps its own, encrypted with `FACTORY_MASTER_KEY`, and money goes to the provider account configured for that site.

**Master key warning:** if `FACTORY_MASTER_KEY` is lost or replaced, encrypted credentials in the database (AI, Google and payments for every site) become unreadable and must be entered again. Keep it in your password manager.

## 5. First administrator

- **In the local wizard (Local environment):** it generates the secrets, creates the administrator and, if you chose Google, stores encrypted Client ID/Secret; at the end it opens `/admin`.
- **In Cloudflare mode (Create Application):** deploy the Worker, add `FACTORY_MASTER_KEY` (and optionally `FACTORY_SETUP_TOKEN`) under **Workers & Pages → site-factory → Settings → Variables and Secrets**, open `https://<address>/setup` and create the administrator with email and password and/or Google. If `FACTORY_SETUP_TOKEN` is set, creation requires the token; without it, `/setup` works only while no administrator exists and is locked afterwards.

Once the first administrator exists, `/setup` never creates another. Under **Settings → Administrators** the administrator can add others (with password and/or Google), remove them (never themselves or the last one) and reset passwords. Every administrator can sign in with password and with Google when both are available.

## 6. Custom domain

| Scenario | What to do |
|---|---|
| **`workers.dev`** | Nothing; HTTPS already works |
| **Subdomain** (e.g. `factory.example.com`) | Cloudflare dashboard → **Workers & Pages → site-factory → Settings → Domains & Routes → Add → Custom Domain**; enter the subdomain. Cloudflare creates DNS and the certificate. The wizard does this through the API if the token allows |
| **Apex domain** (`example.com`) | Same path using the root domain. First check **DNS → Records** for `A`, `AAAA` or `CNAME` records pointing to another site; the wizard lists what it finds and asks for confirmation. Cloudflare only attaches the domain to the Worker if conflicting records are removed/replaced |
| **Domain not on Cloudflare** | Add the domain to Cloudflare (free plan) and change nameservers at the registrar; until propagation, use `workers.dev` |

The same Worker serves the backoffice (`/admin`), sites (`/s/<slug>`) and the primary site (`/`) on any attached address.

For a created site to use its own dedicated domain in the future, the domain must be attached to the Worker and the hostname associated with the site in the database (planned evolution; in the MVP sites live at `/s/<slug>` and one primary at `/`).

## 7. Google sign-in (optional)

1. Open `https://console.cloud.google.com` and create/select a project.
2. Under **APIs & Services → OAuth consent screen**, configure the consent screen (external type, basic data). For testing, add your email as a test user.
3. Under **Credentials → Create credentials → OAuth client ID → Web application**.
4. Under **Authorized redirect URIs**, add exactly:
   `https://<chosen-address>/auth/google/callback`
5. Copy **Client ID** and **Client Secret**.
6. Enter them on Screen 2 of the wizard (“Sign in with Google”) or later in **Settings → Account and login** in the backoffice.
7. Sign in at `https://<address>/admin/login` → **Sign in with Google**. The authenticated email must match the registered administrator. The same Client ID/Secret serves Google sign-in for store customers (when the administrator enables it per site); the OAuth `state` records the purpose (admin or customer) and the site, and a customer sign-in never opens an administrative session.

Email and password sign-in stays active as emergency access. To make the callback work on another address/domain, register the new URI in Google Cloud. The callback address is single (`/auth/google/callback`) for both administrators and customers.

## 8. AI provider (optional)

In the backoffice, **AI and context → AI connection**:

| Provider | Base URL (preset) | Example model |
|---|---|---|
| OpenAI | `https://api.openai.com/v1` | `gpt-4o-mini` |
| OpenRouter | `https://openrouter.ai/api/v1` | pick a model from the catalog |
| Groq | `https://api.groq.com/openai/v1` | pick a model from the catalog |
| Custom | URL of a service compatible with `/chat/completions` | according to the service |

Save the key, click **Test connection** and tune prompt/model/context. `FACTORY_MASTER_KEY` must exist; without it the key is not stored.

## 9. Security and privacy

- **Administrator and customer passwords:** PBKDF2-SHA256 hash, random per-account salt, never plain text.
- **Sessions:** random 32-byte token; database stores SHA-256; cookie `HttpOnly; Secure (on HTTPS); SameSite=Lax`; 7-day expiry; logout revokes. Admin sessions use `Path=/`; customer sessions use `Path=/s/<slug>`, isolated per site.
- **Brute force:** 8 failures per email trigger a temporary lock; messages do not reveal whether the email exists.
- **CSRF:** `X-Factory-CSRF: 1` required on mutations; `Origin` checked when present.
- **XSS:** HTML output escaped; URLs validated; no user content through `innerHTML` in the backoffice.
- **Database secrets:** AES-GCM 256-bit; key derived via SHA-256 from `FACTORY_MASTER_KEY`; random 12-byte IV per value; never returned by the API. Covers AI key, Google Client Secret and per-site payment credentials.
- **Payments:** the Factory never collects or stores card data; it uses the provider's hosted checkout; credentials are per site and money goes to that site's provider account; prices, stock, coupon and shipping are recalculated on the server; webhooks verify signature/token and are idempotent (`provider + event_id`).
- **AI:** only briefing, name/model and instructions are sent to the provider; no Cloudflare keys or administrator data are sent.
- **Analytics:** no cookies, no stored IP, no third-party scripts; stores site, path, day, country, device and referrer hostname; 365-day retention cleaned by cron.
- **Data:** stored in the Durable Object SQLite on the account owner's Cloudflare account. The operator is the data controller; visitors should be informed on a privacy page of published sites (recommended for production).
- **Customers (privacy/LGPD):** keep only the name, email, phone and address needed for the order/account; allow account and personal data deletion upon the data subject's request; guest orders are not deleted when the customer mode changes.
- **Deletion:** deleting a site removes the record, its products, coupons, customers, orders and views; deleting a customer/administrator account upon request is done through the panel or a dedicated routine (future evolution).

## 10. Daily operations

- **Daily cron (03:00 UTC):** removes expired sessions (admin and customer), old login attempts, expired OAuth states and views older than 365 days.
- **Logs:** Cloudflare → Workers & Pages → site-factory → Logs. The app never logs secrets; AI errors are stored without the key; webhook payloads are stored without exposing secrets.
- **Backup:** in production data lives in the Durable Object. The MVP does not have automatic export yet; before major changes, export/back up through the Cloudflare dashboard or your own routine (backup/restore is on the roadmap). In local development, `.data/` and `.dev.vars` stay out of Git and `.data/` is what you copy for backup.
- **Updates:** the repository holds only the Factory; the Redoma engine is downloaded on `npm install`/`npm ci` (bootstrap) and updated by `npm run update` (user decision). Payment adapters are downloaded on demand by their own script (`scripts/payments.mjs`) and **a new adapter requires a new build/deploy**; changing an already installed provider, environment or credentials needs no deploy. See [Repositories, versions and updates](06-repositories-and-updates.md) and [Store, payments and customers](07-store-and-payments.md).
- **Secret rotation:** changing the Cloudflare token or AI key in the panel/wizard needs no code change; changing `FACTORY_MASTER_KEY` requires re-entering encrypted credentials (AI, Google and payments for every site).

## 11. Costs and limits

| Resource | Free plan | Note |
|---|---|---|
| Requests | 100,000/day | Enough for tens of thousands of monthly visits |
| CPU | 10 ms per request | Login uses PBKDF2; site generation waits on network |
| Cron Triggers | 5 per account | We use 1 (03:00 UTC) |
| SQLite (Durable Object) | 5 GB storage | Automatic cleanup of old analytics |
| R2 (files) | Must be enabled and may require a card | **Not used in the MVP** |
| AI | Paid by the provider | Varies with model and usage; track under AI and context |
| Payments | Fees and payout schedules of each provider | Charged on the provider account configured per site; the Factory does not intermediate money |

## 12. Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| Deploy fails with “No Cloudflare credentials” | Token/Account ID missing from environment or Secrets | Check `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`; in Actions, check Settings → Secrets |
| Invalid token in the wizard | Token copied incompletely or revoked | Generate a new token in API Tokens; check scopes |
| “Unauthorized” when binding domain | Token lacks Workers Routes/DNS | Add permissions or attach the domain from the dashboard |
| `FACTORY_MASTER_KEY` missing when saving AI key | Secret not set on the Worker | `npm run secret set FACTORY_MASTER_KEY` (local) and add it in Cloudflare dashboard for production; or use the wizard |
| “AI key rejected” | Wrong/revoked key or no credit | Save a new key; check credits at the provider |
| “Model or address not found” | Wrong base URL or model | Check preset (must end in `/v1`, without `/chat/completions`) and model name |
| 429 on sign-in | 8 failed attempts | Wait 15 minutes or use the right email/password |
| Site at `/s/<slug>` returns 404 | Site is still a draft | Open it in the backoffice and click Publish |
| Apex domain shows an old site | Conflicting DNS record | Remove/replace the record and attach the Custom Domain to the Worker |
| `/setup` locked | An administrator already exists | Sign in at `/admin/login`; admin password recovery is still a future evolution (no direct database password reset supported) |
| Payment credentials do not save | `FACTORY_MASTER_KEY` missing on the Worker | Set the secret (`npm run secret set FACTORY_MASTER_KEY` locally and in the Cloudflare dashboard in production) |
| Payment webhook returns 401/403 | Invalid signature/token or wrong webhook URL in the provider dashboard | Copy the `/api/payments/webhook/<provider>/<siteId>` URL again from Store and payments and check the webhook secret |
| Order stays pending after payment | Webhook did not arrive or adapter did not recognize the event | Check the order's events/logs in the panel and the webhook registration at the provider; confirm the adapter is installed |
| Provider shows as “not installed” | Adapter was not downloaded at build time | Run `node scripts/payments.mjs add <id>`, generate a new build/deploy and select the provider in the panel |
| `npm install` does not download `redoma/` and `deps/` | Missing Git, no internet or invalid `updateFrom` | Install Git, check the connection and `package.json` → `redoma.updateFrom`; run `npm run bootstrap` |
| Tests on Windows fail with `EPERM` on the temp folder | Local runtime cleanup on Windows (Redoma) | Known engine issue on Windows; report/update Redoma; app tests still run before cleanup |

## 13. Go-live checklist

- [ ] Private repository created with code/docs pushed
- [ ] `npm install` finished with `redoma/` and `deps/` downloaded (bootstrap) and `npm run test` green
- [ ] Cloudflare token with required scopes and Account ID in GitHub Secrets
- [ ] `FACTORY_MASTER_KEY` and `FACTORY_SETUP_TOKEN` stored on the Worker
- [ ] Administrator created and login tested
- [ ] Automatic deploy tested (push → green Actions)
- [ ] Chosen address tested (`/healthz` and `/admin`)
- [ ] First site created, previewed and published
- [ ] AI agent (if used) with key saved, tested and context tuned
- [ ] Analytics checked after opening the published site
- [ ] Store configured (simple checkout or full store), customer mode chosen and products/coupons/shipping created when applicable
- [ ] Payment provider installed, selected in the panel with credentials saved, webhook registered and tested in sandbox
- [ ] Test purchase completed and order updated by the webhook; customer account tested when enabled
- [ ] Domain (if used) attached and HTTPS active
- [ ] Previously exposed tokens revoked
