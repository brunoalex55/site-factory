# 06 — Repositórios, versões e atualizações

[Índice](../../README.md) · [English](../en/06-repositories-and-updates.md) · Anterior: [Referência técnica](05-referencia-tecnica.md)

## 1. Resposta curta

O repositório `site-factory` **versiona apenas o Factory**. O motor Redoma **não fica no Git**: ele é baixado sob demanda do repositório oficial `Moljud-Open-Source/Redoma` para as pastas locais `redoma/` e `deps/`, que estão no `.gitignore`.

O Factory é uma aplicação sobre o Redoma, e **tudo o que é regra de negócio fica no Factory**: administradores, sites, modelos, seções, agente de IA e renderização estão somente em `sandbox/` e `docs/`. Nada disso é adicionado a `redoma/` ou `deps/`.

O deploy pode ter dois destinos independentes usando o mesmo código: o Worker de produção (`npm run deploy`) e um Worker separado de sandbox/homologação (`npm run deploy:sandbox`), com banco, secrets e endereço próprios. O destino de sandbox fica em `sandbox/deploy-sandbox.ts`/`sandbox/deploy-target.ts` e é apenas orquestração de deploy (não é regra de negócio); detalhes e motivo em [Implantação e operação](04-implantacao-e-operacao.md#d-worker-separado-de-sandboxhomologação-opcional-recomendado).

O configurador atua como **orquestrador**, não como agregador de repositórios:

- **baixa o motor Redoma** quando o projeto ainda não o tem (`npm install`, que roda `scripts/bootstrap.mjs` antes de instalar as dependências) ou quando o usuário força (`npm run bootstrap -- --force`);
- **atualiza o motor** quando o usuário confirma (`npm run update`), substituindo apenas `redoma/` e `deps/`;
- **publica o código do Factory** a partir deste repositório privado (`site-factory`), sempre pela branch `main` e depois dos testes;
- **não baixa** Chancela, task-manager, finance-manager ou moljud-research para dentro do Factory. Quando selecionados no orquestrador opcional do assistente local, cada um é clonado em `.data/orchestrator/` (pasta local ignorada pelo Git, fora do repositório do Factory) e publicado como **Worker separado**, com URL, banco e secrets próprios, a partir do seu próprio repositório;
- **sites criados são dados** no banco SQLite do Worker (não são baixados de repositório nem geram deploy).

Em resumo: o Git guarda o Factory; o Redoma é uma dependência de build baixada para o disco; os clones do orquestrador ficam em `.data/orchestrator/` (fora do Git); os sites são dados no banco.

## 2. Papel de cada repositório

| Repositório / item | O que é | Entra no Git do Factory? | Como é usado |
|---|---|---|---|
| `Moljud-Open-Source/Redoma` | Motor e template TypeScript para Cloudflare Workers/Linux (servidor, banco, arquivos, cron, secrets, testes, deploy) | **Não** | Baixado para `redoma/` e `deps/` por `scripts/bootstrap.mjs` no `npm install`; atualizado por `npm run update` (decisão do usuário) |
| `redoma/` e `deps/` (locais) | Cópia baixada do motor e do contrato | **Não** (`.gitignore`) | Presentes somente na máquina/CI depois do bootstrap; nunca editados manualmente; qualquer alteração é perdida no próximo update |
| `site-factory` (este projeto, privado) | Aplicação Factory: `sandbox/`, `scripts/bootstrap.mjs`, documentação e configuração | É o próprio projeto | Escrito aqui; publicado por GitHub Actions/`npm run deploy` |
| `.data/orchestrator/` (local) | Clones locais dos repositórios Moljud selecionados no orquestrador do assistente (`redoma`, `site-factory`, `chancela`, `task-manager`, `finance-manager`, `moljud-research`) | **Não** (`.gitignore`) | Criada sob demanda pelo assistente local; cada clone é usado para `npm install`/deploy do seu próprio Worker e nunca faz parte do repositório do Factory |
| `Moljud-Open-Source/Chancela` | Identidade/login/permissões centralizados (Google OAuth, apps, tokens) | Não | Opcional: publicado pelo orquestrador do assistente como **outro Worker**, separado, com banco e secrets próprios; login via Google OAuth e cadastro manual de apps/credencial `chk_…` no painel |
| `Moljud-Open-Source/task-manager`, `finance-manager`, `moljud-research` | Aplicações completas construídas sobre Redoma/Chancela | Não | Opcionais: cada uma roda como Worker próprio (dependem do SSO do Chancela); `finance-manager` aceita `RESEND_API_KEY` opcional e `moljud-research` exige bucket R2 `research-files` |
| `MateusMoutinhoOrg/Emissario`, `MateusMoutinhoOrg/Agnos` | Referências externas de produto (backoffice, agente, gerador de scaffold) | Não | Consulta conceitual; não são dependências |
| Sites gerados | Configuração/conteúdo no SQLite | — | Criados pelo painel/agente; acessados em `/s/<slug>` ou como site principal |

## 3. O que o projeto baixa e o que sobe

```mermaid
flowchart TD
    A[Clone do repositório site-factory<br/>só sandbox, docs, scripts e config] --> B[npm install]
    B --> C[preinstall: scripts/bootstrap.mjs]
    C --> D{redoma/ e deps/ existem?}
    D -- não --> E[git fetch do Moljud-Open-Source/Redoma<br/>copia redoma/ e deps/ para o projeto]
    D -- sim --> F[Mantém o motor local]
    E --> G[npm instala workspaces/dependências<br/>Wrangler, TypeScript etc.]
    F --> G
    G --> H[npm run test / dev / deploy]
    H --> I[Publica o Worker site-factory<br/>a partir da main deste repositório]
    I --> J[Cloudflare: Worker + Durable Object SQLite]
    J --> K[/admin e sites em /s/slug]
    K --> L[Novos sites = registros no banco<br/>sem baixar repositório nem novo deploy]
    M[npm run update<br/>decisão do usuário] --> N[Baixa a versão mais recente do Redoma<br/>mostra diff e pede confirmação]
    N --> E
```

Passo a passo:

1. **Clone:** o repositório vem sem `redoma/` e sem `deps/`; essas pastas estão no `.gitignore`. O projeto contém apenas `sandbox/`, `docs/`, `scripts/bootstrap.mjs`, `package.json`, `package-lock.json`, `tsconfig.json` e `wrangler.jsonc`.
2. **`npm install` (ou `npm ci`):** o npm executa o script `preinstall` → `node scripts/bootstrap.mjs`. Se `redoma/cli.js` e `deps/index.ts` não existirem, o bootstrap faz um `git fetch` raso do endereço em `package.json` → `redoma.updateFrom` (padrão: `https://github.com/Moljud-Open-Source/Redoma.git#main`), copia `redoma/` e `deps/` para a raiz do projeto e apaga a pasta temporária. Se já existirem, o bootstrap não faz nada.
3. **Dependências:** em seguida o npm instala as dependências do workspace `redoma` (Wrangler, TypeScript etc.) conforme `package-lock.json`, e roda o `postinstall` do Redoma (`node redoma/cli.js build install`).
4. **Desenvolvimento e testes:** `npm run dev`, `npm run test` e `npm run deploy` chamam `node redoma/cli.js ...`, agora com o motor presente.
5. **Atualização do motor (opcional, sob confirmação):** `npm run update` baixa a versão mais recente do repositório do Redoma, mostra o que muda, pede confirmação e substitui `redoma/` e `deps/` inteiros. Nunca toca em `sandbox/`, `README.md`, `AGENTS.md` ou `docs/`. É uma ação do usuário; agentes de IA não rodam esse comando por conta própria.
6. **Publicação do Factory:** o código do Factory (`sandbox/`) é versionado apenas neste repositório privado. Cada push na `main` (com GitHub Actions configurado) roda `npm ci` (que baixa o Redoma), `npm run test` e `npm run deploy`; o resultado é a nova versão do Worker em produção.
7. **Segredos:** token da Cloudflare, `FACTORY_MASTER_KEY` e `FACTORY_SETUP_TOKEN` são digitados/gerados no assistente e enviados aos lugares oficiais (GitHub Secrets/Cloudflare Worker secrets), nunca para arquivos do repositório.
8. **Primeiro administrador:** criado via `POST /api/setup` autenticado pelo token de setup.
9. **Sites:** criados, editados e publicados como registros no banco. Não há clone de repositório, download de template externo nem novo pipeline de deploy por site.

## 4. Comandos e o que cada um faz

| Comando | O que faz | Precisa de rede? |
|---|---|---|
| `npm install` / `npm ci` | Instala dependências; o `preinstall` baixa `redoma/` e `deps/` se faltarem | Sim, na primeira vez (ou se o cache/local não tiver o motor) |
| `npm run bootstrap` | Baixa o Redoma somente se estiver faltando; não roda testes nem instala dependências do npm além disso | Só se faltar |
| `npm run bootstrap -- --force` | Apaga `redoma/` e `deps/` locais e baixa novamente do endereço configurado | Sim |
| `npm run update` | Baixa a versão mais recente do Redoma, mostra o diff, pede confirmação, substitui as pastas e roda `npm install` + testes | Sim |
| `npm run dev` | Sobe o app localmente (porta livre a partir de 3000) | Não (exceto serviços externos usados pelo app) |
| `npm run test` | Verifica tipos, roda gates do restrict e testes do sandbox no runtime local | Não |
| `npm run deploy` | Valida e publica o Worker de produção na Cloudflare | Sim |
| `npm run deploy:sandbox:check` | Simula (dry-run) o deploy do Worker separado de sandbox/staging | Sim (autenticação/configuração do Wrangler) |
| `npm run deploy:sandbox` | Valida e publica o mesmo Factory em um Worker separado (`<produção>-sandbox` por padrão), sem alterar o de produção; aceita `-- --name <worker>` e `-- --dry-run` | Sim |
| `npm run secret:sandbox -- list\|set\|remove` | Lista, grava (valor pedido no terminal) ou remove secrets do Worker de sandbox, sem tocar nos de produção | Sim |
| `npm run secret set NOME` | Guarda um segredo localmente (e na Cloudflare, se logado) sem exibir o valor | Depende do destino |

**Importante:** `scripts/bootstrap.mjs` usa o `git` instalado na máquina (ou no runner de CI). Se o `git` não estiver disponível, o `npm install` falha com uma mensagem dizendo para instalá-lo. Uma máquina offline só consegue rodar se já tiver `redoma/` e `deps/` baixados antes ou se usar um cache/local com o motor presente.

Os scripts extras do projeto em `package.json` (`deploy:sandbox`, `deploy:sandbox:check` e `secret:sandbox`) são preservados pelo `npm run update`: o Redoma atualiza apenas os scripts que ele próprio define, sem remover os específicos do Factory.

## 5. O que não é feito

- **Não há monorepo** com cópia de Chancela, task-manager, finance-manager ou moljud-research dentro de `sandbox/`.
- **Não há versionamento dos clones do orquestrador:** os repositórios Moljud selecionados são clonados apenas em `.data/orchestrator/`, pasta local ignorada pelo Git e fora do repositório do Factory; cada componente continua publicado como Worker separado, com URL, banco e secrets próprios.
- **Não há submódulos Git** desses repositórios no MVP (evita acoplamento e builds maiores; se um dia uma biblioteca compartilhada for necessária, a decisão será explícita — pacote npm ou submódulo — com justificativa).
- **Não há download de sites a partir de repositórios:** o conteúdo dos sites vem dos modelos internos do Factory e do agente de IA.
- **Não há deploy automático de mudanças não testadas:** toda publicação passa por `npm run test`/checks do Redoma.
- **Não há atualização silenciosa do motor em produção:** baixar o Redoma na instalação é controlado pelo `package.json`/lock; atualizar a versão é uma decisão consciente (`npm run update`).
- **Não há segredo no bootstrap:** o script baixa somente código público do motor; nenhum token é necessário nem gravado.

## 6. Como funciona a “última versão”

| O quê | Fonte da verdade | Quando atualiza | O que preserva |
|---|---|---|---|
| Motor Redoma (`redoma/`, `deps/`) | Branch `main` de `Moljud-Open-Source/Redoma` | Na primeira instalação (`npm install` → bootstrap) ou em `npm run update` (decisão do usuário) | `sandbox/`, docs e dados |
| Aplicação Factory (`sandbox/`, docs, scripts) | Branch `main` do repositório privado `site-factory` | A cada push + deploy (GitHub Actions/`npm run deploy`) | Dados no Durable Object e secrets do Worker |
| Configurações do agente e chaves cifradas | Banco `settings` no Worker | Imediatamente ao salvar no painel | — |
| Sites e analytics | Bancos `sites`/`views` no Worker | Imediatamente | — |
| Outros Workers Moljud (opcionais, via orquestrador) | Repositório próprio de cada um | Quando cada um for publicado pelo assistente/orquestrador a partir do seu repositório | Banco próprio de cada Worker; clones locais em `.data/orchestrator/` |

**Como fixar a versão do motor:** em `package.json`, use:

```json
"redoma": {
  "restrict": false,
  "updateFrom": "https://github.com/Moljud-Open-Source/Redoma.git#main"
}
```

Troque `main` por uma tag ou commit para fixar a versão. O bootstrap e o `npm run update` respeitam esse endereço. Sem `updateFrom`, vale o padrão `Moljud-Open-Source/Redoma#main`.

**Migrações:** atualizar o código do Factory nunca apaga os sites. O schema do SQLite evolui apenas acrescentando novas migrações ao final da lista; as antigas já executadas não são editadas. Por isso o banco de produção continua válido entre versões.

**Estabilidade x novidade:** para produção, a recomendação é publicar apenas commits testados (o pipeline já roda os testes) e atualizar o motor Redoma em janela tranquila, revisando o diff mostrado pelo `npm run update`. Se for necessário fixar uma versão, use tags/commits do repositório em `updateFrom` em vez de perseguir `main` automaticamente.

## 7. Outros Workers da Moljud (opcional)

O assistente local já oferece o orquestrador opcional de componentes Moljud, mantendo o padrão sem agregação:

1. Cada repositório selecionado (`redoma`, `site-factory`, `chancela`, `task-manager`, `finance-manager`, `moljud-research`) é clonado em `.data/orchestrator/` (ignorado pelo Git) e publicado como **seu próprio Worker** na Cloudflare, com URL, banco e secrets próprios.
2. O Factory e os apps guardam apenas URL e credenciais de integração (ex.: `CHANCELA_URL` e a chave `chk_…` em `CHANCELA_API_KEY` nos secrets), nunca o código do outro projeto dentro de `sandbox/`.
3. Cada um tem seu próprio banco e ciclo de atualização; a integração é por HTTP e o login dos apps é via SSO do Chancela (Google OAuth).
4. As dependências são resolvidas automaticamente (Chancela antes dos apps SSO; Redoma incluído como motor), com deploy e health check `/healthz` por componente, retomada da publicação e checklist de passos manuais. Continuam manuais: cadastrar apps e copiar a credencial `chk_…` no painel do Chancela, configurar o Google OAuth/Google Cloud e criar/ativar o bucket R2 `research-files` do moljud-research.

## 8. Segurança da cadeia de suprimentos

- Repositório **privado** e histórico no GitHub; acesso apenas de quem participa do projeto.
- O motor Redoma é baixado por HTTPS/Git do repositório oficial; para produção, fixe um commit/tag confiável em `updateFrom` e revise o diff antes de `npm run update`.
- `package-lock.json` fixa as versões das dependências npm; o Redoma atualiza o próprio lock no `npm run update`.
- Tokens da Cloudflare com escopo mínimo (Workers Scripts Edit etc.) guardados só em GitHub Secrets/ambiente do assistente; nunca no repositório.
- Toda alteração de código passa por revisão/diff e testes antes de produção.
- Chave mestra e segredos do Worker não são afetados por deploy de código; se a chave mestra for trocada, as chaves cifradas precisam ser recadastradas.
- O assistente local escuta apenas `127.0.0.1` e não persiste credenciais em disco.
- `redoma/` e `deps/` ficam fora do Git; um clone limpo não carrega código de motor potencialmente desatualizado, e o CI sempre baixa a versão definida em `package.json`.

## 9. Implicações para o desenvolvimento

- O trabalho de código acontece somente em `sandbox/` e na documentação; `scripts/bootstrap.mjs` é a única ferramenta de projeto fora do sandbox e só cuida do download do motor.
- O destino de deploy de sandbox/homologação (`npm run deploy:sandbox`) também fica em `sandbox/` (`deploy-sandbox.ts` e `deploy-target.ts`) e só orquestra o Wrangler com outro nome de Worker; não altera `redoma/` nem o Worker de produção.
- `redoma/` e `deps/` nunca são editados manualmente e nunca são commitados; se o motor precisar mudar, a mudança acontece no repositório oficial do Redoma e chega por `npm run update`/`bootstrap`.
- O deploy é o único momento em que o Worker muda de versão; criar/editar/publicar sites é operação de banco em tempo de execução.
- Novos recursos do Factory (ex.: uploads em R2, chat público, domínios por site) entram como novas migrações e rotas neste repositório, sem importar repositórios inteiros da Moljud.
- O assistente local (`npm run setup`) é a camada de conveniência sobre esse modelo: valida token, garante que o motor foi baixado, publica o Factory, configura secrets e cria o administrador; opcionalmente, atua como orquestrador de componentes Moljud (presets, dependências, Workers separados e retomada). O mesmo configurador atende aos dois ambientes (Local e Cloudflare Create Application) por meio do radio de ambiente.
