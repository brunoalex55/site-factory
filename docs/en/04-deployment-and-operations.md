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

The selected environment **does not change what can be configured** (administrator, password and/or Google sign-in, sites, AI agent etc.): everything lives in SQLite in the Durable Object (or the local database in development). The radio only adapts instructions, fields and the deployment path.

### A. Deploy through the terminal/GitHub Actions (Local environment)

In the repository, under **Settings → Secrets and variables → Actions**, create:

| Name | Content |
|---|---|
| `CLOUDFLARE_API_TOKEN` | Token created in section 2 |
| `CLOUDFLARE_ACCOUNT_ID` | Cloudflare account ID |

The repository already includes `.github/workflows/deploy.yml` with the flow below (also available under **Actions → deploy → Run workflow**):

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

After the first deploy, open `https://<address>/` (or `/setup`) to create the first administrator. The `/setup` page has the **Cloudflare (Create Application)** radio selected and explains where to set Worker secrets in the Cloudflare dashboard. It writes the configuration to the already deployed Worker's own SQLite database, without asking for a Cloudflare token in the browser. If you prefer the local wizard later, the terminal path still works.

### C. Deploy and configure with the local wizard (Local environment)

```bash
npm install   # downloads Redoma (redoma/ and deps/) via preinstall and installs dependencies
npm run test
npm run setup   # same as node sandbox/setup.ts; opens the wizard at http://127.0.0.1:4321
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

- **True data and secret isolation:** on Cloudflare each Worker name has its own Durable Object SQLite, its own secrets, its own address (`https://site-factory-sandbox.<your-subdomain>.workers.dev`), administrators, sites, sessions and analytics. Testing in the sandbox cannot put production data or secrets at risk.
- **End-to-end testing without fear:** validate deploy, `/setup`, login, Google OAuth and schema/migration changes in an environment that matches production without touching real data.
- **No VPS and no new repository:** it remains a Cloudflare Worker from the same project, deployed by the same flow; free-plan limits still apply to your Cloudflare account as a whole.
- **`workers.dev` is enough:** no extra domain is needed for testing.

**Caveats:**

- The environment radio in section 3 defines how you configure (Local × Cloudflare Create Application); the sandbox Worker is a separate deployment target. Production remains `npm run deploy`.
- To test experimental code, run `npm run deploy:sandbox` from the branch/worktree containing that code (by default the script deploys the current directory contents).
- In Google Cloud, also register `https://<sandbox-address>/auth/google/callback`.
- The script refuses to deploy if `wrangler.jsonc` declares R2 (`r2_buckets`), because the same bucket would be shared with production; the MVP does not use R2. If the app starts using files, the sandbox will need its own bucket.
- Sandbox secrets are independent: rotating or revoking one in the sandbox does not affect production (and vice versa). For full isolation, use a sandbox-only `FACTORY_MASTER_KEY`; it only needs to stay stable inside the sandbox.
- The local wizard reuses the same naming/target functions and offers a **Sandbox / staging** option on screen 1; the commands above remain available, and the wizard never uses the production name.

### E. Moljud component orchestrator (optional)

The local wizard (`npm run setup`) also works as a **Moljud component orchestrator**: you choose which stack components to publish and the wizard walks through clone, install, deploy, secrets and health check for each one. It is **optional**: deploying only **Redoma (engine) + Site Factory** keeps working exactly as described in sections A to D; not selecting other components changes nothing in the current flow.

**Component catalog and presets**

| Component | Role | Dependencies / notes |
|---|---|---|
| **Redoma** (engine) | Shared engine for Site Factory and base for the other components | Included automatically as the engine whenever any component is selected |
| **Site Factory** | This repository: `/admin` backoffice, sites and analytics | Depends on Redoma; keeps administrator creation and domain attachment through the wizard |
| **Chancela** | Central login/SSO for the Moljud apps | **Required** by task-manager, finance-manager and moljud-research; sign-in through Google OAuth |
| **task-manager** | Task management | Depends on Chancela (SSO) |
| **finance-manager** | Finance management | Depends on Chancela (SSO); accepts an optional `RESEND_API_KEY` for email |
| **moljud-research** | Research/files | Depends on Chancela (SSO); requires R2 with bucket `research-files` |

Presets available on the selection screen:

- **Redoma + Site Factory only** — default flow without the other components.
- **Consultancy site + Chancela** — Site Factory (for the editorial consultancy site) and Chancela.
- **Full Moljud stack** — all components.
- **Custom** — the user checks/unchecks components; mandatory dependencies (Chancela and Redoma) are pulled in and shown automatically.

**Publishing rules**

- Each repository is published as a **separate Worker** (never a monorepo nor a code copy), with its **own URL, Durable Object/SQLite database and secrets**. Changing or redeploying one component shares no database or secrets with the others.
- Publishing order is **topological**: Chancela is deployed before the apps that depend on it; Redoma is handled as the engine and included automatically.
- Site Factory can still be deployed on its own (preset “Redoma + Site Factory only”) or together with the rest of the stack.

**Flow per component**

For each selected component, the wizard runs and records these steps:

1. **Clone** the repository into `.data/orchestrator/<component>/` — a local folder **ignored by Git** (nothing is committed to the Factory repository).
2. **`npm install`** in the clone, downloading dependencies (and Redoma via bootstrap where applicable).
3. **Worker name adjustment** when needed (`npm run rename`), so it does not clash with existing Workers.
4. **`npm run deploy`** to publish that component's Worker.
5. **Store secrets through the Cloudflare API** (the secrets of that component's Worker).
6. **Health check** at `GET /healthz` on the published address, with a green/red result per component.

**Site Factory** keeps the documented behavior: the wizard creates the first administrator (`POST /api/setup`) and tries to attach the chosen custom domain, exactly as in sections A to D.

**Secrets and integrations**

| Where | Name | Purpose |
|---|---|---|
| Chancela | `CHANCELA_INTERNAL_AUTH_TYPE` | Chancela internal authentication type |
| Chancela | `CHANCELA_GOOGLE_CLIENT_ID` | Google OAuth Client ID used for Chancela sign-in |
| Chancela | `CHANCELA_GOOGLE_CLIENT_SECRET` | Google OAuth Client Secret for Chancela |
| Chancela | `CHANCELA_FIRST_ROOT_EMAIL` | Initial root email that signs in through Google OAuth |
| Apps (task-manager, finance-manager, moljud-research) | `CHANCELA_URL` | Public URL of the Chancela Worker |
| Apps | `CHANCELA_API_KEY` | `chk_…` credential created in the Chancela dashboard for each app |
| finance-manager (optional) | `RESEND_API_KEY` | Email sending through Resend |
| moljud-research | R2 bucket `research-files` | Research file storage (app requirement) |

- The wizard collects values in memory and stores secrets directly on the Worker through the **Cloudflare API/secrets**. **Nothing is written into repository files**; clones live only in `.data/orchestrator/`, which is gitignored.
- **Chancela sign-in is through Google OAuth**: Google credentials (Client ID/Secret) must be created manually in Google Cloud. The wizard does not create Google Cloud projects, credentials or users.
- **Moljud Research requires R2**, with the `research-files` bucket created and enabled in the Cloudflare account. The wizard does not create or enable the bucket.

**Failure tolerance and resume**

- Progress is shown **per component and per step** (clone, install, deploy, secrets, health check).
- A failure is **isolated to that component**: whatever was already published is not undone or deleted, and the other components proceed where possible (respecting dependencies).
- The **“Resume publishing”** button reuses completed steps (clone, deploy, secrets etc.) and continues only from the pending point, without redoing everything.
- At the end, the wizard shows the **result per component** (status, address and health check) and a **manual steps checklist** with what still depends on the user.

**Unavoidable manual steps**

The orchestrator **does not automate** the Chancela dashboard or Google Cloud. After deployment, these steps remain manual:

1. Sign in to **Chancela** with the root email through **Google OAuth** (completing consent in Google).
2. In the Chancela dashboard, register the **apps/sites** (task-manager, finance-manager, moljud-research and, if used, Site Factory itself as a site) and **copy each `chk_…` credential**.
3. Store `CHANCELA_API_KEY` on the app Workers — through the wizard (entering the credential) or Cloudflare secrets — and make sure `CHANCELA_URL` is correct in each app.
4. Create and enable the **R2 bucket `research-files`** for moljud-research.
5. In Site Factory, open `/admin` and create the **editorial site** (**Editorial consultancy** or **Consultancy** template) with the desired content.

Everything else is handled by the wizard: clone, install, rename when needed, Worker deployment, secret storage and `/healthz` health check per component.

## 4. Worker secrets

| Name | Purpose | Where it lives | Set by |
|---|---|---|---|
| `CLOUDFLARE_API_TOKEN` | Deploy through GitHub Actions | GitHub Secrets | You (GitHub UI) |
| `CLOUDFLARE_ACCOUNT_ID` | Identify the account at deploy time | GitHub Secrets | You |
| `FACTORY_MASTER_KEY` | Encrypt/decrypt credentials stored in the database (AI and Google) | Worker secret | Local wizard (random) or you (Cloudflare dashboard in Create Application mode) |
| `FACTORY_SETUP_TOKEN` | Protect creation of the first administrator | Worker secret | Local wizard (random) or you |
| `ai_api_key_enc` | AI provider key, encrypted with AES-GCM | Database (`settings`) | Backoffice → AI and context |
| `google_client_secret_enc` | Google OAuth Client Secret, encrypted | Database (`settings`) | Wizard/Settings |

None of them goes into the repository. The local wizard uses the Cloudflare token in memory only; afterwards you may revoke it if you are not using GitHub Actions.

**Master key warning:** if `FACTORY_MASTER_KEY` is lost or replaced, encrypted credentials in the database (AI and Google) become unreadable and must be entered again. Keep it in your password manager.

## 5. First administrator

- **In the local wizard (Local environment):** it generates the secrets, creates the administrator and, if you chose Google, stores encrypted Client ID/Secret; at the end it opens `/admin`.
- **In Cloudflare mode (Create Application):** deploy the Worker, add `FACTORY_MASTER_KEY` (and optionally `FACTORY_SETUP_TOKEN`) under **Workers & Pages → site-factory → Settings → Variables and Secrets**, open `https://<address>/setup` and create the administrator with email and password and/or Google. If `FACTORY_SETUP_TOKEN` is set, creation requires the token; without it, `/setup` works only while no administrator exists and is locked afterwards.

Once the first administrator exists, `/setup` never creates another. Under **Settings → Administrators** the administrator can add others choosing each one's sign-in method (password, Google or both), remove them (never themselves or the last one) and reset passwords. The global method under **Settings → Account and login** defines what appears at `/admin/login` (password, Google or both), and each administrator can only sign in through the methods allowed in their record.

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
7. Sign in at `https://<address>/admin/login` → **Sign in with Google**. The authenticated email must match the registered administrator.

The global sign-in method can be Google-only, password-only or both (**Settings → Account and login**); administrators registered as Google use the button, and password sign-in remains available for administrators with a password when the global method allows it. To make the callback work on another address/domain, register the new URI in Google Cloud. The callback address is single (`/auth/google/callback`) for administrators.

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

- **Administrator passwords:** PBKDF2-SHA256 hash, random per-account salt, never plain text.
- **Sessions:** random 32-byte token; database stores SHA-256; cookie `HttpOnly; Secure (on HTTPS); SameSite=Lax`; 7-day expiry; logout revokes. Admin sessions use `Path=/`.
- **Brute force:** 8 failures per email trigger a temporary lock; messages do not reveal whether the email exists.
- **CSRF:** `X-Factory-CSRF: 1` required on mutations; `Origin` checked when present.
- **XSS:** HTML output escaped; URLs validated; no user content through `innerHTML` in the backoffice.
- **Headers and indexing:** HTML responses carry a strict CSP (`default-src 'none'`, scripts only from the same origin), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy` and `Permissions-Policy`; `/setup`, login and the backoffice send `X-Robots-Tag: noindex, nofollow`, and `robots.txt` blocks `/admin`, `/api`, `/setup` and `/auth`.
- **Database secrets:** AES-GCM 256-bit; key derived via SHA-256 from `FACTORY_MASTER_KEY`; random 12-byte IV per value; never returned by the API. Covers AI key and Google Client Secret.
- **AI:** only briefing, name/model and instructions are sent to the provider; no Cloudflare keys or administrator data are sent.
- **Analytics:** no cookies, no stored IP, no third-party scripts; stores site, path, day, country, device and referrer hostname; 365-day retention cleaned by cron.
- **Data:** stored in the Durable Object SQLite on the account owner's Cloudflare account. The operator is the data controller; visitors should be informed on a privacy page of published sites (recommended for production).
- **Deletion:** deleting a site removes the record and its views; deleting an administrator account upon request is done through the panel (future evolution).

## 10. Daily operations

- **Daily cron (03:00 UTC):** removes expired sessions, old login attempts, expired OAuth states and views older than 365 days.
- **Logs:** Cloudflare → Workers & Pages → site-factory → Logs. The app never logs secrets; AI errors are stored without the key.
- **Backup:** in production data lives in the Durable Object. The MVP does not have automatic export yet; before major changes, export/back up through the Cloudflare dashboard or your own routine (backup/restore is on the roadmap). In local development, `.data/` and `.dev.vars` stay out of Git and `.data/` is what you copy for backup.
- **Updates:** the repository holds only the Factory; the Redoma engine is downloaded on `npm install`/`npm ci` (bootstrap) and updated by `npm run update` (user decision). See [Repositories, versions and updates](06-repositories-and-updates.md).
- **Secret rotation:** changing the Cloudflare token or AI key in the panel/wizard needs no code change; changing `FACTORY_MASTER_KEY` requires re-entering encrypted credentials (AI and Google).

## 11. Costs and limits

| Resource | Free plan | Note |
|---|---|---|
| Requests | 100,000/day | Enough for tens of thousands of monthly visits |
| CPU | 10 ms per request | Login uses PBKDF2; site generation waits on network |
| Cron Triggers | 5 per account | We use 1 (03:00 UTC) |
| SQLite (Durable Object) | 5 GB storage | Automatic cleanup of old analytics |
| R2 (files) | Must be enabled and may require a card | **Not used in the MVP** |
| AI | Paid by the provider | Varies with model and usage; track under AI and context |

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
| `npm install` does not download `redoma/` and `deps/` | Missing Git, no internet or invalid `updateFrom` | Install Git, check the connection and `package.json` → `redoma.updateFrom`; run `npm run bootstrap` |
| Tests on Windows fail with `EPERM` on the temp folder | Local runtime cleanup on Windows (Redoma) | Known engine issue on Windows; report/update Redoma; app tests still run before cleanup |
| Orchestrator fails to clone a component | Git missing on the computer or no internet | Install Git, check the connection and click **Resume publishing** |
| Orchestrator fails to deploy a single Worker | Cloudflare token lacks **Workers Scripts: Edit** on that Worker/account | Check token scopes and Account ID; generate a new token if needed and use **Resume publishing** |
| App fails because “Chancela not deployed” | Dependency out of order: the app tried to deploy before Chancela was up | Deploy Chancela first; the wizard follows topological order — use **Resume publishing** |
| moljud-research fails due to missing R2 | `research-files` bucket not created/enabled in Cloudflare | Create and enable the R2 bucket `research-files` and resume publishing |
| App gets 401/403 from Chancela | `chk_…` credential not registered in the Chancela dashboard or `CHANCELA_API_KEY` wrong/missing | Register the app in the Chancela dashboard, copy the `chk_…` credential and store it on the app Worker (or enter it in the wizard) |
| Publishing stopped midway (network, deploy or health check) | Failure isolated to one component | Whatever was already published stays up; click **Resume publishing** to reuse completed steps |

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
- [ ] Domain (if used) attached and HTTPS active
- [ ] Previously exposed tokens revoked
- [ ] (Optional) Moljud components selected in the orchestrator and published as separate Workers, with a green `/healthz` health check per component
- [ ] (Optional) Chancela deployed, Google root configured (`CHANCELA_FIRST_ROOT_EMAIL`) and apps registered with the `chk_…` credential stored as `CHANCELA_API_KEY` plus `CHANCELA_URL` on the Workers
- [ ] (Optional) R2 bucket `research-files` created/enabled for moljud-research and `RESEND_API_KEY` set on finance-manager if used
- [ ] (Optional) Editorial site (**Editorial consultancy** or **Consultancy**) created and published in `/admin`
