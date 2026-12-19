# 07 - Mudanças e o que foi adicionado ao repositório do Mateus

Base comparada: commit `6fbbf60` do remoto `MateusMoutinhoPersonalRepos/site` (`mateus`). Nada do que já existia foi removido: o BackOffice, login Google/senha, sites, analytics, administradores, domínios, IA e o modelo `mateus` foram preservados. O que era chamado de “Painel” passou a se chamar **BackOffice** em textos, títulos e documentação, e os itens abaixo foram acrescentados.

## 1. Já existia em `6fbbf60`

- BackOffice (“Painel”) com abas Início, Sites, Analytics, Administradores, Conta e login, Domínios e IA e contexto.
- CRUD de sites one-page, modelos (incluindo `editorial` e `mateus`), editor com prévia ao vivo, geração por IA, SEO e agente público por site.
- Login próprio com PBKDF2 e Google OAuth condicional; administradores adicionais com método por admin.
- Analytics sem cookies, criptografia de chaves, assistente local de 4 telas/orquestrador, sandbox, workflows de deploy e documentação PT/EN.
- Modelo `mateus` (site pessoal em HTML one-page gerado pelo renderizador; ainda não era o site real estático com seus arquivos).

## 2. Adicionado agora

| Área | O que não existia antes e agora existe |
|---|---|
| **Login Google preferencial** | `effectiveAuthMode` prioriza Google quando credenciais estão prontas; `/setup` e assistente local iniciam com Google marcado; textos deixam claro que o Gmail precisa estar autorizado. |
| **Liberar Gmail sem senha** | Administrador pode ser criado só com e-mail + método `google` (sem senha); primeiro login vincula `google_sub`; mensagens claras para Gmail não cadastrado e erros `access_denied`/`redirect_uri_mismatch`. |
| **Site real do Mateus** | HTML/CSS/JS/ícones originais em `sandbox/mateus-home.ts` e `sandbox/public/{style,scripts,versions}`; `/` (sem site principal publicado) e `/index.html` exibem o site real fiel; `/pt` redireciona para a versão em português; `/factory` mantém a landing do Factory. |
| **Contrato do chatbot/contato real** | `POST /api/agent/messages` aceita `{messages, signature}` sem slug e responde `{reply, message:{role,content}, signature}` usando o site principal; `POST /api/agent/summaries` (tabela `agent_summaries`, limpeza em 180 dias); `POST /api/contact-requests` (tabela `contact_requests`). |
| **Aba Conexões** | Tabela `connections`, CRUD admin, chaves de serviço cifradas AES-GCM, presets Moljud/Redoma/Site Factory/Outro, teste `GET <url>/healthz` com Bearer e timeout de 6 s, registro de status/latência/detalhe, link para abrir o Worker. |
| **Aba Contatos** | Tabela `contact_requests`, validação PT-BR, listagem no BackOffice, status `new`/`read`/`archived`, exclusão, contador de novos. |
| **Integração Chancela** | Módulo `chancela.ts` ativado por `CHANCELA_URL` + `CHANCELA_API_KEY`; rota `/auth/chancela`; botão “Entrar com Chancela” no login; resolução via `/api/v1/sessions/resolve` com e-mail autorizado na lista de administradores. |
| **Modelo `dinamico`** | Template “Site dinâmico (estrutura livre)” com seções adicionais normalizadas e limites próprios, sem quebrar os modelos existentes. |
| **Visual do BackOffice** | Ícones SVG/favicon, marca visual, abas com ícones, estilos de cards/edições/contatos, textos “BackOffice” (antes “Painel”), atalhos de conexão/contato no Início. |
| **Testes** | Quatro novos testes em `sandbox/integrations.test.ts` (login Google/Gmail, conexões, contatos, agente/resumos), total **68 testes** passando. |
| **Documentação** | Docs PT/EN reescritas de forma concisa e sincronizada, guia passo a passo e explicação completa do configurador, novo diagrama `docs/diagrams/configurator-and-backoffice.svg`, `.github` da organização `Moljud-Open-Source` (templates, CI de PR, deploy, segurança). |

## 3. O que continua igual

- O site real não substitui o Factory: `/admin`, `/setup`, `/factory`, `/s/<slug>` e APIs continuam funcionando; um site principal publicado ainda assume `/`.
- Nenhum segredo foi adicionado ao repositório; chaves continuam em secrets ou cifradas no banco.
- O deploy não é executado automaticamente ao enviar ao repositório pessoal do Mateus.
