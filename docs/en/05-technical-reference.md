# 05 — Technical reference

[Index](../../README.md) · [Português](../pt-BR/05-referencia-tecnica.md) · Previous: [Deployment and operations](04-deployment-and-operations.md) · Next: [Repositories and updates](06-repositories-and-updates.md)

> This is the contract reference for the MVP. Where implementation does not exist yet, this document is the specification for the following phases.
>
> **Scope:** everything described here (administration, sites, AI agent and analytics) is application code in `sandbox/` and belongs to this project. Redoma (`redoma/` and `deps/`) is only the generic engine — it contains no Factory business rules.
>
> **Out of scope:** virtual store, checkout, payments, products, coupons, shipping, orders and customer accounts are not part of this Factory; commerce will be handled by a separate unified broker in the future.

**Repository layout:** `sandbox/` (app, including `deploy-sandbox.ts`/`deploy-target.ts` for the sandbox deployment target), `docs/` (this documentation), `scripts/bootstrap.mjs` (downloads `redoma/` and `deps/` on `preinstall`), `package.json`, `package-lock.json`, `tsconfig.json`, `wrangler.jsonc`. The `redoma/` and `deps/` folders are downloaded from the official Redoma repository and stay in `.gitignore`. Details in [Repositories and updates](06-repositories-and-updates.md).

## 1. Secrets and variables

| Name | Type | Where | Used by |
|---|---|---|---|
| `FACTORY_MASTER_KEY` | Worker secret | Cloudflare (Worker) / local `.dev.vars` | `crypto.ts` via `deps.secrets.get` — encrypts AI and Google |
| `FACTORY_SETUP_TOKEN` | Worker secret (optional) | Cloudflare (Worker) / local `.dev.vars` | `POST /api/setup` |
| `CLOUDFLARE_API_TOKEN` | Environment (deploy) | GitHub Secrets or wizard environment | Redoma `npm run deploy` |
| `CLOUDFLARE_ACCOUNT_ID` | Environment (deploy) | GitHub Secrets or wizard environment | Redoma `npm run deploy` |
| `REDOMA_NAME` | Generated var | `wrangler.jsonc` | Redoma |

No application secret uses plain `vars`; every one goes through `deps.secrets` or is encrypted in the database.

## 2. Database (Durable Object SQLite)

Logical database: `factory` (`databases.open("factory", MIGRATIONS)`). Migrations are a list; new migrations may only be **appended** at the end.

```sql
CREATE TABLE admins (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL DEFAULT 'admin',
  pass_hash TEXT,
  pass_salt TEXT,
  pass_iterations INTEGER NOT NULL DEFAULT 60000,
  google_sub TEXT UNIQUE,
  auth_method TEXT NOT NULL DEFAULT 'password',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  admin_id TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_sessions_expires ON sessions (expires_at);

CREATE TABLE login_attempts (
  key TEXT PRIMARY KEY,
  failures INTEGER NOT NULL,
  first_at INTEGER NOT NULL,
  locked_until INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE oauth_states (
  state_hash TEXT PRIMARY KEY,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE sites (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  template TEXT NOT NULL DEFAULT 'consultoria',
  status TEXT NOT NULL DEFAULT 'draft',
  is_primary INTEGER NOT NULL DEFAULT 0,
  theme TEXT NOT NULL,
  content TEXT NOT NULL,
  seo TEXT NOT NULL DEFAULT '{}',
  agent TEXT NOT NULL DEFAULT '{}',
  briefing TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  published_at INTEGER
);

CREATE TABLE views (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  site_id TEXT NOT NULL,
  path TEXT NOT NULL,
  day TEXT NOT NULL,
  country TEXT NOT NULL DEFAULT '',
  device TEXT NOT NULL DEFAULT '',
  referrer TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_views_site_day ON views (site_id, day);
CREATE INDEX idx_views_day ON views (day);

CREATE TABLE agent_usage (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  site_id TEXT,
  provider TEXT NOT NULL DEFAULT '',
  model TEXT NOT NULL DEFAULT '',
  prompt_tokens INTEGER NOT NULL DEFAULT 0,
  completion_tokens INTEGER NOT NULL DEFAULT 0,
  total_tokens INTEGER NOT NULL DEFAULT 0,
  ok INTEGER NOT NULL DEFAULT 1,
  error TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_agent_usage_created ON agent_usage (created_at);

```

Dates are milliseconds since epoch (`INTEGER`). `day` in `views` is UTC `YYYY-MM-DD`. Booleans are 0/1.

- `admins.auth_method`: `password`, `google` or `both` — the method allowed for that administrator (default `password`; legacy administrators receive the default in the migration). A `google` administrator cannot have a password; a `password` administrator cannot use Google; `both` accepts either.
- `sites.seo`: SEO metadata JSON (title, description, keywords, author, language, robots, canonical, OG image, site URL, Twitter handle).
- `sites.agent`: public site agent JSON (enabled, name, greeting, allowed/blocked topics, refusal message, suggestions).

## 3. HTTP routes

API error format: `{ "error": "message" }` with an appropriate status (400 validation, 401 no session, 403 CSRF/origin/signature, 404 not found, 409 conflict/locked, 429 limit, 502 external provider failure). The first UI language is Brazilian Portuguese; messages are plain-language and actionable.

### Factory public routes

| Method | Route | Description |
|---|---|---|
| GET | `/` | Published primary site; with no primary site, redirects to `/setup` if no administrator exists; afterwards, the Factory landing page |
| GET | `/s/:slug` | Published site (friendly 404 if not published/missing); records a view |
| GET | `/healthz` | `{ "ok": true, "name": "site-factory" }` |
| GET | `/setup` | Initial setup page (redirects if an admin exists) |
| GET | `/api/setup/status` | `{ "needsSetup": boolean, "setupTokenRequired": boolean }` |
| POST | `/api/setup` | Creates the first administrator; body `{ mode: "password" \| "google" \| "both", email, name?, password?, google?: { clientId, clientSecret } }`; requires `X-Setup-Token` when `FACTORY_SETUP_TOKEN` exists |
| GET | `/admin/login` | Conditional login page: shows only the active methods according to the global `authMode` (`password`, `google` or `both`) |
| POST | `/api/auth/login` | `{ email, password }` → creates session and sets cookie; refuses administrators whose method does not allow password |
| POST | `/api/auth/logout` | Revokes session and clears cookie |
| GET | `/api/auth/me` | Current session administrator or 401 |
| GET | `/auth/google/start` | Starts Google OAuth for administrators (if configured and the global method allows Google) |
| GET | `/auth/google/callback` | Exchanges code, verifies email/`sub` and creates the administrator session (only if the administrator method allows Google) |
| POST | `/api/agent/messages` | `{ slug, messages }` (published site) or `{ siteId, messages }` (authenticated preview, requires session); returns `{ reply }`. Out-of-scope questions, blocked topics or prompt injection return the configured refusal message (HTTP 200) without calling the provider |
| GET | `/assets/agent.js` | Public agent widget script loaded only on sites with the agent enabled |

### Admin routes (session required; mutations require `X-Factory-CSRF: 1`)

| Method | Route | Description |
|---|---|---|
| GET | `/admin` | Backoffice shell (redirects to `/admin/login` without session) |
| GET | `/api/admin/overview` | Counters (sites, published, views in 30 days and today), checklist and agent state |
| GET | `/api/admin/meta` | Templates (all with `onePage: true`), section schema, default theme and `onePage: true` flag |
| GET | `/api/admin/sites` | Site list with view counts |
| POST | `/api/admin/sites` | Creates site `{ name, slug?, template?, briefing? }` |
| GET | `/api/admin/sites/:id` | Full site |
| PUT | `/api/admin/sites/:id` | Updates `name`, `slug`, `theme`, `content`, `seo`, `agent`, `briefing` |
| DELETE | `/api/admin/sites/:id` | Deletes site and its views |
| POST | `/api/admin/sites/:id/publish` | Validates and publishes (`status = published`) |
| POST | `/api/admin/sites/:id/unpublish` | Returns to draft and clears `is_primary` |
| POST | `/api/admin/sites/:id/primary` | Makes this the primary site (must be published) |
| POST | `/api/admin/sites/:id/generate` | Generates content with AI (site briefing or `{ briefing }` in body) |
| POST | `/api/admin/sites/:id/ai-design` | `{ instruction }` → AI generates and saves `theme`, `seo` and one-page `content` at once |
| GET | `/api/admin/sites/:id/preview` | Rendered HTML of the saved site (same session), with SEO and robots `noindex, nofollow` |
| GET | `/api/admin/settings` | Settings without secrets + `aiKeySet`, `googleSecretSet`, `authMode`, input budget |
| PUT | `/api/admin/settings` | Updates settings; accepts `aiApiKey`, `googleClientSecret`, `googleEnabled`, `authMode`; `clearAiKey`/`clearGoogleSecret` remove |
| POST | `/api/admin/settings/test-ai` | Tests provider credential/URL (calls `/models`) |
| GET/POST | `/api/admin/admins` | Lists/creates administrators; `authMethod` (`password`, `google` or `both`); password required when the method includes password and forbidden when it is Google-only |
| PUT | `/api/admin/admins/:id` | Updates name, role, `authMethod` and/or resets password (`password`, with `currentPassword` when it is your own account); password + `google` method becomes `both` |
| DELETE | `/api/admin/admins/:id` | Removes administrator; never yourself or the last administrator |
| POST | `/api/auth/change-password` | `{ currentPassword?, newPassword }`; requires session and CSRF |
| GET | `/api/admin/analytics?days=30&siteId=` | View series/totals for the panel (`days` accepts 7, 30 or 90; default 30) |
| GET | `/api/admin/ai/usage` | AI agent usage summary (requests, tokens, failures and models) |

## 4. Site format (JSON)

Content is always validated and normalized on the server; unknown types or invalid fields are rejected with clear messages.

### Theme

```json
{
  "primary": "#2563eb",
  "surface": "#f8fafc",
  "background": "#ffffff",
  "text": "#0f172a",
  "accent": "#f59e0b"
}
```

Colors must be `#rrggbb` (6-digit hex). Text over the primary color is chosen automatically by contrast in the renderer.

### Content

```json
{
  "sections": [
    {
      "type": "hero",
      "eyebrow": "Financial consulting",
      "title": "Clarity for your company's finances",
      "subtitle": "Planning, pricing and cash flow for small tech companies.",
      "primaryCta": { "label": "Talk to us", "href": "#contato" },
      "secondaryCta": { "label": "See services", "href": "#servicos" }
    },
    {
      "type": "services",
      "title": "How we can help",
      "subtitle": "Tailored services for your stage.",
      "items": [
        { "title": "Financial planning", "description": "Annual budget and realistic goals." }
      ]
    },
    {
      "type": "faq",
      "title": "Frequently asked questions",
      "items": [
        { "question": "Do you work remotely?", "answer": "Yes, across the whole country." }
      ]
    },
    {
      "type": "contact",
      "title": "Let's talk",
      "text": "We reply within one business day.",
      "email": "hello@example.com",
      "phone": "+55 11 99999-0000",
      "address": "São Paulo, Brazil"
    }
  ]
}
```

### Supported sections

Each type may appear at most once; maximum 12 sections per site. Server-side size limits per field (short text ~160 chars, titles ~200, descriptions/paragraphs ~4,000; lists up to 20 items). The schema below is the same one exposed by `GET /api/admin/meta` (`SECTION_SCHEMAS`) and used by the admin editor and the AI agent schema guide.

| Type | Fields |
|---|---|
| `hero` | `eyebrow` (optional), `title` (required), `subtitle` (optional), `primaryCta` `{label, href}`, `secondaryCta` `{label, href}`, `image` (optional URL), `terminal` (optional; multiline text, up to 1,000 chars, rendered as a terminal block in the editorial theme) |
| `stats` | `title` (optional), `subtitle` (optional), `items` `[{value (required, up to 24), label (required, up to 80), note (optional, up to 200)}]` |
| `stack` | `title` (optional), `items` `[{name (required, up to 60)}]` |
| `index` | `title` (optional), `items` `[{num (optional, up to 4), title (required, up to 120), description (optional, up to 240), href (optional, up to 500; anchor or safe URL)}]` |
| `experience` | `title` (required), `subtitle` (optional), `items` `[{period (optional, up to 60), role (required, up to 160), company (optional, up to 160), description (optional, up to 1,000)}]` |
| `projects` | `title` (required), `subtitle` (optional), `items` `[{name (required, up to 160), description (optional, up to 1,000), tag (optional, up to 80), link (optional http(s) URL)}]` |
| `now` | `title` (required), `text` (required, up to 1,200), `link` `{label, href}` (optional) |
| `services` | `title`, `subtitle` (optional), `items` `[{title, description}]` |
| `features` | `title`, `subtitle` (optional), `items` `[{title, description}]` |
| `about` | `title`, `body` (required; paragraphs separated by a blank line), `image` (optional URL) |
| `testimonials` | `title`, `items` `[{quote, author, role}]` |
| `faq` | `title`, `items` `[{question, answer}]` |
| `cta` | `title`, `text`, `button` `{label, href}` |
| `contact` | `title`, `text` (optional), `email`, `phone`, `address`, `hours` (optional) |

Allowed `href` URLs: start with `#`, `/`, `http://`, `https://`, `mailto:` or `tel:`; anything else (e.g. `javascript:`) is rejected. Images and `projects`/`now` links: `http(s)`/safe URLs only. The `index` `href` is free text in the schema and is sanitized as a safe link by the renderer (anchors `#...` or allowed URLs).

Editorial usage: `hero.terminal` uses newline-separated lines (e.g. `$ whoami` followed by the content) to compose the terminal block; `stats` highlights numbers/indicators with value, label and note; `stack` lists topics/technologies; `index` builds a numbered table of contents with shortcuts to other sections; `experience` is a career timeline; `projects` lists projects/open source with an optional tag and link; `now` highlights what is currently in progress with an optional link.

### SEO and public agent (per site)

```json
{
  "seo": {
    "title": "Mateus Moutinho — Developer and consultant",
    "description": "Personal site with projects, services and contact.",
    "keywords": "development, cloudflare, consulting",
    "author": "Mateus Moutinho",
    "language": "pt-BR",
    "robots": "index, follow",
    "canonical": "https://example.com/",
    "ogImage": "https://example.com/og.png",
    "siteUrl": "https://example.com",
    "twitterHandle": "@example"
  },
  "agent": {
    "enabled": true,
    "name": "Iris",
    "greeting": "Hi! I'm Iris...",
    "allowedTopics": "career, projects, stack, services and curiosities",
    "blockedTopics": "politics, religion, family, relationships, address, documents, invented prices or policies",
    "refusal": "I don't say just anything...",
    "suggestions": ["What services?", "What is the stack?"]
  }
}
```

- The public renderer outputs `<title>`, `meta description`, `robots`, `theme-color`, `keywords`, `author`, `canonical`, Open Graph, Twitter Card and JSON-LD (`Person`). The admin preview forces `robots = noindex, nofollow` and omits `canonical`.
- The public agent answers only from the site's published content; the refusal message is returned literally for blocked topics, numeric ratings, sensitive data and prompt injection attempts, without calling the provider. The submitted history is length-limited and token usage is recorded in `agent_usage`.
- With `agent.enabled = true`, the renderer injects inline CSS and `<script src="/assets/agent.js" defer>`; the CSP allows only same-origin scripts.

### Slugs and templates

- Slug: `^[a-z0-9][a-z0-9-]{0,58}[a-z0-9]$` (2–60 chars), no reserved words (`admin`, `api`, `setup`, `assets`, `auth`, `s`, `preview`, `healthz`, `favicon.ico`, `robots.txt`, `sitemap.xml`).
- **Every template is one-page:** the whole site is a single page with sections and internal anchors (`onePage: true` in `TEMPLATES`, in `/api/admin/meta` and in `<body data-one-page="true">`).
- Starting templates (name/template): `editorial` (Editorial consultancy), `mateus` (Personal site — Mateus Moutinho), `consultoria` (Consultancy), `landing` (Landing page), `portfolio` (Portfolio), `catalogo` (Service catalog). Each template defines starting sample sections, a default palette and, when applicable, initial SEO and agent; the admin can add, remove and reorder sections.
- **Editorial visual (templates `editorial` and `consultoria`):** dark theme and serif/display typography, with block-based reading. The starting content of `editorial` and `consultoria` uses the palette `primary #e8e3d8`, `surface #121214`, `background #0a0a0b`, `text #f4f2ee`, `accent #d7b56d` and the sections `hero` (with `terminal`), `stack`, `stats`, `index`, `experience`, `projects`, `now`, `services` and `contact`. The renderer/admin editor treat both templates with the same editorial visual and allow editing, adding, removing and reordering any section.
- **`mateus` template:** dark editorial visual adapted to Mateus Moutinho's personal site, with initial SEO (title, description, language) and the public **Iris** agent enabled with the exact refusal message.
- **Compatibility:** the classic `landing`, `portfolio` and `catalogo` templates keep their previous palette and visual, and every classic section type remains accepted and normalized. No database migration is needed: `sites.template` still stores the template identifier and content stays in JSON; the editor builds fields from the API schema, so the new types appear automatically without a contract change.

## 5. Settings (`settings`)

| Key | Default | Description |
|---|---|---|
| `site_name` | `Site Factory` | Name shown on admin screens |
| `ai_base_url` | `https://api.openai.com/v1` | OpenAI-compatible base URL (without `/chat/completions`) |
| `ai_model` | `gpt-4o-mini` | Model name at the provider |
| `ai_api_key_enc` | (empty) | Encrypted provider key (AES-GCM) |
| `agent_system_prompt` | default pt-BR prompt | Agent persona/rules; the server always requires JSON output |
| `agent_temperature` | `0.7` | 0 to 1 (UI validates 0–1) |
| `agent_max_output_tokens` | `1800` | Max tokens in the response |
| `agent_context_window` | `8192` | Model context window in tokens |
| `google_client_id` | (empty) | OAuth Client ID |
| `google_client_secret_enc` | (empty) | Encrypted Client Secret |
| `google_enabled` | `0` | `1` when Google is configured and enabled |
| `auth_mode` | (empty → derived) | Global login method: `password`, `google` or `both`; when empty, uses `google` if `google_enabled` is on, otherwise `password` |

Encryption keys are never exposed in `GET /api/admin/settings`. The API returns `aiKeySet`, `googleSecretSet`, `googleEnabled`, `authMode`, `masterKeySet` and the computed input budget (`inputBudgetChars`).

## 6. Agent context window

```
input_tokens = max(256, agent_context_window - agent_max_output_tokens - 512)
input_chars = input_tokens * 4
briefing_max = max(200, input_chars - length(system_prompt) - length(schema_guide) - 400)
```

- The briefing is trimmed (preferably at a word boundary) to `briefing_max` before building the user message.
- The schema guide lists allowed sections and the `{ "sections": [...] }` format; it is always appended, even with a custom prompt.
- Provider request: `POST {ai_base_url}/chat/completions` with `{ model, messages: [system, user], temperature, max_tokens: agent_max_output_tokens, response_format: { type: "json_object" } }`.
- Expected response: `choices[0].message.content` containing JSON; the server strips code fences, extracts from the first `{` to the last `}`, validates and normalizes.
- Provider `usage` is recorded in `agent_usage`; on error, stores `ok = 0` and a secret-free message.
- UI presets: Balanced (0.7 / 8192 / 1800), Short and cheap (0.5 / 4096 / 900), Long and detailed (0.8 / 16384 / 3500).

## 7. Cryptography and authentication

| Item | Specification |
|---|---|
| Password hash | PBKDF2-HMAC-SHA256, random 16-byte salt, 60,000 iterations, 32-byte output, constant-time compare |
| Session token | 32 random bytes base64url; cookie `factory_session`; database stores hex SHA-256 |
| Admin cookie | `HttpOnly; SameSite=Lax; Path=/; Max-Age=604800`; `Secure` when request URL is HTTPS |
| Session | 7-day expiry; `DELETE` on logout; expired sessions removed at login and by cron |
| Login lock | 8 failures on the same account within 15 minutes → 15-minute lock (`429`) |
| OAuth state | 32 random bytes; hash in `oauth_states`; 10-minute expiry |
| Secret encryption | AES-GCM 256-bit; key = SHA-256(`FACTORY_MASTER_KEY`); random 12-byte IV; format `v1.<iv_b64>.<ciphertext_b64>` |
| CSRF header | `X-Factory-CSRF: 1` on every authenticated admin mutation |
| Origin | If `Origin` exists and differs from the request origin → `403` |
| Admin Google | Only signs in if the verified email already exists in `admins` and both the global method (`authMode`) and the administrator method (`auth_method`) allow Google; links `google_sub` on first use |
| Conditional login | The global method (`password`/`google`/`both`) defines the controls shown at `/admin/login` and which flows accept a session; each administrator only signs in through the method(s) of their `auth_method` |

## 8. Analytics

- Recording: when serving `GET /s/:slug` or `GET /` (when it is a primary site). Ignores common bot user-agents. Fields: `site_id`, `path` (path without query), `day` (UTC `YYYY-MM-DD`), `country` (`request.cf.country` when available), `device` (`mobile`, `tablet`, `desktop` or `unknown`), `referrer` (external hostname, max 120 chars) and `created_at`.
- No IP, no cookie, no visitor identifier. There are no unique visitors; the panel reports “views”.
- Panel queries: period totals and today, daily series padded with zeros, per site, top pages, countries and devices.
- Retention: 365 days; daily cron deletes older rows.

## 9. Local wizard

Standalone Node program, independent from the Worker, run with `node sandbox/setup.ts` (or `npm run setup`), listening only on `127.0.0.1:4321`:

| Local route | Purpose |
|---|---|
| `GET /` | Wizard page (screens 1-4 + component/integration selection) with the **Setup environment** radio: `Local (localhost)` selected by default or `Cloudflare (Create Application)` (instructions only) |
| `GET /api/orchestration-options` | Public orchestrator catalog without secrets: `{ presets, components }` (presets `minimal`/`consultancy`/`full` and catalog with repositories, branches, dependencies, secrets and manual steps) |
| `POST /api/validate-cloudflare` | Validates token (`GET /user/tokens/verify`), lists accounts (`GET /accounts`), discovers the `workers.dev` subdomain (`GET /accounts/{id}/workers/subdomain`) and zones (`GET /zones`); also returns `targets` (production/sandbox) and `orchestration: { presets, components }` |
| `POST /api/check-address` | Resolves the address (`workers`, `subdomain` or `apex`) and lists conflicting DNS records (`A`, `AAAA`, `CNAME`) |
| `POST /api/apply` | Confirms screen 4, validates `components`/`preset`/integrations and builds the plan; accepts `resumeJobId` to resume a previous job; generates secrets in memory and runs the per-component plan (clone/install/rename/deploy/secrets/setup/domain/health), returning `202 { jobId, startedAt }` |
| `GET /api/job/:id` | Per-component steps and state; `final.components` (status, Worker, URL, message) and `final.manualSteps` (manual steps checklist); friendly pt-BR errors, no stack traces |
| `POST /api/close` | Shuts down the local server at the end |

Rules: credentials stay in memory; nothing written into repository files; exits at the end; never acts without confirmation on screen 4. The environment radio does not change the set of configurable options; it only explains where setup runs and how secrets/deploy are handled. On the published Worker (`/setup`), the same component appears with the **Cloudflare (Create Application)** radio selected.

In addition to the environment radio, the wizard offers a **deployment target** (`Production` or `Sandbox/staging`), reusing the helpers in `sandbox/deploy-target.ts` (name `<production>-sandbox`, never equal to production) and the same Worker code; deploying to Sandbox never changes the production Worker. The sandbox target has its own secrets, address and `/setup`; the manual path `npm run deploy:sandbox` / `npm run secret:sandbox` remains available. Details in [Deployment and operations](04-deployment-and-operations.md#d-separate-sandboxstaging-worker-optional-recommended).

### 9.1 Moljud component orchestrator

The wizard can also publish the Moljud stack as **separate Workers**, each with its own repository, Durable Object/SQLite database, URL and secrets (never a monorepo or code copy between projects). The choice is optional: without `components`/`preset`, the plan remains Redoma + Site Factory.

#### Component catalog

| Id | Kind / repository (branch) | Local directory | Worker | Dependencies | Worker secrets | Health / notes |
|---|---|---|---|---|---|---|
| `redoma` | Local engine (downloaded by bootstrap into `redoma/` and `deps/`) | — | — | — | — | `GET /healthz`; always included as the base |
| `site-factory` | Local Worker (this repository) | — | `site-factory` (or production/sandbox name) | `redoma` | `FACTORY_MASTER_KEY`, `FACTORY_SETUP_TOKEN` | `GET /healthz`; keeps `POST /api/setup`, custom domain and admin |
| `chancela` | `https://github.com/Moljud-Open-Source/Chancela.git` (`main`) | `chancela` | `chancela` | `redoma` | `CHANCELA_INTERNAL_AUTH_TYPE` (`google`), `CHANCELA_GOOGLE_CLIENT_ID`, `CHANCELA_GOOGLE_CLIENT_SECRET`, `CHANCELA_FIRST_ROOT_EMAIL` | `GET /healthz`; manual Google OAuth and panel steps |
| `task-manager` | `https://github.com/Moljud-Open-Source/task-manager.git` (`main`) | `task-manager` | `task-manager` | `redoma`, `chancela` | `CHANCELA_URL`, `CHANCELA_API_KEY` (`chk_…`) | `GET /healthz`; SSO through Chancela |
| `finance-manager` | `https://github.com/Moljud-Open-Source/finance-manager.git` (`main`) | `finance-manager` | `finance-manager` | `redoma`, `chancela` | `CHANCELA_URL`, `CHANCELA_API_KEY` (`chk_…`), `RESEND_API_KEY` (optional) | `GET /healthz`; SSO through Chancela |
| `moljud-research` | `https://github.com/Moljud-Open-Source/moljud-research.git` (`main`) | `moljud-research` | `moljud-research` | `redoma`, `chancela` | `CHANCELA_URL`, `CHANCELA_API_KEY` (`chk_…`) | `GET /healthz`; `requiresR2: true` (bucket `research-files`) |

Each definition (`ComponentDefinition`) has `id`, `label`, `description`, `kind` (`engine` or `worker`), `repo`, `branch`, `directory`, `workerName`, `dependsOn`, `secrets` (`[{name, label, required}]`), `healthPath` (`/healthz`), `requiresR2` and `manualSteps`. On Sandbox, `componentWorkerName` derives `<workerBase>-sandbox` for cloned components and uses `sandboxWorkerName` for Site Factory; the Redoma engine does not produce a Worker.

#### Presets and resolution

| Preset | Label | Components |
|---|---|---|
| `minimal` | Redoma + Site Factory only | `redoma`, `site-factory` |
| `consultancy` | Consultancy site + Chancela | `redoma`, `site-factory`, `chancela` |
| `full` | Full Moljud stack | `redoma`, `site-factory`, `chancela`, `task-manager`, `finance-manager`, `moljud-research` |

`planOrchestration` rules:

- Explicit `components` take precedence over `preset`; with neither, the default is `["site-factory"]` (which gains `redoma` and matches `minimal`, with `presetId: null`).
- `preset` is normalized (accent-insensitive, lowercase, hyphens) and accepts pt-BR/EN aliases (`consultoria`, `consultoria-editorial`, `site-consultoria`, `stack`, `stack-completa`, `all`, `completo`, `tudo`, `so-redoma`, `apenas-site-factory` etc.); unknown preset → `400`.
- `redoma` is added automatically whenever any component is selected; empty list, non-array or unknown component → `400`.
- Required dependencies are **not added silently**: selecting `task-manager`, `finance-manager` or `moljud-research` without `chancela` returns `400` explaining that the app depends on Chancela for SSO. Duplicate dependencies are removed and the order is stable topological (dependencies first; ties resolved by catalog order: Redoma, Site Factory, Chancela, task-manager, finance-manager, moljud-research).

#### Plan format (`OrchestrationPlan`)

```ts
type ComponentId = "redoma" | "site-factory" | "chancela" | "task-manager" | "finance-manager" | "moljud-research";
type OrchestrationStepKind = "check" | "clone" | "install" | "rename" | "deploy" | "secrets" | "setup" | "domain" | "health";

interface OrchestrationStep {
  key: string;                 // e.g. "redoma:check", "chancela:clone", "task-manager:deploy"
  component: ComponentId;
  kind: OrchestrationStepKind;
  label: string;
  dependsOn: string[];         // keys of previous steps
}

interface OrchestrationPlan {
  components: ComponentId[];   // topological order
  presetId: string | null;
  steps: OrchestrationStep[];
  manualSteps: string[];
}
```

Steps generated per component:

- `redoma`: `redoma:check` (checks the local engine).
- `site-factory`: `site-factory:secrets` (generates secrets in memory), `site-factory:deploy`, `site-factory:worker-secrets`, `site-factory:setup`, `site-factory:domain`, `site-factory:health`.
- Other components (`chancela` and apps): `<id>:clone`, `<id>:install`, `<id>:rename`, `<id>:deploy`, `<id>:secrets`, `<id>:health`.

Each step depends on the previous step of the same component; the first step of a component depends on the last step of its dependencies (for example, `task-manager:clone` depends on `redoma:check` and `chancela:health`). Initial `manualSteps` list the general notices (separate Workers; Site Factory URL; Chancela Google login; app `chk_…` credential; `research-files` R2 bucket).

#### Extended `validateApplyInput` (`plan` and `integrations`)

`ValidatedApply` keeps `target`, `workerName`, `email`, `mode`, `password`, `google`, `setupPayload`, `address` and `confirmDomainReplace`, and adds:

- `components: ComponentId[]` — plan components in topological order.
- `plan: OrchestrationPlan` — full plan generated by `planOrchestration({ components, preset, productionName, target })`.
- `integrations: IntegrationInput` — validated integrations: `chancelaUrl`, `chancelaGoogle { clientId, clientSecret }`, `chancelaRootEmail`, `chancelaApiKeys` (per app) and `resendApiKey`.

The `POST /api/apply` payload accepts, in addition to the old fields, `components?`, `preset?`, `chancelaUrl`, `chancelaGoogleClientId`, `chancelaGoogleClientSecret`, `chancelaRootEmail`, `chancelaApiKeys` (object `{ "task-manager"?: string, "finance-manager"?: string, "moljud-research"?: string }`) or the flat fields `chancelaKeyTask`, `chancelaKeyFinance`, `chancelaKeyResearch`, and `resendApiKey?`. Old payloads without these fields remain valid and yield `components: ["redoma", "site-factory"]`, `presetId: null` and empty integrations; the order and messages of existing validations (screen 4 confirmation, environment, email, sign-in, address) are preserved.

Integration validation (`validateIntegrations`): `chancelaUrl` when provided must be an `http(s)` URL (trailing slashes stripped); `chancelaGoogleClientId` and `chancelaGoogleClientSecret` must be provided together (or both blank) with 500/2,000-character limits; `chancelaRootEmail` must be a valid email; `chk_…` keys are only validated/stored for apps actually present in the plan, without whitespace and up to 500 characters; `resendApiKey` is optional (up to 2,000 characters).

Secrets assembled by `componentSecrets`:

- `site-factory`: `FACTORY_MASTER_KEY` (32 random bytes base64) and `FACTORY_SETUP_TOKEN` (32 random bytes base64url), generated in the wizard's memory (or reused from a resumed job).
- `chancela`: `CHANCELA_INTERNAL_AUTH_TYPE=google`; `CHANCELA_GOOGLE_CLIENT_ID` and `CHANCELA_GOOGLE_CLIENT_SECRET` (when provided); `CHANCELA_FIRST_ROOT_EMAIL` uses `chancelaRootEmail` or falls back to the Site Factory administrator email.
- Apps (`task-manager`, `finance-manager`, `moljud-research`): `CHANCELA_URL` (the newly published Chancela Worker URL takes precedence, otherwise the provided URL) and `CHANCELA_API_KEY` (the app's `chk_…` credential). `finance-manager` receives `RESEND_API_KEY` only when provided.
- Missing required secrets do not abort the deploy: the `secrets` step returns `warning`, and pending names become manual checklist items (store them in the Cloudflare dashboard for that Worker).

#### `.data/orchestrator/` directory, execution and isolation

- Clones live in `.data/orchestrator/<directory>/` (or `<component.id>`), inside `.data/`, which is already gitignored; nothing is copied into `sandbox/` or committed. `redoma` and `site-factory` are local and are not cloned.
- Per-component steps: `clone` (when `package.json` is missing at the destination, `git clone --depth 1 --branch <branch> <repo> <dir>`; if the folder already has `package.json`, it is reused); `install` (`npm install --no-audit --no-fund` when there is no `node_modules`); `rename` (checks the `name` in `wrangler.jsonc` and calls `npm run rename -- <workerName>` if different); `deploy` (`npm run deploy` in the component directory with `CLOUDFLARE_API_TOKEN`/`CLOUDFLARE_ACCOUNT_ID` in the environment; Site Factory uses the existing Redoma/sandbox flow); `secrets` (`PUT /accounts/{accountId}/workers/scripts/{workerName}/secrets` for each secret); `health` (`GET <workersDevUrl>/healthz` with retries). Site Factory also runs `setup` (`POST /api/setup` with `X-Setup-Token`) and `domain` (Custom Domain, keeping `workers.dev` if it fails).
- Jobs stay in process memory (cleaned after 24 hours). A failure is **isolated per component**: running/pending steps of that component become `error`, but already published components stay up; independent components continue. If Chancela is unavailable (neither `workerUrls.chancela` nor a provided `chancelaUrl`), dependent apps fail with a message explaining they depend on Chancela.
- `GET /api/job/:id` exposes `state` (`running`/`done`/`error`), `steps` (`key`, `label`, `status` `pending|running|done|warning|error`, `message`), `final` (when done: `url`, `adminUrl`, `siteUrl`, `customDomainActive`, `workerName`, `target`, `notice`, `components: [{ id, label, status, workerName, url, message }]`, `manualSteps`) and `error: { message, hint }`.
- **Resume:** `POST /api/apply` with `resumeJobId` looks up the previous job in memory; if missing, it returns `404` advising to publish again. For components still in the plan, it copies secrets, already obtained URLs (`workerUrls`), `deployed` state, non-error results and manual warnings; steps previously `done`/`warning` are marked `done` (“Already completed in the previous attempt.”) and skipped, continuing only from the pending point. The **“Resume publishing”** button on screen 4 uses this path.
- **Manual checklist:** `job.final.manualSteps` is the deduplicated union of `plan.manualSteps`, `buildManualChecklist` (depends on `adminEmail`, `workerUrls`, `integrations` and `deployed`) and `manualWarnings` (pending secrets). Depending on the plan it includes: registering the app in the Chancela panel and copying the `chk_…` credential (created manually in the panel, never generated by the wizard); storing `CHANCELA_API_KEY`/`CHANCELA_URL` in app Workers when not provided; completing the first root sign-in via Google and, if Google credentials are missing, storing them with redirect `https://<chancela>/auth/google/callback`; enabling R2 and creating/binding the `research-files` (`FILES`) bucket for `moljud-research`; opening Site Factory `/admin` and creating/publishing a site with the “Consultoria editorial” template.

#### Wizard and orchestrator security

- Cloudflare token, passwords, generated secrets, Google keys, `chk_…` and `RESEND_API_KEY` live only in the Node process memory; wizard sessions are an in-memory map with an `HttpOnly; SameSite=Strict` cookie. Nothing is written to `.dev.vars`, `wrangler.jsonc`, `.data` or any repository file.
- Child processes use `spawn` with `shell: false`, fixed/validated arguments (never shell strings), `cwd` restricted to the project/`.data/orchestrator`, an ephemeral environment with the token only in the deploy process and `windowsHide`; outputs are size-limited and secrets are redacted (`***`) before building error messages/hints.
- The local server only accepts `Host` `127.0.0.1:4321`/`localhost:4321` and checks `Origin` when present; external requests receive `403`. Responses carry `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`; the HTML uses a restrictive CSP (`default-src 'none'; script-src 'self'; ... frame-ancestors 'none'`) and the Worker's public/private pages keep their own CSP and HTML escaping (see sections 2, 4 and 7), without using `innerHTML` for user content.
- URLs and names are validated on the server; body limits (1 MB) and list/field limits prevent abusive payloads.

## 10. Tests (`sandbox/*.test.ts`)

- **auth:** single setup, creation with password and/or Google, correct/wrong login, lock after 8 failures, cookie/attributes, logout, password change, CSRF, blocked access to `/api/admin/*`, multiple administrators, removal respecting the last admin, Google linking for admin.
- **sites:** template creation (including `editorial` and `consultoria` with the editorial visual), duplicate/reserved slug, content/theme/URL validation including the new section types (`stats`, `stack`, `index`, `experience`, `projects`, `now` and `hero.terminal`), update, publish/unpublish/primary, delete, preview and render with HTML escaping.
- **agent:** no key, encrypted key never returned, success with mocked `http.fetch`, invalid response, provider error, briefing trimmed by budget, usage logging.
- **analytics:** view recorded only on published sites and bots ignored, aggregations by period/site/page/country/device, day filters with fallback, AI usage (requests, failures, tokens, models), cron cleanup with 365-day retention.
- **render:** every section (classic and editorial) renders, invalid colors rejected, no script injection, data escaped.
- **headers:** CSP, `X-Frame-Options`, `nosniff`, `X-Robots-Tag`/`noindex` meta on `/setup`, login and `/admin`, and static `robots.txt`.
- **deploy-target:** `<production>-sandbox` name derivation, 50-character limit, rejection of production-equal or invalid names, deploy/secret options and Wrangler arguments targeting the sandbox Worker without changing production.
- **setup-core:** token/accounts/zones validation, address resolution and DNS conflicts, screen-4 payload validation, secret storage, admin creation, domain attach with confirmation, `/healthz` and deploy error translation.
- **orchestrator:** coherent catalog and presets, alias resolution and `components` precedence, automatic Redoma inclusion, Chancela dependency error, topological ordering and step chaining, Worker names in production/sandbox, integration and per-component secret validation, deduplicated manual checklist and `validateApplyInput` backward compatible with old payload plus `plan`/`integrations`.
