# 04 - Deployment and operations

## 1. Prerequisites

- Cloudflare account (Workers; R2 optional for Moljud Research).
- Node 22+.
- Cloudflare API token with **Account → Workers Scripts: Edit** and **Account → Account Settings: Read**; for a custom domain also **Zone → Workers Routes: Edit** and **Zone → Zone: Read**.
- Google Cloud Web application OAuth Client ID (recommended for Google login).
- API key for an OpenAI-compatible provider (optional, for AI).

## 2. Deploy and configure: paths

### A. Terminal / GitHub Actions
```bash
npm install
npm run test
npm run deploy:check   # validates build/deploy without publishing
npm run deploy         # deploys production
```
`.github/workflows/deploy.yml` runs tests on every push to `main` and runs `npm run deploy` using `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` from GitHub Secrets.

### B. Cloudflare connected repository
Connect the repository in the Cloudflare dashboard (Workers Builds). The build runs `npm ci`, downloads Redoma (`preinstall`/`bootstrap`) and deploys. Then open `https://<address>/setup` to create the first admin.

### C. Local wizard (recommended)
```bash
npm run setup          # http://127.0.0.1:4321
```
Full guide and screen explanations in `03-product-and-experience.md`. The wizard:
- keeps token/passwords/secrets in memory only;
- deploys production or sandbox;
- can deploy Redoma + Site Factory only, Site Factory + Chancela or the full Moljud stack;
- validates token, address and DNS; generates `FACTORY_MASTER_KEY`/`FACTORY_SETUP_TOKEN`; stores secrets; calls `/setup`; checks `/healthz`; lists manual steps.

### D. Sandbox/staging
```bash
npm run deploy:sandbox:check   # dry run
npm run deploy:sandbox         # site-factory-sandbox Worker
npm run secret:sandbox         # manages sandbox secrets
```
Uses its own database, secrets and address; production is not changed.

### E. Moljud component orchestrator
In the local wizard, the preset picks components: `redoma`, `site-factory`, `chancela`, `task-manager`, `finance-manager`, `moljud-research`. Each becomes a separate Worker. Dependencies: Redoma as engine; Chancela as the apps' SSO (root email + Google credentials `CHANCELA_GOOGLE_*`, redirect `https://<chancela>/auth/google/callback`). Then register each app in the Chancela panel and copy the `chk_...` credential into the app Worker (`CHANCELA_API_KEY`). Moljud Research requires the R2 bucket `research-files`.

## 3. Worker secrets

| Secret | Use |
|---|---|
| `FACTORY_MASTER_KEY` | Encrypts/decrypts database secrets (auto-generated if absent). |
| `FACTORY_SETUP_TOKEN` | Required by `POST /api/setup` when set. |
| `CHANCELA_URL`, `CHANCELA_API_KEY` | Optional; Chancela login (`/auth/chancela`) fallback. The usual way is configuring it in the BackOffice (**Connections → Configure Chancela**), with the key encrypted in the database. |
| `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` | Used by deploy/GitHub Actions (not Worker runtime). |

Never write tokens/keys to the repository. AI keys, the Google secret, connection keys and the Chancela key are encrypted in the database (AES-GCM). Chancela is primarily configured in the BackOffice; Worker secrets are an optional fallback.

## 4. First admin and Google login

1. Open `/setup` (or finish screen 2 of the local wizard).
2. Choose **Google** (recommended), **Google and password** or **Email and password**.
3. In Google Cloud, register the exact redirect `https://<address>/auth/google/callback`.
4. In testing mode, add allowed Gmails as *test users* or publish the app.
5. After the first admin, `/setup` is locked.

**Adding new Gmails:** BackOffice → **Admins** → “Add administrator” button (modal) → enter email/name with method `Google` (no password). The table has no “Role” column (everyone is an admin). Global login must allow Google (**Account and login** tab); when Google credentials are saved, the effective mode defaults to Google.

## 5. Custom domain

In the local wizard (screen 3) pick a subdomain/apex and resolve the listed DNS conflicts. Otherwise configure the domain/route in the Cloudflare dashboard; the BackOffice **Domains** tab shows guidance/status. The domain must be in the same Cloudflare account; until propagation finishes, `workers.dev` keeps working.

## 6. AI provider (optional)

BackOffice → **AI and context**: base URL, model, encrypted key, prompt, temperature, max tokens and context window. The test button validates the connection. Each site's public agent (e.g. Iris in the `mateus` template) answers only from site content and respects blocked topics.

## 7. Daily operations

- **Daily cron:** removes expired sessions/OAuth states, old attempts, views older than 365 days and summaries older than 180 days.
- **Backup:** export/duplicate the Durable Object SQLite from the Cloudflare dashboard.
- **Contacts:** follow the **Contacts** tab; status `new` → `read` → `archived`.
- **Connections:** use “Test” in the **Connections** tab to check linked Moljud Workers' `/healthz`. Under **Configure Chancela** (same tab), save the URL and `chk_...` key; the panel takes priority over Worker secrets.
- **Logs:** Observability enabled in `wrangler.jsonc`.

## 8. Security and privacy

- PBKDF2 + salt passwords; `HttpOnly`/`SameSite` session, 7-day expiry; 8-failure lock for 15 min.
- Admin mutations require `X-Factory-CSRF: 1`.
- Secrets encrypted with AES-GCM using the Worker master key; never returned to clients.
- Restrictive CSP, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy` and `Permissions-Policy`. The only exception is the authenticated editor preview (`/api/admin/sites/:id/preview`), sent with `X-Frame-Options: SAMEORIGIN` and `frame-ancestors 'self'` so it works inside the BackOffice iframe.
- Cookie-less analytics (no personal data); contacts only store data submitted by the visitor.
- Private areas (`/setup`, `/admin*`) send `X-Robots-Tag: noindex, nofollow`.

## 9. Costs and limits

- Workers/Durable Objects: the free plan usually suffices to start; above request/storage limits billing applies.
- Static assets and crons follow account limits.
- R2 (if using Moljud Research) has a free allowance and charges above it.
- AI usage is billed by the chosen provider; the BackOffice tracks tokens per call.

## 10. Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| `access_denied` from Google | Gmail not in test users or app not published. | Add the Gmail as a test user in Google Cloud and as an admin in the BackOffice. |
| `redirect_uri_mismatch` | Redirect differs from the registered one. | Use exactly `https://<address>/auth/google/callback`. |
| “Gmail not registered” | Google login without a matching admin. | Admins tab → add with method Google. |
| Google button missing | No Client ID/Secret saved or mode forced to password. | Account and login → save Google credentials and Google/Both mode. |
| Connection `/healthz` test fails | Wrong URL, invalid key or offline Worker. | Check base URL, `chk_...` key and test again. |
| Chancela rejects credential | Invalid or missing `chk_...` key, or URL not registered as an app site. | Under Connections → **Configure Chancela**, save the correct URL/key and register the Worker URL in Chancela; check that the admin allows Google/Chancela. |
| `/setup` redirects | An admin already exists. | Sign in at `/admin/login`. |
| Real site replaced | A primary site is published. | Unpublish or remove primary status. |
| Cloudflare token error in wizard | Insufficient permissions. | Recreate the token with the listed permissions. |
| GitHub deploy missing secrets | Secrets absent in the repository. | Configure `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`. |

## 11. Go-live checklist

- [ ] `npm run test` passes.
- [ ] Worker deployed (production or sandbox) and `GET /healthz` returns `{ ok: true }`.
- [ ] First admin created; `/setup` locked.
- [ ] Google redirect registered and Google login tested with an allowed Gmail.
- [ ] Real site or primary site visible at `/`; assets and icons loading.
- [ ] Test contact appears in the Contacts tab.
- [ ] Moljud connections (if any) tested on `/healthz`.
- [ ] Chancela configured from the panel (if desired) and sign-in tested.
- [ ] Custom domain configured (if desired).
- [ ] No secrets in `git status`/files.
