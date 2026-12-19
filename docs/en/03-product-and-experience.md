# 03 - Product, configurator and experience

This document is the **step-by-step guide** and the **complete explanation of the configurator** (local wizard + `/setup`), plus the BackOffice screens.

## 1. Two setup modes

| Mode | When to use | Where it runs |
|---|---|---|
| **Local (localhost)** | Deploy from the terminal/computer with a Cloudflare token. | `npm run setup` → `http://127.0.0.1:4321` |
| **Cloudflare (Create Application)** | Repository connected in the Cloudflare dashboard; Worker already published. | `/setup` on the published address |

The environment radio appears on both pages. In Local mode the wizard validates the token and deploys; in Cloudflare mode the Cloudflare build publishes and admin/Google setup happens at `/setup`.

## 2. Step-by-step guide

### 2.1 Prepare the project
```bash
npm install          # downloads redoma/ + deps/ and installs dependencies
npm run test         # types + 68 tests
```
Requirements: Node 22+, a Cloudflare account and (recommended) a Google OAuth Client.

### 2.2 Choose the deployment path
**A) Terminal / local wizard**
```bash
npm run setup        # opens http://127.0.0.1:4321
```
1. **Screen 1 – Cloudflare:** enter the API Token (Account → Workers Scripts: Edit; Account Settings: Read; for a custom domain also Zone → Workers Routes: Edit and Zone: Read) and optional Account ID. Pick **Production** or **Sandbox/staging**. Pick the component set (see section 3.3) and optional integrations.
2. **Screen 2 – Login:** primary admin email and sign-in method (`Google` recommended or `Email and password`). In Google mode, paste Client ID/Secret and register the displayed redirect URI in Google Cloud.
3. **Screen 3 – Address:** `*.workers.dev`, your subdomain or apex domain. “Test address” validates zones/DNS and lists conflicts before replacing them.
4. **Screen 4 – Summary and deploy:** review and click deploy. The wizard generates `FACTORY_MASTER_KEY` and `FACTORY_SETUP_TOKEN` in memory, stores secrets, deploys each Worker, creates the admin and shows the manual-steps checklist (Chancela, `chk_...` keys, R2).
   - Nothing is written to repository files; closing the wizard discards secrets from memory.
   - On failure, use **Resume deployment** (idempotent per component/step).

**B) GitHub Actions or connected Cloudflare**
```bash
npm run deploy:check   # dry run
npm run deploy         # deploys production
```
In the Cloudflare dashboard, pushing to `main` (or the connected build) publishes the Worker. Set Worker secrets and open `https://<address>/setup`.

### 2.3 Create the first admin and configure Google
1. On `/setup`, provide email, name, method (`Google` recommended, `Google and password` or `Email and password`) and, if applicable, Google OAuth Client ID/Secret.
2. In Google Cloud, create a **Web application OAuth Client ID** and register exactly:
   `https://<your-address>/auth/google/callback`
3. If the Google app is in testing mode, add the allowed Gmails as **test users**; otherwise Google returns `access_denied`.
4. Create the admin. `/setup` locks after the first admin (and may require `FACTORY_SETUP_TOKEN`).

### 2.4 Use the BackOffice
Open `/admin`. Available tabs:

| Tab | Purpose |
|---|---|
| **Home** | Counters (sites, published, 30d visits), checklist and shortcuts. |
| **Sites** | Create by template/briefing, edit with live preview, generate with AI, publish, promote to primary, delete. |
| **Connections** | Link Moljud/other Workers, store encrypted key, test `/healthz`, open link. |
| **Contacts** | View received requests (name, email, WhatsApp, service, message) and mark new/read/archived or delete. |
| **Analytics** | Views by period, site, page, device and country (cookie-less). |
| **Admins** | Add an allowed Gmail (method `google`, **no password**), edit method/role, remove. |
| **Account and login** | Administrator data, global login method, Google credentials, change password, sign out. |
| **Domains** | Guidance and status for the Worker address/domain. |
| **AI and context** | Encrypted AI key, provider/model, prompt, temperature, context window and usage. |

### 2.5 Allow a new Gmail (no password)
1. **Admins** tab → enter Gmail address and name.
2. Keep method **Google** (no password). If global login is set to “Password”, switch it in **Account and login** to Google/Both with saved Google credentials.
3. The person signs in at `/admin/login` with “Sign in with Google”. First access links `google_sub`.
4. If “not registered” appears, confirm the email is in the admin list and, in Google testing mode, that it is a test user. Google errors (`access_denied`, `redirect_uri_mismatch`) are translated into guidance.

### 2.6 Publish the real site and other sites
- With no primary published site, `/` already shows Mateus's real site (Home, Career, Projects, Services, Chatbot and Contact in `versions/pt` and `versions/en`).
- To override `/`, create a site with the desired template, click **Publish** and **Make primary**. To return to the real site, unpublish or remove primary status.
- `POST /api/contact-requests` feeds the Contacts tab; `/api/agent/messages` answers in the real site's chatbot contract (`{messages, signature}` → `{reply, message, signature}`); `/api/agent/summaries` stores summaries.

### 2.7 Connect other Moljud Workers (optional)
1. **Connections** tab → choose kind (`Chancela`, `Task Manager`, `Finance Manager`, `Moljud Research`, `Redoma`, `Site Factory` or `Other Worker`), name, `https://...` URL and optional service key.
2. The key is encrypted with AES-GCM before reaching the database and never returns to the browser.
3. “Test” calls `GET <url>/healthz` with `Authorization: Bearer <key>`; the result (online/offline, latency, detail, date) is stored.
4. Optionally, for **Chancela** sign-in, set Worker secrets `CHANCELA_URL` and `CHANCELA_API_KEY` (`chk_...`). A “Sign in with Chancela” button appears and `/auth/chancela` resolves the session through `POST /api/v1/sessions/resolve`.

### 2.8 Staging and other operations
```bash
npm run deploy:sandbox:check
npm run deploy:sandbox
npm run secret:sandbox
```

## 3. Complete explanation of the configurator

### 3.1 Components and presets
- Components: `redoma` (engine), `site-factory`, `chancela`, `task-manager`, `finance-manager`, `moljud-research`.
- Presets: `minimal` (Redoma + Site Factory), `consultancy` (Site Factory + Chancela), `full` (full stack). Normalized names/aliases are also accepted (e.g. `consultoria`, `stack-completa`).
- Dependencies: all depend on `redoma`; apps depend on `chancela`. The plan is topologically sorted.
- Target `sandbox` suffixes Workers (`-sandbox`) with their own database and secrets.

### 3.2 Integrations (optional)
- **Chancela:** public URL of an existing Chancela (if empty, uses the one deployed in the same run), Google Client ID/Secret for Chancela and root admin email.
- **Apps:** `chk_...` credentials per app (`task-manager`, `finance-manager`, `moljud-research`).
- **Finance Manager:** optional `RESEND_API_KEY`.
- Everything stays in wizard memory; anything missing becomes a manual step/checklist at the end. The wizard never writes secrets to repository files.

### 3.3 Screens and validations
- **Screen 1:** `POST /api/validate-cloudflare` validates the token and lists accounts/zones/subdomain. `GET /api/orchestration-options` returns catalog/presets. Permission errors show the required-permissions hint.
- **Screen 2:** validates email, method and password (min 8) or Google credentials (complete pair). Password fields are hidden in Google mode.
- **Screen 3:** `POST /api/check-address` tests `workers`, `subdomain` or `apex`, detects DNS/route conflicts and requires confirmation to replace them.
- **Screen 4:** `POST /api/apply` (with `confirmed: true`) creates the job; `GET /api/job/<id>` reports progress. Steps: validate, generate keys, deploy components, store secrets, configure `/setup`, attach domain and check `/healthz`.
- **Close:** `POST /api/close` stops the local wizard; in-memory secrets are discarded.

### 3.4 Local wizard endpoints
`GET /` (screens), `GET /api/orchestration-options`, `POST /api/validate-cloudflare`, `POST /api/check-address`, `POST /api/apply`, `GET /api/job/<id>`, `POST /api/close`. Bound to `127.0.0.1:4321`, with wizard session cookie and `no-store`/`nosniff`/`DENY` headers.

### 3.5 `/setup` on the published Worker
- Only works while no admin exists.
- Fields: email, name, method (`google`, `both`, `password`), password when applicable and Google credentials (secret encrypted in the database).
- Shows the exact redirect `${origin}/auth/google/callback` with a copy button.
- After the first admin, `/setup` redirects to `/admin/login`.

## 4. Acceptance criteria

- Real site visible at `/` with icons, original styles/scripts and working chatbot/contact.
- Published primary site takes over `/` with no new deploy.
- Gmail added without a password signs in through Google; unauthorized Gmail gets a clear error.
- Connections test `/healthz` and never expose keys; contacts reach the BackOffice.
- Local wizard deploys production/sandbox and the full stack with a manual checklist.
- `npm run test` passes with no secrets in the repository.
