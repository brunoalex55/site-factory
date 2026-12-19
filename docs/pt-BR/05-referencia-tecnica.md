# 05 - Referência técnica

## 1. Segredos e variáveis

| Nome | Tipo | Uso |
|---|---|---|
| `FACTORY_MASTER_KEY` | secret do Worker | Chave AES-GCM para cifrar/decifrar segredos no banco; se ausente, é gerada e guardada em `internal_keys`. |
| `FACTORY_SETUP_TOKEN` | secret do Worker | Exigido por `POST /api/setup` quando presente. |
| `CHANCELA_URL` | secret opcional (fallback) | URL pública do Chancela; usada quando não há URL salva no painel. |
| `CHANCELA_API_KEY` | secret opcional (fallback) | Credencial `chk_...` do app Site Factory no Chancela; completada pela chave cifrada do painel. |
| `REDOMA_NAME` | variável (`wrangler.jsonc`) | Nome do Worker (`site-factory`). |

Segredos gravados no banco (cifrados): chave de IA, Client Secret Google, chaves de conexões e a chave do Chancela (`chancela_api_key_enc`).

## 2. Banco (SQLite do Durable Object)

Ver tabelas em `02-arquitetura.md` §6. Migrações em `sandbox/db.ts`; adições recentes: `admins.auth_method`, `sites.seo`, `sites.agent`, `connections`, `contact_requests`, `agent_summaries`. O cron diário limpa sessões/estados expirados, tentativas antigas, views > 365 dias e resumos > 180 dias.

## 3. Rotas HTTP

### Públicas / interface
| Método e rota | Função |
|---|---|
| `GET /`, `GET /index.html` | Site principal publicado ou, sem ele, site real do Mateus. |
| `GET /factory` | Landing do Site Factory. |
| `GET /pt` | Redireciona para `/versions/pt/index.html`. |
| `GET /s/:slug` | Site publicado; 404 se rascunho/inexistente. |
| `GET /setup` | Configuração inicial (bloqueada após primeiro admin). |
| `GET /admin/login`, `GET /admin` | Login e shell do BackOffice (`noindex`). |
| `GET /auth/google/start`, `GET /auth/google/callback` | OAuth Google (login de admin / vínculo). |
| `GET /auth/chancela` | Resolve sessão pelo Chancela (quando configurado). |
| `GET /healthz` | `{ ok: true, name: "site-factory" }`. |
| `GET /api/setup/status`, `POST /api/setup` | Estado e criação do primeiro administrador. |
| `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`, `POST /api/auth/change-password` | Autenticação própria. |
| `POST /api/agent/messages` | Agente público. Aceita `messages`/`message`; `slug`/`siteId` opcionais (sem eles usa o site principal publicado; sem principal, um site publicado com agente ativo, preferindo `mateus`). Responde `{ reply, message: {role, content}, signature }`. |
| `POST /api/agent/summaries` | Guarda resumo anônimo (`messages` ≥ 2); retorna `{ ok: true, id }` (201). |
| `POST /api/contact-requests` | Recebe contato (`nome`, `email`, `whatsapp`, `servico`, `mensagem`); retorna 201 `{ id, ok }`. Erros trazem `field`. |

### Administrativas (sessão obrigatória; mutações exigem `X-Factory-CSRF: 1`)
- `GET /api/admin/overview`, `GET /api/admin/analytics`, `GET /api/admin/ai/usage`
- `GET/POST /api/admin/admins`, `PUT/DELETE /api/admin/admins/:id`
- `GET/POST /api/admin/connections`, `PUT/DELETE /api/admin/connections/:id`, `POST /api/admin/connections/:id/test`
- `GET /api/admin/contact-requests`, `PATCH/DELETE /api/admin/contact-requests/:id`
- `GET/PUT /api/admin/settings`, `POST /api/admin/settings/test-ai`
- `GET /api/admin/meta`, `GET/POST /api/admin/sites`, `GET/PUT/DELETE /api/admin/sites/:id`
- `POST /api/admin/sites/:id/publish`, `.../unpublish`, `.../primary`, `.../generate`, `.../ai-design`
- `GET /api/admin/sites/:id/preview` — prévia HTML autenticada com `frame-ancestors 'self'`/`SAMEORIGIN`; as demais páginas HTML mantêm `frame-ancestors 'none'`/`DENY`.

## 4. Formato do site (JSON)

- **Tema:** `primary`, `surface`, `background`, `text`, `accent` (hex `#rrggbb`).
- **SEO:** `title`, `description`, `keywords`, `author`, `language`, `robots`, `canonical`, `ogImage`, `siteUrl`, `twitterHandle`.
- **Agente do site:** `enabled`, `name`, `greeting`, `allowedTopics`, `blockedTopics`, `refusal`, `suggestions`.
- **Conteúdo:** `{ sections: [...] }` one-page. Tipos conhecidos: `hero`, `stats`, `stack`, `index`, `experience`, `projects`, `now`, `services`, `features`, `about`, `testimonials`, `faq`, `cta`, `contact`. O modelo `dinamico` aceita seções adicionais normalizadas com limites próprios.
- **Modelos:** `editorial`, `mateus`, `consultoria`, `landing`, `portfolio`, `catalogo`, `dinamico`.
- **Slug:** minúsculas, números e hífen (2-60); reservados (`admin`, `api`, `setup`, `assets`, `auth`, `s`, `preview`, etc.) bloqueados. Sites são únicos por slug.

## 5. Configurações (`settings`)

`site_name`, `ai_base_url`, `ai_model`, `ai_api_key_enc`, `agent_system_prompt`, `agent_temperature` (0-1), `agent_max_output_tokens` (64-32768), `agent_context_window` (512-1.000.000), `google_client_id`, `google_client_secret_enc`, `google_enabled`, `auth_mode` (`""`/`password`/`google`/`both`), `chancela_url`, `chancela_api_key_enc`.

`PUT /api/admin/settings` aceita `chancelaUrl` (http(s); `localhost`/`127.0.0.1` aceitos em `http`), `chancelaApiKey` (`chk_` + 10–200 caracteres alfanuméricos/`_`/`-`) e `clearChancelaApiKey`; a chave nunca volta ao navegador, apenas `chancelaApiKeySet`.

`effectiveAuthMode`: se `auth_mode` vazio e Google pronto → `google`; se `google`/`both` sem credenciais prontas → `password`; senha/Google/ambos conforme salvo. O editor de agentes calcula o orçamento de entrada com `janela - saída - 512` tokens (≈4 caracteres por token).

## 6. Autenticação, criptografia e integrações

- **Senha:** PBKDF2 + sal; mínimo 8 caracteres. **Google:** OAuth 2.0 authorization code com state temporário; vínculo por `google_sub`; só entra e-mail presente em `admins` com método `google`/`both`.
- **Administradores:** CRUD via modais; a UI não exibe nem envia “Papel” (todos são administradores), mantendo compatibilidade com requisições antigas no backend.
- **Sessão:** cookie `factory_session` `HttpOnly`, hash SHA-256 no banco, 7 dias. CSRF em mutações via `X-Factory-CSRF: 1`.
- **Bloqueio:** 8 falhas → 15 min.
- **Criptografia:** AES-GCM com chave derivada de `FACTORY_MASTER_KEY`; valores guardados com prefixo/estrutura do helper `encryptJson`/`decryptJson`.
- **Conexões:** `kind` em chancela/task-manager/finance-manager/moljud-research/redoma/site-factory/custom; URL normalizada sem query/hash/`/healthz`; teste `GET <url>/healthz` com Bearer opcional e timeout 6 s; persiste `last_status` (`untested`/`online`/`offline`), `last_latency_ms`, `last_detail`, `last_checked_at`.
- **Chancela:** ativo quando há URL http(s) e chave `chk_` (10–200 caracteres), priorizando `chancela_url`/`chancela_api_key_enc` do painel e usando `CHANCELA_URL`/`CHANCELA_API_KEY` como fallback ou complemento. A API administrativa expõe `configured`, `url`, `apiKeySet`, `source` (`panel`/`secret`), `panelUrl`, `panelApiKeySet`, `secretConfigured`. Chama `POST /api/v1/sessions/resolve` com `Authorization: Bearer`; usa `chancela_code`/cookie `chancela_app_session`; exige e-mail em `admins` com método `google`/`both` (senão 403) e cria sessão local em caso positivo.
- **Enquadramento:** `html()` envia `frame-ancestors 'none'`/`X-Frame-Options: DENY`; apenas `htmlPreview()` (prévia autenticada) envia `frame-ancestors 'self'`/`SAMEORIGIN`.
- **Contatos:** nome 2-120, e-mail válido, WhatsApp opcional (10-13 dígitos), serviço ≤80, mensagem 10-10.000. Status `new`, `read`, `archived`.

## 7. Assistente local e testes

- `screen list`, endpoints e fluxo em `03-produto-e-experiencia.md` §3.
- `npm run test` executa checagem de tipos + 70 testes (`redoma/cli.js test`). Cobertura inclui `integrations.test.ts` (Google preferencial/Gmail, conexões, contatos, agente/resumos, Chancela pelo painel e fallback de secrets) e verificação de enquadramento da prévia em `main.test.ts`.
- Testes usam `secrets` e `http` simulados; nenhum teste toca rede real.
- No Windows, se o `rm` falhar, use `NODE_OPTIONS="--import file:///.../patch-rm.mjs"` ao chamar `node redoma/cli.js test`.
