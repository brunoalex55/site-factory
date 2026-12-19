# 07 - Mudanças e o que foi adicionado ao repositório do Mateus

**Sobre o repositório original:** o commit inicial de Mateus Moutinho Queiroz (`400d300`, “Initial commit”) era apenas o template do Redoma (o exemplo de encurtador de links em `sandbox/main.ts`), **sem BackOffice**. O remoto `MateusMoutinhoPersonalRepos/site` passou a ter o Site Factory a partir do commit `6fbbf60` (“Integra repositório do site e mantém motor Redoma fora do Git”), que já trazia o BackOffice (“Painel”). A base comparada das mudanças abaixo é esse commit `6fbbf60`.

Nada do que já existia foi removido: o BackOffice, login Google/senha, sites, analytics, administradores, domínios, IA e o modelo `mateus` foram preservados. O que era chamado de “Painel” passou a se chamar **BackOffice** em textos, títulos e documentação.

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
| **Contrato do chatbot/contato real** | `POST /api/agent/messages` aceita `{messages, signature}` sem slug e responde `{reply, message:{role,content}, signature}` usando o site principal publicado (ou, sem ele, um site publicado com agente ativo, preferindo `mateus`); `POST /api/agent/summaries` (tabela `agent_summaries`, limpeza em 180 dias); `POST /api/contact-requests` (tabela `contact_requests`). |
| **Aba Conexões** | Tabela `connections`, CRUD admin, chaves de serviço cifradas AES-GCM, presets Moljud/Redoma/Site Factory/Outro, teste `GET <url>/healthz` com Bearer e timeout de 6 s, registro de status/latência/detalhe, link para abrir o Worker. |
| **Aba Contatos** | Tabela `contact_requests`, validação PT-BR, listagem no BackOffice, status `new`/`read`/`archived`, exclusão, contador de novos. |
| **Integração Chancela pelo painel** | Módulo `chancela.ts` configurável em **Conexões → Configurar Chancela** (URL + chave `chk_...` cifrada no banco; sem precisar de secrets da Cloudflare), com fallback de `CHANCELA_URL`/`CHANCELA_API_KEY`; rota `/auth/chancela`; botão “Entrar com Chancela” no login; resolução via `/api/v1/sessions/resolve` com e-mail autorizado e método `google`/`both`. |
| **Modelo `dinamico`** | Template “Site dinâmico (estrutura livre)” com seções adicionais normalizadas e limites próprios, sem quebrar os modelos existentes. |
| **Visual do BackOffice** | Ícones SVG/favicon, marca visual, textos “BackOffice” (antes “Painel”), **menu superior horizontal em uma única linha** (abas sem quebra, com rolagem horizontal em telas menores), **modais acessíveis** para ações em todas as abas (Novo site, Novo administrador, vincular ambiente, Configurar Chancela, mensagens de contato, confirmações), **acordeões** (“cortinas”) no editor de sites, cartões em Sites e Conexões, e tabela de administradores **sem a coluna “Papel”** (todos são administradores). |
| **Correção da prévia** | `htmlPreview()` envia `X-Frame-Options: SAMEORIGIN` e CSP `frame-ancestors 'self'` somente na prévia autenticada (`/api/admin/sites/:id/preview`), permitindo o iframe do BackOffice; as demais páginas continuam com `DENY`/`frame-ancestors 'none'`. |
| **Testes** | Dois novos testes em `sandbox/integrations.test.ts` (Chancela pelo painel com chave cifrada/remoção e fallback de secrets do Worker) e verificações de enquadramento da prévia/página pública em `sandbox/main.test.ts`; total **70 testes** passando. |
| **Documentação** | Docs PT/EN sincronizadas, guia passo a passo e explicação do configurador, diagramas atualizados em `docs/diagrams` (incluindo remoção do diagrama de uploads/R2, que o Factory não possui), `.github` da organização `Moljud-Open-Source` (templates, CI de PR, deploy, segurança). |

## 3. O que continua igual

- O site real não substitui o Factory: `/admin`, `/setup`, `/factory`, `/s/<slug>` e APIs continuam funcionando; um site principal publicado ainda assume `/`.
- Nenhum segredo foi adicionado ao repositório; chaves continuam em secrets ou cifradas no banco.
- O deploy não é executado automaticamente ao enviar ao repositório pessoal do Mateus.
