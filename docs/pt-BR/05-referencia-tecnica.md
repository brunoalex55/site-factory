# 05 — Referência técnica

[Índice](../../README.md) · [English](../en/05-technical-reference.md) · Anterior: [Implantação e operação](04-implantacao-e-operacao.md) · Próximo: [Repositórios e atualizações](06-repositorios-e-atualizacoes.md)

> Esta é a referência do contrato do MVP. Onde a implementação ainda não existe, o documento serve de especificação para as fases seguintes.
>
> **Escopo:** tudo descrito aqui (administração, sites, agente de IA e analytics) é código da aplicação em `sandbox/` e pertence a este projeto. O Redoma (`redoma/` e `deps/`) é apenas o motor genérico — não contém regras de negócio do Factory.
>
> **Fora do escopo:** loja virtual, checkout, pagamentos, produtos, cupons, frete, pedidos e contas de cliente não fazem parte deste Factory; comércio será tratado por um broker unificado separado no futuro.

**Estrutura do repositório:** `sandbox/` (app, incluindo `deploy-sandbox.ts`/`deploy-target.ts` do destino de deploy sandbox), `docs/` (esta documentação), `scripts/bootstrap.mjs` (baixa `redoma/` e `deps/` no `preinstall`), `package.json`, `package-lock.json`, `tsconfig.json`, `wrangler.jsonc`. As pastas `redoma/` e `deps/` são baixadas do repositório oficial do Redoma e ficam no `.gitignore`. Detalhes em [Repositórios e atualizações](06-repositorios-e-atualizacoes.md).

## 1. Segredos e variáveis

| Nome | Tipo | Onde | Usado por |
|---|---|---|---|
| `FACTORY_MASTER_KEY` | Secret do Worker | Cloudflare (Worker) / `.dev.vars` local | `crypto.ts` via `deps.secrets.get` — cifra IA e Google |
| `FACTORY_SETUP_TOKEN` | Secret do Worker (opcional) | Cloudflare (Worker) / `.dev.vars` local | Rota `POST /api/setup` |
| `CLOUDFLARE_API_TOKEN` | Ambiente (deploy) | GitHub Secrets ou ambiente do assistente | Redoma `npm run deploy` |
| `CLOUDFLARE_ACCOUNT_ID` | Ambiente (deploy) | GitHub Secrets ou ambiente do assistente | Redoma `npm run deploy` |
| `REDOMA_NAME` | Var gerada | `wrangler.jsonc` | Redoma |

Nenhum segredo de aplicação usa variável comum (`vars`); todos passam por `deps.secrets` ou ficam cifrados no banco.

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

```

Datas são milissegundos desde a época (`INTEGER`). `day` em `views` é `YYYY-MM-DD` em UTC. Booleanos são 0/1.

## 3. Rotas HTTP

Formato de erro das APIs: `{ "error": "mensagem em português" }` com status adequado (400 validação, 401 sem sessão, 403 CSRF/origem/assinatura, 404 não encontrado, 409 conflito/bloqueado, 429 limite, 502 falha do provedor externo).

### Públicas do Factory

| Método | Rota | Descrição |
|---|---|---|
| GET | `/` | Site principal publicado; sem site principal, redireciona para `/setup` se não houver administrador; depois, página institucional do Factory |
| GET | `/s/:slug` | Site publicado (404 amigável se não publicado/inexistente); registra visualização |
| GET | `/healthz` | `{ "ok": true, "name": "site-factory" }` |
| GET | `/setup` | Página de configuração inicial (redireciona se já houver admin) |
| GET | `/api/setup/status` | `{ "needsSetup": boolean, "setupTokenRequired": boolean }` |
| POST | `/api/setup` | Cria o primeiro administrador; corpo `{ mode: "password" \| "google" \| "both", email, name?, password?, google?: { clientId, clientSecret } }`; exige `X-Setup-Token` se `FACTORY_SETUP_TOKEN` existir |
| GET | `/admin/login` | Página de login (senha sempre; botão Google quando configurado) |
| POST | `/api/auth/login` | `{ email, password }` → cria sessão e define cookie |
| POST | `/api/auth/logout` | Revoga sessão e limpa cookie |
| GET | `/api/auth/me` | Administrador da sessão atual ou 401 |
| GET | `/auth/google/start` | Inicia OAuth Google para administrador (se configurado) |
| GET | `/auth/google/callback` | Troca código, valida e-mail/`sub` e cria a sessão de administrador |

### Administrativas (sessão obrigatória; mutações exigem `X-Factory-CSRF: 1`)

| Método | Rota | Descrição |
|---|---|---|
| GET | `/admin` | Casca do backoffice (redireciona para `/admin/login` sem sessão) |
| GET | `/api/admin/overview` | Contadores (sites, publicados, visualizações em 30 dias e hoje), checklist e estado do agente |
| GET | `/api/admin/meta` | Modelos, esquema das seções e presets |
| GET | `/api/admin/sites` | Lista de sites com contagem de visualizações |
| POST | `/api/admin/sites` | Cria site `{ name, slug?, template?, briefing? }` |
| GET | `/api/admin/sites/:id` | Site completo |
| PUT | `/api/admin/sites/:id` | Atualiza `name`, `slug`, `theme`, `content`, `briefing` |
| DELETE | `/api/admin/sites/:id` | Exclui site e suas visualizações |
| POST | `/api/admin/sites/:id/publish` | Valida e publica (`status = published`) |
| POST | `/api/admin/sites/:id/unpublish` | Volta a rascunho e remove `is_primary` |
| POST | `/api/admin/sites/:id/primary` | Torna este o site principal (precisa estar publicado) |
| POST | `/api/admin/sites/:id/generate` | Gera conteúdo com IA (briefing do site ou `{ briefing }` no corpo) |
| GET | `/api/admin/sites/:id/preview` | HTML renderizado do site salvo (mesma sessão) |
| GET | `/api/admin/settings` | Configurações sem segredos + `aiKeySet`, `googleSecretSet`, orçamento de entrada |
| PUT | `/api/admin/settings` | Atualiza configurações; aceita `aiApiKey`, `googleClientSecret`, `googleEnabled`; `clearAiKey`/`clearGoogleSecret` removem |
| POST | `/api/admin/settings/test-ai` | Testa credencial/URL do provedor (consulta `/models`) |
| GET/POST | `/api/admin/admins` | Lista/cria administradores (senha inicial opcional; só Google é permitido) |
| PUT | `/api/admin/admins/:id` | Atualiza nome, papel e/ou redefine senha (`password`) |
| DELETE | `/api/admin/admins/:id` | Remove administrador; nunca a si mesmo nem o último administrador |
| POST | `/api/auth/change-password` | `{ currentPassword?, newPassword }`; exige sessão e CSRF |
| GET | `/api/admin/analytics?days=30&siteId=` | Séries e totais de visualizações para o painel |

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

URLs permitidas em `href`: começam com `#`, `/`, `http://`, `https://`, `mailto:` ou `tel:`; qualquer outra (ex.: `javascript:`) é rejeitada. Imagens: apenas `http(s)`.

### Slugs e modelos

- Slug: `^[a-z0-9][a-z0-9-]{0,58}[a-z0-9]$` (2 a 60 caracteres), sem palavras reservadas (`admin`, `api`, `setup`, `assets`, `auth`, `s`, `preview`, `healthz`, `favicon.ico`, `robots.txt`, `sitemap.xml`).
- Modelos iniciais (nome/template): `consultoria` (Consultoria), `landing` (Landing page), `portfolio` (Portfólio), `catalogo` (Catálogo de serviços). Cada modelo define seções iniciais de exemplo e paleta padrão; o admin pode adicionar, remover e reordenar seções.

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
| Hash de senha | PBKDF2-HMAC-SHA256, sal aleatório de 16 bytes, 60.000 iterações, 32 bytes de saída, comparação em tempo constante |
| Token de sessão | 32 bytes aleatórios em base64url; cookie `factory_session`; banco guarda SHA-256 hexadecimal |
| Cookie de admin | `HttpOnly; SameSite=Lax; Path=/; Max-Age=604800`; `Secure` quando a URL é HTTPS |
| Sessão | 7 dias; `DELETE` no logout; sessões expiradas removidas no login e no cron |
| Bloqueio de login | 8 falhas na mesma conta em 15 minutos → bloqueio de 15 minutos (`429`) |
| Token OAuth (state) | 32 bytes aleatórios; hash em `oauth_states`; validade 10 minutos |
| Cifragem de segredo | AES-GCM 256 bits; chave = SHA-256(`FACTORY_MASTER_KEY`); IV aleatório de 12 bytes; formato `v1.<iv_b64>.<ciphertext_b64>` |
| Cabeçalho CSRF | `X-Factory-CSRF: 1` em toda mutação autenticada de admin |
| Origem | Se `Origin` existir e for diferente da origem da requisição → `403` |
| Google de admin | Só entra se o e-mail verificado já existir em `admins`; vincula `google_sub` no primeiro acesso |

## 8. Analytics

- Registro: ao servir `GET /s/:slug` ou `GET /` (quando é site principal). Ignora user-agents de robôs comuns. Campos: `site_id`, `path` (caminho sem query), `day` (UTC `YYYY-MM-DD`), `country` (`request.cf.country` quando disponível), `device` (`mobile`, `tablet`, `desktop` ou `unknown`), `referrer` (hostname externo, no máximo 120 caracteres) e `created_at`.
- Sem IP, sem cookie, sem identificador de visitante. Não há contagem de visitantes únicos; o painel informa “visualizações”.
- Consultas do painel: totais do período e de hoje, série diária preenchida com zeros, por site, top páginas, países e dispositivos.
- Retenção: 365 dias; cron diário remove o que for mais antigo.

## 9. Assistente local

Programa Node independente do Worker, executado com `node sandbox/setup.ts` (ou `npm run setup`), escutando apenas `127.0.0.1:4321`:

| Rota local | Função |
|---|---|
| `GET /` | Página do assistente (telas 1-4) com radio **Ambiente de configuração**: `Local (localhost)` marcado por padrão ou `Cloudflare (Create Application)` (apenas instruções) |
| `POST /api/validate-cloudflare` | Valida token (`GET /user/tokens/verify`), lista contas (`GET /accounts`), descobre subdomínio `workers.dev` (`GET /accounts/{id}/workers/subdomain`) e zonas (`GET /zones`) |
| `POST /api/check-address` | Resolve o endereço (`workers`, `subdomain` ou `apex`) e lista registros DNS conflitantes (`A`, `AAAA`, `CNAME`) |
| `POST /api/apply` | Confirma a tela 4, gera segredos em memória, publica (`npm run deploy` ou script de sandbox), grava secrets do Worker, cria admin via `POST /api/setup` com `X-Setup-Token`, tenta vincular domínio próprio e testa `/healthz` |
| `GET /api/job/:id` | Passos e estado da publicação (erros amigáveis em pt-BR, sem pilha) |
| `POST /api/close` | Encerra o servidor local ao final |

Regras: credenciais só em memória; nenhuma gravação em arquivo do repositório; fecha ao final; nunca age sem confirmação da tela 4. O radio de ambiente não altera o conjunto de opções configuráveis; apenas explica onde a configuração roda e como os segredos/deploy são tratados. No Worker publicado (`/setup`), o mesmo componente aparece com o radio **Cloudflare (Create Application)** marcado.

Além do radio de ambiente, o assistente oferece um **destino de deploy** (`Produção` ou `Sandbox/homologação`), reutilizando as funções de `sandbox/deploy-target.ts` (nome `<produção>-sandbox`, nunca igual ao de produção) e o mesmo código do Worker; publicar no Sandbox não altera o Worker de produção. O destino de sandbox tem secrets e endereço próprios e seu próprio `/setup`; o caminho manual `npm run deploy:sandbox` / `npm run secret:sandbox` continua disponível. Detalhes em [Implantação e operação](04-implantacao-e-operacao.md#d-worker-separado-de-sandboxhomologação-opcional-recomendado).

## 10. Testes (`sandbox/*.test.ts`)

- **auth:** setup único, criação com senha e/ou Google, login correto/errado, bloqueio após 8 falhas, cookie/atributos, logout, troca de senha, CSRF, acesso negado a `/api/admin/*`, administradores múltiplos, remoção respeitando último admin, vínculo Google de admin.
- **sites:** criação por modelo, slug duplicado/reservado, validação de conteúdo/tema/URLs, atualização, publicar/despublicar/principal, exclusão, prévia e renderização com escape de HTML.
- **agent:** sem chave, chave cifrada nunca retornada, sucesso com mock de `http.fetch`, resposta inválida, erro do provedor, corte de briefing pelo orçamento, registro de uso.
- **analytics:** visualização registrada só em site publicado e bots ignorados, agregações por período/site/página/país/dispositivo, filtros de dias com fallback, uso de IA (requisições, falhas, tokens, modelos), limpeza por cron com retenção de 365 dias.
- **render:** todas as seções renderizam, cores inválidas rejeitadas, sem injeção de script, dados escapados.
- **headers:** CSP, `X-Frame-Options`, `nosniff`, `X-Robots-Tag`/meta `noindex` em `/setup`, login e `/admin`, e `robots.txt` estático.
- **deploy-target:** derivação de nome `<produção>-sandbox`, limite de 50 caracteres, recusa de nome igual ao de produção ou inválido, opções de deploy/secrets e argumentos do Wrangler apontando para o Worker de sandbox sem alterar o de produção.
- **setup-core:** validação de token/contas/zonas, resolução de endereço e conflitos DNS, validação do payload da tela 4, gravação de secrets, criação de admin, vínculo de domínio com confirmação, `/healthz` e tradução de erros de deploy.
