# Site Factory

**Português** | [English](#english)

Fábrica de sites dinâmica que roda 100% na Cloudflare, construída sobre o [Redoma](https://github.com/Moljud-Open-Source/Redoma). Um único Worker publica vários sites one-page no SQLite do Durable Object, serve o site pessoal real do Mateus em `/`, oferece BackOffice em `/admin`, login preferencialmente pelo Google, agente de IA e analytics sem cookies. Cada ambiente Moljud (Chancela, Task Manager, Finance Manager, Moljud Research) continua sendo um Worker separado, vinculado pelo BackOffice.

## Documentação (PT-BR)

| Documento | Conteúdo |
|---|---|
| [01 - Conceito](docs/pt-BR/01-conceito.md) | Problema, ideia, escopo, conceitos e ambientes |
| [02 - Arquitetura](docs/pt-BR/02-arquitetura.md) | Módulos, fluxos, banco, roteamento e segurança |
| [03 - Produto e configurador](docs/pt-BR/03-produto-e-experiencia.md) | Guia passo a passo e explicação completa do configurador e do BackOffice |
| [04 - Implantação e operação](docs/pt-BR/04-implantacao-e-operacao.md) | Cloudflare, Google, domínios, orquestrador, custos e problemas comuns |
| [05 - Referência técnica](docs/pt-BR/05-referencia-tecnica.md) | Rotas, banco, JSON dos sites, settings, criptografia e integrações |
| [06 - Repositórios e atualizações](docs/pt-BR/06-repositorios-e-atualizacoes.md) | O que baixa, o que sobe e comandos |
| [07 - Mudanças no repositório do Mateus](docs/pt-BR/07-mudancas-repositorio-mateus.md) | O que já existia em `6fbbf60` e o que foi adicionado |

## Documentation (EN)

| Document | Content |
|---|---|
| [01 - Concept](docs/en/01-concept.md) | Problem, idea, scope, concepts and environments |
| [02 - Architecture](docs/en/02-architecture.md) | Modules, flows, database, routing and security |
| [03 - Product and configurator](docs/en/03-product-and-experience.md) | Step-by-step guide and complete configurator/BackOffice explanation |
| [04 - Deployment and operations](docs/en/04-deployment-and-operations.md) | Cloudflare, Google, domains, orchestrator, costs and troubleshooting |
| [05 - Technical reference](docs/en/05-technical-reference.md) | Routes, database, site JSON, settings, cryptography and integrations |
| [06 - Repositories and updates](docs/en/06-repositories-and-updates.md) | What is downloaded, what goes up and commands |
| [07 - Changes in Mateus's repository](docs/en/07-changes-in-mateus-repository.md) | What existed in `6fbbf60` and what was added |

Diagramas em [`docs/diagrams`](docs/diagrams), incluindo [`configurator-and-backoffice.svg`](docs/diagrams/configurator-and-backoffice.svg).

## Resumo rápido (PT)

- **Site real fiel em `/`:** HTML/CSS/JS/ícones originais em `sandbox/mateus-home.ts` e `sandbox/public/{style,scripts,versions}`; um site principal publicado assume `/`. `/factory` mantém a landing do Factory.
- **BackOffice (`/admin`) com ícones, menu superior em uma linha e 9 abas:** Início, Sites, Conexões, Contatos, Analytics, Administradores, Conta e login, Domínios e IA e contexto. Ações em modais, editor com acordeões e tabela de administradores sem “Papel” (todos são administradores).
- **Login Google preferencial:** ao salvar credenciais Google, o modo efetivo vira Google; adicione um Gmail em **Administradores** com método Google, sem senha, para liberar o acesso.
- **Chancela opcional:** configurável pelo painel (**Conexões → Configurar Chancela**, URL + chave `chk_...` cifrada no banco), com fallback dos secrets `CHANCELA_URL` e `CHANCELA_API_KEY`; habilita “Entrar com Chancela” em `/auth/chancela`.
- **Conexões Moljud:** abra a aba Conexões para vincular Workers, guardar a chave cifrada (AES-GCM) e testar `/healthz`.
- **Contatos:** `POST /api/contact-requests` alimenta a aba Contatos; `/api/agent/messages` e `/api/agent/summaries` atendem o chatbot do site real.
- **Prévia:** o editor exibe a prévia em iframe no próprio BackOffice (`SAMEORIGIN`/`frame-ancestors 'self'` só nessa resposta autenticada); o restante mantém `DENY`/`frame-ancestors 'none'`.
- **Configurador:** `npm run setup` (telas 1-4 em `127.0.0.1:4321`) ou `/setup` no Worker publicado; publica desde Redoma + Site Factory até a stack completa da Moljud, com checklist de passos manuais.
- **Segredos:** nunca no repositório; ficam em memória no assistente local, em secrets do Worker/Cloudflare ou cifrados no banco.

## Quick summary (EN)

- **Faithful real site at `/`:** original HTML/CSS/JS/icons in `sandbox/mateus-home.ts` and `sandbox/public/{style,scripts,versions}`; a published primary site takes over `/`. `/factory` keeps the Factory landing page.
- **BackOffice (`/admin`) with icons, a single-line top menu and 9 tabs:** Home, Sites, Connections, Contacts, Analytics, Admins, Account and login, Domains and AI and context. Actions in modals, editor with accordions and admins table without “Role” (everyone is an admin).
- **Google-first login:** saving Google credentials makes Google the effective mode; add a Gmail in **Admins** with Google method and no password to allow access.
- **Optional Chancela:** configurable in the panel (**Connections → Configure Chancela**, URL + `chk_...` key encrypted in the database), with `CHANCELA_URL` and `CHANCELA_API_KEY` secrets as fallback; enables “Sign in with Chancela” at `/auth/chancela`.
- **Moljud connections:** use the Connections tab to link Workers, store an AES-GCM encrypted key and test `/healthz`.
- **Contacts:** `POST /api/contact-requests` feeds the Contacts tab; `/api/agent/messages` and `/api/agent/summaries` serve the real chatbot.
- **Preview:** the editor shows the preview in an iframe inside the BackOffice (`SAMEORIGIN`/`frame-ancestors 'self'` only on that authenticated response); everything else keeps `DENY`/`frame-ancestors 'none'`.
- **Configurator:** `npm run setup` (4 screens at `127.0.0.1:4321`) or `/setup` on the published Worker; deploys from Redoma + Site Factory up to the full Moljud stack with a manual checklist.
- **Secrets:** never in the repository; kept in wizard memory, Worker/Cloudflare secrets or encrypted in the database.

## Como começar / Getting started

```bash
npm install        # baixa redoma/ + deps/ e instala dependências
npm run test       # tipos + 70 testes
npm run setup      # abre o configurador em http://127.0.0.1:4321
npm run dev        # sobe o app em http://localhost:3000
npm run deploy:sandbox:check
npm run deploy:sandbox
```

O repositório versiona apenas o Factory (`sandbox/`, docs e configuração); `redoma/` e `deps/` são baixados do repositório oficial Redoma. O remoto pessoal `mateus` (`MateusMoutinhoPersonalRepos/site`) recebe o código com `git push mateus main` para visualização, sem deploy automático.

## Licença / License

MIT — veja [LICENSE](LICENSE) e as regras em [AGENTS.md](AGENTS.md).
