# Site Factory

**Português** · [English](#english)

Fábrica de sites dinâmica que roda 100% na Cloudflare, construída sobre o [Redoma](https://github.com/Moljud-Open-Source/Redoma). Um único Worker publica vários sites a partir de configuração e conteúdo guardados em banco; cada site pode ter checkout simples ou loja completa, com clientes, pedidos, cupons, frete e provedor de pagamento escolhidos livremente no painel; um agente de IA monta o conteúdo a partir de um briefing; o backoffice tem login próprio (senha e/ou Google), cadastro criptografado de chaves, gestão da janela de contexto do agente e analytics sem cookies.

O repositório versiona **apenas o Factory** (`sandbox/`, documentação e configuração). O motor Redoma (`redoma/` e `deps/`) é baixado sob demanda por `npm install` / `npm run bootstrap` e fica fora do Git. Para homologar sem tocar na produção, `npm run deploy:sandbox` publica o mesmo código em um Worker Cloudflare separado (banco, secrets e endereço próprios).

The repository versions **only the Factory** (`sandbox/`, documentation and configuration). The Redoma engine (`redoma/` and `deps/`) is downloaded on demand by `npm install` / `npm run bootstrap` and stays out of Git. To test/stage without touching production, `npm run deploy:sandbox` deploys the same code to a separate Cloudflare Worker (its own database, secrets and address).

> **Estado do projeto:** Fases 0, 1 e 2 concluídas — documentação em PT/EN, banco e migrações, autenticação própria (senha e Google), `/setup`, login, painel `/admin`, administradores adicionais, CRUD de sites com modelos, renderizador, prévia e publicação em `/s/<slug>` e site principal. A Fase 3 está em andamento (configurações, chave de IA cifrada, agente construtor com controle de contexto e analytics sem cookies já implementados).
>
> Repositório **privado** no GitHub, criado para este projeto.

## Documentação em português

| Documento | Conteúdo |
|---|---|
| [01 — Conceito](docs/pt-BR/01-conceito.md) | Problema, proposta, o que o produto é e não é, conceitos e ambientes |
| [02 — Arquitetura](docs/pt-BR/02-arquitetura.md) | Componentes, tecnologia, fluxos, modelo de dados, fases de entrega |
| [03 — Produto e experiência](docs/pt-BR/03-produto-e-experiencia.md) | Assistente de configuração, backoffice, agente, analytics e critérios de aceite |
| [04 — Implantação e operação](docs/pt-BR/04-implantacao-e-operacao.md) | Passo a passo na Cloudflare e GitHub, domínios, Google, custos, segurança e problemas comuns |
| [05 — Referência técnica](docs/pt-BR/05-referencia-tecnica.md) | Rotas, schema SQLite, formato JSON dos sites, chaves de configuração, criptografia e contexto |
| [06 — Repositórios e atualizações](docs/pt-BR/06-repositorios-e-atualizacoes.md) | O que é baixado sob demanda, o que fica fora do Git, motor Redoma, versões e deploy |
| [07 — Loja, pagamentos e clientes](docs/pt-BR/07-loja-e-pagamentos.md) | Checkout simples e loja completa, contas de cliente, administradores, provedores com logos, adaptadores sob demanda, webhooks e segurança |

## Documentation in English

| Document | Content |
|---|---|
| [01 — Concept](docs/en/01-concept.md) | Problem, proposal, what the product is and is not, concepts and environments |
| [02 — Architecture](docs/en/02-architecture.md) | Components, technology, flows, data model, delivery phases |
| [03 — Product and experience](docs/en/03-product-and-experience.md) | Setup wizard, backoffice, agent, analytics and acceptance criteria |
| [04 — Deployment and operations](docs/en/04-deployment-and-operations.md) | Step by step on Cloudflare and GitHub, domains, Google, costs, security and troubleshooting |
| [05 — Technical reference](docs/en/05-technical-reference.md) | Routes, SQLite schema, site JSON format, settings keys, cryptography and context |
| [06 — Repositories and updates](docs/en/06-repositories-and-updates.md) | What is downloaded on demand, what stays out of Git, Redoma engine, versions and deployment |
| [07 — Store, payments and customers](docs/en/07-store-and-payments.md) | Simple checkout and full store, customer accounts, administrators, providers with logos, on-demand adapters, webhooks and security |

## Diagramas / Diagrams

- [Arquitetura / Architecture](docs/diagrams/architecture.svg)
- [Ambientes / Environments](docs/diagrams/environments.svg)
- [Ciclo de vida do site / Site lifecycle](docs/diagrams/site-lifecycle.svg)
- [Modelo de dados / Data model](docs/diagrams/data-model.svg)
- [Assistente de configuração / Setup wizard](docs/diagrams/setup-wizard-flow.svg)
- [Autenticação e sessão / Authentication and session](docs/diagrams/auth-and-session-flow.svg)
- [Agente de IA e contexto / AI agent and context](docs/diagrams/ai-context-flow.svg)
- [Uploads e arquivos / Uploads and files](docs/diagrams/uploads-flow.svg)
- [Implantação e atualizações / Deployment and updates](docs/diagrams/deployment-update-flow.svg)
- [Analytics sem cookies / Cookie-less analytics](docs/diagrams/analytics-flow.svg)
- [Roteiro de entrega / Delivery roadmap](docs/diagrams/roadmap-phases.svg)
- [Mapa de rotas / Request routing](docs/diagrams/request-routing.svg)
- [Loja e pagamento / Store and payment flow](docs/diagrams/store-payment-flow.svg)
- [Adaptadores de pagamento / Payment adapters](docs/diagrams/payment-adapters-flow.svg)

## Como começar / Getting started

```bash
npm install        # baixa o Redoma (redoma/ + deps/) e instala as dependências
npm run test       # roda os testes do Redoma
npm run dev        # sobe o app em http://localhost:3000
npm run deploy:sandbox:check   # simula o deploy no Worker separado de homologação
npm run deploy:sandbox         # publica em site-factory-sandbox (produção não é alterada)
```

O código do Factory fica em `sandbox/`; `redoma/` e `deps/` são baixados do repositório oficial do Redoma e não são versionados neste repositório. Para forçar o download novamente: `npm run bootstrap -- --force`.

The Factory code lives in `sandbox/`; `redoma/` and `deps/` are downloaded from the official Redoma repository and are not versioned here. To download again: `npm run bootstrap -- --force`.

## Resumo rápido (PT)

- **Tudo na Cloudflare:** Worker, banco SQLite (Durable Object), assets e deploy. Sem VPS.
- **Serve para qualquer tipo de site:** institucional (sem vendas), landing page, portfólio, catálogo de serviços, empresa que vende produtos (checkout simples ou loja completa) e loja virtual — o mesmo site pode ter páginas institucionais e loja; cada site escolhe livremente no painel.
- **Repositório só com o Factory:** `redoma/` e `deps/` não ficam no Git; são baixados no `npm install` (ou `npm run bootstrap`) a partir de `Moljud-Open-Source/Redoma`.
- **Um ambiente de produção:** o Worker `site-factory` guarda o painel `/admin` e todos os sites (`/s/<slug>` ou site principal em `/`). Criar um site não exige novo deploy.
- **Homologação isolada opcional:** `npm run deploy:sandbox` publica o mesmo Factory em outro Worker (`site-factory-sandbox` por padrão), com banco SQLite, secrets e endereço próprios; o Worker de produção não é alterado. `npm run secret:sandbox` gerencia os secrets desse Worker.
- **Assistente local em `localhost:4321`:** abre no navegador, valida o token da Cloudflare, pergunta como você quer entrar (e-mail e senha ou Google), pergunta o endereço e publica.
- **Login próprio:** senha com hash PBKDF2 e sal, sessão em cookie `HttpOnly`, limite de tentativas; Google OAuth opcional; administradores podem usar Google e/ou senha e gerenciar outros administradores.
- **Loja e pagamentos:** cada site escolhe livremente checkout simples ou loja completa, modo de cliente (visitante, conta opcional ou obrigatória), provedor (Mercado Pago, Stripe, PagSeguro/PagBank, Asaas, Pagar.me, InfinitePay e extensível), produtos, cupons, frete e credenciais cifradas por site; logos dos provedores no painel.
- **Agente de IA:** chave cadastrada no painel e criptografada com AES-GCM; controle de prompt, modelo, temperatura, janela de contexto e consumo.
- **Analytics sem cookies:** contagem no próprio Worker por site, página, dia, país e dispositivo.
- **Nunca guardar segredos no repositório:** tokens ficam em Secrets do GitHub, secrets do Worker ou criptografados no banco.

## Quick summary (EN)

- **Everything on Cloudflare:** Worker, SQLite database (Durable Object), assets and deployment. No VPS.
- **Works for any kind of site:** institutional (no selling), landing page, portfolio, service catalog, a company selling products (simple checkout or full store) and virtual stores — the same site can have institutional pages and a store; each site chooses freely in the backoffice.
- **Repository holds only the Factory:** `redoma/` and `deps/` are not in Git; they are downloaded by `npm install` (or `npm run bootstrap`) from `Moljud-Open-Source/Redoma`.
- **One production environment:** the `site-factory` Worker hosts the `/admin` backoffice and every site (`/s/<slug>` or the primary site at `/`). Creating a site does not require a new deploy.
- **Optional isolated staging/sandbox:** `npm run deploy:sandbox` deploys the same Factory to another Worker (`site-factory-sandbox` by default), with its own SQLite database, secrets and address; the production Worker is not changed. `npm run secret:sandbox` manages that Worker's secrets.
- **Local wizard at `localhost:4321`:** opens in the browser, validates the Cloudflare token, asks how you want to sign in (email and password or Google), asks for the address and deploys.
- **Own login:** PBKDF2 password hash with salt, `HttpOnly` session cookie, login throttling; optional Google OAuth; administrators can use Google and/or password and manage other administrators.
- **Store and payments:** each site freely chooses simple checkout or full store, customer mode (guest, optional or required account), provider (Mercado Pago, Stripe, PagSeguro/PagBank, Asaas, Pagar.me, InfinitePay and extensible), products, coupons, shipping and encrypted credentials per site; provider logos in the backoffice.
- **AI agent:** API key entered in the backoffice and encrypted with AES-GCM; controls for prompt, model, temperature, context window and usage.
- **Cookie-less analytics:** counted inside the Worker by site, page, day, country and device.
- **No secrets in the repository:** tokens live in GitHub Secrets, Worker secrets or encrypted in the database.

## Licença / License

MIT — veja [LICENSE](LICENSE). Veja também as regras em [AGENTS.md](AGENTS.md).
