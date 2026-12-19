# 06 - Repositórios e atualizações

## 1. Resposta curta

O repositório versiona **somente o Site Factory** (`sandbox/`, docs e configuração). O motor Redoma (`redoma/` e `deps/`) é baixado sob demanda do repositório oficial `Moljud-Open-Source/Redoma` e não entra no Git. O repositório pessoal `MateusMoutinhoPersonalRepos/site` recebe o mesmo Factory para visualização do BackOffice e do site real, sem deploy.

## 2. Papel de cada repositório

| Repositório | Papel |
|---|---|
| `Moljud-Open-Source/Redoma` | Motor (rotas, banco, assets, deploy). Baixado por `scripts/bootstrap.mjs`. |
| Este repositório (`origin`) | Código e documentação do Site Factory. |
| `MateusMoutinhoPersonalRepos/site` (`mateus`) | Cópia pessoal para visualizar o BackOffice/site real; push manual via `git push mateus main`. |
| Workers `chancela`, `task-manager`, `finance-manager`, `moljud-research` | Ambientes separados da Moljud, publicados pelo orquestrador ou manualmente; nunca incorporados a este Worker. |

## 3. O que sobe e o que é baixado

- **Sobe no Git:** `sandbox/**` (código, testes, assets do BackOffice e do site real), `docs/**`, `.github/**`, `wrangler.jsonc`, `package.json`, `scripts/bootstrap.mjs`, README/AGENTS/LICENSE.
- **Fica fora:** `redoma/`, `deps/`, `node_modules/`, `.data/`, builds locais e qualquer segredo.
- **Baixado sob demanda:** `redoma/` + `deps/` no `npm install`/`npm run bootstrap`.
- **Publicado na Cloudflare:** o Worker `site-factory` (ou `site-factory-sandbox`/componentes escolhidos).

## 4. Comandos

| Comando | Efeito |
|---|---|
| `npm install` | Roda bootstrap do Redoma e instala dependências. |
| `npm run bootstrap [-- --force]` | Baixa/atualiza `redoma/` e `deps/`. |
| `npm run test` | Tipos + 70 testes. |
| `npm run dev` | Sobe o app localmente. |
| `npm run setup` | Abre o assistente/configurador em `127.0.0.1:4321`. |
| `npm run deploy:check` / `npm run deploy` | Simula / publica produção. |
| `npm run deploy:sandbox:check` / `npm run deploy:sandbox` | Simula / publica Worker separado de homologação. |
| `npm run secret:sandbox` | Gerencia secrets do Worker sandbox. |
| `npm run secret` | Gerencia secrets do Worker principal. |
| `npm run update` | Atualiza o motor Redoma. |
| `git push mateus main` | Envia o Factory atualizado ao repositório pessoal do Mateus. |

## 5. O que não é feito

- Nenhum deploy automático é disparado por este push ao remoto pessoal.
- `redoma/` e `deps/` não são commitados nem editados à mão.
- Segredos não são gravados em arquivos; o assistente os mantém em memória e os envia direto aos Workers/Cloudflare.
- Componentes Moljud não são empacotados dentro do Site Factory; cada um continua sendo um Worker separado, integrado por URL e credencial.

## 6. Como funciona a “última versão”

O `scripts/bootstrap.mjs` busca a branch principal do Redoma quando as pastas não existem (ou com `--force`). O deploy usa o `wrangler.jsonc` e o código atual do checkout. O repositório pessoal deve ser atualizado com `git push mateus main`; a Cloudflare só publica quando o deploy for executado (manualmente ou por workflow autorizado).

## 7. Outros Workers da Moljud

O assistente local pode publicar `chancela`, `task-manager`, `finance-manager` e `moljud-research` a partir de seus repositórios oficiais, em pastas ignoradas em `.data/orchestrator/`. O Site Factory vincula esses Workers pela aba **Conexões** (URL + chave cifrada + teste `/healthz`) e, opcionalmente, usa o Chancela como login alternativo; o Chancela pode ser configurado no próprio BackOffice (**Conexões → Configurar Chancela**), com os secrets `CHANCELA_URL`/`CHANCELA_API_KEY` como fallback.

## 8. Segurança da cadeia de suprimentos

- `redoma/` e `deps/` são baixados de repositório oficial e ficam fora do versionamento.
- Dependências fixadas em `package.json`; `allowScripts` restringe scripts de instalação.
- Segredos vivem em GitHub Secrets, secrets do Worker ou banco cifrado.
- Ações do GitHub rodam com permissões mínimas e testes antes do deploy.

## 9. Desenvolvimento

- Código do app apenas em `sandbox/`; regras em `AGENTS.md`.
- Rode `npm run test` antes de considerar uma alteração pronta.
- Documentação sempre sincronizada em `docs/pt-BR` e `docs/en`; diagramas em `docs/diagrams`.
- Não execute deploy sem pedido explícito.
