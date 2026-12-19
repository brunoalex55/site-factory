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
  auth_method TEXT NOT NULL DEFAULT 'password',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  admin_id TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_sessions_expires ON sessions (expires_at);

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
  seo TEXT NOT NULL DEFAULT '{}',
  agent TEXT NOT NULL DEFAULT '{}',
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
CREATE INDEX idx_agent_usage_created ON agent_usage (created_at);

```

Datas são milissegundos desde a época (`INTEGER`). `day` em `views` é `YYYY-MM-DD` em UTC. Booleanos são 0/1.

- `admins.auth_method`: `password`, `google` ou `both` — método permitido para aquele administrador (padrão `password`; administradores antigos recebem o padrão na migração). Quem é `google` não pode ter senha; quem é `password` não usa Google; `both` aceita os dois.
- `sites.seo`: JSON de metadados de SEO (título, descrição, palavras-chave, autor, idioma, robots, canonical, imagem OG, URL do site, perfil do Twitter).
- `sites.agent`: JSON do agente público do site (habilitado, nome, saudação, tópicos permitidos/bloqueados, mensagem de recusa, sugestões).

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
| GET | `/admin/login` | Página de login condicional: mostra apenas os métodos ativos conforme `authMode` global (`password`, `google` ou `both`) |
| POST | `/api/auth/login` | `{ email, password }` → cria sessão e define cookie; recusa administradores cujo método não permite senha |
| POST | `/api/auth/logout` | Revoga e limpa cookie |
| GET | `/api/auth/me` | Administrador da sessão atual ou 401 |
| GET | `/auth/google/start` | Inicia OAuth Google para administrador (se configurado e o método global permitir Google) |
| GET | `/auth/google/callback` | Troca código, valida e-mail/`sub` e cria a sessão de administrador (somente se o método do administrador permitir Google) |
| POST | `/api/agent/messages` | `{ slug, messages }` (site publicado) ou `{ siteId, messages }` (prévia autenticada, exige sessão); retorna `{ reply }`. Perguntas fora do escopo/temas bloqueados/injeção de prompt retornam a mensagem de recusa cadastrada (HTTP 200) sem chamar o provedor |
| GET | `/assets/agent.js` | Script público do widget do agente carregado apenas em sites com agente habilitado |

### Administrativas (sessão obrigatória; mutações exigem `X-Factory-CSRF: 1`)

| Método | Rota | Descrição |
|---|---|---|
| GET | `/admin` | Casca do backoffice (redireciona para `/admin/login` sem sessão) |
| GET | `/api/admin/overview` | Contadores (sites, publicados, visualizações em 30 dias e hoje), checklist e estado do agente |
| GET | `/api/admin/meta` | Modelos (todos com `onePage: true`), esquema das seções, tema padrão e flag `onePage: true` |
| GET | `/api/admin/sites` | Lista de sites com contagem de visualizações |
| POST | `/api/admin/sites` | Cria site `{ name, slug?, template?, briefing? }` |
| GET | `/api/admin/sites/:id` | Site completo |
| PUT | `/api/admin/sites/:id` | Atualiza `name`, `slug`, `theme`, `content`, `seo`, `agent`, `briefing` |
| DELETE | `/api/admin/sites/:id` | Exclui site e suas visualizações |
| POST | `/api/admin/sites/:id/publish` | Valida e publica (`status = published`) |
| POST | `/api/admin/sites/:id/unpublish` | Volta a rascunho e remove `is_primary` |
| POST | `/api/admin/sites/:id/primary` | Torna este o site principal (precisa estar publicado) |
| POST | `/api/admin/sites/:id/generate` | Gera conteúdo com IA (briefing do site ou `{ briefing }` no corpo) |
| POST | `/api/admin/sites/:id/ai-design` | `{ instruction }` → a IA gera e salva `theme`, `seo` e `content` one-page de uma vez |
| GET | `/api/admin/sites/:id/preview` | HTML renderizado do site salvo (mesma sessão), com SEO e robots `noindex, nofollow` |
| GET | `/api/admin/settings` | Configurações sem segredos + `aiKeySet`, `googleSecretSet`, `authMode`, orçamento de entrada |
| PUT | `/api/admin/settings` | Atualiza configurações; aceita `aiApiKey`, `googleClientSecret`, `googleEnabled`, `authMode`; `clearAiKey`/`clearGoogleSecret` removem |
| POST | `/api/admin/settings/test-ai` | Testa credencial/URL do provedor (consulta `/models`) |
| GET/POST | `/api/admin/admins` | Lista/cria administradores; `authMethod` (`password`, `google` ou `both`); senha obrigatória quando o método inclui senha e proibida quando é só `google` |
| PUT | `/api/admin/admins/:id` | Atualiza nome, papel, `authMethod` e/ou redefine senha (`password`, com `currentPassword` quando for a própria conta); senha + método `google` vira `both` |
| DELETE | `/api/admin/admins/:id` | Remove administrador; nunca a si mesmo nem o último administrador |
| POST | `/api/auth/change-password` | `{ currentPassword?, newPassword }`; exige sessão e CSRF |
| GET | `/api/admin/analytics?days=30&siteId=` | Séries e totais de visualizações para o painel (`days` aceita 7, 30 ou 90; padrão 30) |
| GET | `/api/admin/ai/usage` | Resumo de uso do agente de IA (requisições, tokens, falhas e modelos) |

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

Cada tipo pode aparecer no máximo uma vez; máximo de 12 seções por site. Limites de tamanho por campo são aplicados no servidor (textos curtos ~160 caracteres, títulos ~200, descrições/parágrafos ~4.000; listas até 20 itens). O esquema abaixo é o mesmo exposto por `GET /api/admin/meta` (`SECTION_SCHEMAS`) e usado pelo editor do admin e pelo guia do agente de IA.

| Tipo | Campos |
|---|---|
| `hero` | `eyebrow` (opcional), `title` (obrigatório), `subtitle` (opcional), `primaryCta` `{label, href}`, `secondaryCta` `{label, href}`, `image` (URL opcional), `terminal` (opcional; texto multilinha, até 1.000 caracteres, renderizado como bloco de terminal/tema editorial) |
| `stats` | `title` (opcional), `subtitle` (opcional), `items` `[{value (obrigatório, até 24), label (obrigatório, até 80), note (opcional, até 200)}]` |
| `stack` | `title` (opcional), `items` `[{name (obrigatório, até 60)}]` |
| `index` | `title` (opcional), `items` `[{num (opcional, até 4), title (obrigatório, até 120), description (opcional, até 240), href (opcional, até 500; âncora ou URL segura)}]` |
| `experience` | `title` (obrigatório), `subtitle` (opcional), `items` `[{period (opcional, até 60), role (obrigatório, até 160), company (opcional, até 160), description (opcional, até 1.000)}]` |
| `projects` | `title` (obrigatório), `subtitle` (opcional), `items` `[{name (obrigatório, até 160), description (opcional, até 1.000), tag (opcional, até 80), link (URL http(s) opcional)}]` |
| `now` | `title` (obrigatório), `text` (obrigatório, até 1.200), `link` `{label, href}` (opcional) |
| `services` | `title`, `subtitle` (opcional), `items` `[{title, description}]` |
| `features` | `title`, `subtitle` (opcional), `items` `[{title, description}]` |
| `about` | `title`, `body` (obrigatório; parágrafos por linha em branco), `image` (URL opcional) |
| `testimonials` | `title`, `items` `[{quote, author, role}]` |
| `faq` | `title`, `items` `[{question, answer}]` |
| `cta` | `title`, `text`, `button` `{label, href}` |
| `contact` | `title`, `text` (opcional), `email`, `phone`, `address`, `hours` (opcional) |

URLs permitidas em `href`: começam com `#`, `/`, `http://`, `https://`, `mailto:` ou `tel:`; qualquer outra (ex.: `javascript:`) é rejeitada. Imagens e links de `projects`/`now`: apenas `http(s)`/URLs seguras. O campo `href` de `index` é texto livre no esquema e é sanitizado como link seguro no renderizador (âncoras `#...` ou URLs permitidas).

Uso editorial: o `hero.terminal` usa linhas separadas por `\n` (ex.: `$ whoami` seguido do conteúdo) para compor o bloco de terminal; `stats` destaca números/indicadores com valor, rótulo e nota; `stack` lista temas/tecnologias; `index` monta um sumário numerado com atalhos para as demais seções; `experience` é uma linha do tempo de carreira; `projects` lista projetos/open source com tag e link opcional; `now` destaca o que está em andamento com link opcional.

### SEO e agente público (por site)

```json
{
  "seo": {
    "title": "Mateus Moutinho — Desenvolvedor e consultor",
    "description": "Site pessoal com projetos, serviços e contato.",
    "keywords": "desenvolvimento, cloudflare, consultoria",
    "author": "Mateus Moutinho",
    "language": "pt-BR",
    "robots": "index, follow",
    "canonical": "https://exemplo.com/",
    "ogImage": "https://exemplo.com/og.png",
    "siteUrl": "https://exemplo.com",
    "twitterHandle": "@exemplo"
  },
  "agent": {
    "enabled": true,
    "name": "Iris",
    "greeting": "Olá! Sou a Iris...",
    "allowedTopics": "carreira, projetos, stack, serviços e curiosidades",
    "blockedTopics": "política, religião, família, relacionamentos, endereço, documentos, preços e políticas inventados",
    "refusal": "Não falo qualquer coisa...",
    "suggestions": ["Quais serviços?", "Qual a stack?"]
  }
}
```

- O renderizador público gera `<title>`, `meta description`, `robots`, `theme-color`, `keywords`, `author`, `canonical`, Open Graph, Twitter Card e JSON-LD (`Person`). A prévia administrativa força `robots = noindex, nofollow` e omite `canonical`.
- O agente público só responde com base no conteúdo publicado do site; a mensagem de recusa é retornada literalmente para temas bloqueados, notas numéricas, dados sensíveis e tentativas de injeção de prompt, sem chamar o provedor. O histórico enviado é limitado e o uso de tokens é registrado em `agent_usage`.
- Com `agent.enabled = true`, o render injeta o CSS inline e `<script src="/assets/agent.js" defer>`; a CSP permite apenas scripts da própria origem.

### Slugs e modelos

- Slug: `^[a-z0-9][a-z0-9-]{0,58}[a-z0-9]$` (2 a 60 caracteres), sem palavras reservadas (`admin`, `api`, `setup`, `assets`, `auth`, `s`, `preview`, `healthz`, `favicon.ico`, `robots.txt`, `sitemap.xml`).
- **Todos os modelos são one-page:** a página inteira é única, com seções e âncoras internas (`onePage: true` em `TEMPLATES`, em `/api/admin/meta` e em `<body data-one-page="true">`).
- Modelos iniciais (nome/template): `editorial` (Consultoria editorial), `mateus` (Site pessoal — Mateus Moutinho), `consultoria` (Consultoria), `landing` (Landing page), `portfolio` (Portfólio), `catalogo` (Catálogo de serviços). Cada modelo define seções iniciais de exemplo, paleta padrão e, quando aplicável, SEO e agente iniciais; o admin pode adicionar, remover e reordenar seções.
- **Visual editorial (modelos `editorial` e `consultoria`):** tema escuro e tipografia serifada/display, com leitura em blocos. O conteúdo inicial de `editorial` e `consultoria` usa a paleta `primary #e8e3d8`, `surface #121214`, `background #0a0a0b`, `text #f4f2ee`, `accent #d7b56d` e as seções `hero` (com `terminal`), `stack`, `stats`, `index`, `experience`, `projects`, `now`, `services` e `contact`. O renderizador/editor do admin tratam os dois modelos com o mesmo visual editorial e permitem editar, adicionar, remover e reordenar qualquer uma das seções.
- **Modelo `mateus`:** visual editorial escuro adaptado ao site pessoal de Mateus Moutinho, com SEO inicial (título, descrição, idioma) e agente público **Iris** habilitado com a mensagem exata de recusa.
- **Compatibilidade:** os modelos clássicos `landing`, `portfolio` e `catalogo` preservam a paleta e o visual anteriores, e todos os tipos de seção clássicos continuam aceitos e normalizados. O banco não precisa de migração: `sites.template` continua guardando o identificador do modelo e o conteúdo fica em JSON; o editor monta os campos a partir do esquema da API, então os novos tipos aparecem automaticamente sem mudança de contrato.

## 5. Configurações (`settings`)

| Chave | Padrão | Descrição |
|---|---|---|
| `site_name` | `Site Factory` | Nome exibido em telas administrativas |
| `ai_base_url` | `https://api.openai.com/v1` | URL base compatível com OpenAI (sem `/chat/completions`) |
| `ai_model` | `gpt-4o-mini` | Nome do modelo no provedor |
| `ai_api_key_enc` | (vazio) | Chave do provedor cifrada (AES-GCM) |
| `agent_system_prompt` | prompt padrão em pt-BR | Persona/regras do agente; a saída JSON é sempre exigida pelo servidor |
| `agent_temperature` | `0.7` | 0 a 1 (UI valida 0–1) |
| `agent_max_output_tokens` | `1800` | Máximo de tokens na resposta |
| `agent_context_window` | `8192` | Tamanho da janela do modelo em tokens |
| `google_client_id` | (vazio) | Client ID OAuth |
| `google_client_secret_enc` | (vazio) | Client Secret cifrado |
| `google_enabled` | `0` | `1` quando Google configurado e habilitado |
| `auth_mode` | (vazio → derivado) | Método de login global: `password`, `google` ou `both`; se vazio, usa `google` quando `google_enabled` está ativo, senão `password` |

Chaves de criptografia nunca são expostas em `GET /api/admin/settings`. A API devolve `aiKeySet`, `googleSecretSet`, `googleEnabled`, `authMode`, `masterKeySet` e o orçamento de entrada calculado (`inputBudgetChars`).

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
| Google de admin | Só entra se o e-mail verificado já existir em `admins` e o método global (`authMode`) e o método do administrador (`auth_method`) permitirem Google; vincula `google_sub` no primeiro acesso |
| Login condicional | Método global (`password`/`google`/`both`) define os controles exibidos em `/admin/login` e quais fluxos aceitam sessão; cada administrador só entra pelo(s) método(s) do seu `auth_method` |

## 8. Analytics

- Registro: ao servir `GET /s/:slug` ou `GET /` (quando é site principal). Ignora user-agents de robôs comuns. Campos: `site_id`, `path` (caminho sem query), `day` (UTC `YYYY-MM-DD`), `country` (`request.cf.country` quando disponível), `device` (`mobile`, `tablet`, `desktop` ou `unknown`), `referrer` (hostname externo, no máximo 120 caracteres) e `created_at`.
- Sem IP, sem cookie, sem identificador de visitante. Não há contagem de visitantes únicos; o painel informa “visualizações”.
- Consultas do painel: totais do período e de hoje, série diária preenchida com zeros, por site, top páginas, países e dispositivos.
- Retenção: 365 dias; cron diário remove o que for mais antigo.

## 9. Assistente local

Programa Node independente do Worker, executado com `node sandbox/setup.ts` (ou `npm run setup`), escutando apenas `127.0.0.1:4321`:

| Rota local | Função |
|---|---|
| `GET /` | Página do assistente (telas 1-4 + escolha de componentes/integrações) com radio **Ambiente de configuração**: `Local (localhost)` marcado por padrão ou `Cloudflare (Create Application)` (apenas instruções) |
| `GET /api/orchestration-options` | Catálogo público do orquestrador sem segredos: `{ presets, components }` (presets `minimal`/`consultancy`/`full` e catálogo com repositórios, branches, dependências, segredos e passos manuais) |
| `POST /api/validate-cloudflare` | Valida token (`GET /user/tokens/verify`), lista contas (`GET /accounts`), descobre subdomínio `workers.dev` (`GET /accounts/{id}/workers/subdomain`) e zonas (`GET /zones`); devolve também `targets` (produção/sandbox) e `orchestration: { presets, components }` |
| `POST /api/check-address` | Resolve o endereço (`workers`, `subdomain` ou `apex`) e lista registros DNS conflitantes (`A`, `AAAA`, `CNAME`) |
| `POST /api/apply` | Confirma a tela 4, valida `components`/`preset`/integrações e gera o plano; aceita `resumeJobId` para retomar um job anterior; gera segredos em memória e executa o plano por componente (clone/install/rename/deploy/secrets/setup/domínio/health), devolvendo `202 { jobId, startedAt }` |
| `GET /api/job/:id` | Passos e estado da publicação por componente; `final.components` (status, Worker, URL, mensagem) e `final.manualSteps` (checklist de passos manuais); erros amigáveis em pt-BR, sem pilha |
| `POST /api/close` | Encerra o servidor local ao final |

Regras: credenciais só em memória; nenhuma gravação em arquivo do repositório; fecha ao final; nunca age sem confirmação da tela 4. O radio de ambiente não altera o conjunto de opções configuráveis; apenas explica onde a configuração roda e como os segredos/deploy são tratados. No Worker publicado (`/setup`), o mesmo componente aparece com o radio **Cloudflare (Create Application)** marcado.

Além do radio de ambiente, o assistente oferece um **destino de deploy** (`Produção` ou `Sandbox/homologação`), reutilizando as funções de `sandbox/deploy-target.ts` (nome `<produção>-sandbox`, nunca igual ao de produção) e o mesmo código do Worker; publicar no Sandbox não altera o Worker de produção. O destino de sandbox tem secrets e endereço próprios e seu próprio `/setup`; o caminho manual `npm run deploy:sandbox` / `npm run secret:sandbox` continua disponível. Detalhes em [Implantação e operação](04-implantacao-e-operacao.md#d-worker-separado-de-sandboxhomologação-opcional-recomendado).

### 9.1 Orquestrador de componentes Moljud

O assistente também pode publicar a stack Moljud como **Workers separados**, cada um com repositório, banco Durable Object/SQLite, URL e secrets próprios (nunca monorepo nem cópia de código entre projetos). A escolha é opcional: sem `components`/`preset`, o plano continua sendo Redoma + Site Factory.

#### Catálogo de componentes

| Id | Tipo / repositório (branch) | Diretório local | Worker | Dependências | Segredos do Worker | Health / observações |
|---|---|---|---|---|---|---|
| `redoma` | Motor local (baixado pelo bootstrap em `redoma/` e `deps/`) | — | — | — | — | `GET /healthz`; sempre incluído como base |
| `site-factory` | Worker local (este repositório) | — | `site-factory` (ou nome de produção/sandbox) | `redoma` | `FACTORY_MASTER_KEY`, `FACTORY_SETUP_TOKEN` | `GET /healthz`; mantém `POST /api/setup`, domínio próprio e admin |
| `chancela` | `https://github.com/Moljud-Open-Source/Chancela.git` (`main`) | `chancela` | `chancela` | `redoma` | `CHANCELA_INTERNAL_AUTH_TYPE` (`google`), `CHANCELA_GOOGLE_CLIENT_ID`, `CHANCELA_GOOGLE_CLIENT_SECRET`, `CHANCELA_FIRST_ROOT_EMAIL` | `GET /healthz`; passos manuais de OAuth Google e painel |
| `task-manager` | `https://github.com/Moljud-Open-Source/task-manager.git` (`main`) | `task-manager` | `task-manager` | `redoma`, `chancela` | `CHANCELA_URL`, `CHANCELA_API_KEY` (`chk_…`) | `GET /healthz`; SSO pelo Chancela |
| `finance-manager` | `https://github.com/Moljud-Open-Source/finance-manager.git` (`main`) | `finance-manager` | `finance-manager` | `redoma`, `chancela` | `CHANCELA_URL`, `CHANCELA_API_KEY` (`chk_…`), `RESEND_API_KEY` (opcional) | `GET /healthz`; SSO pelo Chancela |
| `moljud-research` | `https://github.com/Moljud-Open-Source/moljud-research.git` (`main`) | `moljud-research` | `moljud-research` | `redoma`, `chancela` | `CHANCELA_URL`, `CHANCELA_API_KEY` (`chk_…`) | `GET /healthz`; `requiresR2: true` (bucket `research-files`) |

Cada definição (`ComponentDefinition`) tem `id`, `label`, `description`, `kind` (`engine` ou `worker`), `repo`, `branch`, `directory`, `workerName`, `dependsOn`, `secrets` (`[{name, label, required}]`), `healthPath` (`/healthz`), `requiresR2` e `manualSteps`. Em Sandbox, `componentWorkerName` deriva `<workerBase>-sandbox` para os componentes clonados e usa `sandboxWorkerName` para o Site Factory; o motor Redoma não gera Worker.

#### Presets e resolução

| Preset | Rótulo | Componentes |
|---|---|---|
| `minimal` | Somente Redoma + Site Factory | `redoma`, `site-factory` |
| `consultancy` | Site de consultoria + Chancela | `redoma`, `site-factory`, `chancela` |
| `full` | Stack completa da Moljud | `redoma`, `site-factory`, `chancela`, `task-manager`, `finance-manager`, `moljud-research` |

Regras de `planOrchestration`:

- `components` explícitos têm prioridade sobre `preset`; sem ambos, o padrão é `["site-factory"]` (que ganha `redoma` e equivale ao `minimal`, com `presetId: null`).
- `preset` é normalizado (sem acento, minúsculas, hífens) e aceita aliases em pt-BR/EN (`consultoria`, `consultoria-editorial`, `site-consultoria`, `stack`, `stack-completa`, `all`, `completo`, `tudo`, `so-redoma`, `apenas-site-factory` etc.); preset desconhecido → `400`.
- `redoma` é inserido automaticamente sempre que qualquer componente é escolhido; lista vazia, item não-lista ou componente desconhecido → `400`.
- Dependências obrigatórias **não são adicionadas em silêncio**: selecionar `task-manager`, `finance-manager` ou `moljud-research` sem `chancela` retorna `400` explicando que o app depende do Chancela para o SSO. Dependências duplicadas são removidas e a ordem é topológica estável (dependências antes; empate pela ordem do catálogo: Redoma, Site Factory, Chancela, task-manager, finance-manager, moljud-research).

#### Formato do plano (`OrchestrationPlan`)

```ts
type ComponentId = "redoma" | "site-factory" | "chancela" | "task-manager" | "finance-manager" | "moljud-research";
type OrchestrationStepKind = "check" | "clone" | "install" | "rename" | "deploy" | "secrets" | "setup" | "domain" | "health";

interface OrchestrationStep {
  key: string;                 // ex.: "redoma:check", "chancela:clone", "task-manager:deploy"
  component: ComponentId;
  kind: OrchestrationStepKind;
  label: string;
  dependsOn: string[];         // chaves de passos anteriores
}

interface OrchestrationPlan {
  components: ComponentId[];   // ordem topológica
  presetId: string | null;
  steps: OrchestrationStep[];
  manualSteps: string[];
}
```

Passos gerados por componente:

- `redoma`: `redoma:check` (confere o motor local).
- `site-factory`: `site-factory:secrets` (gera segredos em memória), `site-factory:deploy`, `site-factory:worker-secrets`, `site-factory:setup`, `site-factory:domain`, `site-factory:health`.
- Demais componentes (`chancela` e apps): `<id>:clone`, `<id>:install`, `<id>:rename`, `<id>:deploy`, `<id>:secrets`, `<id>:health`.

Cada passo depende do passo anterior do mesmo componente; o primeiro passo de um componente depende do último passo das suas dependências (por exemplo, `task-manager:clone` depende de `redoma:check` e `chancela:health`). `manualSteps` inicial lista os avisos gerais (Workers separados; URL do Site Factory; login Google do Chancela; credencial `chk_…` dos apps; bucket R2 `research-files`).

#### `validateApplyInput` estendido (`plan` e `integrations`)

`ValidatedApply` mantém `target`, `workerName`, `email`, `mode`, `password`, `google`, `setupPayload`, `address` e `confirmDomainReplace`, e acrescenta:

- `components: ComponentId[]` — componentes do plano em ordem topológica.
- `plan: OrchestrationPlan` — plano completo gerado por `planOrchestration({ components, preset, productionName, target })`.
- `integrations: IntegrationInput` — integrações validadas: `chancelaUrl`, `chancelaGoogle { clientId, clientSecret }`, `chancelaRootEmail`, `chancelaApiKeys` (por app) e `resendApiKey`.

O payload de `POST /api/apply` aceita, além dos campos antigos, `components?`, `preset?`, `chancelaUrl`, `chancelaGoogleClientId`, `chancelaGoogleClientSecret`, `chancelaRootEmail`, `chancelaApiKeys` (objeto `{ "task-manager"?: string, "finance-manager"?: string, "moljud-research"?: string }`) ou os campos planos `chancelaKeyTask`, `chancelaKeyFinance`, `chancelaKeyResearch`, e `resendApiKey?`. Payloads antigos sem esses campos continuam válidos e resultam em `components: ["redoma", "site-factory"]`, `presetId: null` e integrações vazias; a ordem e as mensagens das validações já existentes (confirmação da tela 4, ambiente, e-mail, login, endereço) são preservadas.

Validações de integrações (`validateIntegrations`): `chancelaUrl` quando informada precisa ser URL `http(s)` (barras finais removidas); `chancelaGoogleClientId` e `chancelaGoogleClientSecret` devem ser informados juntos (ou ambos em branco) com limites de 500/2.000 caracteres; `chancelaRootEmail` precisa ser e-mail válido; chaves `chk_…` dos apps só são validadas/guardadas para apps realmente presentes no plano, sem espaços e com até 500 caracteres; `resendApiKey` é opcional (até 2.000 caracteres).

Segredos montados por `componentSecrets`:

- `site-factory`: `FACTORY_MASTER_KEY` (32 bytes aleatórios em base64) e `FACTORY_SETUP_TOKEN` (32 bytes aleatórios em base64url), gerados na memória do assistente (ou reaproveitados de um job retomado).
- `chancela`: `CHANCELA_INTERNAL_AUTH_TYPE=google`; `CHANCELA_GOOGLE_CLIENT_ID` e `CHANCELA_GOOGLE_CLIENT_SECRET` (quando informados); `CHANCELA_FIRST_ROOT_EMAIL` usa `chancelaRootEmail` ou, como fallback, o e-mail do administrador do Site Factory.
- Apps (`task-manager`, `finance-manager`, `moljud-research`): `CHANCELA_URL` (prevalece a URL do Worker do Chancela recém-publicado, senão a URL informada) e `CHANCELA_API_KEY` (credencial `chk_…` do app). `finance-manager` recebe `RESEND_API_KEY` somente se informado.
- Segredos obrigatórios sem valor não interrompem o deploy: o passo `secrets` retorna `warning`, e os nomes pendentes viram itens do checklist manual (cadastrar no painel Cloudflare do Worker).

#### Diretório `.data/orchestrator/`, execução e isolamento

- Os clones ficam em `.data/orchestrator/<directory>/` (ou `<component.id>`), dentro de `.data/`, que já é ignorado pelo Git; nada é copiado para `sandbox/` nem commitado. `redoma` e `site-factory` são locais e não são clonados.
- Etapas por componente: `clone` (se falta `package.json` no destino, `git clone --depth 1 --branch <branch> <repo> <dir>`; se a pasta existe com `package.json`, reaproveita); `install` (`npm install --no-audit --no-fund` quando não há `node_modules`); `rename` (confere o `name` do `wrangler.jsonc` e chama `npm run rename -- <workerName>` se diferente); `deploy` (`npm run deploy` no diretório do componente com `CLOUDFLARE_API_TOKEN`/`CLOUDFLARE_ACCOUNT_ID` no ambiente; Site Factory usa o fluxo Redoma/sandbox existente); `secrets` (`PUT /accounts/{accountId}/workers/scripts/{workerName}/secrets` para cada segredo); `health` (`GET <workersDevUrl>/healthz` com tentativas). O Site Factory também executa `setup` (`POST /api/setup` com `X-Setup-Token`) e `domain` (Custom Domain, mantendo `workers.dev` se falhar).
- Jobs ficam na memória do processo (limpos após 24 horas). Uma falha é **isolada por componente**: passos em andamento/pendentes daquele componente viram `error`, mas os componentes já publicados permanecem no ar; componentes independentes continuam. Se o Chancela não estiver disponível (`workerUrls.chancela` nem `chancelaUrl` informado), os apps dependentes falham com mensagem explicando que dependem do Chancela.
- `GET /api/job/:id` expõe `state` (`running`/`done`/`error`), `steps` (`key`, `label`, `status` `pending|running|done|warning|error`, `message`), `final` (quando concluído: `url`, `adminUrl`, `siteUrl`, `customDomainActive`, `workerName`, `target`, `notice`, `components: [{ id, label, status, workerName, url, message }]`, `manualSteps`) e `error: { message, hint }`.
- **Retomada:** `POST /api/apply` com `resumeJobId` procura o job anterior na memória; se não existir, responde `404` orientando a publicar novamente. Para os componentes ainda no plano, copia segredos, URLs já obtidas (`workerUrls`), estado `deployed`, resultados não-erro e warnings manuais; passos anteriormente `done`/`warning` entram como `done` (“Já concluído na tentativa anterior.”) e são pulados, continuando apenas do ponto pendente. O botão **“Retomar publicação”** da tela 4 usa esse caminho.
- **Checklist manual:** `job.final.manualSteps` é a união sem duplicatas de `plan.manualSteps`, `buildManualChecklist` (depende de `adminEmail`, `workerUrls`, `integrations` e `deployed`) e `manualWarnings` (segredos pendentes). Inclui, conforme o plano: cadastrar o app no painel do Chancela e copiar a credencial `chk_…` (criada manualmente no painel, nunca gerada pelo assistente); gravar `CHANCELA_API_KEY`/`CHANCELA_URL` nos Workers dos apps quando não informados; concluir o primeiro login root via Google e, se faltarem credenciais Google, gravá-las com o redirect `https://<chancela>/auth/google/callback`; ativar R2 e criar/associar o bucket `research-files` (`FILES`) no `moljud-research`; acessar `/admin` do Site Factory e criar/publicar um site com o modelo “Consultoria editorial”.

#### Segurança do assistente e do orquestrador

- Token da Cloudflare, senhas, segredos gerados, chaves Google, `chk_…` e `RESEND_API_KEY` ficam apenas na memória do processo Node; sessões do assistente são um mapa em memória com cookie `HttpOnly; SameSite=Strict`. Nada é gravado em `.dev.vars`, `wrangler.jsonc`, `.data` ou qualquer arquivo do repositório.
- Processos filhos usam `spawn` com `shell: false`, argumentos fixos/validados (nunca strings de shell), `cwd` restrito ao projeto/`.data/orchestrator`, ambiente efêmero com o token apenas no processo do deploy e `windowsHide`; saídas têm tamanho limitado e segredos são redigidos (`***`) antes de compor mensagens de erro/hint.
- O servidor local aceita apenas `Host` `127.0.0.1:4321`/`localhost:4321` e valida `Origin` quando presente; requisições externas recebem `403`. Respostas levam `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`; o HTML usa CSP restritiva (`default-src 'none'; script-src 'self'; ... frame-ancestors 'none'`) e as páginas públicas/privadas do Worker mantêm sua própria CSP e escape de HTML (ver seções 2, 4 e 7), sem uso de `innerHTML` para conteúdo de usuário.
- URLs e nomes são validados no servidor; limites de corpo (1 MB) e de listas/campos evitam payloads abusivos.

## 10. Testes (`sandbox/*.test.ts`)

- **auth:** setup único, criação com senha e/ou Google, login correto/errado, bloqueio após 8 falhas, cookie/atributos, logout, troca de senha, CSRF, acesso negado a `/api/admin/*`, administradores múltiplos, remoção respeitando último admin, vínculo Google de admin.
- **sites:** criação por modelo (incluindo `editorial` e `consultoria` com visual editorial), slug duplicado/reservado, validação de conteúdo/tema/URLs incluindo os novos tipos de seção (`stats`, `stack`, `index`, `experience`, `projects`, `now` e `hero.terminal`), atualização, publicar/despublicar/principal, exclusão, prévia e renderização com escape de HTML.
- **agent:** sem chave, chave cifrada nunca retornada, sucesso com mock de `http.fetch`, resposta inválida, erro do provedor, corte de briefing pelo orçamento, registro de uso.
- **analytics:** visualização registrada só em site publicado e bots ignorados, agregações por período/site/página/país/dispositivo, filtros de dias com fallback, uso de IA (requisições, falhas, tokens, modelos), limpeza por cron com retenção de 365 dias.
- **render:** todas as seções (clássicas e editoriais) renderizam, cores inválidas rejeitadas, sem injeção de script, dados escapados.
- **headers:** CSP, `X-Frame-Options`, `nosniff`, `X-Robots-Tag`/meta `noindex` em `/setup`, login e `/admin`, e `robots.txt` estático.
- **deploy-target:** derivação de nome `<produção>-sandbox`, limite de 50 caracteres, recusa de nome igual ao de produção ou inválido, opções de deploy/secrets e argumentos do Wrangler apontando para o Worker de sandbox sem alterar o de produção.
- **setup-core:** validação de token/contas/zonas, resolução de endereço e conflitos DNS, validação do payload da tela 4, gravação de secrets, criação de admin, vínculo de domínio com confirmação, `/healthz` e tradução de erros de deploy.
- **orchestrator:** catálogo e presets coerentes, resolução de aliases e prioridade de `components`, inclusão automática da Redoma, erro de dependência do Chancela, ordenação topológica e encadeamento de `steps`, nomes de Worker em produção/sandbox, validação de integrações e segredos por componente, checklist manual sem duplicatas e `validateApplyInput` retrocompatível com payload antigo mais `plan`/`integrations`.
