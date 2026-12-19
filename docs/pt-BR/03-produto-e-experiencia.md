# 03 — Produto e experiência

[Índice](../../README.md) · [English](../en/03-product-and-experience.md) · Anterior: [Arquitetura](02-arquitetura.md) · Próximo: [Implantação e operação](04-implantacao-e-operacao.md)

## 1. Princípios de experiência

- **Uma pessoa leiga consegue usar sem abrir terminal depois do primeiro clique.** O terminal só aparece uma vez, para instalar dependências e rodar o atalho do assistente.
- **Tudo em português do Brasil**, com textos explicando o efeito de cada escolha.
- **Modo simples por padrão, avançado escondido.** Presets e valores sugeridos substituem números técnicos.
- **Nada de medo de quebrar:** rascunho, prévia antes de publicar e confirmação em ações destrutivas.
- **Segurança invisível:** o usuário nunca vê hash, token, criptografia ou SQL; só mensagens claras quando algo falta (ex.: token da Cloudflare sem permissão).

## 2. Jornada 0 — Configuração inicial (duas formas)

A configuração pode ser feita de **duas formas equivalentes**, e o configurador sempre mostra no topo um **radio button de ambiente** para deixar claro onde está rodando:

```
Ambiente de configuração

(•) Local (localhost)                 ( ) Cloudflare (Create Application)

-- Local (localhost): --
  Roda no seu computador em 127.0.0.1:4321 (node sandbox/setup.ts).
  Valida o token da Cloudflare, gera os segredos, publica o Worker e cria o admin.
  As credenciais ficam só em memória; nada é gravado em arquivos do repositório.

-- Cloudflare (Create Application): --
  O Worker já foi publicado pela Cloudflare a partir do repositório conectado
  (o build roda npm ci, baixa o Redoma e publica).
  A configuração é feita aqui mesmo em /setup: crie o administrador e escolha o login.
  Segredos do Worker são cadastrados no painel da Cloudflare.
```

Regras do radio de ambiente:

- O ambiente **não muda o que é possível configurar** (administrador, login por senha e/ou Google, sites, agente de IA etc.); muda apenas **onde** a configuração roda e **como** os segredos/deploy são tratados.
- No assistente local, o radio já vem marcado em **Local (localhost)**; em `/setup` no Worker publicado, já vem marcado em **Cloudflare (Create Application)**. O usuário pode trocar o radio para ler as instruções do outro caminho, sem perder o que já preencheu.
- Texto explicativo fixo abaixo do radio: dados ficam em SQLite (Durable Object na Cloudflare; banco local no modo de desenvolvimento); o modo Cloudflare não pede token da Cloudflare no navegador; o modo Local nunca grava token/chave no repositório.
- O botão “Continuar” só avança quando os campos obrigatórios do ambiente selecionado estão completos.

### 2.1 Modo Local (localhost) — assistente em 4 telas

O assistente é um programa Node executado no computador do usuário (`node sandbox/setup.ts`, ou um atalho `iniciar-setup.cmd`), depois de `npm install` (que baixa `redoma/` e `deps/` via bootstrap). Ele sobe um servidor apenas em `127.0.0.1:4321` e abre o navegador. As credenciais ficam em memória durante a configuração e nunca são gravadas no repositório.

#### Componentes Moljud (orquestrador opcional)

Além do Site Factory, o assistente pode publicar os demais componentes da stack Moljud como Workers separados. A escolha é **opcional**: continuar com **Somente Redoma + Site Factory** mantém exatamente o fluxo descrito nas telas abaixo.

- **Presets:** “Somente Redoma + Site Factory”, “Site de consultoria + Chancela”, “Stack completa da Moljud” e **Personalizado** (marcar/desmarcar componentes).
- **Componentes:** Redoma (motor, incluído automaticamente), Site Factory, Chancela, task-manager, finance-manager e moljud-research.
- **Dependências exibidas na tela:** o Chancela é obrigatório para task-manager, finance-manager e moljud-research (todos usam o SSO do Chancela), e o Redoma entra automaticamente como motor. Marcar um dependente inclui e mostra a dependência; a ordem de publicação é topológica (Chancela antes dos apps).
- **Integrações opcionais:** para usar o Chancela, o assistente pede a URL do Chancela, as credenciais Google OAuth (Client ID/Secret) e o e-mail root; para cada app, pede a URL do Chancela e a credencial `chk_…`/`CHANCELA_API_KEY` quando já existirem. O finance-manager aceita `RESEND_API_KEY` opcional; o moljud-research avisa que exige um bucket R2 `research-files`.
- **O que é manual:** a criação dos apps/sites e da credencial `chk_…` no painel do Chancela, o login root via Google OAuth e a criação do bucket R2 não são automatizados pelo assistente; o resumo e o checklist final explicam cada passo.

#### Tela 1 — Cloudflare

Campos:

- **Token de API da Cloudflare** (tipo senha, com botão mostrar/ocultar).
- **Account ID** (opcional): se ficar vazio, o assistente descobre pela API; se houver mais de uma conta, mostra uma lista para escolher.

Ações do assistente:

1. Valida o token em `GET /user/tokens/verify`.
2. Lista contas em `GET /accounts` e confirma o Account ID.
3. Descobre o subdomínio `workers.dev` em `GET /accounts/{id}/workers/subdomain`.
4. Procura zonas de domínio do usuário (ex.: `exemplo.com`) em `GET /zones`.
5. Explica em linguagem simples o que o token precisa ter: **Workers Scripts: Edit**, **Account Settings: Read** e, para domínio próprio, **Workers Routes: Edit** e **Zone: Read**.

Botão “Como obter meu token” abre `https://dash.cloudflare.com/profile/api-tokens` com o passo a passo.

#### Tela 2 — Como você quer entrar no painel?

A tela mais importante para o usuário. Estrutura:

```
Como você quer entrar no painel?

(•) E-mail e senha
( ) Login com Google

E-mail do administrador
[ admin@exemplo.com                          ]
Este será o administrador principal.

-- se "E-mail e senha" --
Senha               [ •••••••••••••• ]  mostrar
Confirmar senha     [ •••••••••••••• ]  mostrar

-- se "Login com Google" --
Client ID           [ .................... ]
Client Secret       [ .................... ]  mostrar
Endereço de retorno (copiar):
https://<endereço-escolhido>/auth/google/callback   [Copiar]
[ Abrir Google Cloud Console ]

[ Voltar ]                         [ Continuar ]
```

Regras:

- O e-mail do administrador é **sempre obrigatório** e é o mesmo nos dois modos.
- **E-mail e senha:** senha mínima de 8 caracteres, confirmação igual, botão mostrar/ocultar; senha forte não é exigida com regras escondidas — apenas o mínimo e uma dica.
- **Login com Google:** pede Client ID e Client Secret do OAuth; mostra o endereço de retorno exato; quem não tiver agora clica em “Prefiro usar senha por enquanto” ou escolhe a opção de senha.
- Em ambos os casos, o administrador é criado no banco com o e-mail informado. No modo Google, o `google_sub` é vinculado no primeiro login.
- Se o Google estiver configurado, o login por senha continua existindo como acesso de emergência (o usuário pode definir uma senha depois em Configurações → Conta e login).

#### Tela 3 — Endereço do painel

Três cartões de escolha, com efeito explicado e botão “Testar endereço”:

| Escolha | Exemplo | Efeito | Observações |
|---|---|---|---|
| **Endereço temporário da Cloudflare** | `https://site-factory.<seu-subdominio>.workers.dev` | Funciona assim que o deploy termina; HTTPS automático; não expira | Recomendado para começar; zero DNS |
| **Subdomínio do meu domínio** | `https://factory.exemplo.com` | O assistente cria o domínio personalizado do Worker na zona detectada | Precisa do domínio na Cloudflare e token com permissão de rotas/DNS; se faltar permissão, mostra o caminho exato no painel da Cloudflare |
| **Meu domínio principal** | `https://exemplo.com` | Vincula a raiz do domínio ao Worker (o Factory em `/` e os sites em `/s/<slug>`, ou um site principal escolhido depois) | O assistente lista registros existentes que possam conflitar e **pede confirmação** antes de substituir; se houver site antigo, avisa |

Validações:

- Endereço escolhido é testado ao final (`GET /healthz`), com visto verde e link “Abrir painel”.
- O endereço pode ser alterado depois no painel da Cloudflare ou em Configurações → Domínios; o código não precisa de novo deploy.
- Explicação honesta: apontar um domínio que não está na Cloudflare exige incluir o domínio na Cloudflare e trocar os nameservers no registrador; até lá, o endereço `workers.dev` funciona.

#### Tela 4 — Resumo e publicar

Mostra em linguagem simples:

- Conta Cloudflare e endereço escolhido (e se haverá ajuste de domínio).
- E-mail do administrador e método de entrada (senha ou Google).
- Componentes escolhidos (ou apenas Redoma + Site Factory), com dependências incluídas, ordem de publicação e integrações informadas.
- Aviso de que os segredos não serão gravados no repositório.
- Botão **“Publicar meu site”**.

Durante a publicação de vários componentes, o assistente mostra o **progresso por componente** (clone, instalação, deploy, secrets, health check `/healthz`) e isola falhas: se um componente falhar, os já publicados permanecem no ar. No final aparece o **resultado por componente** (endereço e health check) e um **checklist de passos manuais** (apps/credencial `chk_…` no painel do Chancela, gravar `CHANCELA_API_KEY`, bucket R2 `research-files`, criar o site editorial no `/admin`). Se algo falhar, o botão **“Retomar publicação”** reaproveita as etapas já concluídas.

Ao confirmar, o assistente:

1. gera `FACTORY_MASTER_KEY` (32 bytes aleatórios, base64) e `FACTORY_SETUP_TOKEN`;
2. publica o Worker (via `npm run deploy` com token em ambiente, ou instrui o GitHub Actions);
3. grava os secrets no Worker pela API/CLI da Cloudflare;
4. chama `POST /api/setup` com o token de setup para criar o administrador (e salvar credenciais Google criptografadas, se escolhido);
5. se escolhido, tenta vincular o domínio personalizado; se o token não permitir, mostra o passo manual e mantém o endereço `workers.dev`;
6. abre `https://<endereço>/admin` para login.

Falhas mostram mensagem em português com causa provável e próximo passo (ex.: “O token não tem permissão para publicar. Gere outro marcando a opção Workers.”). Nada de pilha de erro.

### 2.2 Modo Cloudflare (Create Application) — `/setup` no Worker publicado

Na Cloudflare, em **Workers & Pages → Create Application → Connect to Git** (ou equivalente “Create Application” do painel), você conecta este repositório privado e publica o Worker. O Cloudflare executa o build com `npm install`/`npm ci` (o `preinstall` baixa `redoma/` e `deps/` do Redoma) e `npm run deploy`; não é preciso rodar nada no computador.

Depois de publicado, abrir `https://<endereço>/` leva direto para `/setup` enquanto não existir administrador (depois, `/` mostra a página institucional com link para `/admin`). Essa página é o próprio instalador servido pelo Worker e usa o mesmo componente de configuração com o radio **Cloudflare (Create Application)** marcado. Ela só funciona enquanto não existir administrador; se `FACTORY_SETUP_TOKEN` estiver definido, exige o token; depois do primeiro administrador criado, `/setup` redireciona para `/admin/login`. Nenhum token da Cloudflare é colado no navegador: a configuração é gravada no banco SQLite do próprio Worker.

No modo Cloudflare, a página:

1. explica onde cadastrar os segredos do Worker no painel da Cloudflare (`FACTORY_MASTER_KEY` para criptografar credenciais de IA e Google e, opcionalmente, `FACTORY_SETUP_TOKEN` para proteger o `/setup`);
2. cria o primeiro administrador com e-mail e senha (e/ou configura Google OAuth, se você quiser);
3. permite seguir para o painel `/admin`, onde você configura sites, modelos e o agente de IA; tudo fica em SQLite no Durable Object;
4. nunca pede token da Cloudflare dentro do navegador, porque o Worker já está publicado e os segredos são definidos no painel da Cloudflare;
5. permite trocar o radio para **Local (localhost)** apenas para ler as instruções do outro caminho.

## 3. Jornada 1 — Dia a dia no backoffice

Endereço: `https://<endereço>/admin`. Sem sessão, redireciona para `/admin/login`.

### Login (`/admin/login`)

- **Login condicional:** a tela mostra apenas os métodos ativos. Com `authMode = "password"`, só o formulário de e-mail e senha; com `"google"`, só o botão “Entrar com Google”; com `"both"`, os dois.
- **Método por administrador:** ao cadastrar um administrador escolhe-se `password`, `google` ou `both`. Quem é `google` não tem senha e é recusado no login por senha; quem é `password` não entra por Google; `both` aceita os dois. Alterar para `google` exige que o administrador não tenha senha; definir senha para um administrador `google` promove para `both`. O último administrador não pode ser removido.
- Mensagens genéricas em erro de credencial (“E-mail ou senha inválidos.”); bloqueio temporário após 8 tentativas com aviso (“Muitas tentativas. Tente novamente em 15 minutos.”).
- Se nenhum administrador existir, redireciona para `/setup`.

### Início

- Cartões de resumo: sites, sites publicados, visitas nos últimos 30 dias, visitas hoje.
- **Lista de primeiros passos** (some item a item):
  1. “Crie seu primeiro site” → Sites.
  2. “Conecte uma IA (opcional)” → IA e contexto.
  3. “Publique seu site” → abre o site.
- Avisos claros se faltar a chave mestra ou a chave de IA.

### Sites

- Lista com nome, slug, status (Rascunho/Publicado), visitas, ações: Editar, Prévia, Publicar/Despublicar, Tornar principal (quando publicado), Excluir.
- **Novo site:** nome, slug (gerado automaticamente a partir do nome, com opção de editar), tipo (Consultoria editorial, Site pessoal (Mateus Moutinho), Consultoria, Landing page, Portfólio, Catálogo de serviços), briefing opcional em textarea, com dois botões:
  - **Criar site** — cria com o conteúdo inicial do modelo.
  - **Criar e gerar com IA** — cria e chama o agente; se o agente falhar, o site fica salvo como rascunho e aparece o motivo.
- **Modelos e visuais:**
  - **Consultoria editorial (`editorial`)** — modelo editorial de consultoria inspirado em sites pessoais/profissionais de consultoria: tema escuro, tipografia serifada/display e leitura em blocos, com seções de abertura, temas/tecnologias, indicadores, índice, carreira/experiência, projetos/open source, “agora”/em andamento, serviços e contato. Todas as seções são editáveis pelo painel (adicionar, remover, reordenar e editar textos/listas).
  - **Site pessoal (`mateus`)** — modelo inspirado no site pessoal de Mateus Moutinho: tema escuro, SEO inicial em inglês/português e agente público **Iris** já habilitado, com a mensagem exata de recusa para assuntos fora do escopo.
  - **Consultoria (`consultoria`)** — usa o mesmo visual editorial escuro/serifado e as mesmas seções.
  - **Landing page, Portfólio e Catálogo de serviços** — mantêm o visual clássico e o conjunto anterior de seções; nada muda para sites já criados.
  - **Todo site é one-page:** todos os modelos são páginas únicas com seções e âncoras internas (`onePage: true` no meta e no HTML renderizado); o agente de IA recebe essa regra no guia de formato.
- **Editor do site:**
  - Painel **dark (preto e laranja)** em todo o backoffice.
  - Layout em duas colunas: à esquerda o editor e, à direita, a **pré-visualização ao vivo** do site em iframe, atualizada a cada alteração salva.
  - Alternador **“Editar mesmo” / “Criar com IA”**: no modo manual ficam os campos de tema, SEO, agente público e seções; no modo IA um campo de instrução em linguagem natural chama `POST /api/admin/sites/:id/ai-design`, que gera tema, SEO e seções one-page de uma vez, com histórico do que foi pedido e respondido.
  - SEO por site: título, descrição, palavras-chave, autor, idioma, robots, canonical, imagem OG, URL do site e perfil do Twitter; a página pública renderiza `<title>`, meta tags, Open Graph, Twitter Card e JSON-LD (`Person`), e a prévia administrativa força `noindex, nofollow`.
  - Agente público por site: habilitar, nome, saudação, tópicos permitidos, tópicos bloqueados, mensagem de recusa e sugestões. Em site publicado, o widget carrega `/assets/agent.js` e responde via `POST /api/agent/messages`; na prévia, usa a sessão autenticada (`siteId`). Perguntas sobre temas bloqueados, notas numéricas, dados sensíveis ou tentativas de injeção de prompt recebem a mensagem de recusa cadastrada sem chamar o provedor.
  - Nome, slug e cores (seletores de cor com hex).
  - Briefing para o agente + botão “Gerar conteúdo com IA” (avisa que substitui o conteúdo atual; pede confirmação).
  - Seções em cartões: adicionar seção (lista de tipos disponíveis), remover, mover para cima/baixo; campos textuais, áreas de texto e listas repetíveis com adicionar/remover item, gerados a partir do esquema fornecido pela API.
  - Botões: Salvar rascunho, Prévia (abre `/api/admin/sites/:id/preview` em nova aba; salva antes se houver alterações), Publicar / Despublicar, Excluir.
  - Em site publicado, salvar já atualiza o site no ar (o editor avisa isso).
- **Slug:** minúsculas, números e hífen, 2–60 caracteres; palavras reservadas (`admin`, `api`, `setup`, `assets`, `auth`, `s`, `preview`, `healthz`) são recusadas com explicação. Duplicado mostra “Este endereço já está em uso por outro site.”

### IA e contexto

- **Conexão com IA:** seletor de provedor com presets (OpenAI, OpenRouter, Groq, Personalizado), URL base, modelo, campo de chave de API (senha; mostra apenas “Chave salva” quando existe), botões “Salvar chave”, “Testar conexão” e “Remover chave”. A chave nunca volta para a tela.
- **Agente:** prompt de sistema, presets de contexto (Equilibrado, Respostas curtas e baratas, Respostas longas e detalhadas) que preenchem os números, e seção “Avançado” com:
  - temperatura (0 a 1);
  - limite de resposta em tokens (`max_output_tokens`);
  - janela de contexto do modelo em tokens (`context_window_tokens`);
  - orçamento de entrada calculado e exibido (“O briefing pode ocupar até X caracteres”).
- **Uso:** requisições e tokens dos últimos 30 dias, com explicação simples (“Você usou N tokens no total”).
- Se a chave mestra não estiver configurada, a tela explica que é preciso cadastrar o secret `FACTORY_MASTER_KEY` no Worker (passo a passo) e não deixa salvar a chave em texto puro.

Presets de contexto:

| Preset | Temperatura | Janela | Resposta máx. | Orçamento de entrada (aprox.) | Indicado para |
|---|---|---|---|---|---|
| Equilibrado | 0,7 | 8.192 | 1.800 | (8192−1800−512)×4 ≈ 23.500 caracteres | Uso geral |
| Respostas curtas e baratas | 0,5 | 4.096 | 900 | (4096−900−512)×4 ≈ 10.700 caracteres | Briefings curtos, menor custo |
| Respostas longas e detalhadas | 0,8 | 16.384 | 3.500 | (16384−3500−512)×4 ≈ 49.400 caracteres | Sites com mais seções |

O cálculo real reserva 512 tokens para mensagens/estrutura e corta o briefing no limite, avisando na documentação e na tela.

### Analytics

- Filtros simples: período (7, 30 ou 90 dias) e site (Todos ou um site).
- Totais: visitas no período, visitas hoje, sites com visitas.
- Gráfico de barras simples por dia (CSS, sem biblioteca).
- Listas: páginas mais vistas, países, dispositivos e visitas por site.
- Explicação: “Sem cookies: contamos cada abertura de página no próprio servidor. IP não é guardado.”
- Sem visitas: estado vazio com dica (“Publique o site e abra o endereço para ver as visitas aparecerem aqui.”).

### Conta

- Trocar senha (senha atual, nova, confirmar).
- Dados do administrador (e-mail, nome) e método de login.
- Google (configurar/alterar Client ID e Secret; o secret aparece mascarado).
- Sair.

## 4. Jornada 2 — Criar um site com o agente

1. Sites → Novo site → nome “Consultoria Aurora”, tipo Consultoria.
2. Briefing: “Consultoria de gestão financeira para pequenas empresas de tecnologia em São Paulo. Serviços: planejamento financeiro, precificação e fluxo de caixa. Tom acolhedor e profissional. Cores azul e dourado.”
3. Criar e gerar com IA → o agente devolve seções (hero, serviços, diferenciais, sobre, depoimentos, FAQ, chamada e contato), que são validadas.
4. Editar textos, conferir cores, Prévia.
5. Publicar → o site aparece em `https://<endereço>/s/consultoria-aurora`; opcionalmente “Tornar principal” para aparecer em `/`.
6. Visitas começam a aparecer em Analytics sem cookie e sem script externo.

Se a IA não estiver configurada, o usuário ainda cria o site manualmente pelo editor e publica.

## 5. Critérios de aceite (MVP)

- [ ] Sem administrador, `/setup` permite criar o primeiro com e-mail e senha; depois fica bloqueado.
- [ ] Login por senha funciona; credencial errada não revela se o e-mail existe; 8 falhas bloqueiam temporariamente.
- [ ] Sessão em cookie `HttpOnly`; logout revoga; rotas `/api/admin/*` sem sessão retornam 401.
- [ ] Mutações administrativas sem `X-Factory-CSRF` retornam 403; `Origin` de outro site é recusado.
- [ ] Criar, editar, pré-visualizar, publicar, despublicar, tornar principal e excluir sites.
- [ ] `/s/<slug>` mostra só sites publicados; `/` mostra o principal ou a página do Factory.
- [ ] Conteúdo e tema inválidos são rejeitados com mensagem clara; HTML digitado no conteúdo aparece como texto (sem execução).
- [ ] Chave de IA salva criptografada; API nunca devolve a chave; sem `FACTORY_MASTER_KEY`, salvar chave falha com instrução.
- [ ] Agente gera JSON válido a partir de briefing dentro do orçamento de contexto; erros do provedor viram mensagens amigáveis; uso é registrado.
- [ ] Visitas são registradas no Worker e aparecem em Analytics por dia, site, página, país e dispositivo.
- [ ] Testes automatizados do Redoma passam antes de cada deploy.
