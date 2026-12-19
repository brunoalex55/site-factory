# 05 - Technical reference

## 1. Secrets and variables

| Name | Type | Use |
|---|---|---|
| `FACTORY_MASTER_KEY` | Worker secret | AES-GCM key to encrypt/decrypt database secrets; generated and stored in `internal_keys` if absent. |
| `FACTORY_SETUP_TOKEN` | Worker secret | Required by `POST /api/setup` when present. |
| `CHANCELA_URL` | Optional secret | Public Chancela URL; enables `/auth/chancela` together with `CHANCELA_API_KEY`. |
| `CHANCELA_API_KEY` | Optional secret | `chk_...` credential of the Site Factory app in Chancela. |
| `REDOMA_NAME` | Variable (`wrangler.jsonc`) | Worker name (`site-factory`). |

Secrets stored in the database (encrypted): AI key, Google Client Secret and connection keys.

## 2. Database (Durable Object SQLite)

See tables in `02-architecture.md` §6. Migrations live in `sandbox/db.ts`; recent additions: `admins.auth_method`, `sites.seo`, `sites.agent`, `connections`, `contact_requests`, `agent_summaries`. The daily cron cleans expired sessions/states, old attempts, views > 365 days and summaries > 180 days.

## 3. HTTP routes

### Public / UI
| Method and route | Purpose |
|---|---|
| `GET /`, `GET /index.html` | Primary published site or, without one, Mateus's real site. |
| `GET /factory` | Site Factory landing page. |
| `GET /pt` | Redirects to `/versions/pt/index.html`. |
| `GET /s/:slug` | Published site; 404 for draft/missing. |
| `GET /setup` | Initial setup (locked after the first admin). |
| `GET /admin/login`, `GET /admin` | Login and BackOffice shell (`noindex`). |
| `GET /auth/google/start`, `GET /auth/google/callback` | Google OAuth (admin login/linking). |
| `GET /auth/chancela` | Resolves session through Chancela (when configured). |
| `GET /healthz` | `{ ok: true, name: "site-factory" }`. |
| `GET /api/setup/status`, `POST /api/setup` | State and creation of the first admin. |
| `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`, `POST /api/auth/change-password` | Own authentication. |
| `POST /api/agent/messages` | Public agent. Accepts `messages`/`message`; optional `slug`/`siteId` (without them uses the primary site). Returns `{ reply, message: {role, content}, signature }`. |
| `POST /api/agent/summaries` | Stores an anonymous summary (`messages` ≥ 2); returns `{ ok: true, id }` (201). |
| `POST /api/contact-requests` | Receives a contact (`nome`, `email`, `whatsapp`, `servico`, `mensagem`); returns 201 `{ id, ok }`. Errors include `field`. |

### Admin (session required; mutations require `X-Factory-CSRF: 1`)
- `GET /api/admin/overview`, `GET /api/admin/analytics`, `GET /api/admin/ai/usage`
- `GET/POST /api/admin/admins`, `PUT/DELETE /api/admin/admins/:id`
- `GET/POST /api/admin/connections`, `PUT/DELETE /api/admin/connections/:id`, `POST /api/admin/connections/:id/test`
- `GET /api/admin/contact-requests`, `PATCH/DELETE /api/admin/contact-requests/:id`
- `GET/PUT /api/admin/settings`, `POST /api/admin/settings/test-ai`
- `GET /api/admin/meta`, `GET/POST /api/admin/sites`, `GET/PUT/DELETE /api/admin/sites/:id`
- `POST /api/admin/sites/:id/publish`, `.../unpublish`, `.../primary`, `.../generate`, `.../ai-design`
- `GET /api/admin/sites/:id/preview`

## 4. Site format (JSON)

- **Theme:** `primary`, `surface`, `background`, `text`, `accent` (hex `#rrggbb`).
- **SEO:** `title`, `description`, `keywords`, `author`, `language`, `robots`, `canonical`, `ogImage`, `siteUrl`, `twitterHandle`.
- **Site agent:** `enabled`, `name`, `greeting`, `allowedTopics`, `blockedTopics`, `refusal`, `suggestions`.
- **Content:** `{ sections: [...] }` one-page. Known types: `hero`, `stats`, `stack`, `index`, `experience`, `projects`, `now`, `services`, `features`, `about`, `testimonials`, `faq`, `cta`, `contact`. The `dinamico` template accepts additional normalized sections with their own limits.
- **Templates:** `editorial`, `mateus`, `consultoria`, `landing`, `portfolio`, `catalogo`, `dinamico`.
- **Slug:** lowercase, digits and hyphen (2-60); reserved words (`admin`, `api`, `setup`, `assets`, `auth`, `s`, `preview`, etc.) blocked. Sites are unique by slug.

## 5. Settings (`settings`)

`site_name`, `ai_base_url`, `ai_model`, `ai_api_key_enc`, `agent_system_prompt`, `agent_temperature` (0-1), `agent_max_output_tokens` (64-32768), `agent_context_window` (512-1,000,000), `google_client_id`, `google_client_secret_enc`, `google_enabled`, `auth_mode` (`""`/`password`/`google`/`both`).

`effectiveAuthMode`: if `auth_mode` is empty and Google is ready → `google`; if `google`/`both` without ready credentials → `password`; otherwise password/Google/both as saved. The agent editor computes the input budget as `window - output - 512` tokens (≈4 characters per token).

## 6. Authentication, cryptography and integrations

- **Password:** PBKDF2 + salt; minimum 8 characters. **Google:** OAuth 2.0 authorization code with temporary state; linked by `google_sub`; only emails present in `admins` with method `google`/`both` may sign in.
- **Session:** `factory_session` `HttpOnly` cookie, SHA-256 hash in the database, 7 days. CSRF on mutations via `X-Factory-CSRF: 1`.
- **Throttling:** 8 failures → 15 min lock.
- **Encryption:** AES-GCM with a key derived from `FACTORY_MASTER_KEY`; values stored through the `encryptJson`/`decryptJson` helpers.
- **Connections:** `kind` in chancela/task-manager/finance-manager/moljud-research/redoma/site-factory/custom; URL normalized without query/hash/`/healthz`; test `GET <url>/healthz` with optional Bearer and 6 s timeout; persists `last_status` (`untested`/`online`/`offline`), `last_latency_ms`, `last_detail`, `last_checked_at`.
- **Chancela:** active only with http(s) `CHANCELA_URL` and `CHANCELA_API_KEY` starting with `chk_` (10-200 chars). Calls `POST /api/v1/sessions/resolve` with `Authorization: Bearer`; uses `chancela_code`/`chancela_app_session` cookie; validates email against `admins`; creates a local session on success.
- **Contacts:** name 2-120, valid email, optional WhatsApp (10-13 digits), service ≤80, message 10-10,000. Status `new`, `read`, `archived`.

## 7. Local wizard and tests

- Screen list, endpoints and flow in `03-product-and-experience.md` §3.
- `npm run test` runs type checking + 68 tests (`redoma/cli.js test`). New suite: `integrations.test.ts` (Google-first/Gmail, connections, contacts, agent/summaries).
- Tests use mocked `secrets` and `http`; no test touches the real network.
- On Windows, if `rm` fails, set `NODE_OPTIONS="--import file:///.../patch-rm.mjs"` when calling `node redoma/cli.js test`.
