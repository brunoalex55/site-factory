# 04 - Implantação e operação

## 1. Pré-requisitos

- Conta Cloudflare (Workers; R2 opcional para o Moljud Research).
- Node 22+.
- Token de API Cloudflare com **Account → Workers Scripts: Edit** e **Account → Account Settings: Read**; para domínio próprio, **Zone → Workers Routes: Edit** e **Zone → Zone: Read**.
- Google Cloud com OAuth Client ID do tipo Web application (recomendado para login Google).
- Chave de API de um provedor compatível com OpenAI (opcional, para IA).

## 2. Publicar e configurar: caminhos

### A. Terminal / GitHub Actions
```bash
npm install
npm run test
npm run deploy:check   # valida build/deploy sem publicar
npm run deploy         # publica produção
```
O `.github/workflows/deploy.yml` roda testes a cada push na `main` e executa `npm run deploy` usando `CLOUDFLARE_API_TOKEN` e `CLOUDFLARE_ACCOUNT_ID` em Secrets do GitHub.

### B. Cloudflare com repositório conectado
Conecte o repositório no painel Cloudflare (Workers Builds). O build roda `npm ci`, baixa o Redoma (`preinstall`/`bootstrap`) e publica. Depois acesse `https://<endereço>/setup` para criar o primeiro administrador.

### C. Assistente local (recomendado)
```bash
npm run setup          # http://127.0.0.1:4321
```
Guia completo e explicação das telas em `03-produto-e-experiencia.md`. O assistente:
- mantém token/senhas/segredos apenas em memória;
- publica produção ou sandbox;
- pode publicar apenas Redoma + Site Factory, Site Factory + Chancela ou a stack completa da Moljud;
- valida token, endereço e DNS; gera `FACTORY_MASTER_KEY`/`FACTORY_SETUP_TOKEN`; grava secrets; chama `/setup`; testa `/healthz`; lista passos manuais.

### D. Sandbox/homologação
```bash
npm run deploy:sandbox:check   # simulação
npm run deploy:sandbox         # Worker site-factory-sandbox
npm run secret:sandbox         # gerencia secrets do sandbox
```
Usa banco, secrets e endereço próprios; produção não é alterada.

### E. Orquestrador de componentes Moljud
No assistente local, o preset escolhe os componentes: `redoma`, `site-factory`, `chancela`, `task-manager`, `finance-manager`, `moljud-research`. Cada um vira um Worker separado. Dependências: Redoma como motor; Chancela como SSO dos apps (e-mail raiz + credenciais Google `CHANCELA_GOOGLE_*`, redirect `https://<chancela>/auth/google/callback`). Depois cadastre cada app no painel do Chancela e copie a credencial `chk_...` para o respectivo Worker (`CHANCELA_API_KEY`). Moljud Research exige bucket R2 `research-files`.

## 3. Secrets do Worker

| Secret | Uso |
|---|---|
| `FACTORY_MASTER_KEY` | Cifra/decifra segredos no banco (gerada automaticamente se ausente). |
| `FACTORY_SETUP_TOKEN` | Token exigido por `/api/setup` quando configurado. |
| `CHANCELA_URL`, `CHANCELA_API_KEY` | Opcionais; login pelo Chancela (`/auth/chancela`) como fallback. O normal é configurar no BackOffice (**Conexões → Configurar Chancela**), com a chave cifrada no banco. |
| `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` | Usados pelo deploy/GitHub Actions (não pelo Worker em runtime). |

Nunca grave tokens/chaves no repositório. Chaves de IA, segredo Google, chaves de conexões e a chave do Chancela ficam cifradas no banco (AES-GCM). O Chancela é configurado principalmente pelo BackOffice; os secrets do Worker são fallback opcional.

## 4. Primeiro administrador e login Google

1. Abra `/setup` (ou conclua a tela 2 do assistente local).
2. Escolha **Google** (recomendado), **Google e senha** ou **E-mail e senha**.
3. No Google Cloud, cadastre o redirect exato `https://<endereço>/auth/google/callback`.
4. Em modo de teste, adicione os Gmails autorizados como *test users* ou publique o app.
5. Depois do primeiro admin, `/setup` é bloqueado.

**Adicionar novos Gmails:** BackOffice → **Administradores** → botão “Adicionar administrador” (modal) → informe e-mail/nome com método `Google` (sem senha). A tabela não tem a coluna “Papel” (todos são administradores). O login global deve permitir Google (aba **Conta e login**); ao salvar credenciais Google, o modo efetivo passa a ser Google por padrão.

## 5. Domínio próprio

No assistente local (tela 3) escolha subdomínio/apex e resolva conflitos DNS listados. Fora dele, configure no painel Cloudflare o domínio/rota do Worker; a aba **Domínios** do BackOffice mostra orientações/status. O domínio precisa estar na mesma conta Cloudflare; até a propagação, o endereço `workers.dev` continua funcionando.

## 6. Provedor de IA (opcional)

BackOffice → **IA e contexto**: URL base, modelo, chave cifrada, prompt, temperatura, tokens máximos e janela de contexto. O botão de teste valida a conexão. O agente público de cada site (ex.: Iris no modelo `mateus`) só responde com base no conteúdo do site e respeita tópicos bloqueados.

## 7. Operação diária

- **Cron diário:** remove sessões/OAuth expirados, tentativas antigas, visualizações com mais de 365 dias e resumos com mais de 180 dias.
- **Backup:** exporte/duplique o Durable Object SQLite pelo painel Cloudflare.
- **Contatos:** acompanhe a aba **Contatos**; status `new` → `read` → `archived`.
- **Conexões:** use “Testar” na aba **Conexões** para checar `/healthz` dos Workers Moljud vinculados. Em **Configurar Chancela** (mesma aba), salve URL e chave `chk_...`; o painel tem prioridade sobre os secrets do Worker.
- **Logs:** Observability habilitada no `wrangler.jsonc`.

## 8. Segurança e privacidade

- Senhas com PBKDF2 + sal; sessão `HttpOnly`/`SameSite`, expiração de 7 dias; bloqueio após 8 falhas por 15 min.
- Mutações administrativas exigem `X-Factory-CSRF: 1`.
- Segredos cifrados com AES-GCM e chave mestra do Worker; nunca retornam ao cliente.
- CSP restritiva, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy` e `Permissions-Policy`. A única exceção é a prévia autenticada do editor (`/api/admin/sites/:id/preview`), enviada com `X-Frame-Options: SAMEORIGIN` e `frame-ancestors 'self'` para funcionar no iframe do próprio BackOffice.
- Analytics sem cookies (sem dados pessoais); contatos só com dados enviados pelo visitante.
- Áreas privadas (`/setup`, `/admin*`) enviam `X-Robots-Tag: noindex, nofollow`.

## 9. Custos e limites

- Workers/Durable Objects: plano gratuito costuma bastar para começar; acima dos limites de requisições/armazenamento há cobrança.
- Assets estáticos e crons seguem os limites da conta.
- R2 (se usar Moljud Research) tem franquia gratuita e cobrança por uso acima dela.
- Consumo de IA é pago ao provedor escolhido; o BackOffice contabiliza tokens por chamada.

## 10. Problemas comuns

| Sintoma | Causa provável | Solução |
|---|---|---|
| `access_denied` no Google | Gmail fora dos usuários de teste ou app não publicado. | Adicione o Gmail como test user no Google Cloud e como administrador no BackOffice. |
| `redirect_uri_mismatch` | Redirect diferente do cadastrado. | Use exatamente `https://<endereço>/auth/google/callback`. |
| “Gmail não cadastrado” | Login Google sem administrador correspondente. | Aba Administradores → adicionar com método Google. |
| Botão Google não aparece | Sem Client ID/Secret salvos ou modo forçado em senha. | Conta e login → salvar credenciais Google e modo Google/Ambos. |
| Falha no teste `/healthz` da conexão | URL errada, chave inválida ou Worker offline. | Confira URL base, chave `chk_...` e teste novamente. |
| Chancela recusa credencial | Chave `chk_...` inválida, ausente ou endereço não cadastrado como site do app. | Em Conexões → **Configurar Chancela**, salve a URL/chave corretas e cadastre a URL do Worker no Chancela; verifique se o admin permite Google/Chancela. |
| `/setup` redireciona | Já existe administrador. | Entre em `/admin/login`. |
| Site real substituído | Há site principal publicado. | Despublique ou remova a marcação de principal. |
| Erro de token Cloudflare no assistente | Permissões insuficientes. | Recrie o token com as permissões listadas. |
| Deploy sem segredos no GitHub | Secrets ausentes no repositório. | Configure `CLOUDFLARE_API_TOKEN` e `CLOUDFLARE_ACCOUNT_ID`. |

## 11. Checklist de entrada no ar

- [ ] `npm run test` passa.
- [ ] Worker publicado (produção ou sandbox) e `GET /healthz` responde `{ ok: true }`.
- [ ] Primeiro administrador criado; `/setup` bloqueado.
- [ ] Redirect Google cadastrado e login Google testado com um Gmail autorizado.
- [ ] Site real ou site principal visível em `/`; assets e ícones carregando.
- [ ] Contato de teste aparece na aba Contatos.
- [ ] Conexões Moljud (se houver) testadas em `/healthz`.
- [ ] Chancela configurado pelo painel (se desejado) e login de entrada testado.
- [ ] Domínio próprio configurado (se desejado).
- [ ] Nenhum segredo em `git status`/arquivos.
