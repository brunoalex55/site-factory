# Site Factory

**Português** · [English](#english)

Fábrica de sites dinâmica que roda 100% na Cloudflare, construída sobre o [Redoma](https://github.com/Moljud-Open-Source/Redoma). Um único Worker publica vários sites a partir de configuração e conteúdo guardados em banco; um agente de IA monta o conteúdo a partir de um briefing; o backoffice tem login próprio (senha e/ou Google), cadastro criptografado de chaves, gestão da janela de contexto do agente e analytics sem cookies. Loja, pagamentos e contas de cliente ficam fora do escopo: serão tratados por um broker unificado no futuro.

O repositório versiona **apenas o Factory** (`sandbox/`, documentação e configuração). O motor Redoma (`redoma/` e `deps/`) é baixado sob demanda por `npm install` / `npm run bootstrap` e fica fora do Git. Para homologar sem tocar na produção, `npm run deploy:sandbox` publica o mesmo código em um Worker Cloudflare separado (banco, secrets e endereço próprios).

The repository versions **only the Factory** (`sandbox/`, documentation and configuration). The Redoma engine (`redoma/` and `deps/`) is downloaded on demand by `npm install` / `npm run bootstrap` and stays out of Git. To test/stage without touching production, `npm run deploy:sandbox` deploys the same code to a separate Cloudflare Worker (its own database, secrets and address).

> **Estado do projeto:** Fases 0–6 concluídas — documentação em PT/EN, banco e migrações, autenticação própria (senha e Google), `/setup`, login condicional, painel `/admin` dark (preto e laranja), administradores adicionais com método de login próprio, CRUD de sites one-page com modelos, renderizador com SEO completo, editor com pré-visualização ao vivo e criação/edição por IA, agente público por site (Iris no modelo `mateus`), publicação em `/s/<slug>` e site principal; configurações, chave de IA cifrada, agente construtor com controle de contexto, uso de IA e analytics sem cookies; assistente local em `127.0.0.1:4321` com telas 1–4, validação Cloudflare, escolha Produção/Sandbox, secrets, domínio próprio e deploy; aba Domínios, workflow GitHub Actions, headers de segurança/CSP, `robots.txt`, `noindex` em áreas privadas e polimento do painel. Entregas recentes: modelo **Site pessoal (`mateus`)**, SEO e agente público por site, IA que gera tema/SEO/seções one-page, e **orquestrador opcional de componentes Moljud** no assistente local.
>
> Repositório **privado** no GitHub, criado para este projeto.

## Documentação em português

| Documento | Conteúdo |
|---|---|
| [01 — Conceito](docs/pt-BR/01-conceito.md) | Problema, proposta, o que o produto é e não é, conceitos e ambientes |
| [02 — Arquitetura](docs/pt-BR/02-arquitetura.md) | Componentes, tecnologia, fluxos, modelo de dados, fases de entrega |
| [03 — Produto e experiência](docs/pt-BR/03-produto-e-experiencia.md) | Assistente de configuração, backoffice, agente, analytics e critérios de aceite |
| [04 — Implantação e operação](docs/pt-BR/04-implantacao-e-operacao.md) | Passo a passo na Cloudflare e GitHub, domínios, Google, orquestrador de componentes Moljud, custos, segurança e problemas comuns |
| [05 — Referência técnica](docs/pt-BR/05-referencia-tecnica.md) | Rotas, schema SQLite, formato JSON dos sites, chaves de configuração, criptografia e contexto |
| [06 — Repositórios e atualizações](docs/pt-BR/06-repositorios-e-atualizacoes.md) | O que é baixado sob demanda, o que fica fora do Git, motor Redoma, versões e deploy |

## Documentation in English

| Document | Content |
|---|---|
| [01 — Concept](docs/en/01-concept.md) | Problem, proposal, what the product is and is not, concepts and environments |
| [02 — Architecture](docs/en/02-architecture.md) | Components, technology, flows, data model, delivery phases |
| [03 — Product and experience](docs/en/03-product-and-experience.md) | Setup wizard, backoffice, agent, analytics and acceptance criteria |
| [04 — Deployment and operations](docs/en/04-deployment-and-operations.md) | Step by step on Cloudflare and GitHub, domains, Google, Moljud component orchestrator, costs, security and troubleshooting |
| [05 — Technical reference](docs/en/05-technical-reference.md) | Routes, SQLite schema, site JSON format, settings keys, cryptography and context |
| [06 — Repositories and updates](docs/en/06-repositories-and-updates.md) | What is downloaded on demand, what stays out of Git, Redoma engine, versions and deployment |

## Diagramas / Diagrams

- [Arquitetura / Architecture](docs/diagrams/architecture.svg)
- [Ambientes / Environments](docs/diagrams/environments.svg)
- [Ciclo de vida do site / Site lifecycle](docs/diagrams/site-lifecycle.svg)
- [Modelo de dados / Data model](docs/diagrams/data-model.svg)
- [Assistente de configuração / Setup wizard](docs/diagrams/setup-wizard-flow.svg)
- [Orquestrador Moljud / Moljud orchestrator](docs/diagrams/moljud-orchestrator.svg)
- [Autenticação e sessão / Authentication and session](docs/diagrams/auth-and-session-flow.svg)
- [Agente de IA e contexto / AI agent and context](docs/diagrams/ai-context-flow.svg)
- [Uploads e arquivos / Uploads and files](docs/diagrams/uploads-flow.svg)
- [Implantação e atualizações / Deployment and updates](docs/diagrams/deployment-update-flow.svg)
- [Analytics sem cookies / Cookie-less analytics](docs/diagrams/analytics-flow.svg)
- [Roteiro de entrega / Delivery roadmap](docs/diagrams/roadmap-phases.svg)
- [Mapa de rotas / Request routing](docs/diagrams/request-routing.svg)

## Como começar / Getting started

```bash
npm install        # baixa o Redoma (redoma/ + deps/) e instala as dependências
npm run test       # roda os testes do Redoma
npm run dev        # sobe o app em http://localhost:3000
npm run setup      # abre o assistente local em http://127.0.0.1:4321
npm run deploy:sandbox:check   # simula o deploy no Worker separado de homologação
npm run deploy:sandbox         # publica em site-factory-sandbox (produção não é alterada)
```

O código do Factory fica em `sandbox/`; `redoma/` e `deps/` são baixados do repositório oficial do Redoma e não são versionados neste repositório. Para forçar o download novamente: `npm run bootstrap -- --force`.

The Factory code lives in `sandbox/`; `redoma/` and `deps/` are downloaded from the official Redoma repository and are not versioned here. To download again: `npm run bootstrap -- --force`.

## Resumo rápido (PT)

- **Tudo na Cloudflare:** Worker, banco SQLite (Durable Object), assets e deploy. Sem VPS.
- **Serve para qualquer tipo de site:** institucional, landing page, portfólio, catálogo de serviços, blog e páginas de produto/serviço com FAQ e contato; cada site escolhe o modelo e monta o conteúdo no painel. Todos os modelos são **one-page**. O modelo **Consultoria editorial** (`editorial`, e `consultoria` com o mesmo visual) usa tema escuro, tipografia serifada/display e seções de abertura, temas/tecnologias, indicadores, índice, carreira/experiência, projetos/open source, agora/em andamento, serviços e contato; o modelo **Site pessoal (`mateus`)** replica o site de Mateus Moutinho com SEO inicial e agente público **Iris**; landing, portfólio e catálogo mantêm o visual clássico.
- **Backoffice dark e editor visual:** painel preto e laranja, editor em duas colunas com pré-visualização ao vivo, alternando **Editar mesmo** e **Criar com IA** (a IA gera tema, SEO e seções one-page), campos de SEO e agente público por site.
- **Repositório só com o Factory:** `redoma/` e `deps/` não ficam no Git; são baixados no `npm install` (ou `npm run bootstrap`) a partir de `Moljud-Open-Source/Redoma`.
- **Um ambiente de produção:** o Worker `site-factory` guarda o painel `/admin` e todos os sites (`/s/<slug>` ou site principal em `/`). Criar um site não exige novo deploy.
- **Homologação isolada opcional:** `npm run deploy:sandbox` publica o mesmo Factory em outro Worker (`site-factory-sandbox` por padrão), com banco SQLite, secrets e endereço próprios; o Worker de produção não é alterado. `npm run secret:sandbox` gerencia os secrets desse Worker.
- **Assistente local em `localhost:4321`:** abre no navegador, valida o token da Cloudflare, pergunta como você quer entrar (e-mail e senha ou Google), pergunta o endereço e publica.
- **Orquestrador opcional de componentes Moljud:** o mesmo assistente pode publicar Redoma, Site Factory, Chancela, task-manager, finance-manager e moljud-research pelos presets (Somente Redoma + Site Factory, Site de consultoria + Chancela, Stack completa da Moljud ou personalizado). Cada componente é um Worker separado com URL/banco/secrets próprios, dependências automáticas (Chancela para os apps SSO; Redoma como motor), clone local em `.data/orchestrator/` (ignorado pelo Git), deploy e health check `/healthz` por componente, retomada da publicação e checklist de passos manuais (credencial `chk_…` no painel do Chancela, bucket R2 `research-files`, Google OAuth do Chancela). Credenciais ficam só em memória no assistente.
- **Login próprio e condicional:** senha com hash PBKDF2 e sal, sessão em cookie `HttpOnly`, limite de tentativas; Google OAuth opcional; o método global (senha, Google ou ambos) define o que aparece em `/admin/login`, e cada administrador tem seu próprio método (`password`, `google` ou `both`).
- **Agente de IA:** chave cadastrada no painel e criptografada com AES-GCM; controle de prompt, modelo, temperatura, janela de contexto e consumo.
- **Agente público por site:** widget próprio (`/assets/agent.js`) que responde apenas com base no conteúdo do site, recusa temas bloqueados e injeção de prompt com a mensagem cadastrada e funciona na prévia autenticada.
- **Analytics sem cookies:** contagem no próprio Worker por site, página, dia, país e dispositivo.
- **Nunca guardar segredos no repositório:** tokens ficam em Secrets do GitHub, secrets do Worker ou criptografados no banco.

## Quick summary (EN)

- **Everything on Cloudflare:** Worker, SQLite database (Durable Object), assets and deployment. No VPS.
- **Works for any kind of site:** institutional, landing page, portfolio, service catalog, blog and product/service pages with FAQ and contact; each site picks the template and builds content in the backoffice. Every template is **one-page**. The **Editorial consultancy** template (`editorial`, and `consultoria` with the same visual) uses a dark theme, serif/display typography and opening, topics/technologies, indicators, table of contents, career/experience, projects/open source, now/in progress, services and contact sections; the **Personal site (`mateus`)** template mirrors Mateus Moutinho's site with initial SEO and the public **Iris** agent; landing, portfolio and catalog keep the classic visual.
- **Dark backoffice and visual editor:** black and orange panel, two-column editor with live preview, switching between **Edit myself** and **Create with AI** (AI generates theme, SEO and one-page sections), plus per-site SEO and public agent fields.
- **Repository holds only the Factory:** `redoma/` and `deps/` are not in Git; they are downloaded by `npm install` (or `npm run bootstrap`) from `Moljud-Open-Source/Redoma`.
- **One production environment:** the `site-factory` Worker hosts the `/admin` backoffice and every site (`/s/<slug>` or the primary site at `/`). Creating a site does not require a new deploy.
- **Optional isolated staging/sandbox:** `npm run deploy:sandbox` deploys the same Factory to another Worker (`site-factory-sandbox` by default), with its own SQLite database, secrets and address; the production Worker is not changed. `npm run secret:sandbox` manages that Worker's secrets.
- **Local wizard at `localhost:4321`:** opens in the browser, validates the Cloudflare token, asks how you want to sign in (email and password or Google), asks for the address and deploys.
- **Optional Moljud component orchestrator:** the same wizard can deploy Redoma, Site Factory, Chancela, task-manager, finance-manager and moljud-research through presets (Redoma + Site Factory only, Consultancy site + Chancela, Full Moljud stack or custom). Each component is a separate Worker with its own URL/database/secrets, automatic dependencies (Chancela for the SSO apps; Redoma as the engine), local clone in `.data/orchestrator/` (gitignored), per-component deploy and `/healthz` health check, publishing resume and a manual steps checklist (`chk_…` credential in the Chancela dashboard, R2 bucket `research-files`, Chancela Google OAuth). Credentials stay in memory only in the wizard.
- **Own conditional login:** PBKDF2 password hash with salt, `HttpOnly` session cookie, login throttling; optional Google OAuth; the global method (password, Google or both) defines what appears at `/admin/login`, and each administrator has their own method (`password`, `google` or `both`).
- **AI agent:** API key entered in the backoffice and encrypted with AES-GCM; controls for prompt, model, temperature, context window and usage.
- **Per-site public agent:** its own widget (`/assets/agent.js`) answers only from the site's content, refuses blocked topics and prompt injection with the configured message, and works in the authenticated preview.
- **Cookie-less analytics:** counted inside the Worker by site, page, day, country and device.
- **No secrets in the repository:** tokens live in GitHub Secrets, Worker secrets or encrypted in the database.

## Licença / License

MIT — veja [LICENSE](LICENSE). Veja também as regras em [AGENTS.md](AGENTS.md).
