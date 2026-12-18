# 05 — Technical reference

[Index](../../README.md) · [Português](../pt-BR/05-referencia-tecnica.md) · Previous: [Deployment and operations](04-deployment-and-operations.md) · Next: [Repositories and updates](06-repositories-and-updates.md)

> This is the contract reference for the MVP. Where implementation does not exist yet, this document is the specification for the following phases. Store, payments and customers have their own specification in [Store, payments and customers](07-store-and-payments.md).
>
> **Scope:** everything described here (payments, methods, adapters, store, customers and administration) is application code in `sandbox/` and belongs to this project. Redoma (`redoma/` and `deps/`) is only the generic engine — it contains no payment, store or Factory business rules.

**Repository layout:** `sandbox/` (app, including `deploy-sandbox.ts`/`deploy-target.ts` for the sandbox deployment target), `docs/` (this documentation), `scripts/bootstrap.mjs` (downloads `redoma/` and `deps/` on `preinstall`), `scripts/payments.mjs` and `payment-providers.json` (payment adapter catalog and installer), `package.json`, `package-lock.json`, `tsconfig.json`, `wrangler.jsonc`. The `redoma/` and `deps/` folders are downloaded from the official Redoma repository and stay in `.gitignore`. Details in [Repositories and updates](06-repositories-and-updates.md).

## 1. Secrets and variables

| Name | Type | Where | Used by |
|---|---|---|---|
| `FACTORY_MASTER_KEY` | Worker secret | Cloudflare (Worker) / local `.dev.vars` | `crypto.ts` via `deps.secrets.get` — encrypts AI, Google and per-site payment credentials |
| `FACTORY_SETUP_TOKEN` | Worker secret (optional) | Cloudflare (Worker) / local `.dev.vars` | `POST /api/setup` |
| `CLOUDFLARE_API_TOKEN` | Environment (deploy) | GitHub Secrets or wizard environment | Redoma `npm run deploy` |
| `CLOUDFLARE_ACCOUNT_ID` | Environment (deploy) | GitHub Secrets or wizard environment | Redoma `npm run deploy` |
| `REDOMA_NAME` | Generated var | `wrangler.jsonc` | Redoma |

No application secret uses plain `vars`; every one goes through `deps.secrets` or is encrypted in the database. Payment provider credentials are **not** Worker secrets: they live in `site_payments`, encrypted per site.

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
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  admin_id TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);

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
  purpose TEXT NOT NULL DEFAULT 'admin',
  site_id TEXT NOT NULL DEFAULT '',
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
  briefing TEXT NOT NULL DEFAULT '',
  store_enabled INTEGER NOT NULL DEFAULT 0,
  store_mode TEXT NOT NULL DEFAULT 'simple',
  customer_mode TEXT NOT NULL DEFAULT 'guest',
  customer_google_enabled INTEGER NOT NULL DEFAULT 1,
  store_currency TEXT NOT NULL DEFAULT 'BRL',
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

CREATE TABLE site_payments (
  site_id TEXT PRIMARY KEY,
  provider TEXT NOT NULL DEFAULT '',
  enabled INTEGER NOT NULL DEFAULT 0,
  mode TEXT NOT NULL DEFAULT 'sandbox',
  credentials_enc TEXT NOT NULL DEFAULT '',
  settings_json TEXT NOT NULL DEFAULT '{}',
  updated_at INTEGER NOT NULL
);

CREATE TABLE products (
  id TEXT PRIMARY KEY,
  site_id TEXT NOT NULL,
  name TEXT NOT NULL,
  slug TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  price_cents INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'BRL',
  stock INTEGER,
  active INTEGER NOT NULL DEFAULT 1,
  image_url TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE (site_id, slug)
);
CREATE INDEX idx_products_site ON products (site_id, active);

CREATE TABLE coupons (
  id TEXT PRIMARY KEY,
  site_id TEXT NOT NULL,
  code TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'percent',
  value INTEGER NOT NULL,
  min_subtotal_cents INTEGER NOT NULL DEFAULT 0,
  max_uses INTEGER,
  used_count INTEGER NOT NULL DEFAULT 0,
  expires_at INTEGER,
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE (site_id, code)
);

CREATE TABLE shipping_options (
  id TEXT PRIMARY KEY,
  site_id TEXT NOT NULL,
  name TEXT NOT NULL,
  price_cents INTEGER NOT NULL DEFAULT 0,
  notes TEXT NOT NULL DEFAULT '',
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE customers (
  id TEXT PRIMARY KEY,
  site_id TEXT NOT NULL,
  email TEXT NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  pass_hash TEXT,
  pass_salt TEXT,
  pass_iterations INTEGER NOT NULL DEFAULT 60000,
  google_sub TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE (site_id, email),
  UNIQUE (site_id, google_sub)
);

CREATE TABLE customer_sessions (
  token_hash TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL,
  site_id TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_customer_sessions_expires ON customer_sessions (expires_at);

CREATE TABLE orders (
  id TEXT PRIMARY KEY,
  site_id TEXT NOT NULL,
  customer_id TEXT NOT NULL DEFAULT '',
  public_token TEXT NOT NULL UNIQUE,
  customer_name TEXT NOT NULL,
  customer_email TEXT NOT NULL,
  customer_phone TEXT NOT NULL DEFAULT '',
  customer_document TEXT NOT NULL DEFAULT '',
  shipping_address_json TEXT NOT NULL DEFAULT '{}',
  subtotal_cents INTEGER NOT NULL,
  discount_cents INTEGER NOT NULL DEFAULT 0,
  shipping_cents INTEGER NOT NULL DEFAULT 0,
  total_cents INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'BRL',
  coupon_code TEXT NOT NULL DEFAULT '',
  shipping_option_id TEXT NOT NULL DEFAULT '',
  shipping_name TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending',
  payment_provider TEXT NOT NULL DEFAULT '',
  payment_method TEXT NOT NULL DEFAULT '',
  payment_external_id TEXT NOT NULL DEFAULT '',
  payment_data_json TEXT NOT NULL DEFAULT '{}',
  stock_released INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  paid_at INTEGER
);
CREATE INDEX idx_orders_site_created ON orders (site_id, created_at);
CREATE INDEX idx_orders_provider_external ON orders (payment_provider, payment_external_id);

CREATE TABLE order_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id TEXT NOT NULL,
  product_id TEXT NOT NULL,
  name TEXT NOT NULL,
  unit_price_cents INTEGER NOT NULL,
  quantity INTEGER NOT NULL,
  total_cents INTEGER NOT NULL
);
CREATE INDEX idx_order_items_order ON order_items (order_id);

CREATE TABLE payment_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  provider TEXT NOT NULL,
  event_id TEXT NOT NULL,
  order_id TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT '',
  payload_json TEXT NOT NULL DEFAULT '{}',
  received_at INTEGER NOT NULL,
  UNIQUE (provider, event_id)
);

CREATE TABLE provider_downloads (
  provider TEXT PRIMARY KEY,
  installed INTEGER NOT NULL DEFAULT 0,
  version TEXT NOT NULL DEFAULT '',
  installed_at INTEGER NOT NULL DEFAULT 0
);
```

Dates are milliseconds since epoch (`INTEGER`). `day` in `views` is UTC `YYYY-MM-DD`. Booleans are 0/1. `orders.status` is `pending`, `paid`, `failed`, `canceled` or `refunded`. Null `stock` in `products` means unlimited stock.

## 3. HTTP routes

API error format: `{ "error": "message" }` with an appropriate status (400 validation, 401 no session, 403 CSRF/origin/signature, 404 not found, 409 conflict/locked, 429 limit, 502 external provider failure). The first UI language is Brazilian Portuguese; messages are plain-language and actionable.

### Factory public routes

| Method | Route | Description |
|---|---|---|
| GET | `/` | Published primary site or Factory landing page |
| GET | `/s/:slug` | Published site (friendly 404 if not published/missing); records a view |
| GET | `/healthz` | `{ "ok": true, "name": "site-factory" }` |
| GET | `/setup` | Initial setup page (redirects if an admin exists) |
| GET | `/api/setup/status` | `{ "needsSetup": boolean, "setupTokenRequired": boolean }` |
| POST | `/api/setup` | Creates the first administrator; body `{ mode: "password" \| "google" \| "both", email, name?, password?, google?: { clientId, clientSecret } }`; requires `X-Setup-Token` when `FACTORY_SETUP_TOKEN` exists |
| GET | `/admin/login` | Login page (password form always; Google button when configured) |
| POST | `/api/auth/login` | `{ email, password }` → creates session and sets cookie |
| POST | `/api/auth/logout` | Revokes session and clears cookie |
| GET | `/api/auth/me` | Current session administrator or 401 |
| GET | `/auth/google/start?purpose=admin\|customer&site=<slug>` | Starts Google OAuth (if configured and allowed for the site's customers) |
| GET | `/auth/google/callback` | Exchanges code, verifies email/`sub`, resolves purpose/site from `state` and creates the matching session |

### Customer authentication and account (public, per site)

| Method | Route | Description |
|---|---|---|
| GET | `/s/:slug/conta` | Login/registration/My orders page (according to `customer_mode`) |
| POST | `/api/store/customer/register` | `{ site, name, email, phone?, password }` → creates account and customer session |
| POST | `/api/store/customer/login` | `{ site, email, password }` → customer session |
| POST | `/api/store/customer/logout` | `{ site }` → revokes customer session |
| GET | `/api/store/customer/me?site=<slug>` | Signed-in customer data and orders, or `{ customer: null }` |
| GET | `/api/store/customer/orders?site=<slug>` | Signed-in customer's orders (401/403 without session) |

Customer cookie: `factory_customer_<slug>`, `HttpOnly; SameSite=Lax; Secure` on HTTPS, `Path=/s/<slug>`, 7 days. Admin session uses `factory_session` with `Path=/`.

### Store and checkout (public, per site)

| Method | Route | Description |
|---|---|---|
| GET | `/s/:slug/checkout` | Checkout page (simple checkout: `?product=<id>`; full store: `?items=<id:qty,...>` or browser cart); requires login when `customer_mode = required` |
| POST | `/api/store/checkout` | Creates a `pending` order, recalculates prices/stock/coupon/shipping on the server, calls the adapter and returns `{ order, payment }` |
| GET | `/s/:slug/pedido/:token` | Order tracking page by public token |
| GET | `/api/store/order/:token?site=<slug>` | Public order state (no internal credential data) |
| POST | `/api/payments/webhook/:provider/:siteId` | Public provider webhook; adapter verifies signature/token, event is idempotent by `(provider, event_id)` and updates the order |

Order statuses: `pending` → `paid`, `failed`, `canceled` or `refunded`; final statuses never return to `pending` on a repeated event. On cancellation/failure, stock is returned once (`stock_released`). A coupon's `used_count` is incremented only when the order is paid.

### Admin routes (session required; mutations require `X-Factory-CSRF: 1`)

| Method | Route | Description |
|---|---|---|
| GET | `/admin` | Backoffice shell (redirects to `/admin/login` without session) |
| GET | `/api/admin/overview` | Counters (sites, orders, paid sales), checklist and agent state |
| GET | `/api/admin/meta` | Templates, section schema, store/customer modes, providers and presets |
| GET | `/api/admin/sites` | Site list with view counts and store settings |
| POST | `/api/admin/sites` | Creates site `{ name, slug?, template?, briefing? }` |
| GET | `/api/admin/sites/:id` | Full site |
| PUT | `/api/admin/sites/:id` | Updates `name`, `slug`, `theme`, `content`, `briefing`, `storeEnabled`, `storeMode`, `customerMode`, `customerGoogleEnabled`, `storeCurrency` |
| DELETE | `/api/admin/sites/:id` | Deletes site and its data (views, store, orders, customers) |
| POST | `/api/admin/sites/:id/publish` | Validates and publishes (`status = published`) |
| POST | `/api/admin/sites/:id/unpublish` | Returns to draft and clears `is_primary` |
| POST | `/api/admin/sites/:id/primary` | Makes this the primary site (must be published) |
| POST | `/api/admin/sites/:id/generate` | Generates content with AI (site briefing or `{ briefing }` in body) |
| GET | `/api/admin/sites/:id/preview` | Rendered HTML of the saved site (same session) |
| GET/POST | `/api/admin/sites/:id/products` | Lists/creates the site's products and services |
| PUT/DELETE | `/api/admin/products/:id` | Updates/deletes a product (deletion blocked if itemized in a paid order; deactivation recommended) |
| GET/POST | `/api/admin/sites/:id/coupons` | Lists/creates coupons |
| PUT/DELETE | `/api/admin/coupons/:id` | Updates/deletes a coupon |
| GET/POST | `/api/admin/sites/:id/shipping` | Lists/creates shipping/delivery options |
| PUT/DELETE | `/api/admin/shipping/:id` | Updates/deletes a shipping option |
| GET | `/api/admin/payments/catalog` | Provider catalog with logo, installation status, methods and credential fields |
| GET | `/api/admin/sites/:id/payment` | Site payment configuration without credentials (`provider`, `enabled`, `mode`, `settings`, `credentialsSet`, saved field names) |
| PUT | `/api/admin/sites/:id/payment` | Chooses/changes installed provider, environment, `enabled`, `settings` and credentials (encrypted per site; never returned) |
| DELETE | `/api/admin/sites/:id/payment/credentials` | Removes the site's provider credentials |
| GET | `/api/admin/sites/:id/orders` | Site orders (filter `?status=`) with items and events |
| GET | `/api/admin/orders/:id` | Order detail, address, payment and webhook history |
| PATCH | `/api/admin/orders/:id/status` | Administrative status adjustment `{ status }` (returns stock when canceled) |
| GET | `/api/admin/sites/:id/customers` | Site customers with paid orders and total spent |
| GET | `/api/admin/orders?siteId=&status=` | All orders (optional filters) |
| GET | `/api/admin/customers?siteId=` | All customers (optional filter) |
| GET | `/api/admin/settings` | Settings without secrets + `aiKeySet`, `googleSecretSet`, input budget |
| PUT | `/api/admin/settings` | Updates settings; accepts `aiApiKey`, `googleClientSecret`, `googleEnabled`; `clearAiKey`/`clearGoogleSecret` remove |
| POST | `/api/admin/settings/test-ai` | Tests provider credential/URL (calls `/models`) |
| GET/POST | `/api/admin/admins` | Lists/creates administrators (initial password optional; Google-only allowed) |
| PUT | `/api/admin/admins/:id` | Updates name, role and/or resets password (`password`) |
| DELETE | `/api/admin/admins/:id` | Removes administrator; never yourself or the last administrator |
| POST | `/api/auth/change-password` | `{ currentPassword?, newPassword }`; requires session and CSRF |
| GET | `/api/admin/analytics?days=30&siteId=` | View and paid-sales series/totals for the panel |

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
      "type": "store",
      "title": "Our products and services",
      "subtitle": "Pick your items and check out securely.",
      "note": "Delivery across the country."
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

Each type may appear at most once; maximum 12 sections per site. Server-side size limits per field (short text ~160 chars, titles ~200, descriptions/paragraphs ~4,000; lists up to 20 items).

| Type | Fields |
|---|---|
| `hero` | `eyebrow` (optional), `title` (required), `subtitle` (optional), `primaryCta` `{label, href}`, `secondaryCta` `{label, href}`, `image` (optional URL) |
| `services` | `title`, `subtitle` (optional), `items` `[{title, description}]` |
| `features` | `title`, `subtitle` (optional), `items` `[{title, description}]` |
| `about` | `title`, `body` (required; paragraphs separated by a blank line), `image` (optional URL) |
| `testimonials` | `title`, `items` `[{quote, author, role}]` |
| `faq` | `title`, `items` `[{question, answer}]` |
| `cta` | `title`, `text`, `button` `{label, href}` |
| `contact` | `title`, `text` (optional), `email`, `phone`, `address`, `hours` (optional) |
| `store` | `title` (required), `subtitle` (optional), `note` (optional) — shows the site's active products |

Allowed `href` URLs: start with `#`, `/`, `http://`, `https://`, `mailto:` or `tel:`; anything else (e.g. `javascript:`) is rejected. Images: `http(s)` only.

### Slugs and templates

- Slug: `^[a-z0-9][a-z0-9-]{0,58}[a-z0-9]$` (2–60 chars), no reserved words (`admin`, `api`, `setup`, `assets`, `auth`, `s`, `preview`, `healthz`, `favicon.ico`, `robots.txt`, `checkout`, `pedido`).
- Starting templates (name/template): `consultoria` (Consultancy), `landing` (Landing page), `portfolio` (Portfolio), `catalogo` (Service catalog), `loja` (Virtual store — includes a `store` section). Each template defines starting sample sections and a default palette; the admin can add, remove and reorder sections.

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

Encryption keys are never exposed in `GET /api/admin/settings`. The API returns `aiKeySet`, `googleSecretSet`, `googleEnabled` and the computed input budget.

### Per-site payment configuration (`site_payments`)

- `provider`: chosen provider id (`test`, `mercadopago`, `stripe`, `pagseguro`, `asaas`, `pagarme`, `infinitepay` or future) — must be installed in the build.
- `enabled`: 0/1; turns that site's checkout on/off.
- `mode`: `sandbox` or `production`.
- `settings_json`: non-secret public fields (checkout title, instructions, return URL).
- `credentials_enc`: JSON encrypted with AES-GCM in the shape `{ "sandbox": { ... }, "production": { ... } }`; each environment stores the adapter-defined fields (`accessToken`, `secretKey`, `webhookSecret`, `publicKey`, `handle` etc.) separately, so switching environments never mixes test and production keys.

The payment API never returns `credentials_enc`; it returns `credentialsSet` and which fields are filled. Credential fields render as password inputs in the panel.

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
| Password hash (admin and customer) | PBKDF2-HMAC-SHA256, random 16-byte salt, 60,000 iterations, 32-byte output, constant-time compare |
| Session token | 32 random bytes base64url; cookie `factory_session` (admin) or `factory_customer_<slug>` (customer); database stores hex SHA-256 |
| Admin cookie | `HttpOnly; SameSite=Lax; Path=/; Max-Age=604800`; `Secure` when request URL is HTTPS |
| Customer cookie | Same attributes with `Path=/s/<slug>` and 7-day expiry |
| Session | 7-day expiry; `DELETE` on logout; expired sessions removed at login and by cron |
| Login lock | 8 failures on the same account within 15 minutes → 15-minute lock (`429`), for admins and customers |
| OAuth state | 32 random bytes; hash in `oauth_states` with `purpose` (`admin`/`customer`) and `site_id`; 10-minute expiry |
| Secret encryption | AES-GCM 256-bit; key = SHA-256(`FACTORY_MASTER_KEY`); random 12-byte IV; format `v1.<iv_b64>.<ciphertext_b64>` |
| CSRF header | `X-Factory-CSRF: 1` on every authenticated admin mutation |
| Origin | If `Origin` exists and differs from the request origin → `403` |
| Admin Google | Only signs in if the verified email already exists in `admins`; links `google_sub` on first use |
| Customer Google | Enabled only when `sites.customer_google_enabled = 1` and Google is configured; creates/links a customer account **for that site**; never opens an admin session |

## 8. Analytics

- Recording: when serving `GET /s/:slug` or `GET /` (when it is a primary site). Ignores common bot user-agents. Fields: `site_id`, `path` (path without query), `day` (UTC `YYYY-MM-DD`), `country` (`request.cf.country` when available), `device` (`mobile`, `tablet`, `desktop` or `unknown`), `referrer` (external hostname, max 120 chars) and `created_at`.
- No IP, no cookie, no visitor identifier. There are no unique visitors; the panel reports “views”.
- Panel queries: period totals and today, daily series padded with zeros, per site, top pages, countries and devices; paid sales per period and site (total in cents and count).
- Retention: 365 days; daily cron deletes older rows.

## 9. Local wizard (Phase 4) — contract

Standalone Node program, independent from the Worker, run with `node sandbox/setup.ts` (or a `.cmd` shortcut), listening only on `127.0.0.1:4321`:

| Local route | Purpose |
|---|---|
| `GET /` | Wizard page (screens 1–4) with the **Setup environment** radio: `Local (localhost)` or `Cloudflare (Create Application)` |
| `POST /api/validate-cloudflare` | Validates token, discovers Account ID, `workers.dev` subdomain and zones |
| `POST /api/apply` | Generates secrets, deploys, stores Worker secrets, creates admin via `POST /api/setup`, tries custom domain |
| `GET /api/job/:id` | Deploy state (optional, for progress) |

Rules: credentials stay in memory; nothing written into repository files; exits at the end; never acts without confirmation on screen 4. The environment radio does not change the set of configurable options; it only explains where setup runs and how secrets/deploy are handled. On the published Worker (`/setup`), the same component appears with the **Cloudflare (Create Application)** radio selected.

In addition to the environment radio, the wizard may offer a **deployment target** (`Production` or `Sandbox/staging`), reusing the helpers in `sandbox/deploy-target.ts` (name `<production>-sandbox`, never equal to production) and the same Worker code; deploying to Sandbox never changes the production Worker. The sandbox target has its own secrets, address and `/setup`. Until the wizard exists, use `npm run deploy:sandbox` / `npm run secret:sandbox`. Details in [Deployment and operations](04-deployment-and-operations.md#d-separate-sandboxstaging-worker-optional-recommended).

## 10. Planned tests (`sandbox/*.test.ts`)

- **auth:** single setup, creation with password and/or Google, correct/wrong login, lock after 8 failures, cookie/attributes, logout, password change, CSRF, blocked access to `/api/admin/*`, multiple administrators, removal respecting the last admin, Google linking for admin and customer without crossing sessions.
- **sites:** template creation, duplicate/reserved slug, content/theme/URL validation, update, publish/unpublish/primary, delete, preview and render with HTML escaping.
- **store:** product/coupon/shipping CRUD, simple checkout (one item) and full store (multiple items), server-side price recalculation, stock reservation and release, coupon (percent/fixed, minimum, expiry, limit, usage only when paid), shipping, customer modes `guest`/`optional`/`required`, cross-site isolation.
- **payments:** catalog with logos and installation status; per-site encrypted credentials never returned; provider/credential replacement; `test` adapter creates checkout; valid webhook confirms order; invalid webhook 401/403 does not change; repeated event is idempotent; uninstalled provider blocked; webhook for one site cannot change another site's order.
- **customers:** registration/login/logout, account isolated per site, My orders, required mode blocking guest checkout, optional mode allowing both, guest orders preserved when mode changes.
- **agent:** no key, encrypted key never returned, success with mocked `http.fetch`, invalid response, provider error, briefing trimmed by budget, usage logging.
- **analytics:** view recorded only on published site, aggregations by period/site, paid sales, cron cleanup.
- **render:** every section renders, invalid colors rejected, no script injection, storefront/checkout/order/account render escaped data.
- **deploy-target:** `<production>-sandbox` name derivation, 50-character limit, rejection of production-equal or invalid names, deploy/secret options and Wrangler arguments targeting the sandbox Worker without changing production.
