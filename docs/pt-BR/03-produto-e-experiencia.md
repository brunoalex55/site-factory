# 03 - Produto, configurador e experiência

Este documento é o **guia passo a passo** e a **explicação completa do configurador** (assistente local + `/setup`), além das telas do BackOffice.

## 1. Duas formas de configurar

| Modo | Quando usar | Onde roda |
|---|---|---|
| **Local (localhost)** | Publicar pelo terminal/computador com token Cloudflare. | `npm run setup` → `http://127.0.0.1:4321` |
| **Cloudflare (Create Application)** | Repositório conectado no painel Cloudflare; Worker já publicado. | `/setup` no endereço publicado |

O radio de ambiente aparece nas duas telas. No modo Local, o assistente valida o token e publica; no modo Cloudflare, o build da Cloudflare publica e a configuração de admin/Google ocorre em `/setup`.

## 2. Guia passo a passo

### 2.1 Preparar o projeto
```bash
npm install          # baixa redoma/ + deps/ e instala dependências
npm run test         # tipos + 68 testes
```
Requisitos: Node 22+, conta Cloudflare e (recomendado) um OAuth Client Google.

### 2.2 Escolher o caminho de publicação
**A) Terminal / assistente local**
```bash
npm run setup        # abre http://127.0.0.1:4321
```
1. **Tela 1 – Cloudflare:** informe o API Token (Account → Workers Scripts: Edit; Account Settings: Read; para domínio próprio também Zone → Workers Routes: Edit e Zone: Read) e Account ID opcional. Escolha **Produção** ou **Sandbox/homologação**. Escolha o conjunto de componentes (ver seção 3.3) e, se quiser, integrações.
2. **Tela 2 – Login:** e-mail do administrador principal e forma de entrar (`Google` recomendado ou `E-mail e senha`). No modo Google, cole Client ID/Secret e cadastre o redirect exibido no Google Cloud.
3. **Tela 3 – Endereço:** endereço `*.workers.dev`, subdomínio seu ou domínio principal. “Testar endereço” valida zonas/DNS e lista conflitos antes de substituir.
4. **Tela 4 – Resumo e publicação:** revise tudo e clique em publicar. O assistente gera `FACTORY_MASTER_KEY` e `FACTORY_SETUP_TOKEN` em memória, grava secrets, publica cada Worker, cria o administrador e mostra o checklist de passos manuais (Chancela, chaves `chk_...`, R2).
   - Nada é gravado em arquivos do repositório; fechar o assistente descarta segredos da memória.
   - Se a publicação falhar, use **Retomar publicação** (idempotente por componente/passo).

**B) GitHub Actions ou Cloudflare conectada**
```bash
npm run deploy:check   # simula
npm run deploy         # publica produção
```
No painel da Cloudflare, o push na `main` (ou o build conectado) publica o Worker. Cadastre os secrets do Worker e abra `https://<endereço>/setup`.

### 2.3 Criar o primeiro administrador e configurar Google
1. Em `/setup`, informe e-mail, nome, método (`Google` recomendado, `Google e senha` ou `E-mail e senha`) e, se aplicável, Client ID/Secret do Google OAuth.
2. No Google Cloud, crie um **OAuth Client ID (Web application)** e cadastre exatamente:
   `https://<seu-endereço>/auth/google/callback`
3. Se o app Google estiver em modo de teste, adicione os Gmails autorizados como **test users**; caso contrário o Google retorna `access_denied`.
4. Crie o administrador. O `/setup` é bloqueado após o primeiro admin (e pode exigir `FACTORY_SETUP_TOKEN`).

### 2.4 Usar o BackOffice
Acesse `/admin`. Abas disponíveis:

| Aba | Para quê |
|---|---|
| **Início** | Contadores (sites, publicados, visitas 30d), checklist e atalhos. |
| **Sites** | Criar por modelo/briefing, editar com prévia ao vivo, gerar com IA, publicar, promover a principal, excluir. |
| **Conexões** | Vincular Workers Moljud/outros, guardar chave cifrada, testar `/healthz`, abrir link. |
| **Contatos** | Ver solicitações recebidas (nome, e-mail, WhatsApp, serviço, mensagem) e marcar como novo/lido/arquivado ou excluir. |
| **Analytics** | Visualizações por período, site, página, dispositivo e país (sem cookies). |
| **Administradores** | Adicionar Gmail autorizado (método `google` **sem senha**), editar método/papel, remover. |
| **Conta e login** | Dados do administrador, método global de login, credenciais Google, trocar senha, sair. |
| **Domínios** | Orientações e status do endereço/domínio do Worker. |
| **IA e contexto** | Chave de IA cifrada, provedor/modelo, prompt, temperatura, janela de contexto e consumo. |

### 2.5 Liberar um novo Gmail (sem senha)
1. Aba **Administradores** → informe e-mail Gmail e nome.
2. Mantenha o método **Google** (não peça senha). Se o login global estiver em “Senha”, mude em **Conta e login** para Google/Ambos com credenciais Google salvas.
3. A pessoa entra em `/admin/login` com “Entrar com Google”. No primeiro acesso o `google_sub` é vinculado.
4. Se aparecer “não cadastrado”, confirme que o e-mail está na lista de administradores e, em modo de teste Google, que é usuário de teste. Erros do Google (`access_denied`, `redirect_uri_mismatch`) são traduzidos em orientação.

### 2.6 Publicar o site real e outros sites
- Sem site principal publicado, `/` já exibe o site real do Mateus (Home, Carreira, Projetos, Serviços, Chatbot e Contato em `versions/pt` e `versions/en`).
- Para sobrescrever `/`, crie um site no modelo desejado e clique em **Publicar** e **Tornar principal**. Para voltar ao site real, despublice ou remova a marcação principal.
- `POST /api/contact-requests` alimenta a aba Contatos; `/api/agent/messages` responde no contrato do chatbot do site real (`{messages, signature}` → `{reply, message, signature}`); `/api/agent/summaries` guarda resumos.

### 2.7 Conectar outros Workers Moljud (opcional)
1. Aba **Conexões** → escolha tipo (`Chancela`, `Task Manager`, `Finance Manager`, `Moljud Research`, `Redoma`, `Site Factory` ou `Outro Worker`), nome, URL `https://...` e chave de serviço opcional.
2. A chave é cifrada com AES-GCM antes de ir para o banco e nunca retorna ao navegador.
3. “Testar” chama `GET <url>/healthz` com `Authorization: Bearer <chave>`; o resultado (online/offline, latência, detalhe, data) fica salvo.
4. Opcionalmente, para login pelo **Chancela**, grave os secrets `CHANCELA_URL` e `CHANCELA_API_KEY` (`chk_...`). O botão “Entrar com Chancela” aparece no login; `/auth/chancela` resolve a sessão em `POST /api/v1/sessions/resolve`.

### 2.8 Homologação e outras operações
```bash
npm run deploy:sandbox:check
npm run deploy:sandbox
npm run secret:sandbox
```

## 3. Explicação completa do configurador

### 3.1 Componentes e presets
- Componentes: `redoma` (motor), `site-factory`, `chancela`, `task-manager`, `finance-manager`, `moljud-research`.
- Presets: `minimal` (Redoma + Site Factory), `consultancy` (Site Factory + Chancela), `full` (stack completa). Também aceita nomes normalizados/aliases (ex.: `consultoria`, `stack-completa`).
- Dependências: todos dependem de `redoma`; apps dependem de `chancela`. O plano é ordenado topologicamente.
- Destino `sandbox` sufixa Workers (`-sandbox`), com banco e secrets próprios.

### 3.2 Integrações (opcionais)
- **Chancela:** URL pública do Chancela existente (se vazio, usa o publicado na mesma execução), Client ID/Secret Google do Chancela e e-mail do administrador raiz.
- **Apps:** credenciais `chk_...` por app (`task-manager`, `finance-manager`, `moljud-research`).
- **Finance Manager:** `RESEND_API_KEY` opcional.
- Tudo fica em memória no assistente; o que faltar vira passo manual/checklist ao final. O assistente nunca grava segredos em arquivos do repositório.

### 3.3 Telas e validações
- **Tela 1:** `POST /api/validate-cloudflare` valida o token, lista contas/zonas/subdomínio. `GET /api/orchestration-options` fornece catálogo/presets. Erros de permissão mostram dica das permissões necessárias.
- **Tela 2:** valida e-mail, método e senha (mínimo 8) ou credenciais Google (par completo). Campos de senha ficam ocultos no modo Google.
- **Tela 3:** `POST /api/check-address` testa `workers`, `subdomain` ou `apex`, detecta conflitos DNS/rotas e exige confirmação para substituir.
- **Tela 4:** `POST /api/apply` (com `confirmed: true`) cria o job; `GET /api/job/<id>` informa o progresso. Passos: validar, gerar chaves, publicar componentes, gravar secrets, configurar `/setup`, anexar domínio e conferir `/healthz`.
- **Fechamento:** `POST /api/close` encerra o assistente local; segredos em memória são descartados.

### 3.4 Endpoints do assistente local
`GET /` (telas), `GET /api/orchestration-options`, `POST /api/validate-cloudflare`, `POST /api/check-address`, `POST /api/apply`, `GET /api/job/<id>`, `POST /api/close`. Só aceita `127.0.0.1:4321`, com cookie de sessão do assistente e headers `no-store`/`nosniff`/`DENY`.

### 3.5 `/setup` no Worker publicado
- Só funciona enquanto não existe administrador.
- Campos: e-mail, nome, método (`google`, `both`, `password`), senha quando aplicável e credenciais Google (secret cifrado no banco).
- Exibe o redirect exato `${origin}/auth/google/callback` e botão de copiar.
- Depois do primeiro admin, `/setup` redireciona para `/admin/login`.

## 4. Critérios de aceite

- Site real visível em `/` com ícones, styles/scripts originais e chatbot/contato funcionando.
- Site principal publicado assume `/` sem novo deploy.
- Gmail adicionado sem senha consegue entrar pelo Google; Gmail não autorizado recebe erro claro.
- Conexões testam `/healthz` e nunca expõem chaves; contatos chegam ao BackOffice.
- Assistente local publica produção/sandbox e stack completa com checklist manual.
- `npm run test` passa sem segredos no repositório.
