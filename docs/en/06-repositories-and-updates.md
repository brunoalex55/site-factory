# 06 — Repositories, versions and updates

[Index](../../README.md) · [Português](../pt-BR/06-repositorios-e-atualizacoes.md) · Previous: [Technical reference](05-technical-reference.md)

## 1. Short answer

The `site-factory` repository **versions only the Factory**. The Redoma engine is **not kept in Git**: it is downloaded on demand from the official `Moljud-Open-Source/Redoma` repository into the local `redoma/` and `deps/` folders, which are in `.gitignore`.

The Factory is an application built on Redoma, and **every business rule stays in the Factory**: administrators, sites, templates, sections, AI agent and rendering live only in `sandbox/` and `docs/`. None of it is added to `redoma/` or `deps/`.

Deployment can target two independent Workers with the same code: the production Worker (`npm run deploy`) and a separate sandbox/staging Worker (`npm run deploy:sandbox`), with its own database, secrets and address. The sandbox target lives in `sandbox/deploy-sandbox.ts`/`sandbox/deploy-target.ts` and is deployment orchestration only (not business logic); details and rationale in [Deployment and operations](04-deployment-and-operations.md#d-separate-sandboxstaging-worker-optional-recommended).

The configurator acts as an **orchestrator**, not as an aggregator of repositories:

- **downloads the Redoma engine** when the project does not have it yet (`npm install`, which runs `scripts/bootstrap.mjs` before installing dependencies) or when the user forces it (`npm run bootstrap -- --force`);
- **updates the engine** when the user confirms (`npm run update`), replacing only `redoma/` and `deps/`;
- **deploys the Factory code** from this private repository (`site-factory`), always from the `main` branch and after tests;
- **does not download** Chancela, task-manager, finance-manager or moljud-research into the Factory. When selected in the local wizard's optional orchestrator, each one is cloned into `.data/orchestrator/` (a local folder ignored by Git, outside the Factory repository) and deployed as a **separate Worker**, with its own URL, database and secrets, from its own repository;
- **created sites are data** in the Worker's SQLite database (they are not downloaded from a repository and do not trigger a deploy).

In short: Git holds the Factory; Redoma is a build dependency downloaded to disk; orchestrator clones live in `.data/orchestrator/` (outside Git); sites are data in the database.

## 2. Role of each repository

| Repository / item | What it is | In the Factory Git repository? | How it is used |
|---|---|---|---|
| `Moljud-Open-Source/Redoma` | TypeScript engine/template for Cloudflare Workers/Linux (server, database, files, cron, secrets, tests, deploy) | **No** | Downloaded into `redoma/` and `deps/` by `scripts/bootstrap.mjs` on `npm install`; updated by `npm run update` (user's decision) |
| `redoma/` and `deps/` (local) | Downloaded copy of the engine and contract | **No** (`.gitignore`) | Exist only on the machine/CI after bootstrap; never edited by hand; any local edit is lost on the next update |
| `site-factory` (this private project) | The Factory application: `sandbox/`, `scripts/bootstrap.mjs`, documentation and configuration | It is the project itself | Written here; deployed by GitHub Actions/`npm run deploy` |
| `.data/orchestrator/` (local) | Local clones of the Moljud repositories selected in the wizard orchestrator (`redoma`, `site-factory`, `chancela`, `task-manager`, `finance-manager`, `moljud-research`) | **No** (`.gitignore`) | Created on demand by the local wizard; each clone is used for `npm install`/deploy of its own Worker and is never part of the Factory repository |
| `Moljud-Open-Source/Chancela` | Central identity/login/permissions (Google OAuth, apps, tokens) | No | Optional: deployed by the wizard orchestrator as **another Worker**, separate, with its own database and secrets; sign-in through Google OAuth and manual app/`chk_…` credential registration in the dashboard |
| `Moljud-Open-Source/task-manager`, `finance-manager`, `moljud-research` | Complete applications built on Redoma/Chancela | No | Optional: each runs as its own Worker (they depend on Chancela SSO); `finance-manager` accepts an optional `RESEND_API_KEY` and `moljud-research` requires the R2 bucket `research-files` |
| `MateusMoutinhoOrg/Emissario`, `MateusMoutinhoOrg/Agnos` | External product references (backoffice, agent, scaffold generator) | No | Conceptual reference; not dependencies |
| Generated sites | Configuration/content in SQLite | — | Created from the backoffice/agent; served at `/s/<slug>` or as the primary site |

## 3. What the project downloads and what it deploys

```mermaid
flowchart TD
    A[Clone of site-factory repository<br/>only sandbox, docs, scripts and config] --> B[npm install]
    B --> C[preinstall: scripts/bootstrap.mjs]
    C --> D{do redoma/ and deps/ exist?}
    D -- no --> E[git fetch from Moljud-Open-Source/Redoma<br/>copy redoma/ and deps/ into the project]
    D -- yes --> F[Keep the local engine]
    E --> G[npm installs workspaces/dependencies<br/>Wrangler, TypeScript etc.]
    F --> G
    G --> H[npm run test / dev / deploy]
    H --> I[Deploy the site-factory Worker<br/>from this repository's main]
    I --> J[Cloudflare: Worker + Durable Object SQLite]
    J --> K[/admin and sites at /s/slug]
    K --> L[New sites = database records<br/>no repository download or deploy]
    M[npm run update<br/>user's decision] --> N[Download the latest Redoma<br/>show diff and ask for confirmation]
    N --> E
```

What happens at each step:

1. **Clone:** the repository comes without `redoma/` or `deps/`; those folders are in `.gitignore`. The project contains only `sandbox/`, `docs/`, `scripts/bootstrap.mjs`, `package.json`, `package-lock.json`, `tsconfig.json` and `wrangler.jsonc`.
2. **`npm install` (or `npm ci`):** npm runs the `preinstall` script → `node scripts/bootstrap.mjs`. If `redoma/cli.js` and `deps/index.ts` do not exist, the bootstrap does a shallow `git fetch` from the address in `package.json` → `redoma.updateFrom` (default: `https://github.com/Moljud-Open-Source/Redoma.git#main`), copies `redoma/` and `deps/` into the project root and deletes the temporary folder. If they already exist, bootstrap does nothing.
3. **Dependencies:** npm then installs the `redoma` workspace dependencies (Wrangler, TypeScript etc.) as pinned by `package-lock.json`, and runs Redoma's `postinstall` (`node redoma/cli.js build install`).
4. **Development and tests:** `npm run dev`, `npm run test` and `npm run deploy` call `node redoma/cli.js ...`, now with the engine present.
5. **Engine update (optional, with confirmation):** `npm run update` downloads the latest Redoma repository version, shows what changes, asks for confirmation and replaces `redoma/` and `deps/` whole. It never touches `sandbox/`, `README.md`, `AGENTS.md` or `docs/`. It is a user action; AI agents do not run it on their own.
6. **Factory deployment:** Factory code (`sandbox/`) is versioned only in this private repository. Each push to `main` (with GitHub Actions configured) runs `npm ci` (which downloads Redoma), `npm run test` and `npm run deploy`; the result is the new Worker version in production.
7. **Secrets:** Cloudflare token, `FACTORY_MASTER_KEY` and `FACTORY_SETUP_TOKEN` are typed/generated in the wizard and sent to the official places (GitHub Secrets/Cloudflare Worker secrets), never to repository files.
8. **First administrator:** created through `POST /api/setup` authenticated by the setup token.
9. **Sites:** created, edited and published as database records. No repository clone, external template download or per-site deploy pipeline.

## 4. Commands and what each one does

| Command | What it does | Needs network? |
|---|---|---|
| `npm install` / `npm ci` | Installs dependencies; `preinstall` downloads `redoma/` and `deps/` if missing | Yes, on first run (or if the local/cache copy is missing) |
| `npm run bootstrap` | Downloads Redoma only if missing; does not run tests or install npm dependencies beyond that | Only if missing |
| `npm run bootstrap -- --force` | Deletes local `redoma/` and `deps/` and downloads them again from the configured address | Yes |
| `npm run update` | Downloads the latest Redoma, shows the diff, asks for confirmation, replaces the folders and runs `npm install` + tests | Yes |
| `npm run dev` | Runs the app locally (first free port from 3000) | No (except external services used by the app) |
| `npm run test` | Type-checks, runs restrict gates and sandbox tests on the real local runtime | No |
| `npm run deploy` | Validates and deploys the production Worker to Cloudflare | Yes |
| `npm run deploy:sandbox:check` | Simulates (dry-run) deployment of the separate sandbox/staging Worker | Yes (Wrangler auth/config) |
| `npm run deploy:sandbox` | Validates and deploys the same Factory to a separate Worker (`<production>-sandbox` by default) without changing production; accepts `-- --name <worker>` and `-- --dry-run` | Yes |
| `npm run secret:sandbox -- list\|set\|remove` | Lists, sets (value prompted in the terminal) or removes secrets of the sandbox Worker without touching production | Yes |
| `npm run secret set NAME` | Stores a secret locally (and on Cloudflare, if logged in) without echoing the value | Depends on the destination |

**Important:** `scripts/bootstrap.mjs` uses the `git` installed on the machine (or CI runner). If `git` is unavailable, `npm install` fails with a message telling the user to install it. An offline machine can only run if `redoma/` and `deps/` were downloaded before or if a local/cache copy with the engine is present.

The project's extra scripts in `package.json` (`deploy:sandbox`, `deploy:sandbox:check` and `secret:sandbox`) are preserved by `npm run update`: Redoma rewrites only the scripts it defines and does not remove Factory-specific ones.

## 5. What is not done

- **No monorepo** with a copy of Chancela, task-manager, finance-manager or moljud-research inside `sandbox/`.
- **Orchestrator clones are not versioned:** selected Moljud repositories are cloned only into `.data/orchestrator/`, a local folder ignored by Git and outside the Factory repository; each component is still deployed as a separate Worker, with its own URL, database and secrets.
- **No Git submodules** for those repositories in the MVP (avoids coupling and bigger builds; if a shared library is ever needed, the decision will be explicit — npm package or submodule — with a rationale).
- **No site download from repositories:** site content comes from Factory's built-in templates and the AI agent.
- **No automatic deploy of untested changes:** every publish goes through `npm run test`/Redoma checks.
- **No silent engine update in production:** downloading Redoma during installation is controlled by `package.json`/lock; updating the engine is a conscious decision (`npm run update`).
- **No secrets in bootstrap:** the script only downloads public engine code; no token is needed or stored.

## 6. How “latest version” works

| What | Source of truth | When it updates | What it preserves |
|---|---|---|---|
| Redoma engine (`redoma/`, `deps/`) | `main` branch of `Moljud-Open-Source/Redoma` | On first install (`npm install` → bootstrap) or on `npm run update` (user's decision) | `sandbox/`, docs and data |
| Factory application (`sandbox/`, docs, scripts) | `main` branch of private repository `site-factory` | On each push + deploy (GitHub Actions/`npm run deploy`) | Data in the Durable Object and Worker secrets |
| Agent settings and encrypted keys | `settings` database in the Worker | Immediately when saved in the panel | — |
| Sites and analytics | `sites`/`views` databases in the Worker | Immediately | — |
| Other Moljud Workers (optional, through the orchestrator) | Each one's own repository | When each is deployed by the wizard/orchestrator from its own repository | Each Worker's own database; local clones in `.data/orchestrator/` |

**How to pin the engine version:** in `package.json`, use:

```json
"redoma": {
  "restrict": false,
  "updateFrom": "https://github.com/Moljud-Open-Source/Redoma.git#main"
}
```

Replace `main` with a tag or commit to pin the version. Both bootstrap and `npm run update` respect that address. Without `updateFrom`, the default is `Moljud-Open-Source/Redoma#main`.

**Migrations:** updating Factory code never wipes sites. The SQLite schema evolves only by appending new migrations at the end of the list; already-run ones are not edited. Production data therefore remains valid across versions.

**Stability vs freshness:** for production, the recommendation is to deploy only tested commits (the pipeline already runs tests) and update the Redoma engine in a quiet window after reviewing the diff shown by `npm run update`. If pinning is needed, use repository tags/commits in `updateFrom` instead of chasing `main` blindly.

## 7. Other Moljud Workers (optional)

The local wizard already offers the optional Moljud component orchestrator, keeping the pattern without aggregation:

1. Each selected repository (`redoma`, `site-factory`, `chancela`, `task-manager`, `finance-manager`, `moljud-research`) is cloned into `.data/orchestrator/` (gitignored) and deployed as **its own Worker** on Cloudflare, with its own URL, database and secrets.
2. The Factory and apps keep only the URL and integration credentials (e.g. `CHANCELA_URL` and the `chk_…` key stored as `CHANCELA_API_KEY` in secrets), never the other project's code inside `sandbox/`.
3. Each has its own database and update cycle; integration happens over HTTP and app sign-in uses Chancela SSO (Google OAuth).
4. Dependencies are resolved automatically (Chancela before the SSO apps; Redoma included as the engine), with per-component deploy and `/healthz` health check, publishing resume and a manual steps checklist. Still manual: registering apps and copying the `chk_…` credential in the Chancela dashboard, configuring Google OAuth/Google Cloud and creating/enabling the R2 bucket `research-files` for moljud-research.

## 8. Supply-chain security

- **Private** repository and history on GitHub; access only for people working on the project.
- The Redoma engine is downloaded over HTTPS/Git from the official repository; for production, pin a trusted commit/tag in `updateFrom` and review the diff before `npm run update`.
- `package-lock.json` pins npm dependency versions; Redoma updates its own lock during `npm run update`.
- Cloudflare tokens with minimal scope (Workers Scripts Edit etc.) kept only in GitHub Secrets/wizard environment; never in the repository.
- Every code change goes through review/diff and tests before production.
- Master key and Worker secrets are unaffected by code deploys; if the master key is replaced, encrypted keys must be entered again.
- The local wizard listens only on `127.0.0.1` and does not persist credentials to disk.
- `redoma/` and `deps/` stay out of Git; a clean clone does not carry stale engine code, and CI always downloads the version defined in `package.json`.

## 9. Implications for development

- Code work happens only in `sandbox/` and documentation; `scripts/bootstrap.mjs` is the only project tool outside the sandbox and only handles engine download.
- The sandbox/staging deployment target (`npm run deploy:sandbox`) also lives in `sandbox/` (`deploy-sandbox.ts` and `deploy-target.ts`) and only orchestrates Wrangler under another Worker name; it does not change `redoma/` or the production Worker.
- `redoma/` and `deps/` are never edited by hand and never committed; if the engine needs to change, the change happens in the official Redoma repository and arrives via `npm run update`/bootstrap.
- Deploying is the only moment the Worker changes version; creating/editing/publishing sites is a runtime database operation.
- New Factory features (e.g. R2 uploads, public chat, per-site domains) arrive as new migrations and routes in this repository, without importing entire Moljud repositories.
- The local wizard (`npm run setup`) is the convenience layer over this model: validates the token, ensures the engine is downloaded, deploys the Factory, sets secrets and creates the administrator; optionally, it acts as the Moljud component orchestrator (presets, dependencies, separate Workers and resume). The same configurator serves both environments (Local and Cloudflare Create Application) through the environment radio.
