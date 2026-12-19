# 06 - Repositories and updates

## 1. Short answer

The repository versions **only the Site Factory** (`sandbox/`, docs and configuration). The Redoma engine (`redoma/` and `deps/`) is downloaded on demand from the official `Moljud-Open-Source/Redoma` repository and stays out of Git. Mateus's personal repository `MateusMoutinhoPersonalRepos/site` receives the same Factory for viewing the BackOffice and real site, without deploying.

## 2. Role of each repository

| Repository | Role |
|---|---|
| `Moljud-Open-Source/Redoma` | Engine (router, database, assets, deploy). Downloaded by `scripts/bootstrap.mjs`. |
| This repository (`origin`) | Site Factory code and documentation. |
| `MateusMoutinhoPersonalRepos/site` (`mateus`) | Personal copy to view the BackOffice/real site; manual push via `git push mateus main`. |
| Workers `chancela`, `task-manager`, `finance-manager`, `moljud-research` | Separate Moljud environments, deployed by the orchestrator or manually; never bundled into this Worker. |

## 3. What goes up and what is downloaded

- **Committed:** `sandbox/**` (code, tests, BackOffice and real-site assets), `docs/**`, `.github/**`, `wrangler.jsonc`, `package.json`, `scripts/bootstrap.mjs`, README/AGENTS/LICENSE.
- **Out of Git:** `redoma/`, `deps/`, `node_modules/`, `.data/`, local builds and any secret.
- **Downloaded on demand:** `redoma/` + `deps/` on `npm install`/`npm run bootstrap`.
- **Published to Cloudflare:** the `site-factory` Worker (or `site-factory-sandbox`/selected components).

## 4. Commands

| Command | Effect |
|---|---|
| `npm install` | Runs Redoma bootstrap and installs dependencies. |
| `npm run bootstrap [-- --force]` | Downloads/updates `redoma/` and `deps/`. |
| `npm run test` | Types + 70 tests. |
| `npm run dev` | Runs the app locally. |
| `npm run setup` | Opens the configurator at `127.0.0.1:4321`. |
| `npm run deploy:check` / `npm run deploy` | Dry run / production deploy. |
| `npm run deploy:sandbox:check` / `npm run deploy:sandbox` | Dry run / separate staging Worker deploy. |
| `npm run secret:sandbox` | Manages staging Worker secrets. |
| `npm run secret` | Manages main Worker secrets. |
| `npm run update` | Updates the Redoma engine. |
| `git push mateus main` | Pushes the updated Factory to Mateus's personal repository. |

## 5. What is not done

- This push to the personal remote does not trigger any deploy.
- `redoma/` and `deps/` are neither committed nor edited by hand.
- Secrets are never written to files; the wizard keeps them in memory and sends them straight to Workers/Cloudflare.
- Moljud components are not bundled into Site Factory; each remains a separate Worker integrated by URL and credential.

## 6. How “latest version” works

`scripts/bootstrap.mjs` fetches Redoma's main branch when the folders are missing (or with `--force`). Deploy uses `wrangler.jsonc` and the current checkout. The personal repository is updated with `git push mateus main`; Cloudflare only publishes when a deploy runs (manually or through an authorized workflow).

## 7. Other Moljud Workers

The local wizard can deploy `chancela`, `task-manager`, `finance-manager` and `moljud-research` from their official repositories into gitignored folders under `.data/orchestrator/`. Site Factory links those Workers through the **Connections** tab (URL + encrypted key + `/healthz` test) and, optionally, uses Chancela as an alternative login; Chancela can be configured in the BackOffice (**Connections → Configure Chancela**), with `CHANCELA_URL`/`CHANCELA_API_KEY` secrets as fallback.

## 8. Supply-chain security

- `redoma/` and `deps/` come from the official repository and stay out of version control.
- Dependencies are pinned in `package.json`; `allowScripts` restricts install scripts.
- Secrets live in GitHub Secrets, Worker secrets or encrypted in the database.
- GitHub Actions run with minimal permissions and tests before deployment.

## 9. Development

- App code only in `sandbox/`; rules in `AGENTS.md`.
- Run `npm run test` before considering a change ready.
- Documentation always synchronized in `docs/pt-BR` and `docs/en`; diagrams in `docs/diagrams`.
- Never deploy without an explicit request.
