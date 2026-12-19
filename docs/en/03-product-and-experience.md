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
npm run test         # types + 70 tests
```
Requirements: Node 22+, a Cloudflare account and (recommended) a Google OAuth Client.

### 2.2 Choose the deployment path
**A) Terminal / local wizard**
```bash
npm run setup        # opens http://127.0.0.1:4321
```
1. **Screen 1 – Cloudflare:** enter the API Token (Account → Workers Scripts: Edit; Account Settings: Read; for a custom domain also Zone → Workers Routes: Edit and Zone: Read) and optional Account ID. Pick **Production** or **Sandbox/staging**. Pick the component set (see section 3.1) and optional integrations.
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
Open `/admin`. The menu sits in a **single-line horizontal top bar with all tabs in one row** (never wrapping; horizontal scroll on small screens), with the BackOffice name on the left and the administrator/Sign out on the right. Actions open **modals** (Esc or outside click closes them; destructive actions ask for confirmation). Available tabs:

| Tab | Purpose |
|---|---|
| **Home** | Counters (sites, published, 30d visits), first-steps checklist and shortcuts that open the tabs. |
| **Sites** | Site cards + **New site** modal (template, name, address, briefing); editing opens the editor with **accordions** and live preview in an iframe; generate with AI, publish/unpublish, make primary and delete (with confirmation). |
| **Connections** | **Chancela** panel + Moljud environment cards; modal to link/edit an environment with presets, encrypted key, `/healthz` test, link and removal; **Configure Chancela** modal for URL and `chk_...` key. |
| **Contacts** | Requests table; “View message” modal with details (name, email, WhatsApp, service, message), `new`/`read`/`archived` status and delete confirmation. |
| **Analytics** | Views by period, site, page, device and country (cookie-less). |
| **Admins** | Table **without the “Role” column** (everyone is an admin); modal to add a Gmail (method Google **without password**), edit name/method/password or remove. |
| **Account and login** | Name shown in the BackOffice, own password change, Google credentials, global login method and “Sign out” (also in the top bar). |
| **Domains** | Guidance and status for the Worker address/domain. |
| **AI and context** | Encrypted AI key, provider/model, prompt, temperature, context window and usage. |

### 2.5 Allow a new Gmail (no password)
1. **Admins** tab → “Add administrator” button opens the modal → enter Gmail and name.
2. Keep method **Google** (no password; to add a password use `Google and password` under Edit). If global login is set to “Password”, switch it in **Account and login** to Google/Both with saved Google credentials.
3. The person signs in at `/admin/login` with “Sign in with Google”. First access links `google_sub`.
4. If “not registered” appears, confirm the email is in the admins table and, in Google testing mode, that it is a test user. Google errors (`access_denied`, `redirect_uri_mismatch`) are translated into guidance.

### 2.6 Publish the real site and other sites
- With no primary published site, `/` already shows Mateus's real site (Home, Career, Projects, Services, Chatbot and Contact in `versions/pt` and `versions/en`).
- To override `/`, create a site with the desired template, click **Publish** and **Make primary**. To return to the real site, unpublish or remove primary status.
- The editor preview sits inside the BackOffice (same-origin iframe) and can also be opened in a new authenticated tab; it is not a public page.
- `POST /api/contact-requests` feeds the Contacts tab; `/api/agent/messages` answers in the real site's chatbot contract (`{messages, signature}` → `{reply, message, signature}`); `/api/agent/summaries` stores anonymous summaries. Without `slug`/`siteId`, the agent uses the published primary site; without a primary site, it uses a published site with an active agent (preferring `mateus`); with none, it returns 404 with a clear message.
- Site images are `https://` URLs — the Factory has no uploads and does not use R2.

### 2.7 Connect other Moljud Workers and configure Chancela (optional)
1. **Connections** tab → “Add Moljud environment” opens a modal with presets (`Chancela`, `Task Manager`, `Finance Manager`, `Moljud Research`, `Redoma`, `Site Factory` or `Other Worker`), name, `https://...` URL and optional service key.
2. The key is encrypted with AES-GCM before reaching the database and never returns to the browser.
3. “Test /healthz” calls `GET <url>/healthz` with `Authorization: Bearer <key>`; the result (online/offline, latency, detail, date) is saved on the card.
4. For optional **Chancela** sign-in, click **Configure Chancela** (at the top of the Connections tab) and enter the public `https://...` URL and the `chk_...` key (10–200 characters). The key is encrypted in the database and **no Cloudflare dashboard secrets are required**. Use “Copy this Worker's URL” to register this Worker as the app site in Chancela.
5. With Chancela configured, the “Sign in with Chancela” button appears on login and `/auth/chancela` resolves the session via `POST /api/v1/sessions/resolve`; the admin must have method `google` or `both` (Edit in Admins). Legacy `CHANCELA_URL`/`CHANCELA_API_KEY` secrets remain accepted as fallback; the panel takes priority and fills gaps.
6. The panel shows badges (“Configured in panel”/“Worker secrets”, key saved), “Test sign-in” and an option to clear the saved key.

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
- Everything stays in wizard memory; anything missing becomes a manual step/checklist at the end. The wizard never writes secrets to repository files. The Site Factory URL/`chk_...` key can also be saved later in the BackOffice under **Connections → Configure Chancela**.

### 3.3 Screens and validations
- **Screen 1:** `POST /api/validate-cloudflare` validates the token and lists accounts/zones/subdomain. `GET /api/orchestration-options` returns catalog/presets. Permission errors show the required-permissions hint.
- **Screen 2:** validates email, method and password (min 8) or Google credentials (complete pair). **Google** is selected by default; password fields are hidden in Google mode.
- **Screen 3:** `POST /api/check-address` tests `workers`, `subdomain` or `apex`, detects DNS/route conflicts and requires confirmation to replace them.
- **Screen 4:** `POST /api/apply` (with `confirmed: true`) creates the job; `GET /api/job/<id>` reports progress. Steps: validate, generate keys, deploy components, store secrets, configure `/setup`, attach domain and check `/healthz`.
- **Close:** `POST /api/close` stops the local wizard; in-memory secrets are discarded.

### 3.4 Local wizard endpoints
`GET /` (screens), `GET /api/orchestration-options`, `POST /api/validate-cloudflare`, `POST /api/check-address`, `POST /api/apply`, `GET /api/job/<id>`, `POST /api/close`. Bound to `127.0.0.1:4321`, with wizard session cookie and `no-store`/`nosniff`/`DENY` headers.

### 3.5 `/setup` on the published Worker
- Only works while no admin exists.
- Fields: email, name, method (`google` selected by default, `both`, `password`), password when applicable and Google credentials (secret encrypted in the database).
- Shows the exact redirect `${origin}/auth/google/callback` with a copy button.
- After the first admin, `/setup` redirects to `/admin/login`.

## 4. Acceptance criteria

- Real site visible at `/` with icons, original styles/scripts and working chatbot/contact.
- Published primary site takes over `/` with no new deploy.
- Gmail added without a password signs in through Google; unauthorized Gmail gets a clear error; admins are managed via modal and the table does not show “Role”.
- Connections test `/healthz` and never expose keys; Chancela can be configured under Connections → Configure Chancela (with secrets fallback) and the sign-in button only appears when active.
- Contacts reach the BackOffice and can be viewed/updated/deleted via modal.
- The site editor uses accordions for sections and the preview works.
- Local wizard deploys production/sandbox and the full stack with a manual checklist.
- `npm run test` passes (70 tests) with no secrets in the repository.
