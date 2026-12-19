# 04 — Implantação e operação

[Índice](../../README.md) · [English](../en/04-deployment-and-operations.md) · Anterior: [Produto e experiência](03-produto-e-experiencia.md) · Próximo: [Referência técnica](05-referencia-tecnica.md)

## 1. Pré-requisitos

| Item | Necessidade |
|---|---|
| Conta Cloudflare | Gratuita já serve para começar (Workers, Durable Objects SQLite e cron) |
| Conta GitHub | O repositório `site-factory` é **privado** |
| Node.js | 22.18 ou mais novo, apenas no seu computador |
| Git | Necessário no computador/CI para o bootstrap baixar `redoma/` e `deps/` (o repositório não os versiona) |
| Domínio (opcional) | Qualquer domínio já hospedado na Cloudflare (ex.: `exemplo.com`); sem domínio, use `*.workers.dev` |
| Conta Google Cloud (opcional) | Só para login com Google |
| Provedor de IA (opcional) | OpenAI, OpenRouter, Groq ou compatível; só para o agente construtor |

> **Importante:** nunca cole tokens ou chaves em arquivos do repositório, prints, issues ou conversas. Tokens que já foram expostos devem ser revogados e substituídos.

## 2. Token da Cloudflare

1. Entre em `https://dash.cloudflare.com` com a conta dona do domínio.
2. Abra **My Profile → API Tokens → Create Token**.
3. Use o modelo **Edit Cloudflare Workers** (cobre publicar o Worker e rotas) ou monte um token com:
   - Account → **Workers Scripts: Edit** (obrigatório para publicar e gravar secrets do Worker);
   - Account → **Account Settings: Read** (obrigatório para validar a conta);
   - Zone → **Workers Routes: Edit** (opcional, para vincular domínio próprio);
   - Zone → **Zone: Read** (opcional, para o assistente localizar zonas e registros DNS).
4. Copie o valor uma única vez e guarde em lugar seguro (gerenciador de senhas).
5. O **Account ID** aparece na URL do painel (`dash.cloudflare.com/<account-id>/...`) ou em **Workers & Pages**; o assistente também o descobre pelo token.

Esse token **não** é a Global API Key e **não** deve ser usado em lugar nenhum além do assistente local ou dos Secrets do GitHub.

## 3. Publicar e configurar: duas formas equivalentes

O projeto pode ser **publicado e configurado de duas formas**, e o configurador mostra sempre um **radio button de ambiente** para deixar claro onde está rodando:

| Ambiente (radio) | Onde roda | Como publica | Onde configura | Como trata segredos |
|---|---|---|---|---|
| **Local (localhost)** | Assistente Node em `127.0.0.1:4321` no seu computador (`node sandbox/setup.ts`) | Valida o token Cloudflare, faz o deploy e grava os secrets do Worker via API | Nas telas do assistente e depois no `/admin` | Credenciais só em memória durante o assistente; nunca em arquivos do repositório |
| **Cloudflare (Create Application)** | Worker já publicado pela Cloudflare a partir do repositório conectado | Cloudflare executa `npm ci`/`npm run deploy` (o build baixa o Redoma) | Página `/setup` do próprio Worker e depois no `/admin` | Segredos do Worker você cadastra no painel da Cloudflare; `/setup` não pede token Cloudflare |

O ambiente selecionado **não muda o que dá para configurar** (administrador, login por senha e/ou Google, sites, agente de IA etc.): tudo fica em SQLite no Durable Object (ou no banco local em desenvolvimento). O radio só adapta as instruções, os campos e o caminho de publicação.

### A. Publicar pelo terminal/GitHub Actions (ambiente Local)

No repositório, em **Settings → Secrets and variables → Actions**, crie:

| Nome | Conteúdo |
|---|---|
| `CLOUDFLARE_API_TOKEN` | Token criado na seção 2 |
| `CLOUDFLARE_ACCOUNT_ID` | ID da conta Cloudflare |

O repositório já inclui `.github/workflows/deploy.yml` com o fluxo abaixo (também disponível em **Actions → deploy → Run workflow**):

```yaml
name: deploy
on:
  push:
    branches: [main]
  workflow_dispatch:
jobs:
  deploy:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: "22"
      - run: npm ci
      - run: npm run test
      - run: npm run deploy
        env:
          CLOUDFLARE_API_TOKEN: ${{ secrets.CLOUDFLARE_API_TOKEN }}
          CLOUDFLARE_ACCOUNT_ID: ${{ secrets.CLOUDFLARE_ACCOUNT_ID }}
```

Cada push na `main` roda os testes do Redoma e só então publica. O `npm ci` executa o `preinstall` (`scripts/bootstrap.mjs`), que baixa `redoma/` e `deps/` do repositório público `Moljud-Open-Source/Redoma` antes de instalar as dependências.

### B. Publicar pela Cloudflare com o repositório conectado (ambiente Cloudflare / Create Application)

No painel da Cloudflare, em **Workers & Pages → Create → Connect to Git** (Create Application), escolha o repositório privado `site-factory` e mantenha o comando de deploy sugerido (`npm run deploy`). O Cloudflare executa `npm ci` — o `preinstall` (`scripts/bootstrap.mjs`) baixa `redoma/` e `deps/` do repositório público do Redoma — e depois roda os checks/testes antes de publicar. Nada precisa ser executado no seu computador.

Depois do primeiro deploy, abra `https://<endereço>/` (ou `/setup`) para criar o primeiro administrador. A página `/setup` usa o radio **Cloudflare (Create Application)** marcado e explica onde cadastrar os secrets do Worker no painel da Cloudflare. Ela grava a configuração no banco SQLite do próprio Worker já publicado, sem pedir token da Cloudflare no navegador. Se você preferir o assistente local depois, o caminho do terminal continua funcionando.

### C. Publicar e configurar pelo assistente local (ambiente Local)

```bash
npm install   # baixa o Redoma (redoma/ e deps/) via preinstall e instala as dependências
npm run test
npm run setup   # equivalente a node sandbox/setup.ts; abre o assistente em http://127.0.0.1:4321
```

O assistente tem o radio **Local (localhost)** marcado por padrão e pergunta: token Cloudflare/Account ID, como entrar no painel (e-mail e senha ou Google), endereço do painel e resumo antes de publicar. Para deploy sem interface (usado pelo assistente a partir do ambiente selecionado):

```bash
npm run deploy
```

Para rodar sem login interativo:

```powershell
$env:CLOUDFLARE_API_TOKEN = "<token>"
$env:CLOUDFLARE_ACCOUNT_ID = "<account-id>"
npm run deploy
```

O endereço inicial será `https://site-factory.<seu-subdominio>.workers.dev`.

### D. Worker separado de sandbox/homologação (opcional, recomendado)

Além do Worker de produção `site-factory`, o projeto tem um destino de deploy separado para testes e homologação:

```bash
npm run deploy:sandbox:check                    # simula a publicação (dry-run), não publica
npm run deploy:sandbox                          # publica no Worker separado site-factory-sandbox
npm run deploy:sandbox -- --name meu-worker-testes
npm run deploy:sandbox -- --dry-run             # o mesmo que deploy:sandbox:check
npm run secret:sandbox -- list                  # lista os secrets do sandbox
npm run secret:sandbox -- set FACTORY_MASTER_KEY
npm run secret:sandbox -- set FACTORY_SETUP_TOKEN
npm run secret:sandbox -- remove NOME
```

O nome padrão é derivado do Worker de produção com o sufixo `-sandbox` (também pode ser definido por `FACTORY_SANDBOX_WORKER_NAME`). O script usa o mesmo código, build e `wrangler.jsonc` do projeto e muda apenas o nome do Worker publicado; antes de publicar, roda as checagens do Redoma (`deploy:check`, dispensáveis só com `-- --skip-checks`). O valor de cada secret é pedido pelo Wrangler no terminal/entrada padrão e nunca é passado como argumento nem gravado em arquivo do repositório.

Depois do primeiro deploy de sandbox, cadastre os secrets próprios dele (`FACTORY_MASTER_KEY` próprio; `FACTORY_SETUP_TOKEN` opcional) e abra `https://<endereço-do-sandbox>/setup` para criar o primeiro administrador do sandbox.

**Por que isso é bom:**

- **Isolamento real de dados e segredos:** na Cloudflare cada nome de Worker tem o seu próprio Durable Object SQLite, os seus próprios secrets, o seu próprio endereço (`https://site-factory-sandbox.<seu-subdominio>.workers.dev`), administradores, sites, sessões e analytics. Testar no sandbox não arrisca o banco nem os segredos de produção.
- **Testes de ponta a ponta sem medo:** dá para validar deploy, `/setup`, login, Google OAuth e mudanças de schema/migrações em um ambiente igual ao de produção, sem tocar nos dados reais.
- **Sem VPS e sem novo repositório:** continua sendo um Worker Cloudflare do mesmo projeto, publicado pelo mesmo fluxo; os limites do plano gratuito continuam sendo os da sua conta Cloudflare.
- **Pode usar só `workers.dev`:** não precisa de domínio adicional para testar.

**Cuidados:**

- O rádio de ambiente da seção 3 define como você configura (Local × Cloudflare Create Application); o Worker de sandbox é um destino de deploy à parte. Produção continua sendo `npm run deploy`.
- Para testar código ainda experimental, rode `npm run deploy:sandbox` a partir da branch/worktree que contém esse código (por padrão o script publica o conteúdo do diretório atual).
- No Google Cloud, cadastre também `https://<endereço-do-sandbox>/auth/google/callback`.
- O script recusa publicar se `wrangler.jsonc` declarar R2 (`r2_buckets`), pois o mesmo bucket seria compartilhado com a produção; no MVP não há R2. Se o app passar a usar arquivos, o sandbox precisará de um bucket próprio.
- Secrets do sandbox são independentes: trocar ou revogar um no sandbox não afeta a produção (e vice-versa). Para isolamento total, use uma `FACTORY_MASTER_KEY` só do sandbox; ela só precisa ser estável dentro dele.
- O assistente local reutiliza as mesmas funções de escolha de nome/destino e oferece a opção **Sandbox / homologação** na tela 1; o caminho pelos comandos acima continua disponível e o assistente nunca usa o mesmo nome da produção.

### E. Orquestrador de componentes Moljud (opcional)

O assistente local (`npm run setup`) também funciona como **orquestrador de componentes Moljud**: nele você escolhe quais componentes da stack publicar e o assistente conduz clone, instalação, deploy, secrets e health check de cada um. É **opcional**: publicar apenas **Redoma (motor) + Site Factory** continua funcionando exatamente como descrito nas seções A a D; quem não escolhe outros componentes não muda nada no fluxo atual.

**Catálogo de componentes e presets**

| Componente | Papel | Dependências / observações |
|---|---|---|
| **Redoma** (motor) | Motor compartilhado do Site Factory e base dos demais componentes | Incluído automaticamente como motor sempre que qualquer componente é selecionado |
| **Site Factory** | Este repositório: painel `/admin`, sites e analytics | Depende do Redoma; mantém criação de administrador e vínculo de domínio pelo assistente |
| **Chancela** | Login/SSO central dos apps Moljud | **Obrigatório** para task-manager, finance-manager e moljud-research; login via Google OAuth |
| **task-manager** | Gestão de tarefas | Depende do Chancela (SSO) |
| **finance-manager** | Gestão financeira | Depende do Chancela (SSO); aceita `RESEND_API_KEY` opcional para e-mail |
| **moljud-research** | Pesquisa/arquivos | Depende do Chancela (SSO); exige R2 com bucket `research-files` |

Presets disponíveis na tela de escolha:

- **Somente Redoma + Site Factory** — fluxo padrão, sem os demais componentes.
- **Site de consultoria + Chancela** — Site Factory (para o site editorial de consultoria) e Chancela.
- **Stack completa da Moljud** — todos os componentes.
- **Personalizado** — o usuário marca/desmarca componentes; dependências obrigatórias (Chancela e Redoma) são incluídas e exibidas automaticamente.

**Regras de publicação**

- Cada repositório é publicado como **Worker separado** (nunca monorepo nem cópia de código), com **URL, banco Durable Object/SQLite e secrets próprios**. Alterar ou republicar um componente não compartilha banco nem segredos com os outros.
- A ordem de publicação é **topológica**: o Chancela é publicado antes dos apps que dependem dele; o Redoma é tratado como motor e incluído automaticamente.
- O Site Factory pode ser publicado sozinho (preset “Somente Redoma + Site Factory”) ou junto com o restante da stack.

**Fluxo por componente**

Para cada componente selecionado, o assistente executa e registra as etapas:

1. **Clone** do repositório em `.data/orchestrator/<componente>/` — pasta local **ignorada pelo Git** (nada é versionado no repositório do Factory).
2. **`npm install`** no clone, baixando dependências (e o Redoma via bootstrap quando aplicável).
3. **Ajuste do nome do Worker** quando necessário (`npm run rename`), para não colidir com Workers existentes.
4. **`npm run deploy`** para publicar o Worker desse componente.
5. **Gravação de secrets via API da Cloudflare** (secrets do Worker daquele componente).
6. **Health check** em `GET /healthz` do endereço publicado, com resultado verde/vermelho por componente.

O **Site Factory** mantém o comportamento já documentado: o assistente cria o primeiro administrador (`POST /api/setup`) e tenta vincular o domínio personalizado escolhido, exatamente como nas seções A a D.

**Secrets e integrações**

| Onde | Nome | Para quê |
|---|---|---|
| Chancela | `CHANCELA_INTERNAL_AUTH_TYPE` | Tipo de autenticação interna do Chancela |
| Chancela | `CHANCELA_GOOGLE_CLIENT_ID` | Client ID do OAuth Google usado no login do Chancela |
| Chancela | `CHANCELA_GOOGLE_CLIENT_SECRET` | Client Secret do OAuth Google do Chancela |
| Chancela | `CHANCELA_FIRST_ROOT_EMAIL` | E-mail root inicial que entra via Google OAuth |
| Apps (task-manager, finance-manager, moljud-research) | `CHANCELA_URL` | URL pública do Worker do Chancela |
| Apps | `CHANCELA_API_KEY` | Credencial `chk_…` criada no painel do Chancela para cada app |
| finance-manager (opcional) | `RESEND_API_KEY` | Envio de e-mail via Resend |
| moljud-research | Bucket R2 `research-files` | Armazenamento de arquivos do research (exigência do app) |

- O assistente coleta os valores em memória e grava os secrets diretamente no Worker pela **API/secrets da Cloudflare**. **Nada é gravado em arquivos do repositório**; os clones ficam apenas em `.data/orchestrator/`, que é ignorado pelo Git.
- O **login do Chancela é via Google OAuth**: as credenciais Google (Client ID/Secret) precisam ser criadas manualmente no Google Cloud. O assistente não cria projetos, credenciais nem usuários no Google Cloud.
- O **Moljud Research exige R2**, com o bucket `research-files` criado e ativado na conta Cloudflare. O assistente não cria nem ativa o bucket.

**Tolerância a falhas e retomada**

- O progresso é mostrado **por componente e por etapa** (clone, instalação, deploy, secrets, health check).
- Uma falha fica **isolada no componente**: o que já foi publicado não é desfeito nem apagado, e os demais componentes seguem o fluxo quando possível (respeitando dependências).
- O botão **“Retomar publicação”** reaproveita as etapas já concluídas (clone, deploy, secrets etc.) e continua apenas do ponto pendente, sem refazer tudo.
- No final, o assistente mostra o **resultado por componente** (status, endereço e health check) e um **checklist de passos manuais** com o que ainda depende do usuário.

**Passos manuais inevitáveis**

O orquestrador **não automatiza** o painel do Chancela nem o Google Cloud. Depois do deploy, ainda é manual:

1. Entrar no **Chancela** com o e-mail root via **Google OAuth** (concluindo o consentimento no Google).
2. No painel do Chancela, cadastrar os **apps/sites** (task-manager, finance-manager, moljud-research e, se usado, o próprio Site Factory como site) e **copiar a credencial `chk_…`** de cada um.
3. Gravar `CHANCELA_API_KEY` nos Workers dos apps — pelo assistente (informando a credencial) ou pelos secrets da Cloudflare — e garantir `CHANCELA_URL` correto em cada app.
4. Criar e ativar o **bucket R2 `research-files`** para o moljud-research.
5. No Site Factory, entrar em `/admin` e criar o **site editorial** (modelo **Consultoria editorial** ou **Consultoria**) com o conteúdo desejado.

O restante já é feito pelo assistente: clone, install, rename quando necessário, deploy dos Workers, gravação de secrets e health check `/healthz` por componente.

## 4. Segredos do Worker

| Nome | Para quê | Onde fica | Quem define |
|---|---|---|---|
| `CLOUDFLARE_API_TOKEN` | Publicar pelo GitHub Actions | GitHub Secrets | Você (painel do GitHub) |
| `CLOUDFLARE_ACCOUNT_ID` | Identificar a conta no deploy | GitHub Secrets | Você |
| `FACTORY_MASTER_KEY` | Criptografar/descriptografar credenciais guardadas no banco (IA e Google) | Secret do Worker | Assistente local (gera aleatório) ou você (painel da Cloudflare no modo Create Application) |
| `FACTORY_SETUP_TOKEN` | Proteger a criação do primeiro administrador | Secret do Worker | Assistente local (gera aleatório) ou você |
| `ai_api_key_enc` | Chave do provedor de IA, cifrada com AES-GCM | Banco (`settings`) | Backoffice → IA e contexto |
| `google_client_secret_enc` | Client Secret do Google OAuth, cifrado | Banco (`settings`) | Assistente/Configurações |

Nenhum deles vai para o repositório. O assistente local usa o token da Cloudflare apenas em memória; ao final, você pode revogá-lo se não for usar o GitHub Actions.

**Atenção à chave mestra:** se `FACTORY_MASTER_KEY` for perdida ou trocada, as credenciais cifradas no banco (IA e Google) deixam de ser legíveis e precisam ser cadastradas de novo. Guarde-a no seu gerenciador de senhas.

## 5. Primeiro administrador

- **No assistente local (ambiente Local):** ele gera os secrets, cria o administrador e, se você escolheu Google, salva Client ID/Secret cifrados; ao final abre `/admin`.
- **No modo Cloudflare (Create Application):** publique o Worker, cadastre `FACTORY_MASTER_KEY` (e opcionalmente `FACTORY_SETUP_TOKEN`) em **Workers & Pages → site-factory → Settings → Variables and Secrets**, abra `https://<endereço>/setup` e crie o administrador por e-mail e senha e/ou Google. Se `FACTORY_SETUP_TOKEN` estiver definido, a criação exige o token; sem ele, `/setup` funciona só enquanto não existir administrador e depois fica bloqueado.

Depois de criado o primeiro administrador, `/setup` nunca mais cria outro. Em **Configurações → Administradores** o administrador pode adicionar outros escolhendo o método de login de cada um (senha, Google ou ambos), remover (nunca a si mesmo nem o último) e redefinir senhas. O método global em **Configurações → Conta e login** define o que aparece em `/admin/login` (senha, Google ou ambos), e cada administrador só entra pelos métodos permitidos no seu cadastro.

## 6. Domínio próprio

| Cenário | O que fazer |
|---|---|
| **`workers.dev`** | Nada; já funciona com HTTPS |
| **Subdomínio** (ex.: `factory.exemplo.com`) | Painel Cloudflare → **Workers & Pages → site-factory → Settings → Domains & Routes → Add → Custom Domain**; informe o subdomínio. A Cloudflare cria o DNS e o certificado. Pelo assistente, isso é feito via API se o token tiver permissão |
| **Domínio principal** (`exemplo.com`) | Mesmo caminho, usando o domínio raiz. Antes, verifique em **DNS → Records** se há registros (`A`, `AAAA`, `CNAME`) apontando para outro site; o assistente lista o que encontrou e pede confirmação. A Cloudflare só vincula o domínio ao Worker se os registros conflitantes forem removidos/substituídos |
| **Domínio fora da Cloudflare** | É preciso adicionar o domínio à Cloudflare (plano gratuito) e trocar os nameservers no registrador; até propagar, use `workers.dev` |

O mesmo Worker atende painel (`/admin`), sites (`/s/<slug>`) e site principal (`/`), em qualquer um dos endereços vinculados.

Para que um site criado use um domínio exclusivo no futuro, será necessário configurar o domínio no Worker e associar o hostname ao site no banco (evolução prevista; no MVP os sites ficam em `/s/<slug>` e um principal em `/`).

## 7. Login com Google (opcional)

1. Abra `https://console.cloud.google.com` e crie/selecione um projeto.
2. Em **APIs & Services → OAuth consent screen**, configure a tela de consentimento (tipo externo, dados básicos). Em teste, adicione seu e-mail como usuário de teste.
3. Em **Credentials → Create credentials → OAuth client ID → Web application**.
4. Em **Authorized redirect URIs**, adicione exatamente:
   `https://<endereço-escolhido>/auth/google/callback`
5. Copie **Client ID** e **Client Secret**.
6. Informe-os na Tela 2 do assistente (opção “Login com Google”) ou depois em **Configurações → Conta e login** no backoffice.
7. Entre por `https://<endereço>/admin/login` → **Entrar com Google**. O e-mail autenticado precisa ser o do administrador cadastrado.

O login global pode ser só Google, só senha ou ambos (**Configurações → Conta e login**); administradores cadastrados como Google usam o botão, e o login por senha fica disponível para os administradores com senha quando o método global permitir. Para o callback funcionar com outro endereço/domínio, cadastre o novo URI no Google Cloud. O endereço de retorno é único (`/auth/google/callback`) para administradores.

## 8. Provedor de IA (opcional)

No backoffice, **IA e contexto → Conexão com IA**:

| Provedor | URL base (preset) | Modelo de exemplo |
|---|---|---|
| OpenAI | `https://api.openai.com/v1` | `gpt-4o-mini` |
| OpenRouter | `https://openrouter.ai/api/v1` | escolha um modelo do catálogo |
| Groq | `https://api.groq.com/openai/v1` | escolha um modelo do catálogo |
| Personalizado | URL do serviço compatível com `/chat/completions` | conforme o serviço |

Salve a chave, clique em **Testar conexão** e ajuste prompt/modelo/contexto. O `FACTORY_MASTER_KEY` precisa existir; sem ele a chave não é gravada.

## 9. Segurança e privacidade (LGPD)

- **Senhas de administradores:** hash PBKDF2-SHA256, sal aleatório por conta, nunca texto puro.
- **Sessões:** token aleatório de 32 bytes; banco guarda SHA-256; cookie `HttpOnly; Secure (em HTTPS); SameSite=Lax`; expiração de 7 dias; logout revoga. Sessão de administrador usa `Path=/`.
- **Força bruta:** 8 falhas por e-mail bloqueiam temporariamente; mensagens não revelam se o e-mail existe.
- **CSRF:** `X-Factory-CSRF: 1` obrigatório em mutações; `Origin` conferido quando presente.
- **XSS:** saída HTML escapada; URLs validadas; sem `innerHTML` com conteúdo de usuário no painel.
- **Cabeçalhos e indexação:** respostas HTML levam CSP restritiva (`default-src 'none'`, scripts só do próprio domínio), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy` e `Permissions-Policy`; `/setup`, login e painel enviam `X-Robots-Tag: noindex, nofollow` e `robots.txt` bloqueia `/admin`, `/api`, `/setup` e `/auth`.
- **Segredos no banco:** AES-GCM 256 bits; chave derivada via SHA-256 de `FACTORY_MASTER_KEY`; IV aleatório de 12 bytes por valor; nunca devolvidos pela API. Inclui chave de IA e Client Secret do Google.
- **IA:** apenas o briefing, nome/modelo e instruções são enviados ao provedor; nenhuma chave de Cloudflare ou dado de administrador é enviada.
- **Analytics:** sem cookies, sem IP armazenado, sem scripts de terceiros; guarda site, caminho, dia, país, dispositivo e domínio referenciador; retenção de 365 dias com limpeza por cron.
- **Dados:** ficam no SQLite do Durable Object na conta Cloudflare do titular. O operador é o controlador dos dados; visitantes podem ser informados em uma página de privacidade do site publicado (recomendado para produção).
- **Exclusão:** excluir um site remove o registro e suas visualizações; exclusão de conta de administrador sob solicitação é feita pelo painel (evolução).

## 10. Operação diária

- **Cron diário (03:00 UTC):** remove sessões expiradas, tentativas antigas, estados OAuth vencidos e visualizações com mais de 365 dias.
- **Logs:** Cloudflare → Workers & Pages → site-factory → Logs. O app não registra segredos; erros de IA são gravados sem a chave.
- **Backup:** em produção os dados ficam no Durable Object. O MVP ainda não tem exportação automática; antes de mudanças grandes, faça exportação/backup pelo painel da Cloudflare ou rotina própria (backup/restauração estão no roadmap). Em desenvolvimento local, `.data/` e `.dev.vars` ficam fora do Git e `.data/` é o que se copia para backup.
- **Atualizações:** o repositório guarda só o Factory; o motor Redoma é baixado no `npm install`/`npm ci` (bootstrap) e atualizado por `npm run update` (decisão do usuário). Ver [Repositórios, versões e atualizações](06-repositorios-e-atualizacoes.md).
- **Rotação de segredos:** trocar o token da Cloudflare ou a chave de IA pelo painel/assistente não exige alteração de código; trocar `FACTORY_MASTER_KEY` exige recadastrar as credenciais cifradas (IA e Google).

## 11. Custos e limites

| Recurso | Plano gratuito | Observação |
|---|---|---|
| Requisições | 100.000/dia | Suficiente para dezenas de milhares de visitas mensais |
| CPU | 10 ms por requisição | Login usa PBKDF2; geração de site espera rede |
| Cron Triggers | 5 por conta | Usamos 1 (03:00 UTC) |
| SQLite (Durable Object) | 5 GB de armazenamento | Limpeza automática de analytics antigo |
| R2 (arquivos) | Precisa ativar e pode exigir cartão | **Não usado no MVP** |
| IA | Pago pelo provedor | Variável conforme modelo e uso; acompanhe em IA e contexto |

## 12. Problemas comuns

| Sintoma | Causa provável | Solução |
|---|---|---|
| Deploy falha com “No Cloudflare credentials” | Token/Account ID ausentes no ambiente ou Secrets | Conferir `CLOUDFLARE_API_TOKEN` e `CLOUDFLARE_ACCOUNT_ID`; no Actions, ver Settings → Secrets |
| Token inválido no assistente | Token copiado incompleto ou revogado | Gerar novo token em API Tokens; conferir escopos |
| Deploy “não autorizado” em domínio | Token sem Workers Routes/DNS | Adicionar permissões ou vincular o domínio pelo painel |
| `FACTORY_MASTER_KEY` ausente ao salvar chave de IA | Secret não cadastrado no Worker | `npm run secret set FACTORY_MASTER_KEY` (local) e cadastrar no painel Cloudflare para produção; ou usar o assistente |
| “Chave de IA recusada” | Chave errada, revogada ou sem crédito | Salvar nova chave; conferir créditos no provedor |
| “Modelo ou endereço não encontrado” | URL base ou modelo incorretos | Conferir preset (deve terminar em `/v1`, sem `/chat/completions`) e nome do modelo |
| 429 ao entrar | 8 tentativas erradas | Aguardar 15 minutos ou usar o e-mail/senha corretos |
| Site em `/s/<slug>` dá 404 | Site ainda é rascunho | Abrir no painel e clicar em Publicar |
| Domínio principal mostra site antigo | Registro DNS conflitante | Remover/substituir o registro e vincular o Custom Domain ao Worker |
| `/setup` bloqueado | Já existe administrador | Entrar por `/admin/login`; recuperação de senha administrativa ainda é evolução (definir senha via banco não é suportado) |
| `npm install` não baixa `redoma/` e `deps/` | Git ausente, sem internet ou `updateFrom` inválido | Instalar Git, conferir a conexão e `package.json` → `redoma.updateFrom`; rodar `npm run bootstrap` |
| Testes no Windows falham com `EPERM` na pasta temporária | Limpeza do runtime local no Windows (Redoma) | Problema conhecido do motor no Windows; reportar/atualizar Redoma; testes do app ainda rodam antes da limpeza |
| Orquestrador falha ao clonar componente | Git ausente no computador ou sem internet | Instalar Git, conferir a conexão e clicar em **Retomar publicação** |
| Orquestrador falha ao publicar só um Worker | Token Cloudflare sem permissão **Workers Scripts: Edit** naquele Worker/conta | Conferir escopos do token e Account ID; gerar novo token se preciso e usar **Retomar publicação** |
| App não sobe porque “Chancela não publicado” | Dependência fora de ordem: app tentou subir sem o Chancela no ar | Publicar o Chancela primeiro; o assistente respeita a ordem topológica — usar **Retomar publicação** |
| moljud-research falha por R2 ausente | Bucket `research-files` não criado/ativado na Cloudflare | Criar e ativar o bucket R2 `research-files` e retomar a publicação |
| App recebe 401/403 do Chancela | Credencial `chk_…` não cadastrada no painel do Chancela ou `CHANCELA_API_KEY` errada/ausente | Cadastrar o app no painel do Chancela, copiar a credencial `chk_…` e gravá-la no Worker do app (ou informar no assistente) |
| Publicação parou no meio (rede, deploy ou health check) | Falha isolada em um componente | O que já foi publicado permanece no ar; clicar em **Retomar publicação** para reaproveitar as etapas concluídas |

## 13. Checklist de entrada no ar

- [ ] Repositório privado criado e com código/docs enviados
- [ ] `npm install` concluído com `redoma/` e `deps/` baixados (bootstrap) e `npm run test` verde
- [ ] Token Cloudflare com escopos necessários e Account ID nos Secrets do GitHub
- [ ] `FACTORY_MASTER_KEY` e `FACTORY_SETUP_TOKEN` cadastrados no Worker
- [ ] Administrador criado e login testado
- [ ] Deploy automático testado (push → Actions verde)
- [ ] Endereço escolhido testado (`/healthz` e `/admin`)
- [ ] Primeiro site criado, pré-visualizado e publicado
- [ ] Agente de IA (se usado) com chave salva, testada e contexto ajustado
- [ ] Analytics conferido após abrir o site publicado
- [ ] Domínio (se usado) vinculado e HTTPS ativo
- [ ] Tokens expostos anteriormente revogados
- [ ] (Opcional) Componentes Moljud escolhidos no orquestrador e publicados como Workers separados, com health check `/healthz` verde por componente
- [ ] (Opcional) Chancela publicado, root Google configurado (`CHANCELA_FIRST_ROOT_EMAIL`) e apps cadastrados com credencial `chk_…` gravada em `CHANCELA_API_KEY` + `CHANCELA_URL` nos Workers
- [ ] (Opcional) Bucket R2 `research-files` criado/ativado para o moljud-research e `RESEND_API_KEY` definido no finance-manager se usado
- [ ] (Opcional) Site editorial (**Consultoria editorial** ou **Consultoria**) criado e publicado no `/admin`
