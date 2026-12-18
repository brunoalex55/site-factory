# 02 — Arquitetura

[Índice](../../README.md) · [English](../en/02-architecture.md) · Anterior: [Conceito](01-conceito.md) · Próximo: [Produto e experiência](03-produto-e-experiencia.md)

## 1. Visão geral

O Site Factory é **um Worker Redoma** com um banco SQLite (Durable Object) e arquivos estáticos. Não há servidor tradicional, VPS nem banco externo.

![Diagrama de arquitetura](../diagrams/architecture.svg)

Camadas:

1. **Borda Cloudflare:** HTTPS, domínio, roteamento até o Worker.
2. **Worker `site-factory`:** rotas públicas, backoffice, APIs, autenticação de administradores e clientes, renderizador, loja/checkout, adaptadores de pagamento, agente de IA e analytics.
3. **Durable Object SQLite (`factory`):** admins, sessões, configurações, sites, visualizações, tentativas de login, estados OAuth, uso do agente, loja (produtos, cupons, frete), clientes, pedidos, eventos de pagamento e credenciais cifradas por site.
4. **Serviços externos:** provedor de IA compatível com OpenAI (opcional), Google OAuth (opcional) e provedores de pagamento escolhidos por site (Mercado Pago, Stripe, PagSeguro/PagBank, Asaas, Pagar.me, InfinitePay e extensível).
5. **Origem e deploy:** GitHub privado + GitHub Actions (ou `npm run deploy`); o motor Redoma é baixado sob demanda do repositório público `Moljud-Open-Source/Redoma` para `redoma/` e `deps/`, que não são versionados neste repositório.

## 2. Modelo de repositórios e atualizações

Este ponto é deliberado: **o repositório do Factory guarda apenas o Factory; os repositórios da Moljud não são copiados nem agregados dentro dele**. O que acontece é diferente:

| Item | Origem | Como entra | Fica versionado no projeto? |
|---|---|---|---|
| Motor Redoma (`redoma/` e `deps/`) | `Moljud-Open-Source/Redoma` (main) | `npm install` roda `scripts/bootstrap.mjs` (preinstall) e baixa as pastas se faltarem; `npm run update` atualiza depois, com confirmação do usuário | **Não** (`.gitignore`); existe só como cópia local baixada |
| Código do Factory (`sandbox/`, docs, `scripts/bootstrap.mjs`) | Este repositório privado `site-factory` | Escrito aqui e versionado no GitHub | Sim, é o projeto |
| Chancela, task-manager, finance-manager, moljud-research | Repositórios próprios da Moljud | **Não** são baixados para dentro do Factory no MVP. Se usados, rodam como Workers/serviços separados, cada um a partir do próprio repositório/versão | Não |
| Sites criados | Briefing + modelo + IA/edição | Registros no banco SQLite do Worker | São dados, não repositórios |

O assistente/configurador é um **orquestrador**, não um empacotador de todos os repositórios:

- garante que o motor Redoma foi baixado (bootstrap) e, quando o usuário confirma, atualiza para a versão mais recente;
- publica o Factory a partir da branch `main` deste repositório (push → GitHub Actions → Cloudflare);
- opcionalmente, no futuro, pode publicar outros Workers da Moljud **separadamente**, cada um do seu próprio repositório, e apenas conectá-los por URL/chave (ex.: Chancela para SSO). Isso não junta código nem bancos;
- nunca copia o código de outro repositório para `sandbox/` nem substitui silenciosamente código em produção sem testes.

O fluxo detalhado está em [Repositórios, versões e atualizações](06-repositorios-e-atualizacoes.md).

## 3. Tecnologias e justificativa

| Camada | Escolha | Por quê |
|---|---|---|
| Linguagem | TypeScript (somente sintaxe apagável) | Redoma e Worker; sem etapa de build para o app |
| Motor | Redoma | Entrega servidor, banco, arquivos, cron, secrets, testes e deploy na Cloudflare |
| Execução | Cloudflare Workers | Escala sem servidor, HTTPS e domínio inclusos, plano gratuito inicial |
| Banco | SQLite em Durable Object | Zero provisionamento; migrações por lista de SQL; transações via `batch` |
| Frontend | HTML + CSS + JavaScript puro em `sandbox/public/` | Sem framework nem build; rápido, acessível e fácil de manter |
| Criptografia | Web Crypto API (PBKDF2, SHA-256, AES-GCM) | Nativa no runtime, sem dependências |
| Agente | HTTP para API compatível com OpenAI | Funciona com OpenAI, OpenRouter, Groq e similares |
| Deploy | GitHub Actions + Redoma (`npm run deploy`) | Publica a cada push na `main`, com testes antes |
| Assistente local | Node.js (≥ 22.18) | Já é requisito do Redoma; abre navegador em `localhost` e orquestra a configuração |
| Testes | Kit do Redoma (`npm run test`) | Roda o app no runtime real local com banco vazio por teste |

## 4. Componentes do Worker

| Módulo planejado em `sandbox/` | Responsabilidade |
|---|---|
| `main.ts` | Ponto de entrada; registra rotas e cron |
| `db.ts` | Abre o banco `factory` com as migrações |
| `crypto.ts` | Hash de senha, tokens, comparação em tempo constante, AES-GCM |
| `settings.ts` | Chaves de configuração com padrões; leitura/gravação; nunca devolve segredo |
| `auth.ts` | Setup inicial, login por senha, logout, sessão, limite de tentativas, troca de senha, Google OAuth |
| `sites.ts` | Validação/normalização de conteúdo, temas, modelos, slugs e CRUD |
| `store.ts` | Produtos, cupons, frete, pedidos, checkout, estoque, contas de clientes e webhooks |
| `payments/providers.ts` | Adaptadores de pagamento por provedor (checkout hospedado, webhook, validação de credenciais) |
| `payments/registry.ts` | Catálogo de provedores com logos, situação de instalação e campos de credencial |
| `render.ts` | Renderização HTML segura das seções, tema, vitrine/loja, checkout, conta do cliente e páginas de pedido |
| `agent.ts` | Chamada ao provedor de IA, validação da resposta, orçamento de contexto e registro de uso |
| `analytics.ts` | Registro de visualização e consultas agregadas; visão geral e vendas |
| `admin.ts` | Rotas `/api/admin/*` protegidas por sessão + CSRF, incluindo loja, pagamentos, pedidos, clientes e administradores |
| `pages.ts` | HTML do assistente `/setup`, login e casca do painel (textos em pt-BR) |
| `setup.ts` (Node) | Assistente local em `localhost:4321` — **não** é importado pelo Worker |
| `public/assets/admin.js`, `admin.css`, `providers/*.svg` | Interface do backoffice e logos dos provedores |
| `scripts/bootstrap.mjs` (raiz, Node) | Baixa `redoma/` e `deps/` sob demanda no `preinstall`; não faz parte do Worker |
| `scripts/payments.mjs`, `payment-providers.json` | Lista e baixa adaptadores de pagamento sob demanda; catálogo versionado de provedores |

Regras do Redoma respeitadas: o app só acessa o mundo externo por `deps` (`server`, `databases`, `http`, `secrets`, `cron`, `files`); `redoma/` e `deps/` são baixados do repositório oficial, ficam fora do Git e nunca são editados manualmente.

## 5. Fluxos principais

### 5.1 Visitante abre um site

```mermaid
sequenceDiagram
    participant V as Visitante
    participant W as Worker site-factory
    participant D as SQLite (Durable Object)
    V->>W: GET /s/consultoria-x (ou /)
    W->>D: SELECT site publicado (slug ou principal)
    D-->>W: site + conteúdo JSON + tema
    W->>W: Renderiza HTML com escape
    W->>D: INSERT view (dia, país, dispositivo, página)
    W-->>V: HTML do site
```

Se o slug não existe ou é rascunho: 404 amigável. Se não há site principal publicado, `/` mostra a página institucional do Factory com link para `/admin`.

### 5.2 Administrador entra e gerencia

```mermaid
sequenceDiagram
    participant B as Navegador
    participant W as Worker
    participant D as SQLite
    B->>W: POST /api/auth/login (e-mail, senha)
    W->>D: admin por e-mail + tentativas
    W->>W: PBKDF2 + comparação em tempo constante
    W->>D: INSERT sessão (hash do token)
    W-->>B: Set-Cookie sf_session (HttpOnly, Secure, SameSite=Lax)
    B->>W: GET /api/admin/sites (cookie + X-Factory-CSRF)
    W->>D: valida sessão e consulta
    W-->>B: JSON para o painel
```

Toda rota administrativa valida sessão; mutações exigem o cabeçalho `X-Factory-CSRF: 1` e conferem `Origin` quando presente.

### 5.3 Agente construtor gera o site

```mermaid
sequenceDiagram
    participant B as Backoffice
    participant W as Worker
    participant D as SQLite
    participant P as Provedor de IA
    B->>W: POST /api/admin/sites/:id/generate
    W->>D: configurações (modelo, prompt, orçamento, chave criptografada)
    W->>W: Monta prompt + briefing cortado pela janela de contexto
    W->>P: POST {base}/chat/completions (Bearer chave)
    P-->>W: JSON { sections: [...] } + usage
    W->>W: Extrai JSON, valida e normaliza seções
    alt Resposta válida
        W->>D: UPDATE site (conteúdo, briefing) + INSERT agent_usage
        W-->>B: Site atualizado
    else Falha
        W->>D: INSERT agent_usage (erro)
        W-->>B: Erro em português + orientação
    end
```

### 5.4 Configuração e publicação

```mermaid
sequenceDiagram
    participant U as Você
    participant S as Assistente local (localhost:4321)
    participant CF as API Cloudflare
    participant GH as GitHub Actions
    participant W as Worker publicado
    U->>S: Abre o navegador e preenche as telas
    S->>CF: Valida token, descobre Account ID, subdomínio e zona
    S->>GH: npm run deploy com token/account em ambiente
    GH->>W: Publica o Worker com testes
    S->>CF: Configura segredos do Worker (chave mestra, token de setup)
    S->>W: POST /api/setup com X-Setup-Token (cria admin / Google)
    S-->>U: Abre https://<endereço>/admin
```

Detalhes de cada tela em [Produto e experiência](03-produto-e-experiencia.md) e operação em [Implantação e operação](04-implantacao-e-operacao.md).

## 6. Modelo de dados

Banco único `factory` (Durable Object), criado automaticamente. Diagrama: [modelo de dados](../diagrams/data-model.svg).

| Tabela | Campos principais | Observações |
|---|---|---|
| `admins` | `id`, `email` único, `name`, `role`, `pass_hash`, `pass_salt`, `google_sub` único, timestamps | `pass_hash`/`pass_salt` nulos para admin só-Google |
| `sessions` | `token_hash` PK, `admin_id`, `expires_at`, `created_at` | Guarda só o hash SHA-256 do token do cookie |
| `login_attempts` | `key` (e-mail normalizado) PK, `failures`, `first_at`, `locked_until` | Bloqueio temporário após 8 falhas |
| `settings` | `key` PK, `value`, `updated_at` | Configurações; segredos ficam cifrados (`*_enc`) |
| `oauth_states` | `state_hash` PK, `expires_at`, `created_at` | Proteção do fluxo Google (10 min) |
| `sites` | `id`, `slug` único, `name`, `template`, `status`, `is_primary`, `theme`, `content`, `briefing`, `store_enabled`, `store_mode`, `customer_mode`, timestamps | `content` e `theme` em JSON validado; modos de venda e cliente são livres por site |
| `views` | `id`, `site_id`, `path`, `day`, `country`, `device`, `referrer`, `created_at` | Analytics sem cookies; índices por `(site_id, day)` e `day` |
| `agent_usage` | `id`, `site_id`, `provider`, `model`, tokens, `ok`, `error`, `created_at` | Consumo e diagnóstico do agente |
| `site_payments` | `site_id` PK, `provider`, `enabled`, `mode`, `credentials_enc` (por ambiente `sandbox`/`production`), `settings_json`, `updated_at` | Provedor, ambiente e credenciais cifradas por site |
| `products`, `coupons`, `shipping_options` | `id`, `site_id`, nome/código, preço/valor, estoque/limites, ativo, timestamps | Catálogo, descontos e frete por site |
| `orders`, `order_items` | `id`, `site_id`, `customer_id`, token público, cliente, totais, status, provedor, pagamento externo, itens | Pedidos com preços recalculados no servidor e snapshot dos itens |
| `customers`, `customer_sessions` | `id`, `site_id`, e-mail único por site, dados, hash de senha; sessão com hash do token | Contas de cliente isoladas por site, conforme o modo escolhido |
| `payment_events` | `id`, `provider`, `event_id`, `order_id`, status, payload, `received_at` | Idempotência (`UNIQUE(provider, event_id)`) e auditoria de webhooks |
| `provider_downloads` | `provider` PK, `installed`, `version`, `installed_at` | Registro local dos adaptadores de pagamento instalados |

Migrações são uma lista de SQL executada uma vez, em ordem; para evoluir o schema, acrescenta-se uma nova migração ao final (nunca editar as anteriores).

## 7. Roteamento e isolamento multi-site

- `/` → site principal publicado, se existir; senão, página institucional do Factory.
- `/s/:slug` → site publicado com aquele slug; `/s/:slug/checkout`, `/s/:slug/pedido/:token` e APIs públicas da loja.
- `/api/payments/webhook/:provider/:siteId` → webhook público de pagamento, validado pelo adaptador.
- `/admin`, `/setup`, `/admin/login` → backoffice e configuração inicial.
- `/api/*` → APIs públicas de setup/login e APIs administrativas.
- `/auth/google/*` → fluxo OAuth.
- `/assets/*` → CSS/JS estáticos e logos dos provedores; `robots.txt` bloqueia áreas privadas.

Isolamento no MVP é lógico: mesmo Worker e mesmo banco, registros separados por `site_id`/`slug`. Não há acesso de um site ao painel nem mistura de conteúdo; cada site é renderizado apenas com o próprio JSON. Isolamento físico por site/cliente (outro Worker/conta) fica para o futuro; o projeto já oferece um Worker separado de sandbox/homologação (`npm run deploy:sandbox`) para testes sem afetar produção, com banco e secrets próprios (ver [Implantação e operação](04-implantacao-e-operacao.md)).

## 8. Restrições da Cloudflare e decisões de projeto

| Limite (plano gratuito) | Decisão |
|---|---|
| 10 ms de CPU por requisição | Operações simples; HTML gerado no Worker; PBKDF2 com 60 mil iterações apenas no login; agente espera rede (não consome CPU) |
| 100 mil requisições/dia | Suficiente para começar; analytics registra 1 linha por visita de página HTML |
| 5 GB de banco por Durable Object | Limpeza por cron de sessões expiradas, tentativas antigas, estados OAuth e visualizações com mais de 365 dias |
| 50 chamadas HTTP por requisição | O agente usa 1 chamada por geração; OAuth usa 2 |
| Cron com 10 ms de CPU | Rotina diária às 03:00 UTC, somente `DELETE`s simples |
| R2 não incluído por padrão | MVP sem uploads: imagens por URL; `files`/R2 só quando houver necessidade |
| Sem WebSocket/streaming no MVP | Respostas JSON normais; geração do site é uma chamada única |

## 9. Segurança em uma página

- Senhas: PBKDF2-HMAC-SHA256, sal aleatório de 16 bytes, 60.000 iterações, saída de 32 bytes.
- Sessões: token aleatório de 32 bytes; banco guarda apenas SHA-256; cookie `HttpOnly; SameSite=Lax; Path=/` e `Secure` em HTTPS; validade de 7 dias.
- CSRF: cabeçalho obrigatório em mutações administrativas + verificação de `Origin`.
- XSS: todo texto do site é escapado; URLs só `http(s)`, `mailto`, `tel` ou âncoras; cores só hexadecimal.
- Segredos no banco: AES-GCM 256 bits com chave derivada de `FACTORY_MASTER_KEY` (Worker secret); nunca retornam ao navegador.
- IA: chave nunca vai para o frontend nem para logs; erros do provedor são traduzidos sem expor credenciais.
- Pagamentos: credenciais de provedor cifradas por site; webhooks verificam assinatura/token e são idempotentes; nenhum dado de cartão passa pelo Factory; preços, estoque, cupom e frete são recalculados no servidor.
- Clientes: senhas com PBKDF2-SHA256 e sal; sessão isolada por site com `Path=/s/<slug>`; dados pessoais mínimos (LGPD).
- Setup: bloqueado após existir um administrador; pode exigir token único `FACTORY_SETUP_TOKEN` durante a configuração.

## 10. Fases de entrega

| Fase | Conteúdo | Situação |
|---|---|---|
| 0 | Documentação, conceito, diagramas, pagamentos/loja e repositório privado | **Concluída** |
| 1 | Banco/migrações, autenticação própria (senha e Google), `/setup`, login, shell do `/admin`, administradores adicionais, testes | **Concluída** |
| 2 | CRUD de sites, modelos, renderizador, prévia, publicação `/s/<slug>` e site principal | **Concluída** |
| 3 | Configurações, chave de IA criptografada, agente construtor, contexto e analytics | Em andamento |
| 4 | Loja completa e checkout simples, produtos/cupons/frete, clientes, pedidos, adaptadores de pagamento sob demanda, webhooks | Planejada |
| 5 | Assistente local `localhost:4321` com telas 1–4, validação Cloudflare e deploy | Planejada |
| 6 | Domínios, GitHub Actions, endurecimento e polimento | Planejada |

O roteiro de implantação detalhado está em [Implantação e operação](04-implantacao-e-operacao.md); a referência de rotas e dados em [Referência técnica](05-referencia-tecnica.md).
