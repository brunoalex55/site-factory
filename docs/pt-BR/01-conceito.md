# 01 - Conceito

**Site Factory** é uma fábrica de sites dinâmica que roda 100% na Cloudflare, construída sobre o motor [Redoma](https://github.com/Moljud-Open-Source/Redoma). Um único Worker publica vários sites a partir de configuração e conteúdo guardados no SQLite do Durable Object; o mesmo código atende o site pessoal real do Mateus, o BackOffice e os sites criados no painel.

## 1. Problema

Criar e manter sites costuma exigir um repositório, um deploy e um programador para cada alteração de texto. A Moljud precisa de sites publicados rápido, editáveis por pessoas não técnicas e integráveis aos seus Workers (Chancela, Task Manager, Finance Manager e Moljud Research), sem VPS e sem espalhar segredos por arquivos.

## 2. Ideia em uma frase

Um Worker com banco próprio, BackOffice visual, login preferencialmente pelo Google e agente de IA opcional publica sites one-page e serve o site pessoal real; cada ambiente Moljud continua sendo um Worker separado, apenas vinculado por endereço e chave cifrada.

## 3. O que o produto resolve

- Publica o site real do Mateus (páginas, estilos, scripts e ícones) em `/` enquanto não houver outro site principal publicado.
- Permite criar, editar, pré-visualizar, publicar e promover sites one-page em `/s/<slug>` ou na raiz.
- Oferece BackOffice em português com abas **Início, Sites, Conexões, Contatos, Analytics, Administradores, Conta e login, Domínios e IA e contexto**.
- Login preferencialmente pelo Google, com possibilidade de liberar qualquer Gmail em **Administradores** sem criar senha.
- Conecta outros Workers Moljud (Chancela, Task Manager, Finance Manager, Moljud Research, Redoma, outro Site Factory ou Worker próprio) com teste de `/healthz`.
- Recebe contatos do formulário do site real e de qualquer site e permite gerenciá-los no BackOffice.
- Opcionalmente aceita login central pelo Chancela, configurado no BackOffice (**Conexões → Configurar Chancela**, com a chave cifrada no banco) ou pelos secrets legados `CHANCELA_URL` e `CHANCELA_API_KEY`.
- Configuração inicial em duas formas: assistente local (`npm run setup`, `127.0.0.1:4321`) ou `/setup` no Worker já publicado.

## 4. O que é — e o que não é

**É:** fábrica multi-site na Cloudflare; BackOffice completo; editor visual + geração por IA; agente público por site; analytics sem cookies; configurador capaz de publicar o Factory sozinho ou uma stack de componentes Moljud.

**Não é (MVP):** loja, pagamentos, conta de cliente, gerenciador de uploads/R2, empacotador de todos os repositórios num só Worker, repositório de segredos. Tokens e chaves ficam em memória no assistente local, em secrets do Worker/Cloudflare ou cifrados no banco. O R2 só é usado pelo Worker separado Moljud Research, se ele for publicado.

## 5. Conceitos fundamentais

| Conceito | Significado |
|---|---|
| **Site Factory** | Este Worker e seu BackOffice (`/admin`). |
| **Site** | Registro no banco (nome, slug, modelo, tema, SEO, agente, conteúdo, status, principal). |
| **Site principal** | Site publicado com `is_primary`; quando existe, é servido em `/`. Sem ele, `/` serve o site real do Mateus. |
| **Site real** | HTML/CSS/JS fiel de Mateus Moutinho embutido em `sandbox/mateus-home.ts` e `sandbox/public/{style,scripts,versions}`. |
| **BackOffice** | Interface autenticada em `/admin` (antes chamada de “Painel” no repositório do Mateus). |
| **Conexão** | Registro de outro Worker Moljud: nome, tipo, URL e chave `chk_...`/serviço cifrada, com último status e latência do `/healthz`. |
| **Contato** | Solicitação recebida em `POST /api/contact-requests` e exibida na aba Contatos. |
| **Chancela** | Worker opcional de login central/SSO da Moljud. Aqui é usado como porta alternativa de entrada quando configurado pelo BackOffice (Conexões) ou por secrets; o admin precisa permitir Google/Chancela. |
| **Chave mestra** | Secret `FACTORY_MASTER_KEY` do Worker, usado para cifrar/decifrar segredos no banco. |
| **Configurador** | Assistente local (4 telas) ou `/setup`; orienta, valida Cloudflare, gera segredos e publica componentes. |

## 6. Pessoas e casos de uso

- **Mateus / dono do site:** visualiza o site real em `/`, entra pelo Google e usa o BackOffice.
- **Administrador da Moljud:** adiciona Gmails autorizados, conecta Workers, acompanha contatos e analytics.
- **Equipe não técnica:** cria e edita sites pelo editor visual, sem deploy.
- **Operador/desenvolvedor:** roda `npm run setup`, escolhe componentes e endereço, publica produção ou sandbox.

## 7. Ambientes

- **Local (localhost):** assistente em `http://127.0.0.1:4321`; token Cloudflare e segredos só em memória; publica via API Cloudflare. Não grava segredos em arquivos do repositório.
- **Cloudflare (Create Application):** repositório conectado no painel da Cloudflare; o Worker é publicado pelo build e a configuração inicial é feita em `/setup`.
- **Moljud (opcional):** o assistente pode publicar também `chancela`, `task-manager`, `finance-manager` e `moljud-research`, cada um como Worker separado com URL, banco e secrets próprios; dependências: Redoma como motor e Chancela como SSO dos apps.
- **Sandbox/homologação:** `npm run deploy:sandbox` publica um Worker separado (`site-factory-sandbox`) sem afetar produção.

## 8. Princípios de produto

1. **Simples para quem edita**, poderoso para quem opera.
2. **Google primeiro**, senha disponível quando necessária.
3. **Sem segredos no Git**; chaves cifradas ou em secrets.
4. **Textos em pt-BR**; documentação sincronizada em pt-BR/en.
5. **Independente por ambiente:** Workers separados, conectados por URL + credencial.
6. **Fiel ao site real:** ícones, estilos, páginas e scripts originais preservados.

## 9. Critérios de sucesso

- O site real aparece em `/` com visual e links funcionando, ícones preservados e chatbot/contato operando (o agente do site real responde pelo site principal publicado ou, sem ele, por um site publicado com agente ativo, preferindo o modelo `mateus`).
- Um Gmail adicionado no BackOffice entra pelo Google sem senha; um Gmail não autorizado recebe mensagem clara.
- A prévia do editor é exibida em iframe no próprio BackOffice sem bloqueio de enquadramento; o restante das páginas continua bloqueando frames.
- `npm run test` passa (70 testes) e nenhum segredo fica versionado.
- Conexões (incluindo o Chancela pelo painel), contatos, sites, administradores (tabela sem “Papel”, modais), domínios e IA são gerenciáveis pelo BackOffice.
- O configurador publica desde o Site Factory isolado até a stack completa da Moljud, com checklist de passos manuais.
