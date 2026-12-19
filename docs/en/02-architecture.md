# 02 - Architecture

## 1. Overview

```
Visitor → Cloudflare Worker (Redoma) → Durable Object SQLite ("factory")
              ├── static assets (sandbox/public)
              ├── real site / primary site at /
              ├── published sites at /s/<slug>
              ├── BackOffice /admin + /api/admin/* APIs
              ├── Google login /auth/google/* and Chancela /auth/chancela
              └── optional local wizard (Node, 127.0.0.1:4321) → Cloudflare API
```

Everything runs on Cloudflare, with no VPS. The repository versions only the Factory (`sandbox/`, docs and configuration); `redoma/` and `deps/` are downloaded on `npm install` / `npm run bootstrap`. Diagram: [`docs/diagrams/configurator-and-backoffice.svg`](../diagrams/configurator-and-backoffice.svg).

## 2. Repositories and updates

- **Source:** `Moljud-Open-Source/Redoma` for the engine and this repository for the Factory.
- **Mateus's personal remote:** `https://github.com/MateusMoutinhoPersonalRepos/site.git` (`mateus`), used to view the updated BackOffice without deploying.
- **Out of Git:** `redoma/`, `deps/`, `.data/`, `node_modules/`.
- **Updates:** `npm run bootstrap -- --force` and `npm run update` (see `06-repositories-and-updates.md`).

## 3. Technologies

| Piece | Use |
|---|---|
| Redoma | Router, Durable Object SQLite and deploy engine. |
| Cloudflare Workers + Durable Objects | Runtime and per-environment SQLite database. |
| Assets (`sandbox/public`) | BackOffice, login, setup and real-site CSS/JS. |
| TypeScript/Node 22 | Worker and local wizard code. |
| GitHub Actions | Tests and deployment. |

## 4. Worker modules (`sandbox/`)

| File | Responsibility |
|---|---|
| `main.ts` | Root routes (`/`, `/index.html`, `/factory`, `/pt`), `/setup`, login, `/auth/chancela`, `/admin`, daily cron. |
| `api.ts` | Setup/auth/admin APIs: overview, analytics, AI usage, admins, connections, contacts, settings. |
| `auth.ts` | Admins (PBKDF2 password, Google OAuth, `password`/`google`/`both` methods), sessions, CSRF, throttling, OAuth error messages. |
| `settings.ts` | Configuration keys, secret encryption, `effectiveAuthMode` (Google preferred). |
| `onboarding.ts` | Initial state and `FACTORY_SETUP_TOKEN`. |
| `setup-wizard.*`, `setup.ts`, `setup-core.ts` | 4-screen local wizard, Cloudflare validations, orchestrator and deploy. |
| `pages.ts` | BackOffice, login, `/setup`, `/factory` HTML, icons and brand. |
| `site-store.ts`, `sites.ts`, `render.ts` | Site CRUD, validation/normalization, templates, rendering and SEO. |
| `site-api.ts`, `public-api-helpers.ts` | Site APIs, preview/publish/primary, public agent compatible with the real site, summaries. |
| `agent.ts` | AI content/design generation and public agent (Iris). |
| `connections.ts` | Moljud presets, connection CRUD, encrypted key, `/healthz` test. |
| `contacts.ts` | Contact validation and management. |
| `chancela.ts` | Optional Chancela login integration. |
| `mateus-home.ts` | Faithful real-site HTML served at `/` with no primary site. |
| `analytics.ts`, `crypto.ts`, `db.ts`, `utils.ts` | Cookie-less analytics, AES-GCM, migrations, helpers. |

## 5. Main flows

### 5.1 Visitor
- `/`: renders the published primary site if present; otherwise the real site (`MATEUS_HOME_HTML`). `/index.html` behaves the same.
- `/s/<slug>`: published site; draft/missing returns a friendly 404.
- `/versions/...`, `/style/...`, `/scripts/...`: real-site assets served by the `ASSETS` binding.

### 5.2 Administrator
- `/admin/login`: Google-first login; password and/or Chancela according to effective configuration. With no admin, redirects to `/setup`.
- `/admin`: BackOffice shell with tabs and authenticated APIs (session in `HttpOnly` cookie, mutations require `X-Factory-CSRF: 1`).
- Adding an admin in **Admins**: enter the Gmail; method `google` needs no password. First login links `google_sub`.
- Common OAuth errors (`access_denied`, `redirect_uri_mismatch`) return messages pointing to test users/redirect URI.

### 5.3 Site creation
- One-page templates: `editorial`, `mateus`, `consultoria`, `landing`, `portfolio`, `catalogo` and `dinamico` (free structure with validated custom sections).
- Two-column editor with live preview; “Create with AI” generates theme, SEO and sections from the briefing.

### 5.4 Setup and deployment
- Local wizard: screens 1-4 (Cloudflare → login → address → summary/deploy), orchestration plan, per-component deploy, secrets and manual checklist.
- `/setup`: page on the newly published Worker to create the first admin and store encrypted Google credentials.

## 6. Data model

| Table | Content |
|---|---|
| `admins` | Admins: email, role, PBKDF2 hash/salt, `google_sub`, `auth_method` (`password`/`google`/`both`). |
| `sessions` | Sessions (token hash, expiry). |
| `login_attempts` | Attempt throttling (15-min lock after 8 failures). |
| `settings` | Key/value settings (including encrypted secrets). |
| `oauth_states` | Temporary OAuth states. |
| `sites` | Sites: slug, name, template, status, `is_primary`, theme, content, briefing, SEO, agent, timestamps. |
| `views` | Page views (site, page, day, country, device, referrer) with no cookies. |
| `agent_usage` | AI token usage (success/error). |
| `internal_keys` | Master key generated automatically when needed. |
| `connections` | Linked Moljud Workers (name, kind, URL, encrypted key, status/latency/detail). |
| `contact_requests` | Received contacts (name, email, WhatsApp, service, message, status). |
| `agent_summaries` | Public-agent conversation summaries (cleaned after 180 days). |

Migrations are **additive** (`db.ts`); never edit a migration already applied in production.

## 7. Routing and isolation

- `/` and `/index.html` → primary published site or the real site.
- `/factory` → Site Factory landing page (setup/login links).
- `/pt` → redirects to `/versions/pt/index.html`.
- `/admin`, `/admin/login`, `/setup` → UI; `noindex, nofollow`.
- `/healthz` → `{ ok: true, name: "site-factory" }`.
- `/api/*` → public and admin APIs; `/auth/*` → Google/Chancela.
- Sites are isolated by ID/slug in the same database; public assets live in `sandbox/public`.

## 8. Constraints and decisions

- Durable Object SQLite has storage/query limits; analytics and contacts are bounded and pruned by cron.
- Static assets are served by the `ASSETS` binding with no per-site logic.
- Secrets never return to the browser; APIs expose only `*Set`/`apiKeySet`.
- Connection `/healthz` tests have a 6-second timeout and fail in isolation.
- Restrictive CSP, `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy` and `Permissions-Policy`.

## 9. Delivery phases

Phases 0-6 completed (docs, database, auth, BackOffice, sites/rendering, AI/analytics, local wizard) plus recent deliveries: `mateus` template, per-site SEO/agent, Moljud orchestrator, BackOffice renamed with icons, Connections/Contacts tabs, Google-first login, Chancela integration, faithful real site at `/`, `dinamico` template and a 68-test suite.
