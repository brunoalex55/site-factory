# 05 — Referência técnica

[Índice](../../README.md) · [English](../en/05-technical-reference.md) · Anterior: [Implantação e operação](04-implantacao-e-operacao.md) · Próximo: [Repositórios e atualizações](06-repositorios-e-atualizacoes.md)

> Esta é a referência do contrato do MVP. Onde a implementação ainda não existe, o documento serve de especificação para as fases seguintes. Loja, pagamentos e clientes têm especificação própria em [Loja, pagamentos e clientes](07-loja-e-pagamentos.md).
>
> **Escopo:** tudo descrito aqui (pagamentos, métodos, adaptadores, loja, clientes e administração) é código da aplicação em `sandbox/` e pertence a este projeto. O Redoma (`redoma/` e `deps/`) é apenas o motor genérico — não contém regras de pagamento, loja nem negócio do Factory.

**Estrutura do repositório:** `sandbox/` (app, incluindo `deploy-sandbox.ts`/`deploy-target.ts` do destino de deploy sandbox), `docs/` (esta documentação), `scripts/bootstrap.mjs` (baixa `redoma/` e `deps/` no `preinstall`), `scripts/payments.mjs` e `payment-providers.json` (catálogo e instalador de adaptadores de pagamento), `package.json`, `package-lock.json`, `tsconfig.json`, `wrangler.jsonc`. As pastas `redoma/` e `deps/` são baixadas do repositório oficial do Redoma e ficam no `.gitignore`. Detalhes em [Repositórios e atualizações](06-repositorios-e-atualizacoes.md).

## 1. Segredos e variáveis

| Nome | Tipo | Onde | Usado por |
|---|---|---|---|
| `FACTORY_MASTER_KEY` | Secret do Worker | Cloudflare (Worker) / `.dev.vars` local | `crypto.ts` via `deps.secrets.get` — cifra IA, Google e credenciais de pagamento por site |
| `FACTORY_SETUP_TOKEN` | Secret do Worker (opcional) | Cloudflare (Worker) / `.dev.vars` local | Rota `POST /api/setup` |
| `CLOUDFLARE_API_TOKEN` | Ambiente (deploy) | GitHub Secrets ou ambiente do assistente | Redoma `npm run deploy` |
| `CLOUDFLARE_ACCOUNT_ID` | Ambiente (deploy) | GitHub Secrets ou ambiente do assistente | Redoma `npm run deploy` |
| `REDOMA_NAME` | Var gerada | `wrangler.jsonc` | Redoma |

Nenhum segredo de aplicação usa variável comum (`vars`); todos passam por `deps.secrets` ou ficam cifrados no banco. Credenciais de provedor de pagamento **não** são secrets do Worker: ficam em `site_payments`, cifradas por site.

## 2. Banco de dados (SQLite do Durable Object)

Banco lógico: `factory` (`databases.open("factory", MIGRATIONS)`). Migrações são uma lista; novas migrações só podem ser **acrescentadas** ao final.

```sql
CREATE TABLE admins (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL DEFAULT 'admin',
  pass_hash TEXT,
  pass_salt TEXT,
  pass_iterations INTEGER NOT NULL DEFAULT 60000,
  google_sub TEXT UNIQUE,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  admin_id TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE login_attempts (
  key TEXT PRIMARY KEY,
  failures INTEGER NOT NULL,
  first_at INTEGER NOT NULL,
  locked_until INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE oauth_states (
  state_hash TEXT PRIMARY KEY,
  purpose TEXT NOT NULL DEFAULT 'admin',
  site_id TEXT NOT NULL DEFAULT '',
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE sites (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  template TEXT NOT NULL DEFAULT 'consultoria',
  status TEXT NOT NULL DEFAULT 'draft',
  is_primary INTEGER NOT NULL DEFAULT 0,
  theme TEXT NOT NULL,
  content TEXT NOT NULL,
  briefing TEXT NOT NULL DEFAULT '',
  store_enabled INTEGER NOT NULL DEFAULT 0,
  store_mode TEXT NOT NULL DEFAULT 'simple',
  customer_mode TEXT NOT NULL DEFAULT 'guest',
  customer_google_enabled INTEGER NOT NULL DEFAULT 1,
  store_currency TEXT NOT NULL DEFAULT 'BRL',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  published_at INTEGER
);

CREATE TABLE views (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  site_id TEXT NOT NULL,
  path TEXT NOT NULL,
  day TEXT NOT NULL,
  country TEXT NOT NULL DEFAULT '',
  device TEXT NOT NULL DEFAULT '',
  referrer TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_views_site_day ON views (site_id, day);
CREATE INDEX idx_views_day ON views (day);

CREATE TABLE agent_usage (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  site_id TEXT,
  provider TEXT NOT NULL DEFAULT '',
  model TEXT NOT NULL DEFAULT '',
  prompt_tokens INTEGER NOT NULL DEFAULT 0,
  completion_tokens INTEGER NOT NULL DEFAULT 0,
  total_tokens INTEGER NOT NULL DEFAULT 0,
  ok INTEGER NOT NULL DEFAULT 1,
  error TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);

CREATE TABLE site_payments (
  site_id TEXT PRIMARY KEY,
  provider TEXT NOT NULL DEFAULT '',
  enabled INTEGER NOT NULL DEFAULT 0,
  mode TEXT NOT NULL DEFAULT 'sandbox',
  credentials_enc TEXT NOT NULL DEFAULT '',
  settings_json TEXT NOT NULL DEFAULT '{}',
  updated_at INTEGER NOT NULL
);

CREATE TABLE products (
  id TEXT PRIMARY KEY,
  site_id TEXT NOT NULL,
  name TEXT NOT NULL,
  slug TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  price_cents INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'BRL',
  stock INTEGER,
  active INTEGER NOT NULL DEFAULT 1,
  image_url TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE (site_id, slug)
);
CREATE INDEX idx_products_site ON products (site_id, active);

CREATE TABLE coupons (
  id TEXT PRIMARY KEY,
  site_id TEXT NOT NULL,
  code TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'percent',
  value INTEGER NOT NULL,
  min_subtotal_cents INTEGER NOT NULL DEFAULT 0,
  max_uses INTEGER,
  used_count INTEGER NOT NULL DEFAULT 0,
  expires_at INTEGER,
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE (site_id, code)
);

CREATE TABLE shipping_options (
  id TEXT PRIMARY KEY,
  site_id TEXT NOT NULL,
  name TEXT NOT NULL,
  price_cents INTEGER NOT NULL DEFAULT 0,
  notes TEXT NOT NULL DEFAULT '',
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE customers (
  id TEXT PRIMARY KEY,
  site_id TEXT NOT NULL,
  email TEXT NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  pass_hash TEXT,
  pass_salt TEXT,
  pass_iterations INTEGER NOT NULL DEFAULT 60000,
  google_sub TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE (site_id, email),
  UNIQUE (site_id, google_sub)
);

CREATE TABLE customer_sessions (
  token_hash TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL,
  site_id TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_customer_sessions_expires ON customer_sessions (expires_at);

CREATE TABLE orders (
  id TEXT PRIMARY KEY,
  site_id TEXT NOT NULL,
  customer_id TEXT NOT NULL DEFAULT '',
  public_token TEXT NOT NULL UNIQUE,
  customer_name TEXT NOT NULL,
  customer_email TEXT NOT NULL,
  customer_phone TEXT NOT NULL DEFAULT '',
  customer_document TEXT NOT NULL DEFAULT '',
  shipping_address_json TEXT NOT NULL DEFAULT '{}',
  subtotal_cents INTEGER NOT NULL,
  discount_cents INTEGER NOT NULL DEFAULT 0,
  shipping_cents INTEGER NOT NULL DEFAULT 0,
  total_cents INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'BRL',
  coupon_code TEXT NOT NULL DEFAULT '',
  shipping_option_id TEXT NOT NULL DEFAULT '',
  shipping_name TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending',
  payment_provider TEXT NOT NULL DEFAULT '',
  payment_method TEXT NOT NULL DEFAULT '',
  payment_external_id TEXT NOT NULL DEFAULT '',
  payment_data_json TEXT NOT NULL DEFAULT '{}',
  stock_released INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  paid_at INTEGER
);
CREATE INDEX idx_orders_site_created ON orders (site_id, created_at);
CREATE INDEX idx_orders_provider_external ON orders (payment_provider, payment_external_id);

CREATE TABLE order_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id TEXT NOT NULL,
  product_id TEXT NOT NULL,
  name TEXT NOT NULL,
  unit_price_cents INTEGER NOT NULL,
  quantity INTEGER NOT NULL,
  total_cents INTEGER NOT NULL
);
CREATE INDEX idx_order_items_order ON order_items (order_id);

CREATE TABLE payment_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  provider TEXT NOT NULL,
  event_id TEXT NOT NULL,
  order_id TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT '',
  payload_json TEXT NOT NULL DEFAULT '{}',
  received_at INTEGER NOT NULL,
  UNIQUE (provider, event_id)
);

CREATE TABLE provider_downloads (
  provider TEXT PRIMARY KEY,
  installed INTEGER NOT NULL DEFAULT 0,
  version TEXT NOT NULL DEFAULT '',
  installed_at INTEGER NOT NULL DEFAULT 0
);
```

Datas são milissegundos desde a época (`INTEGER`). `day` em `views` é `YYYY-MM-DD` em UTC. Booleanos são 0/1. `orders.status` é `pending`, `paid`, `failed`, `canceled` ou `refunded`. `stock` nulo em `products` significa estoque ilimitado.

## 3. Rotas HTTP

Formato de erro das APIs: `{ "error": "mensagem em português" }` com status adequado (400 validação, 401 sem sessão, 403 CSRF/origem/assinatura, 404 não encontrado, 409 conflito/bloqueado, 429 limite, 502 falha do provedor externo).

### Públicas do Factory

| Método | Rota | Descrição |
|---|---|---|
| GET | `/` | Site principal publicado ou página institucional do Factory |
| GET | `/s/:slug` | Site publicado (404 amigável se não publicado/inexistente); registra visualização |
| GET | `/healthz` | `{ "ok": true, "name": "site-factory" }` |
| GET | `/setup` | Página de configuração inicial (redireciona se já houver admin) |
| GET | `/api/setup/status` | `{ "needsSetup": boolean, "setupTokenRequired": boolean }` |
| POST | `/api/setup` | Cria o primeiro administrador; corpo `{ mode: "password" \| "google" \| "both", email, name?, password?, google?: { clientId, clientSecret } }`; exige `X-Setup-Token` se `FACTORY_SETUP_TOKEN` existir |
| GET | `/admin/login` | Página de login (senha sempre; botão Google quando configurado) |
| POST | `/api/auth/login` | `{ email, password }` → cria sessão e define cookie |
| POST | `/api/auth/logout` | Revoga sessão e limpa cookie |
| GET | `/api/auth/me` | Administrador da sessão atual ou 401 |
| GET | `/auth/google/start?purpose=admin\|customer&site=<slug>` | Inicia OAuth Google (se configurado e permitido no site para cliente) |
| GET | `/auth/google/callback` | Troca código, valida e-mail/`sub`, identifica finalidade/site pelo `state` e cria a sessão correspondente |

### Autenticação e conta do cliente (públicas, por site)

| Método | Rota | Descrição |
|---|---|---|
| GET | `/s/:slug/conta` | Página de login/cadastro/Meus pedidos (conforme `customer_mode`) |
| POST | `/api/store/customer/register` | `{ site, name, email, phone?, password }` → cria conta e sessão do cliente |
| POST | `/api/store/customer/login` | `{ site, email, password }` → sessão do cliente |
| POST | `/api/store/customer/logout` | `{ site }` → revoga sessão do cliente |
| GET | `/api/store/customer/me?site=<slug>` | Dados do cliente logado e seus pedidos, ou `{ customer: null }` |
| GET | `/api/store/customer/orders?site=<slug>` | Pedidos do cliente logado (401/403 sem sessão) |

Cookie de cliente: `factory_customer_<slug>`, `HttpOnly; SameSite=Lax; Secure` em HTTPS, `Path=/s/<slug>`, 7 dias. Sessão de admin usa `factory_session` com `Path=/`.

### Loja e checkout (públicas, por site)

| Método | Rota | Descrição |
|---|---|---|
| GET | `/s/:slug/checkout` | Página de checkout (checkout simples: `?product=<id>`; loja completa: `?items=<id:qtd,...>` ou carrinho no navegador); exige login se `customer_mode = required` |
| POST | `/api/store/checkout` | Cria pedido `pending`, calcula preços/estoque/cupom/frete no servidor, chama o adaptador e devolve `{ order, payment }` |
| GET | `/s/:slug/pedido/:token` | Página de acompanhamento do pedido pelo token público |
| GET | `/api/store/order/:token?site=<slug>` | Estado público do pedido (sem dados internos de credencial) |
| POST | `/api/payments/webhook/:provider/:siteId` | Webhook público do provedor; o adaptador valida assinatura/token, o evento é idempotente por `(provider, event_id)` e atualiza o pedido |

Estados do pedido: `pending` → `paid`, `failed`, `canceled` ou `refunded`; estados finais não voltam a `pending` por evento repetido. Ao cancelar/falhar, o estoque é devolvido uma única vez (`stock_released`). Cupom só tem `used_count` incrementado quando o pedido é pago.

### Administrativas (sessão obrigatória; mutações exigem `X-Factory-CSRF: 1`)

| Método | Rota | Descrição |
|---|---|---|
| GET | `/admin` | Casca do backoffice (redireciona para `/admin/login` sem sessão) |
| GET | `/api/admin/overview` | Contadores (sites, pedidos, vendas pagas), checklist e estado do agente |
| GET | `/api/admin/meta` | Modelos, esquema das seções, modos de loja/cliente, provedores e presets |
| GET | `/api/admin/sites` | Lista de sites com contagem de visualizações e loja |
| POST | `/api/admin/sites` | Cria site `{ name, slug?, template?, briefing? }` |
| GET | `/api/admin/sites/:id` | Site completo |
| PUT | `/api/admin/sites/:id` | Atualiza `name`, `slug`, `theme`, `content`, `briefing`, `storeEnabled`, `storeMode`, `customerMode`, `customerGoogleEnabled`, `storeCurrency` |
| DELETE | `/api/admin/sites/:id` | Exclui site e seus dados (views, loja, pedidos, clientes) |
| POST | `/api/admin/sites/:id/publish` | Valida e publica (`status = published`) |
| POST | `/api/admin/sites/:id/unpublish` | Volta a rascunho e remove `is_primary` |
| POST | `/api/admin/sites/:id/primary` | Torna este o site principal (precisa estar publicado) |
| POST | `/api/admin/sites/:id/generate` | Gera conteúdo com IA (briefing do site ou `{ briefing }` no corpo) |
| GET | `/api/admin/sites/:id/preview` | HTML renderizado do site salvo (mesma sessão) |
| GET/POST | `/api/admin/sites/:id/products` | Lista/cria produtos e serviços do site |
| PUT/DELETE | `/api/admin/products/:id` | Atualiza/exclui produto (bloqueia exclusão se houver pedido pago itemizado; desativação é recomendada) |
| GET/POST | `/api/admin/sites/:id/coupons` | Lista/cria cupons |
| PUT/DELETE | `/api/admin/coupons/:id` | Atualiza/exclui cupom |
| GET/POST | `/api/admin/sites/:id/shipping` | Lista/cria opções de frete/entrega |
| PUT/DELETE | `/api/admin/shipping/:id` | Atualiza/exclui opção de frete |
| GET | `/api/admin/payments/catalog` | Catálogo de provedores com logo, situação de instalação, métodos e campos de credencial |
| GET | `/api/admin/sites/:id/payment` | Configuração do site sem credenciais (`provider`, `enabled`, `mode`, `settings`, `credentialsSet`, campos salvos) |
| PUT | `/api/admin/sites/:id/payment` | Escolhe/altera provedor instalado, ambiente, `enabled`, `settings` e credenciais (cifradas por site; nunca devolvidas) |
| DELETE | `/api/admin/sites/:id/payment/credentials` | Remove as credenciais do provedor do site |
| GET | `/api/admin/sites/:id/orders` | Pedidos do site (filtro `?status=`) com itens e eventos |
| GET | `/api/admin/orders/:id` | Detalhe do pedido, endereço, pagamento e histórico de webhooks |
| PATCH | `/api/admin/orders/:id/status` | Ajuste administrativo de status `{ status }` (com devolução de estoque ao cancelar) |
| GET | `/api/admin/sites/:id/customers` | Clientes do site com pedidos pagos e total gasto |
| GET | `/api/admin/orders?siteId=&status=` | Todos os pedidos (filtros opcionais) |
| GET | `/api/admin/customers?siteId=` | Todos os clientes (filtro opcional) |
| GET | `/api/admin/settings` | Configurações sem segredos + `aiKeySet`, `googleSecretSet`, orçamento de entrada |
| PUT | `/api/admin/settings` | Atualiza configurações; aceita `aiApiKey`, `googleClientSecret`, `googleEnabled`; `clearAiKey`/`clearGoogleSecret` removem |
| POST | `/api/admin/settings/test-ai` | Testa credencial/URL do provedor (consulta `/models`) |
| GET/POST | `/api/admin/admins` | Lista/cria administradores (senha inicial opcional; só Google é permitido) |
| PUT | `/api/admin/admins/:id` | Atualiza nome, papel e/ou redefine senha (`password`) |
| DELETE | `/api/admin/admins/:id` | Remove administrador; nunca a si mesmo nem o último administrador |
| POST | `/api/auth/change-password` | `{ currentPassword?, newPassword }`; exige sessão e CSRF |
| GET | `/api/admin/analytics?days=30&siteId=` | Séries e totais de visualizações e vendas pagas para o painel |

## 4. Formato do site (JSON)

O conteúdo é sempre validado e normalizado no servidor; tipos desconhecidos ou campos inválidos são rejeitados com mensagem clara.

### Tema

```json
{
  "primary": "#2563eb",
  "surface": "#f8fafc",
  "background": "#ffffff",
  "text": "#0f172a",
  "accent": "#f59e0b"
}
```

Cores obrigatoriamente no formato `#rrggbb` (hexadecimal de 6 dígitos). O texto sobre a cor primária é escolhido automaticamente por contraste no renderizador.

### Conteúdo

```json
{
  "sections": [
    {
      "type": "hero",
      "eyebrow": "Consultoria financeira",
      "title": "Clareza para o financeiro da sua empresa",
      "subtitle": "Planejamento, precificação e fluxo de caixa para pequenas empresas de tecnologia.",
      "primaryCta": { "label": "Fale conosco", "href": "#contato" },
      "secondaryCta": { "label": "Ver serviços", "href": "#servicos" }
    },
    {
      "type": "services",
      "title": "Como podemos ajudar",
      "subtitle": "Serviços sob medida para o seu momento.",
      "items": [
        { "title": "Planejamento financeiro", "description": "Orçamento anual e metas realistas." }
      ]
    },
    {
      "type": "store",
      "title": "Nossos produtos e serviços",
      "subtitle": "Escolha os itens e finalize o pagamento com segurança.",
      "note": "Entrega para todo o Brasil."
    },
    {
      "type": "faq",
      "title": "Perguntas frequentes",
      "items": [
        { "question": "Atendem remotamente?", "answer": "Sim, em todo o Brasil." }
      ]
    },
    {
      "type": "contact",
      "title": "Vamos conversar",
      "text": "Respondemos em até um dia útil.",
      "email": "contato@exemplo.com",
      "phone": "+55 11 99999-0000",
      "address": "São Paulo, SP"
    }
  ]
}
```

### Seções suportadas

Cada tipo pode aparecer no máximo uma vez; máximo de 12 seções por site. Limites de tamanho por campo são aplicados no servidor (textos curtos ~160 caracteres, títulos ~200, descrições/parágrafos ~4.000; listas até 20 itens).

| Tipo | Campos |
|---|---|
| `hero` | `eyebrow` (opcional), `title` (obrigatório), `subtitle` (opcional), `primaryCta` `{label, href}`, `secondaryCta` `{label, href}`, `image` (URL opcional) |
| `services` | `title`, `subtitle` (opcional), `items` `[{title, description}]` |
| `features` | `title`, `subtitle` (opcional), `items` `[{title, description}]` |
| `about` | `title`, `body` (obrigatório; parágrafos por linha em branco), `image` (URL opcional) |
| `testimonials` | `title`, `items` `[{quote, author, role}]` |
| `faq` | `title`, `items` `[{question, answer}]` |
| `cta` | `title`, `text`, `button` `{label, href}` |
| `contact` | `title`, `text` (opcional), `email`, `phone`, `address`, `hours` (opcional) |
| `store` | `title` (obrigatório), `subtitle` (opcional), `note` (opcional) — exibe os produtos ativos do site |

URLs permitidas em `href`: começam com `#`, `/`, `http://`, `https://`, `mailto:` ou `tel:`; qualquer outra (ex.: `javascript:`) é rejeitada. Imagens: apenas `http(s)`.

### Slugs e modelos

- Slug: `^[a-z0-9][a-z0-9-]{0,58}[a-z0-9]$` (2 a 60 caracteres), sem palavras reservadas (`admin`, `api`, `setup`, `assets`, `auth`, `s`, `preview`, `healthz`, `favicon.ico`, `robots.txt`, `checkout`, `pedido`).
- Modelos iniciais (nome/template): `consultoria` (Consultoria), `landing` (Landing page), `portfolio` (Portfólio), `catalogo` (Catálogo de serviços), `loja` (Loja virtual — inclui seção `store`). Cada modelo define seções iniciais de exemplo e paleta padrão; o admin pode adicionar, remover e reordenar seções.

## 5. Configurações (`settings`)

| Chave | Padrão | Descrição |
|---|---|---|
| `site_name` | `Site Factory` | Nome exibido em telas administrativas |
| `ai_base_url` | `https://api.openai.com/v1` | URL base compatível com OpenAI (sem `/chat/completions`) |
| `ai_model` | `gpt-4o-mini` | Nome do modelo no provedor |
| `ai_api_key_enc` | (vazio) | Chave do provedor cifrada (AES-GCM) |
| `agent_system_prompt` | prompt padrão em pt-BR | Persona/regras do agente; a saída JSON é sempre exigida pelo servidor |
| `agent_temperature` | `0.7` | 0 a 1 (ou 0 a 2 conforme provedor; UI valida 0–1) |
| `agent_max_output_tokens` | `1800` | Máximo de tokens na resposta |
| `agent_context_window` | `8192` | Tamanho da janela do modelo em tokens |
| `google_client_id` | (vazio) | Client ID OAuth |
| `google_client_secret_enc` | (vazio) | Client Secret cifrado |
| `google_enabled` | `0` | `1` quando Google configurado e habilitado |

Chaves de criptografia nunca são expostas em `GET /api/admin/settings`. A API devolve `aiKeySet`, `googleSecretSet`, `googleEnabled` e o orçamento de entrada calculado.

### Configuração de pagamento por site (`site_payments`)

- `provider`: id do provedor escolhido (`test`, `mercadopago`, `stripe`, `pagseguro`, `asaas`, `pagarme`, `infinitepay` ou futuro) — precisa estar instalado no build.
- `enabled`: 0/1; liga o checkout daquele site.
- `mode`: `sandbox` ou `production`.
- `settings_json`: campos públicos não secretos (título no checkout, instruções, URL de retorno).
- `credentials_enc`: JSON cifrado com AES-GCM no formato `{ "sandbox": { ... }, "production": { ... } }`; cada ambiente guarda os campos definidos pelo adaptador (`accessToken`, `secretKey`, `webhookSecret`, `publicKey`, `handle` etc.) separadamente, então trocar de ambiente não mistura chaves de teste com chaves de produção.

A API de pagamento nunca devolve `credentials_enc`; informa `credentialsSet` e quais campos estão preenchidos. Campos de credencial são renderizados como campos de senha no painel.

## 6. Janela de contexto do agente

```
tokens_entrada = max(256, agent_context_window - agent_max_output_tokens - 512)
caracteres_entrada = tokens_entrada * 4
briefing_max = max(200, caracteres_entrada - tamanho(prompt_sistema) - tamanho(guia_do_esquema) - 400)
```

- O briefing é cortado (preferencialmente em limite de palavra) em `briefing_max` antes de montar a mensagem do usuário.
- O guia do esquema lista as seções permitidas e o formato `{ "sections": [...] }`; é sempre anexado, mesmo com prompt personalizado.
- Requisição ao provedor: `POST {ai_base_url}/chat/completions` com `{ model, messages: [system, user], temperature, max_tokens: agent_max_output_tokens, response_format: { type: "json_object" } }`.
- Resposta esperada: `choices[0].message.content` contendo JSON; o servidor remove cercas de código, extrai do primeiro `{` ao último `}`, valida e normaliza.
- `usage` do provedor é gravado em `agent_usage`; em erro, grava `ok = 0` e mensagem sem segredo.
- Presets de UI: Equilibrado (0,7 / 8192 / 1800), Respostas curtas e baratas (0,5 / 4096 / 900), Respostas longas e detalhadas (0,8 / 16384 / 3500).

## 7. Criptografia e autenticação

| Item | Especificação |
|---|---|
| Hash de senha (admin e cliente) | PBKDF2-HMAC-SHA256, sal aleatório de 16 bytes, 60.000 iterações, 32 bytes de saída, comparação em tempo constante |
| Token de sessão | 32 bytes aleatórios em base64url; cookie `factory_session` (admin) ou `factory_customer_<slug>` (cliente); banco guarda SHA-256 hexadecimal |
| Cookie de admin | `HttpOnly; SameSite=Lax; Path=/; Max-Age=604800`; `Secure` quando a URL é HTTPS |
| Cookie de cliente | Mesmos atributos, com `Path=/s/<slug>` e validade de 7 dias |
| Sessão | 7 dias; `DELETE` no logout; sessões expiradas removidas no login e no cron |
| Bloqueio de login | 8 falhas na mesma conta em 15 minutos → bloqueio de 15 minutos (`429`), para admins e clientes |
| Token OAuth (state) | 32 bytes aleatórios; hash em `oauth_states` com `purpose` (`admin`/`customer`) e `site_id`; validade 10 minutos |
| Cifragem de segredo | AES-GCM 256 bits; chave = SHA-256(`FACTORY_MASTER_KEY`); IV aleatório de 12 bytes; formato `v1.<iv_b64>.<ciphertext_b64>` |
| Cabeçalho CSRF | `X-Factory-CSRF: 1` em toda mutação autenticada de admin |
| Origem | Se `Origin` existir e for diferente da origem da requisição → `403` |
| Google de admin | Só entra se o e-mail verificado já existir em `admins`; vincula `google_sub` no primeiro acesso |
| Google de cliente | Só habilitado quando `sites.customer_google_enabled = 1` e Google configurado; cria/vincula conta de cliente **daquele site**; nunca abre sessão de admin |

## 8. Analytics

- Registro: ao servir `GET /s/:slug` ou `GET /` (quando é site principal). Ignora user-agents de robôs comuns. Campos: `site_id`, `path` (caminho sem query), `day` (UTC `YYYY-MM-DD`), `country` (`request.cf.country` quando disponível), `device` (`mobile`, `tablet`, `desktop` ou `unknown`), `referrer` (hostname externo, no máximo 120 caracteres) e `created_at`.
- Sem IP, sem cookie, sem identificador de visitante. Não há contagem de visitantes únicos; o painel informa “visualizações”.
- Consultas do painel: totais do período e de hoje, série diária preenchida com zeros, por site, top páginas, países e dispositivos; vendas pagas por período e site (total em centavos e quantidade).
- Retenção: 365 dias; cron diário remove o que for mais antigo.

## 9. Assistente local (Fase 4) — contrato

Programa Node independente do Worker, executado com `node sandbox/setup.ts` (ou atalho `.cmd`), escutando apenas `127.0.0.1:4321`:

| Rota local | Função |
|---|---|
| `GET /` | Página do assistente (telas 1–4) com radio **Ambiente de configuração**: `Local (localhost)` ou `Cloudflare (Create Application)` |
| `POST /api/validate-cloudflare` | Valida token, descobre Account ID, subdomínio `workers.dev` e zonas |
| `POST /api/apply` | Gera segredos, publica, grava secrets do Worker, cria admin via `POST /api/setup`, tenta domínio próprio |
| `GET /api/job/:id` | Estado do deploy (opcional para mostrar progresso) |

Regras: credenciais só em memória; nenhuma gravação em arquivo do repositório; fecha ao final; nunca age sem confirmação da tela 4. O radio de ambiente não altera o conjunto de opções configuráveis; apenas explica onde a configuração roda e como os segredos/deploy são tratados. No Worker publicado (`/setup`), o mesmo componente aparece com o radio **Cloudflare (Create Application)** marcado.

Além do radio de ambiente, o assistente pode oferecer um **destino de deploy** (`Produção` ou `Sandbox/homologação`), reutilizando as funções de `sandbox/deploy-target.ts` (nome `<produção>-sandbox`, nunca igual ao de produção) e o mesmo código do Worker; publicar no Sandbox não altera o Worker de produção. O destino de sandbox tem secrets e endereço próprios e seu próprio `/setup`. Enquanto o assistente não existe, o caminho é `npm run deploy:sandbox` / `npm run secret:sandbox`. Detalhes em [Implantação e operação](04-implantacao-e-operacao.md#d-worker-separado-de-sandboxhomologação-opcional-recomendado).

## 10. Testes previstos (`sandbox/*.test.ts`)

- **auth:** setup único, criação com senha e/ou Google, login correto/errado, bloqueio após 8 falhas, cookie/atributos, logout, troca de senha, CSRF, acesso negado a `/api/admin/*`, administradores múltiplos, remoção respeitando último admin, vínculo Google de admin e de cliente sem cruzar sessões.
- **sites:** criação por modelo, slug duplicado/reservado, validação de conteúdo/tema/URLs, atualização, publicar/despublicar/principal, exclusão, prévia e renderização com escape de HTML.
- **store:** CRUD de produtos/cupons/frete, checkout simples (um item) e loja completa (vários itens), recálculo de preço no servidor, reserva e devolução de estoque, cupom (percentual/fixo, mínimo, validade, limite, uso só no pago), frete, modos `guest`/`optional`/`required` de cliente, isolamento entre sites.
- **payments:** catálogo com logos e situação de instalação; credenciais cifradas por site e nunca retornadas; troca de provedor/credenciais; adaptador `test` cria checkout; webhook válido confirma pedido; webhook inválido 401/403 não altera; evento repetido é idempotente; provedor não instalado é bloqueado; webhook de um site não altera pedido de outro.
- **customers:** cadastro/login/logout, conta isolada por site, Meus pedidos, conta obrigatória bloqueando checkout de visitante, conta opcional permitindo os dois, pedidos de visitante preservados ao mudar o modo.
- **agent:** sem chave, chave cifrada nunca retornada, sucesso com mock de `http.fetch`, resposta inválida, erro do provedor, corte de briefing pelo orçamento, registro de uso.
- **analytics:** visualização registrada só em site publicado, agregações por período/site, vendas pagas, limpeza por cron.
- **render:** todas as seções renderizam, cores inválidas rejeitadas, sem injeção de script, vitrine/checkout/pedido/conta renderizam dados escapados.
- **deploy-target:** derivação de nome `<produção>-sandbox`, limite de 50 caracteres, recusa de nome igual ao de produção ou inválido, opções de deploy/secrets e argumentos do Wrangler apontando para o Worker de sandbox sem alterar o de produção.
