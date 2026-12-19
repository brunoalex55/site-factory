# 02 - Arquitetura

## 1. Visão geral

```
Visitante → Cloudflare Worker (Redoma) → Durable Object SQLite ("factory")
                ├── assets estáticos (sandbox/public)
                ├── site real / site principal em /
                ├── sites publicados em /s/<slug>
                ├── BackOffice /admin + APIs /api/admin/*
                ├── login Google /auth/google/* e Chancela /auth/chancela
                └── assistente local opcional (Node, 127.0.0.1:4321) → API Cloudflare
```

Tudo roda na Cloudflare, sem VPS. O repositório versiona apenas o Factory (`sandbox/`, docs e configuração); `redoma/` e `deps/` são baixados no `npm install`/`npm run bootstrap`. Diagrama: [`docs/diagrams/configurator-and-backoffice.svg`](../diagrams/configurator-and-backoffice.svg).

## 2. Repositórios e atualizações

- **Origem do código:** `Moljud-Open-Source/Redoma` para o motor e este repositório para o Factory.
- **Remoto pessoal do Mateus:** `https://github.com/MateusMoutinhoPersonalRepos/site.git` (`mateus`), usado para visualizar o BackOffice atualizado sem deploy.
- **Fora do Git:** `redoma/`, `deps/`, `.data/`, `node_modules/`.
- **Atualizações:** `npm run bootstrap -- --force` e `npm run update` (ver `06-repositorios-e-atualizacoes.md`).

## 3. Tecnologias

| Peça | Uso |
|---|---|
| Redoma | Motor de rotas, Durable Object SQLite e deploy. |
| Cloudflare Workers + Durable Objects | Runtime e banco SQLite por ambiente. |
| Assets (`sandbox/public`) | CSS/JS do BackOffice, login, setup e site real. |
| TypeScript/Node 22 | Código do Worker e assistente local. |
| GitHub Actions | Testes e deploy. |

## 4. Módulos do Worker (`sandbox/`)

| Arquivo | Responsabilidade |
|---|---|
| `main.ts` | Rotas raiz (`/`, `/index.html`, `/factory`, `/pt`), `/setup`, login, `/auth/chancela`, `/admin`, cron diário. |
| `api.ts` | APIs de setup/auth/admin: overview, analytics, uso de IA, administradores, conexões, contatos, configurações. |
| `auth.ts` | Administradores (senha PBKDF2, Google OAuth, métodos `password`/`google`/`both`), sessões, CSRF, bloqueio por tentativas, mensagens de erro OAuth. |
| `settings.ts` | Chaves de configuração, criptografia de segredos, `effectiveAuthMode` (Google preferencial). |
| `onboarding.ts` | Estado inicial e `FACTORY_SETUP_TOKEN`. |
| `setup-wizard.*`, `setup.ts`, `setup-core.ts` | Assistente local de 4 telas, validações Cloudflare, orquestrador e deploy. |
| `pages.ts` | HTML do BackOffice (shell com menu superior horizontal em uma linha), login, `/setup`, `/factory`, ícones e marca visual. |
| `public/assets/admin.js`, `public/assets/factory.css` | BackOffice interativo: modais acessíveis, confirmação por modal, abas no menu superior em uma linha, editor em acordeões, tabela de administradores sem “Papel”, Conexões/Chancela por modal, contatos, domínios, analytics e IA. |
| `site-store.ts`, `sites.ts`, `render.ts` | CRUD de sites, validação/normalização, modelos, renderização e SEO. |
| `site-api.ts`, `public-api-helpers.ts` | APIs de sites, prévia/publish/primary, agente público compatível com o site real, resumos. |
| `agent.ts` | Geração de conteúdo/design por IA e agente público (Iris). |
| `connections.ts` | Presets Moljud, CRUD de conexões, chave cifrada, teste `/healthz`. |
| `contacts.ts` | Validação e gestão de contatos. |
| `chancela.ts` | Integração opcional de login via Chancela. |
| `mateus-home.ts` | HTML fiel do site real servido em `/` sem site principal. |
| `utils.ts` | Helpers de resposta: `html()` com CSP restritiva (`frame-ancestors 'none'`/`DENY`) e `htmlPreview()` (`frame-ancestors 'self'`/`SAMEORIGIN`) só para a prévia autenticada. |
| `analytics.ts`, `crypto.ts`, `db.ts` | Analytics sem cookies, AES-GCM e migrações. |

## 5. Fluxos principais

### 5.1 Visitante
- `/`: renderiza o site principal publicado, se existir; senão, o site real (`MATEUS_HOME_HTML`). `/index.html` faz o mesmo.
- `/s/<slug>`: site publicado; rascunho/inexistente retorna 404 amigável.
- `/versions/...`, `/style/...`, `/scripts/...`: assets do site real servidos pelo binding `ASSETS`.

### 5.2 Administrador
- `/admin/login`: login Google preferencial; senha e/ou Chancela conforme configuração efetiva. Sem nenhum admin, redireciona para `/setup`.
- `/admin`: shell do BackOffice com menu superior horizontal em uma linha e abas; ações abrem **modais** (incluindo criar/editar site, criar/editar administrador, ambientes e mensagens de contato), o editor usa **acordeões** (“cortinas”) e a tabela de administradores não tem campo “Papel” (todos são administradores). Sessão em cookie `HttpOnly`; mutações exigem `X-Factory-CSRF: 1`.
- Adicionar administrador na aba **Administradores** (modal): informe Gmail; método `google` não exige senha. No primeiro login o `google_sub` é vinculado.
- **Prévia:** `/api/admin/sites/:id/preview` exige sessão e responde com `htmlPreview()` (`CSP frame-ancestors 'self'`, `X-Frame-Options: SAMEORIGIN`), permitindo o iframe do próprio BackOffice; todas as demais páginas HTML mantêm `frame-ancestors 'none'`/`DENY`.
- **Chancela:** `/auth/chancela` fica disponível quando há configuração válida (BackOffice → Conexões → Configurar Chancela tem prioridade; secrets `CHANCELA_URL`/`CHANCELA_API_KEY` completam ou servem de fallback). Resolve a sessão via `POST {url}/api/v1/sessions/resolve`; exige que o e-mail exista em `admins` e que o admin permita Google/Chancela (`google` ou `both`), senão retorna 403. Cria sessão local em caso positivo.
- Erros OAuth comuns (`access_denied`, `redirect_uri_mismatch`) retornam mensagens orientando sobre usuário de teste/redirect URI.

### 5.3 Criação de sites
- Modelos one-page: `editorial`, `mateus`, `consultoria`, `landing`, `portfolio`, `catalogo` e `dinamico` (estrutura livre com seções personalizadas validadas).
- Lista em cartões com modal “Novo site”; editor com acordeões (conteúdo, IA, identidade, tema, SEO, agente) e prévia ao vivo em iframe; “Criar com IA” gera tema, SEO e seções a partir do briefing. Imagens usam URL `https://` (não há upload/R2 no Factory).

### 5.4 Configuração e publicação
- Assistente local: telas 1-4 (Cloudflare → login → endereço → resumo/publicação), plano de orquestração, deploy por componente, secrets e checklist manual.
- `/setup`: página do Worker recém-publicado para criar o primeiro administrador e salvar credenciais Google cifradas.

## 6. Modelo de dados

| Tabela | Conteúdo |
|---|---|
| `admins` | Administradores (todos equivalentes na UI): e-mail, nome, hash/salt PBKDF2, `google_sub`, `auth_method` (`password`/`google`/`both`). A UI não exibe o campo “Papel”. |
| `sessions` | Sessões (hash do token, expiração). |
| `login_attempts` | Limite de tentativas (bloqueio de 15 min após 8 falhas). |
| `settings` | Configurações chave/valor (inclusive segredos cifrados e `chancela_url`/`chancela_api_key_enc`). |
| `oauth_states` | Estados OAuth temporários. |
| `sites` | Sites: slug, nome, template, status, `is_primary`, tema, conteúdo, briefing, SEO, agente, timestamps. |
| `views` | Visualizações (site, página, dia, país, dispositivo, referrer) sem cookies. |
| `agent_usage` | Consumo de tokens da IA (sucesso/erro). |
| `internal_keys` | Chave mestra gerada automaticamente quando necessário. |
| `connections` | Workers Moljud vinculados (nome, tipo, URL, chave cifrada, status/latência/detalhe). |
| `contact_requests` | Contatos recebidos (nome, e-mail, WhatsApp, serviço, mensagem, status). |
| `agent_summaries` | Resumos de conversas do agente público (limpos após 180 dias). |

Migrações são **aditivas** (`db.ts`); nunca edite uma migração já aplicada em produção.

## 7. Roteamento e isolamento

- `/` e `/index.html` → site principal publicado ou site real.
- `/factory` → landing do Site Factory (com links de setup/login).
- `/pt` → redireciona para `/versions/pt/index.html`.
- `/admin`, `/admin/login`, `/setup`, `/factory` → interface; as áreas privadas enviam `noindex, nofollow`.
- `/healthz` → `{ ok: true, name: "site-factory" }`.
- `/api/*` → APIs públicas e administrativas; `/auth/*` → Google/Chancela.
- Sites são isolados por ID/slug no mesmo banco; assets públicos ficam em `sandbox/public` e são servidos pelo binding `ASSETS` em `/assets/*`, `/versions/*`, `/style/*` e `/scripts/*`.
- Slugs reservados: `admin`, `api`, `setup`, `assets`, `auth`, `s`, `preview`, `healthz`, `favicon.ico`, `robots.txt` e `sitemap.xml`.
- `/api/admin/sites/:id/preview` responde a prévia HTML autenticada com `frame-ancestors 'self'`/`SAMEORIGIN`; não existe rota pública de preview nem `/media`.

## 8. Restrições e decisões

- SQLite do Durable Object tem limites de armazenamento/consultas; analytics, contatos e resumos são limitados e limpos por cron.
- Assets estáticos são servidos pelo binding `ASSETS`, sem lógica por site; não há upload/R2 no Factory (imagens dos sites são URLs `https://`).
- Segredos nunca são devolvidos ao navegador; APIs expõem apenas `*Set`/`apiKeySet` e a chave do Chancela fica cifrada no banco.
- Testes de `/healthz` de conexões usam timeout de 6 segundos e falham de forma isolada.
- CSP restritiva, `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy` e `Permissions-Policy`; a única exceção é a resposta de prévia autenticada (`SAMEORIGIN`, `frame-ancestors 'self'`).

## 9. Fases de entrega

Fases 0-6 concluídas (documentação, banco, autenticação, BackOffice, sites/renderização, IA/analytics, assistente local) e entregas recentes: modelo `mateus`, SEO/agente por site, orquestrador Moljud, BackOffice renomeado com ícones e menu superior em linha única, modais e acordeões, abas Conexões/Contatos, login Google preferencial, Chancela configurável pelo BackOffice (com fallback de secrets), correção da prévia em iframe, site real fiel em `/`, template `dinamico` e suíte com 70 testes.
