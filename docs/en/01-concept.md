# 01 - Concept

**Site Factory** is a dynamic website factory that runs 100% on Cloudflare, built on top of the [Redoma](https://github.com/Moljud-Open-Source/Redoma) engine. A single Worker publishes multiple sites from configuration and content stored in the Durable Object SQLite database; the same code serves Mateus's real personal site, the BackOffice and the sites created in the panel.

## 1. Problem

Building and maintaining websites usually requires a repository, a deploy and a developer for every copy change. Moljud needs sites published fast, editable by non-technical people and integrable with its Workers (Chancela, Task Manager, Finance Manager and Moljud Research), without a VPS and without spreading secrets across files.

## 2. Idea in one sentence

One Worker with its own database, a visual BackOffice, Google-first sign-in and an optional AI agent publishes one-page sites and serves the real personal site; each Moljud environment remains a separate Worker, linked only by URL and an encrypted key.

## 3. What the product solves

- Serves Mateus's real site (pages, styles, scripts and icons) at `/` while no other primary site is published.
- Lets you create, edit, preview, publish and promote one-page sites at `/s/<slug>` or at the root.
- Provides a Portuguese BackOffice with a **single-line horizontal top menu** and tabs **Home, Sites, Connections, Contacts, Analytics, Admins, Account and login, Domains and AI and context**.
- Uses Google as the preferred login and lets you allow any Gmail in **Admins** without a password.
- Connects other Moljud Workers (Chancela, Task Manager, Finance Manager, Moljud Research, Redoma, another Site Factory or a custom Worker) with `/healthz` testing.
- Shows the editor preview in an iframe inside the BackOffice without frame blocking; all other pages keep blocking frames.
- Receives contacts from the real site form and any other site and manages them in the BackOffice.
- Optionally accepts central Chancela sign-in configured in the BackOffice (**Connections → Configure Chancela**, key encrypted in the database), with legacy `CHANCELA_URL` and `CHANCELA_API_KEY` secrets as fallback.
- Offers two setup modes: local wizard (`npm run setup`, `127.0.0.1:4321`) or `/setup` on the published Worker.

## 4. What it is — and what it is not

**It is:** a multi-site Cloudflare factory; a full BackOffice; a visual editor + AI generation; a per-site public agent; cookie-less analytics; a configurator able to deploy the Factory alone or a Moljud component stack.

**It is not (MVP):** a store, payments, customer accounts, an uploads/R2 manager, a packer that merges every repository into one Worker, or a secrets repository. Tokens and keys stay in memory in the local wizard, in Worker/Cloudflare secrets or encrypted in the database. R2 is only used by the separate Moljud Research Worker, if deployed.

## 5. Core concepts

| Concept | Meaning |
|---|---|
| **Site Factory** | This Worker and its BackOffice (`/admin`). |
| **Site** | Database record (name, slug, template, theme, SEO, agent, content, status, primary). |
| **Primary site** | Published site with `is_primary`; when present it is served at `/`. Otherwise `/` serves Mateus's real site. |
| **Real site** | Faithful Mateus Moutinho HTML/CSS/JS embedded in `sandbox/mateus-home.ts` and `sandbox/public/{style,scripts,versions}`. |
| **BackOffice** | Authenticated interface at `/admin` (formerly called “Painel” in Mateus's repository). |
| **Connection** | Record of another Moljud Worker: name, kind, URL and encrypted `chk_...`/service key, with last `/healthz` status and latency. |
| **Contact** | Request received on `POST /api/contact-requests` and shown in the Contacts tab. |
| **Chancela** | Optional Moljud central login/SSO Worker. Here it is an alternative sign-in entry when configured. |
| **Master key** | Worker secret `FACTORY_MASTER_KEY`, used to encrypt/decrypt secrets in the database. |
| **Configurator** | Local wizard (4 screens) or `/setup`; it guides, validates Cloudflare, generates secrets and deploys components. |

## 6. People and use cases

- **Mateus / site owner:** views the real site at `/`, signs in with Google and uses the BackOffice.
- **Moljud administrator:** adds allowed Gmails, connects Workers, follows contacts and analytics.
- **Non-technical team:** creates and edits sites in the visual editor, without deploys.
- **Operator/developer:** runs `npm run setup`, picks components and address, deploys production or sandbox.

## 7. Environments

- **Local (localhost):** wizard at `http://127.0.0.1:4321`; Cloudflare token and secrets live in memory only; publishes through the Cloudflare API. Never writes secrets to repository files.
- **Cloudflare (Create Application):** repository connected in the Cloudflare dashboard; the Worker is published by the build and initial setup happens at `/setup`.
- **Moljud (optional):** the wizard can also publish `chancela`, `task-manager`, `finance-manager` and `moljud-research`, each as a separate Worker with its own URL, database and secrets; Redoma is the engine and Chancela is the apps' SSO.
- **Sandbox/staging:** `npm run deploy:sandbox` publishes a separate Worker (`site-factory-sandbox`) without touching production.

## 8. Product principles

1. **Simple for editors**, powerful for operators.
2. **Google first**, password available when needed.
3. **No secrets in Git**; keys encrypted or stored as secrets.
4. **Portuguese UI**; docs kept in sync in pt-BR/en.
5. **Independent environments:** separate Workers linked by URL + credential.
6. **Faithful to the real site:** original icons, styles, pages and scripts preserved.

## 9. Success criteria

- The real site appears at `/` with working visual/links, preserved icons and working chatbot/contact.
- A Gmail added in the BackOffice signs in with Google without a password; an unauthorized Gmail gets a clear message.
- `npm run test` passes (70 tests) and no secret is versioned.
- Connections (including Chancela via the panel), contacts, sites, admins (table without “Role”, modals), domains and AI are manageable from the BackOffice.
- The configurator deploys from the isolated Site Factory up to the full Moljud stack with a manual-steps checklist.
