# 03 — Product and experience

[Index](../../README.md) · [Português](../pt-BR/03-produto-e-experiencia.md) · Previous: [Architecture](02-architecture.md) · Next: [Deployment and operations](04-deployment-and-operations.md)

## 1. Experience principles

- **A non-technical person can use it without opening a terminal after the first click.** The terminal appears only once, to install dependencies and run the wizard shortcut.
- **Clear copy**: every choice explains its effect; the first UI language is Brazilian Portuguese.
- **Simple mode by default, advanced hidden.** Presets and suggested values replace technical numbers.
- **Nothing to be afraid of:** drafts, preview before publishing and confirmation for destructive actions.
- **Invisible security:** users never see hashes, tokens, encryption or SQL; only clear messages when something is missing (e.g. a Cloudflare token without permission).

## 2. Journey 0 — Initial setup (two ways)

Setup can be done in **two equivalent ways**, and the configurator always shows an **environment radio button** at the top to make clear where it is running:

```
Setup environment

(•) Local (localhost)                 ( ) Cloudflare (Create Application)

-- Local (localhost): --
  Runs on your computer at 127.0.0.1:4321 (node sandbox/setup.ts).
  Validates the Cloudflare token, generates secrets, deploys the Worker and creates the admin.
  Credentials stay in memory only; nothing is written into repository files.

-- Cloudflare (Create Application): --
  The Worker was already published by Cloudflare from the connected repository
  (build runs npm ci, downloads Redoma and deploys).
  Setup happens right here at /setup: create the administrator and choose sign-in.
  Worker secrets are set in the Cloudflare dashboard.
```

Environment radio rules:

- The environment **does not change what can be configured** (administrator, password and/or Google sign-in, sites, AI agent etc.); it only changes **where** setup runs and **how** secrets/deploy are handled.
- In the local wizard the radio starts on **Local (localhost)**; in `/setup` on the published Worker it starts on **Cloudflare (Create Application)**. The user can switch the radio just to read the other path's instructions without losing what was typed.
- Fixed explanatory text below the radio: data lives in SQLite (Durable Object on Cloudflare; local database in development mode); Cloudflare mode never asks for a Cloudflare token in the browser; Local mode never writes tokens/keys into the repository.
- The “Continue” button only advances when the required fields for the selected environment are filled.

### 2.1 Local mode (localhost) — 4-screen wizard

The wizard is a Node program run on the user's computer (`node sandbox/setup.ts`, or an `iniciar-setup.cmd` shortcut), after `npm install` (which downloads `redoma/` and `deps/` via bootstrap). It starts a server only on `127.0.0.1:4321` and opens the browser. Credentials stay in memory during setup and are never written into the repository.

#### Moljud components (optional orchestrator)

Besides Site Factory, the wizard can publish the other Moljud stack components as separate Workers. The choice is **optional**: staying with **Redoma + Site Factory only** keeps exactly the flow described in the screens below.

- **Presets:** “Redoma + Site Factory only”, “Consultancy site + Chancela”, “Full Moljud stack” and **Custom** (check/uncheck components).
- **Components:** Redoma (engine, included automatically), Site Factory, Chancela, task-manager, finance-manager and moljud-research.
- **Dependencies shown on screen:** Chancela is required by task-manager, finance-manager and moljud-research (all of them sign in through Chancela SSO), and Redoma is added automatically as the engine. Selecting a dependent component pulls in and shows its dependency; publishing order is topological (Chancela before the apps).
- **Optional integrations:** to use Chancela, the wizard asks for the Chancela URL, Google OAuth credentials (Client ID/Secret) and the root email; for each app, it asks for the Chancela URL and the `chk_…`/`CHANCELA_API_KEY` credential when they already exist. finance-manager accepts an optional `RESEND_API_KEY`; moljud-research warns that it requires an R2 bucket named `research-files`.
- **What is manual:** creating the apps/sites and the `chk_…` credential in the Chancela dashboard, signing in as root through Google OAuth and creating the R2 bucket are not automated by the wizard; the summary and the final checklist explain each step.

#### Screen 1 — Cloudflare

Fields:

- **Cloudflare API token** (password field with show/hide).
- **Account ID** (optional): when empty, the wizard discovers it via API; when there is more than one account, it shows a list.

Wizard actions:

1. Validates the token at `GET /user/tokens/verify`.
2. Lists accounts at `GET /accounts` and confirms the Account ID.
3. Discovers the `workers.dev` subdomain at `GET /accounts/{id}/workers/subdomain`.
4. Looks for the user's domain zones (e.g. `example.com`) at `GET /zones`.
5. Explains in plain language what the token needs: **Workers Scripts: Edit**, **Account Settings: Read** and, for a custom domain, **Workers Routes: Edit** and **Zone: Read**.

The “How to get my token” button opens `https://dash.cloudflare.com/profile/api-tokens` with step-by-step instructions.

#### Screen 2 — How do you want to sign in?

The most important screen for the user. Layout:

```
How do you want to sign in to the panel?

(•) Email and password
( ) Sign in with Google

Administrator email
[ admin@example.com                          ]
This will be the main administrator.

-- if "Email and password" --
Password            [ •••••••••••••• ]  show
Confirm password    [ •••••••••••••• ]  show

-- if "Sign in with Google" --
Client ID           [ .................... ]
Client Secret       [ .................... ]  show
Callback address (copy):
https://<chosen-address>/auth/google/callback   [Copy]
[ Open Google Cloud Console ]

[ Back ]                           [ Continue ]
```

Rules:

- The administrator email is **always required** and is the same in both modes.
- **Email and password:** minimum 8 characters, matching confirmation, show/hide toggle; no hidden complexity rules — only the minimum and a hint.
- **Google sign-in:** asks for the OAuth Client ID and Client Secret; shows the exact callback address; anyone without them can click “Use password for now” or choose the password option.
- In both cases the administrator is created in the database with that email. In Google mode, `google_sub` is linked on first sign-in.
- If Google is configured, password login remains as emergency access (a password can be set later in Settings → Account and login).

#### Screen 3 — Panel address

Three choice cards, each explaining its effect, with a “Test address” button:

| Choice | Example | Effect | Notes |
|---|---|---|---|
| **Cloudflare temporary address** | `https://site-factory.<your-subdomain>.workers.dev` | Works as soon as deploy finishes; automatic HTTPS; does not expire | Recommended to start; zero DNS |
| **Subdomain of my domain** | `https://factory.example.com` | Wizard creates the Worker custom domain in the detected zone | Requires the domain on Cloudflare and a token with routes/DNS permission; if permission is missing, shows the exact Cloudflare dashboard path |
| **My main domain** | `https://example.com` | Attaches the domain apex to the Worker (Factory at `/`, sites at `/s/<slug>`, or a primary site chosen later) | Wizard lists existing records that may conflict and **asks for confirmation** before replacing; warns if an old site exists |

Validations:

- Chosen address is tested at the end (`GET /healthz`), with a green check and “Open panel” link.
- The address can be changed later in the Cloudflare dashboard or in Settings → Domains; no new code deploy required.
- Honest note: pointing a domain that is not on Cloudflare requires adding it to Cloudflare and changing nameservers at the registrar; until then the `workers.dev` address works.

#### Screen 4 — Summary and publish

Shows in plain language:

- Cloudflare account and chosen address (and whether a domain change is needed).
- Administrator email and sign-in method (password or Google).
- Chosen components (or Redoma + Site Factory only), with included dependencies, publishing order and integrations entered.
- Notice that secrets will not be written into the repository.
- **“Publish my site”** button.

While publishing several components, the wizard shows **progress per component** (clone, install, deploy, secrets, `/healthz` health check) and isolates failures: if one component fails, the ones already published stay up. At the end it shows the **result per component** (address and health check) and a **manual steps checklist** (apps/`chk_…` credential in the Chancela dashboard, storing `CHANCELA_API_KEY`, R2 bucket `research-files`, creating the editorial site in `/admin`). If something fails, the **“Resume publishing”** button reuses the steps already completed.

On confirm, the wizard:

1. generates `FACTORY_MASTER_KEY` (32 random bytes, base64) and `FACTORY_SETUP_TOKEN`;
2. deploys the Worker (`npm run deploy` with token in environment, or guides GitHub Actions);
3. stores Worker secrets through the Cloudflare API/CLI;
4. calls `POST /api/setup` with the setup token to create the administrator (and save encrypted Google credentials, if chosen);
5. if chosen, tries to attach the custom domain; if the token lacks permission, shows the manual step and keeps `workers.dev` working;
6. opens `https://<address>/admin` for sign-in.

Failures show a plain message with probable cause and next step (e.g. “The token cannot deploy. Generate another one with the Workers option.”). No stack traces.

### 2.2 Cloudflare mode (Create Application) — `/setup` on the published Worker

In Cloudflare, under **Workers & Pages → Create Application → Connect to Git** (or the dashboard's equivalent “Create Application”), you connect this private repository and publish the Worker. Cloudflare runs the build with `npm install`/`npm ci` (the `preinstall` downloads `redoma/` and `deps/` from Redoma) and `npm run deploy`; nothing needs to run on your computer.

Once published, opening `https://<address>/` takes you straight to `/setup` while no administrator exists (afterwards, `/` shows the landing page with a link to `/admin`). That page is the installer served by the Worker itself and uses the same setup component with the **Cloudflare (Create Application)** radio selected. It only works while no administrator exists; if `FACTORY_SETUP_TOKEN` is set, it requires the token; after the first administrator is created, `/setup` redirects to `/admin/login`. No Cloudflare token is pasted in the browser: the configuration is written to the Worker's own SQLite database.

In Cloudflare mode, the page:

1. explains where to set Worker secrets in the Cloudflare dashboard (`FACTORY_MASTER_KEY` for encrypting AI and Google credentials and, optionally, `FACTORY_SETUP_TOKEN` to protect `/setup`);
2. creates the first administrator with email and password (and/or configures Google OAuth if desired);
3. lets you continue to the `/admin` backoffice, where you configure sites, templates and the AI agent; everything lives in SQLite in the Durable Object;
4. never asks for a Cloudflare token inside the browser, because the Worker is already published and secrets are set in the Cloudflare dashboard;
5. lets you switch the radio to **Local (localhost)** just to read the other path's instructions.

## 3. Journey 1 — Daily use in the backoffice

Address: `https://<address>/admin`. Without a session, redirects to `/admin/login`.

### Login (`/admin/login`)

- **Conditional login:** the screen shows only the active methods. With `authMode = "password"`, only the email and password form; with `"google"`, only the “Sign in with Google” button; with `"both"`, both.
- **Per-administrator method:** when creating an administrator you choose `password`, `google` or `both`. A `google` administrator has no password and is refused on password login; a `password` administrator cannot sign in with Google; `both` accepts either. Switching to `google` requires the administrator to have no password; setting a password for a `google` administrator promotes it to `both`. The last administrator cannot be removed.
- Generic message on bad credentials (“Invalid email or password.”); temporary lock after 8 attempts (“Too many attempts. Try again in 15 minutes.”).
- If no administrator exists, redirects to `/setup`.

### Home

- Summary cards: sites, published sites, views in the last 30 days, views today.
- **First-steps checklist** (items disappear as done):
  1. “Create your first site” → Sites.
  2. “Connect an AI (optional)” → AI and context.
  3. “Publish your site” → opens the site.
- Clear warnings if the master key or AI key is missing.

### Sites

- List with name, slug, status (Draft/Published), views, actions: Edit, Preview, Publish/Unpublish, Make primary (when published), Delete.
- **New site:** name, slug (auto-generated from name, editable), type (Editorial consultancy, Personal site (Mateus Moutinho), Consultancy, Landing page, Portfolio, Service catalog), optional briefing textarea, with two buttons:
  - **Create site** — creates it with the template's starting content.
  - **Create and generate with AI** — creates and calls the agent; if the agent fails, the site stays saved as a draft and the reason is shown.
- **Templates and visuals:**
  - **Editorial consultancy (`editorial`)** — editorial consultancy template inspired by consultancy personal/professional sites: dark theme, serif/display typography and block-based reading, with opening/hero, topics/technologies, indicators/metrics, table of contents, career/experience, projects/open source, “now”/in progress, services and contact sections. Every section is editable in the backoffice (add, remove, reorder and edit text/lists).
  - **Personal site (`mateus`)** — template inspired by Mateus Moutinho's personal site: dark theme, initial SEO in English/Portuguese and the public **Iris** agent already enabled, with the exact refusal message for out-of-scope topics.
  - **Consultancy (`consultoria`)** — uses the same dark/serif editorial visual and the same sections.
  - **Landing page, Portfolio and Service catalog** — keep the classic visual and the previous set of sections; existing sites do not change.
  - **Every site is one-page:** all templates are single pages with sections and internal anchors (`onePage: true` in meta and in the rendered HTML); the AI agent receives that rule in the format guide.
- **Site editor:**
  - **Dark (black and orange)** panel across the whole backoffice.
  - Two-column layout: editor on the left and a **live preview** of the site in an iframe on the right, refreshed whenever changes are saved.
  - **“Edit myself” / “Create with AI”** switch: manual mode shows theme, SEO, public agent and section fields; AI mode has a natural-language instruction field that calls `POST /api/admin/sites/:id/ai-design`, generating theme, SEO and one-page sections at once, with a history of requests and answers.
  - Per-site SEO: title, description, keywords, author, language, robots, canonical, OG image, site URL and Twitter handle; the public page renders `<title>`, meta tags, Open Graph, Twitter Card and JSON-LD (`Person`), and the admin preview forces `noindex, nofollow`.
  - Per-site public agent: enable, name, greeting, allowed topics, blocked topics, refusal message and suggestions. On a published site the widget loads `/assets/agent.js` and answers via `POST /api/agent/messages`; in preview it uses the authenticated session (`siteId`). Questions about blocked topics, numeric ratings, sensitive data or prompt injection attempts receive the configured refusal message without calling the provider.
  - Name, slug and colors (color pickers with hex).
  - Briefing for the agent + “Generate content with AI” button (warns it replaces current content; asks for confirmation).
  - Sections as cards: add section (available types), remove, move up/down; text fields, textareas and repeatable lists with add/remove item, generated from the schema supplied by the API.
  - Buttons: Save draft, Preview (opens `/api/admin/sites/:id/preview` in a new tab; saves first if there are changes), Publish / Unpublish, Delete.
  - For a published site, saving updates the live site right away (the editor says so).
- **Slug:** lowercase letters, digits and hyphen, 2–60 characters; reserved words (`admin`, `api`, `setup`, `assets`, `auth`, `s`, `preview`, `healthz`) rejected with an explanation. Duplicate shows “This address is already used by another site.”

### AI and context

- **AI connection:** provider preset selector (OpenAI, OpenRouter, Groq, Custom), base URL, model, API key password field (shows only “Key saved” when present), buttons “Save key”, “Test connection” and “Remove key”. The key never comes back to the screen.
- **Agent:** system prompt, context presets (Balanced, Short and cheap answers, Long and detailed answers) that fill the numbers, and an “Advanced” section with:
  - temperature (0 to 1);
  - max response tokens (`max_output_tokens`);
  - model context window tokens (`context_window_tokens`);
  - computed input budget shown as “The briefing may use up to X characters”.
- **Usage:** requests and tokens in the last 30 days, with a simple explanation (“You used N tokens in total”).
- If the master key is missing, the screen explains that the `FACTORY_MASTER_KEY` secret must be set on the Worker (step by step) and refuses to store the key in plain text.

Context presets:

| Preset | Temperature | Window | Max output | Input budget (approx.) | Best for |
|---|---|---|---|---|---|
| Balanced | 0.7 | 8,192 | 1,800 | (8192−1800−512)×4 ≈ 23,500 chars | General use |
| Short and cheap | 0.5 | 4,096 | 900 | (4096−900−512)×4 ≈ 10,700 chars | Short briefings, lower cost |
| Long and detailed | 0.8 | 16,384 | 3,500 | (16384−3500−512)×4 ≈ 49,400 chars | Sites with more sections |

The real calculation reserves 512 tokens for messages/format and trims the briefing at the limit; documented and shown in the UI.

### Analytics

- Simple filters: period (7, 30 or 90 days) and site (All or one site).
- Totals: views in period, views today, sites with views.
- Simple bar chart per day (CSS, no library).
- Lists: top pages, countries, devices and views per site.
- Explanation: “No cookies: we count each page open on the server itself. IP is not stored.”
- No visits: empty state with a tip (“Publish the site and open its address to see views show up here.”).

### Account

- Change password (current, new, confirm).
- Administrator details (email, name) and sign-in method.
- Google (set/change Client ID and Secret; secret is masked).
- Sign out.

## 4. Journey 2 — Creating a site with the agent

1. Sites → New site → name “Aurora Consulting”, type Consultancy.
2. Briefing: “Financial management consulting for small tech companies in São Paulo. Services: financial planning, pricing and cash flow. Warm and professional tone. Blue and gold colors.”
3. Create and generate with AI → the agent returns sections (hero, services, features, about, testimonials, FAQ, call to action and contact), which are validated.
4. Edit copy, check colors, Preview.
5. Publish → the site appears at `https://<address>/s/aurora-consulting`; optionally “Make primary” to appear at `/`.
6. Views start showing in Analytics with no cookies and no external script.

If AI is not configured, the user can still create the site manually in the editor and publish it.

## 5. Acceptance criteria (MVP)

- [ ] With no administrator, `/setup` creates the first one with email and password; then it is locked.
- [ ] Password login works; bad credentials do not reveal whether the email exists; 8 failures trigger a temporary lock.
- [ ] Session uses an `HttpOnly` cookie; logout revokes it; `/api/admin/*` without a session returns 401.
- [ ] Admin mutations without `X-Factory-CSRF` return 403; another site's `Origin` is rejected.
- [ ] Create, edit, preview, publish, unpublish, make primary and delete sites.
- [ ] `/s/<slug>` only shows published sites; `/` shows the primary site or the Factory page.
- [ ] Invalid content and theme are rejected with clear messages; HTML typed into content appears as text (not executed).
- [ ] AI key is stored encrypted; API never returns the key; without `FACTORY_MASTER_KEY`, saving fails with instructions.
- [ ] Agent generates valid JSON from a briefing within the context budget; provider errors become friendly messages; usage is recorded.
- [ ] Views are recorded in the Worker and appear in Analytics by day, site, page, country and device.
- [ ] Redoma automated tests pass before every deploy.
