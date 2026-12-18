# 02 — Architecture

[Index](../../README.md) · [Português](../pt-BR/02-arquitetura.md) · Previous: [Concept](01-concept.md) · Next: [Product and experience](03-product-and-experience.md)

## 1. Overview

Site Factory is **one Redoma Worker** with one SQLite database (Durable Object) and static assets. There is no traditional server, VPS or external database.

![Architecture diagram](../diagrams/architecture.svg)

Layers:

1. **Cloudflare edge:** HTTPS, domain, routing to the Worker.
2. **Worker `site-factory`:** public routes, backoffice, APIs, admin and customer authentication, renderer, store/checkout, payment adapters, AI agent and analytics.
3. **Durable Object SQLite (`factory`):** admins, sessions, settings, sites, views, login attempts, OAuth states, agent usage, store (products, coupons, shipping), customers, orders, payment events and encrypted credentials per site.
4. **External services:** OpenAI-compatible AI provider (optional), Google OAuth (optional) and payment providers chosen per site (Mercado Pago, Stripe, PagSeguro/PagBank, Asaas, Pagar.me, InfinitePay and extensible).
5. **Source and deploy:** private GitHub repository + GitHub Actions (or `npm run deploy`); the Redoma engine is downloaded on demand from the public `Moljud-Open-Source/Redoma` repository into `redoma/` and `deps/`, which are not versioned in this repository.

## 2. Repository and update model

This is deliberate: **the Factory repository holds only the Factory; Moljud repositories are not copied into or aggregated inside it**. What happens is different:

| Item | Source | How it enters | Versioned in this project? |
|---|---|---|---|
| Redoma engine (`redoma/` and `deps/`) | `Moljud-Open-Source/Redoma` (main) | `npm install` runs `scripts/bootstrap.mjs` (preinstall) and downloads the folders if missing; `npm run update` updates them later, with the user's confirmation | **No** (`.gitignore`); exists only as a downloaded local copy |
| Factory code (`sandbox/`, docs, `scripts/bootstrap.mjs`) | This private `site-factory` repository | Written here and versioned on GitHub | Yes, this is the project |
| Chancela, task-manager, finance-manager, moljud-research | Their own Moljud repositories | **Not** downloaded into the Factory in the MVP. If used, they run as separate Workers/services, each from its own repository/version | No |
| Generated sites | Briefing + template + AI/editing | Records in the Worker's SQLite database | They are data, not repositories |

The wizard/configurator is an **orchestrator**, not a bundler of every repository:

- ensures the Redoma engine has been downloaded (bootstrap) and, when the user confirms, updates it to the latest version;
- deploys the Factory from this repository's `main` branch (push → GitHub Actions → Cloudflare);
- optionally, in the future, may deploy other Moljud Workers **separately**, each from its own repository, linking them only by URL/key (e.g. Chancela for SSO). That never merges code or databases;
- never copies code from another repository into `sandbox/` and never silently replaces production code without tests.

The detailed flow is in [Repositories, versions and updates](06-repositories-and-updates.md).

## 3. Technologies and rationale

| Layer | Choice | Why |
|---|---|---|
| Language | TypeScript (erasable syntax only) | Redoma and Worker; no build step for the app |
| Engine | Redoma | Provides server, database, files, cron, secrets, tests and Cloudflare deploy |
| Runtime | Cloudflare Workers | Serverless scaling, HTTPS and domain included, free tier to start |
| Database | SQLite in a Durable Object | Zero provisioning; migrations as a SQL list; transactions via `batch` |
| Frontend | Plain HTML + CSS + JavaScript in `sandbox/public/` | No framework or build; fast, accessible, easy to maintain |
| Cryptography | Web Crypto API (PBKDF2, SHA-256, AES-GCM) | Native to the runtime, no dependencies |
| Agent | HTTP to an OpenAI-compatible API | Works with OpenAI, OpenRouter, Groq and similar |
| Deploy | GitHub Actions + Redoma (`npm run deploy`) | Publishes on every push to `main`, after tests |
| Local wizard | Node.js (≥ 22.18) | Already required by Redoma; opens a browser at `localhost` and orchestrates setup |
| Tests | Redoma kit (`npm run test`) | Runs the app on the real local runtime with an empty database per test |

## 4. Worker components

| Planned module in `sandbox/` | Responsibility |
|---|---|
| `main.ts` | Entry point; registers routes and cron |
| `db.ts` | Opens the `factory` database with migrations |
| `crypto.ts` | Password hashing, tokens, constant-time comparison, AES-GCM |
| `settings.ts` | Settings keys with defaults; read/write; never returns secrets |
| `auth.ts` | Initial setup, password login, logout, session, throttling, password change, Google OAuth |
| `sites.ts` | Content validation/normalization, themes, templates, slugs and CRUD |
| `store.ts` | Products, coupons, shipping, orders, checkout, stock, customer accounts and webhooks |
| `payments/providers.ts` | Payment adapters per provider (hosted checkout, webhook, credential validation) |
| `payments/registry.ts` | Provider catalog with logos, installation status and credential fields |
| `render.ts` | Safe HTML rendering of sections, theme, storefront/store, checkout, customer account and order pages |
| `agent.ts` | AI provider call, response validation, context budget and usage logging |
| `analytics.ts` | View recording and aggregate queries; overview and sales |
| `admin.ts` | `/api/admin/*` routes protected by session + CSRF, including store, payments, orders, customers and administrators |
| `pages.ts` | HTML for `/setup`, login and admin shell (pt-BR copy) |
| `setup.ts` (Node) | Local wizard at `localhost:4321` — **not** imported by the Worker |
| `public/assets/admin.js`, `admin.css`, `providers/*.svg` | Backoffice interface and provider logos |
| `scripts/bootstrap.mjs` (root, Node) | Downloads `redoma/` and `deps/` on demand during `preinstall`; not part of the Worker |
| `scripts/payments.mjs`, `payment-providers.json` | Lists and downloads payment adapters on demand; versioned provider catalog |

Redoma rules respected: the app only reaches the outside world through `deps` (`server`, `databases`, `http`, `secrets`, `cron`, `files`); `redoma/` and `deps/` are downloaded from the official repository, stay out of Git and are never edited by hand.

## 5. Main flows

### 5.1 Visitor opens a site

```mermaid
sequenceDiagram
    participant V as Visitor
    participant W as Worker site-factory
    participant D as SQLite (Durable Object)
    V->>W: GET /s/consultancy-x (or /)
    W->>D: SELECT published site (slug or primary)
    D-->>W: site + JSON content + theme
    W->>W: Render HTML with escaping
    W->>D: INSERT view (day, country, device, path)
    W-->>V: Site HTML
```

If the slug does not exist or is a draft: friendly 404. If no primary site is published, `/` shows the Factory landing page with a link to `/admin`.

### 5.2 Administrator signs in and manages

```mermaid
sequenceDiagram
    participant B as Browser
    participant W as Worker
    participant D as SQLite
    B->>W: POST /api/auth/login (email, password)
    W->>D: admin by email + attempts
    W->>W: PBKDF2 + constant-time comparison
    W->>D: INSERT session (token hash)
    W-->>B: Set-Cookie sf_session (HttpOnly, Secure, SameSite=Lax)
    B->>W: GET /api/admin/sites (cookie + X-Factory-CSRF)
    W->>D: validate session and query
    W-->>B: JSON for the backoffice
```

Every admin route validates the session; mutations require the `X-Factory-CSRF: 1` header and check `Origin` when present.

### 5.3 Builder agent generates the site

```mermaid
sequenceDiagram
    participant B as Backoffice
    participant W as Worker
    participant D as SQLite
    participant P as AI provider
    B->>W: POST /api/admin/sites/:id/generate
    W->>D: settings (model, prompt, budget, encrypted key)
    W->>W: Build prompt + briefing trimmed by context window
    W->>P: POST {base}/chat/completions (Bearer key)
    P-->>W: JSON { sections: [...] } + usage
    W->>W: Extract JSON, validate and normalize sections
    alt Valid response
        W->>D: UPDATE site (content, briefing) + INSERT agent_usage
        W-->>B: Updated site
    else Failure
        W->>D: INSERT agent_usage (error)
        W-->>B: Error message + guidance
    end
```

### 5.4 Setup and deployment

```mermaid
sequenceDiagram
    participant U as You
    participant S as Local wizard (localhost:4321)
    participant CF as Cloudflare API
    participant GH as GitHub Actions
    participant W as Deployed Worker
    U->>S: Browser opens and fills the screens
    S->>CF: Validate token, discover Account ID, subdomain and zone
    S->>GH: npm run deploy with token/account in environment
    GH->>W: Deploy Worker after tests
    S->>CF: Set Worker secrets (master key, setup token)
    S->>W: POST /api/setup with X-Setup-Token (create admin / Google)
    S-->>U: Open https://<address>/admin
```

Screen details are in [Product and experience](03-product-and-experience.md) and operations in [Deployment and operations](04-deployment-and-operations.md).

## 6. Data model

Single database `factory` (Durable Object), created automatically. Diagram: [data model](../diagrams/data-model.svg).

| Table | Main fields | Notes |
|---|---|---|
| `admins` | `id`, unique `email`, `name`, `role`, `pass_hash`, `pass_salt`, unique `google_sub`, timestamps | `pass_hash`/`pass_salt` null for Google-only admin |
| `sessions` | `token_hash` PK, `admin_id`, `expires_at`, `created_at` | Stores only the SHA-256 hash of the cookie token |
| `login_attempts` | `key` (normalized email) PK, `failures`, `first_at`, `locked_until` | Temporary lock after 8 failures |
| `settings` | `key` PK, `value`, `updated_at` | Settings; secrets are encrypted (`*_enc`) |
| `oauth_states` | `state_hash` PK, `expires_at`, `created_at` | Google flow protection (10 min) |
| `sites` | `id`, unique `slug`, `name`, `template`, `status`, `is_primary`, `theme`, `content`, `briefing`, `store_enabled`, `store_mode`, `customer_mode`, timestamps | `content` and `theme` are validated JSON; selling and customer modes are free per site |
| `views` | `id`, `site_id`, `path`, `day`, `country`, `device`, `referrer`, `created_at` | Cookie-less analytics; indexes on `(site_id, day)` and `day` |
| `agent_usage` | `id`, `site_id`, `provider`, `model`, tokens, `ok`, `error`, `created_at` | Agent consumption and diagnostics |
| `site_payments` | `site_id` PK, `provider`, `enabled`, `mode`, `credentials_enc` (per `sandbox`/`production` environment), `settings_json`, `updated_at` | Provider, environment and encrypted credentials per site |
| `products`, `coupons`, `shipping_options` | `id`, `site_id`, name/code, price/value, stock/limits, active, timestamps | Catalog, discounts and shipping per site |
| `orders`, `order_items` | `id`, `site_id`, `customer_id`, public token, customer, totals, status, provider, external payment, items | Orders with server-recalculated prices and item snapshot |
| `customers`, `customer_sessions` | `id`, `site_id`, email unique per site, data, password hash; session with token hash | Customer accounts isolated per site, according to the chosen mode |
| `payment_events` | `id`, `provider`, `event_id`, `order_id`, status, payload, `received_at` | Idempotency (`UNIQUE(provider, event_id)`) and webhook audit |
| `provider_downloads` | `provider` PK, `installed`, `version`, `installed_at` | Local record of installed payment adapters |

Migrations are a SQL list executed once, in order; to evolve the schema, append a new migration at the end (never edit previous ones).

## 7. Routing and multi-site isolation

- `/` → published primary site, if any; otherwise the Factory landing page.
- `/s/:slug` → published site with that slug; `/s/:slug/checkout`, `/s/:slug/pedido/:token` and public store APIs.
- `/api/payments/webhook/:provider/:siteId` → public payment webhook, validated by the adapter.
- `/admin`, `/setup`, `/admin/login` → backoffice and initial setup.
- `/api/*` → public setup/login APIs and admin APIs.
- `/auth/google/*` → OAuth flow.
- `/assets/*` → static CSS/JS and provider logos; `robots.txt` blocks private areas.

Isolation in the MVP is logical: same Worker and database, records separated by `site_id`/`slug`. Sites cannot reach the backoffice and never mix content; each site renders only its own JSON. Physical isolation per site/client (another Worker/account) is future work; the project already offers a separate sandbox/staging Worker (`npm run deploy:sandbox`) for testing without affecting production, with its own database and secrets (see [Deployment and operations](04-deployment-and-operations.md)).

## 8. Cloudflare limits and design decisions

| Limit (free plan) | Decision |
|---|---|
| 10 ms CPU per request | Simple operations; HTML rendered in the Worker; PBKDF2 100k iterations only at login; agent waits on network (no CPU) |
| 100k requests/day | Enough to start; analytics writes 1 row per HTML page view |
| 5 GB storage per Durable Object | Cron cleanup of expired sessions, old attempts, OAuth states and views older than 365 days |
| 50 HTTP calls per request | Agent uses 1 call per generation; OAuth uses 2 |
| Cron with 10 ms CPU | Daily job at 03:00 UTC, simple `DELETE`s only |
| R2 not included by default | MVP has no uploads: images by URL; `files`/R2 only when needed |
| No WebSocket/streaming in MVP | Plain JSON responses; site generation is a single call |

## 9. Security in one page

- Passwords: PBKDF2-HMAC-SHA256, random 16-byte salt, 100,000 iterations, 32-byte output.
- Sessions: random 32-byte token; database stores only SHA-256; cookie `HttpOnly; SameSite=Lax; Path=/` and `Secure` on HTTPS; 7-day expiry.
- CSRF: required header on admin mutations + `Origin` check.
- XSS: all site text escaped; URLs only `http(s)`, `mailto`, `tel` or anchors; colors only hex.
- Database secrets: AES-GCM 256-bit with a key derived from `FACTORY_MASTER_KEY` (Worker secret); never returned to the browser.
- AI: key never reaches the frontend or logs; provider errors translated without exposing credentials.
- Payments: provider credentials encrypted per site; webhooks verify signature/token and are idempotent; no card data passes through the Factory; prices, stock, coupons and shipping are recalculated on the server.
- Customers: PBKDF2-SHA256 password hashes with salt; session isolated per site with `Path=/s/<slug>`; minimal personal data (LGPD/privacy).
- Setup: locked once an administrator exists; can require a one-time `FACTORY_SETUP_TOKEN` secret during setup.

## 10. Delivery phases

| Phase | Content | Status |
|---|---|---|
| 0 | Documentation, concept, diagrams, payments/store and private repository | **Done** |
| 1 | Database/migrations, own authentication (password and Google), `/setup`, login, `/admin` shell, additional administrators, tests | In progress |
| 2 | Site CRUD, templates, renderer, preview, `/s/<slug>` publishing and primary site | Planned |
| 3 | Settings, encrypted AI key, builder agent, context and analytics | Planned |
| 4 | Full store and simple checkout, products/coupons/shipping, customers, orders, on-demand payment adapters, webhooks | Planned |
| 5 | Local wizard `localhost:4321` with screens 1–4, Cloudflare validation and deploy | Planned |
| 6 | Domains, GitHub Actions, hardening and polish | Planned |

The detailed deployment roadmap is in [Deployment and operations](04-deployment-and-operations.md); routes and data reference in [Technical reference](05-technical-reference.md).
