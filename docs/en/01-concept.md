# 01 — Concept

[Index](../../README.md) · [Português](../pt-BR/01-conceito.md) · Next: [Architecture](02-architecture.md)

## 1. The problem

Launching a new website usually repeats the same steps for every project: create a repository, set up hosting, install a database, build authentication, integrate a content generator, configure analytics and deploy. For non-programmers, each step is a barrier; for programmers, it is repetitive work on every project.

## 2. The idea in one sentence

**A single Worker on Cloudflare that works as a site factory:** the administrator opens the backoffice, enters a briefing, an AI agent builds the structured content, the site is reviewed and published at its own address — with no new repository and no new deploy.

## 3. What the product solves

| Before (per site) | With Site Factory |
|---|---|
| New repository and new deploy | A new site is a database record; it is live in seconds |
| Hosting, HTTPS and database configured by hand | Everything comes from Cloudflare and Redoma |
| Login and permissions implemented from scratch | Built-in own administrator login; optional Google |
| AI keys spread across files | Key entered in the backoffice and encrypted in the database |
| Analytics with cookies and third-party scripts | Counted by the Worker itself, cookie-less |
| Prompt and AI cost without control | Agent settings screen with context window and presets |
| Every text change needs a programmer | Visual section editor in the backoffice; AI helps write |

### What it delivers in practice

1. **Briefing-driven site creation:** name, type, audience, services, tone and colors ⇒ validated JSON content.
2. **Instant publishing:** `/s/<slug>` for each site; a published site can be marked as primary and serve the root `/`.
3. **Complete, simple backoffice:** sites, API keys, agent/context window, analytics and account.
4. **Security from day one:** password hashing, sessions, CSRF protection, login throttling, encryption of secrets and HTML escaping.
5. **Low-cost operation:** Cloudflare's free plan is enough to start; the only variable cost is AI provider usage.

## 4. What the product is — and what it is not

### It is

- A **section-based site factory** (hero, services, features, about, testimonials, FAQ, call to action, contact), combined into templates such as Editorial consultancy (dark/serif visual with indicators, topics/technologies, table of contents, career/experience, projects/open source and now/in progress), Consultancy, Landing page, Portfolio and Service Catalog.
- An **administrative panel** in Brazilian Portuguese, designed for a non-technical person, with safe defaults and advanced options hidden away.
- **One production environment** (logical multi-site): every site lives in the same Worker and database, isolated by record, slug and domain.

### It is not (MVP)

- A drag-and-drop visual builder with unlimited layouts.
- A physically separate environment per client (another Worker/repository per site). That is left for future enterprise needs.
- A system with VPS, Docker, external database or a Node process in production. **Node runs only on the user's computer** to install dependencies, run tests and run the setup wizard.
- A public chat widget on every site (the MVP agent is the builder in the backoffice; the public chat is a natural evolution reusing the same base).

## 5. Core concepts

| Concept | Definition |
|---|---|
| **Factory** | The `site-factory` Worker deployed on Cloudflare; holds the backoffice, sites, database and APIs. |
| **Redoma** | The TypeScript engine/template the Factory is built on. It is not a separate environment; it is the base code. |
| **Site** | Record with `slug`, name, template, theme, JSON content, briefing and status (`draft` or `published`). |
| **Section** | Typed content block (e.g. `hero`, `services`, `faq`) with validated fields. |
| **Template** | Starting set of sections and colors for a site type (Editorial consultancy, Consultancy, Landing, Portfolio, Catalog). |
| **Theme** | Site colors (primary, background, surface, text and accent), validated as hex values. |
| **Briefing** | Short text describing the business, used by the AI agent to generate or regenerate content. |
| **Builder agent** | Backoffice module that calls an OpenAI-compatible provider and returns JSON validated against the allowed sections. |
| **Context window** | The agent's token budget: room for instructions + briefing, bounded by the model window minus the response reserve. |
| **Primary site** | Published site marked to answer at the Factory root `/`. |
| **Preview** | Rendering of the saved site, visible only to authenticated administrators. |
| **Published / draft** | `published` is visible to visitors; `draft` only appears in backoffice preview. |
| **Cookie-less analytics** | View records in the database: site, path, day, country, device and referrer; no stored IP address. |
| **Master key** | Worker secret `FACTORY_MASTER_KEY`, used to encrypt/decrypt secrets stored in the database (AI key, Google secret). |
| **Local wizard** | Node program run on the computer that opens `http://localhost:4321`, guides setup and deploys. Optionally acts as a **Moljud component orchestrator**, deploying Chancela, task-manager, finance-manager and moljud-research as separate Workers. |
| **Environment** | Where a part of the system runs: local computer (wizard/development), GitHub (code and deploy) and Cloudflare (production). |

## 6. People and use cases

- **Delivery owner (you):** creates accounts, generates the Cloudflare token, answers the wizard screens, approves the demo site and follows the backoffice.
- **Backoffice administrator:** creates and edits sites, enters the AI key, tunes the agent context, publishes and checks analytics.
- **Visitor:** opens the public site at `/s/<slug>` or a custom domain; no login and no cookie tracking.
- **Developer/coding agent:** implements and maintains code in `sandbox/`, follows Redoma rules and runs tests before every push.

Example uses: consultancy website, product launch landing page, professional portfolio, service catalog, product/service page with FAQ and contact.

## 7. Environments

The system has **one production environment containing every site** plus supporting environments that do not host the site:

![Environments diagram](../diagrams/environments.svg)

1. **Local computer:** graphical wizard (`localhost:4321`) used once to configure and deploy; `npm run dev` for development with separate local data.
2. **GitHub (private):** source code, history, Secrets and GitHub Actions; every push to `main` tests and deploys.
3. **Cloudflare (production):** the `site-factory` Worker, Durable Object SQLite database, `/admin` backoffice and every site; optionally, other Moljud Workers (Chancela and apps) deployed through the wizard orchestrator, each with its own URL, database and secrets.
4. **External services:** AI provider (OpenAI, OpenRouter, Groq etc.) and Google (optional login). They keep no Factory data beyond what is sent in each call.

Access details and addresses are in [Product and experience](03-product-and-experience.md) and [Deployment](04-deployment-and-operations.md).

## 8. Product principles

1. **Simple by default:** three screens to configure; forms instead of JSON for beginners; presets instead of technical numbers whenever possible.
2. **No VPS:** everything on Cloudflare Workers; Node only on the computer as a tool.
3. **One deploy, many sites:** creating a site is a database operation, not infrastructure work.
4. **Secure by default:** secrets never in the repository; hashed passwords; secure sessions; AI keys encrypted and always masked when returned to the screen.
5. **Human language:** every message and error is actionable and written for a non-technical audience (the UI ships in Brazilian Portuguese first).
6. **Transparency:** optional items (Google, AI) can be skipped and configured later.

## 9. Success criteria

- A non-technical person can configure and publish in a few minutes following the wizard.
- Creating a second site needs no terminal, no new repository and no deploy.
- The agent generates a valid site from a briefing; without an AI key, sites can still be created and edited manually.
- No key ever appears in the repository, logs or back in the UI after saving.
- Site visits show up in the backoffice without cookies or third-party scripts.
