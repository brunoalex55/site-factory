# 06 — Repositórios, versões e atualizações

[Índice](../../README.md) · [English](../en/06-repositories-and-updates.md) · Anterior: [Referência técnica](05-referencia-tecnica.md)

## 1. Resposta curta

O repositório `site-factory` **versiona apenas o Factory**. O motor Redoma **não fica no Git**: ele é baixado sob demanda do repositório oficial `Moljud-Open-Source/Redoma` para as pastas locais `redoma/` e `deps/`, que estão no `.gitignore`.

O Factory é uma aplicação sobre o Redoma, e **tudo o que é regra de negócio fica no Factory**: loja, métodos de pagamento (`pix`, `card`, `boleto`), provedores, webhooks, credenciais cifradas, pedidos, clientes, administradores, templates e renderização estão somente em `sandbox/`, `scripts/payments.mjs`, `payment-providers.json` e `docs/`. Nada disso é adicionado a `redoma/` ou `deps/`.

O deploy pode ter dois destinos independentes usando o mesmo código: o Worker de produção (`npm run deploy`) e um Worker separado de sandbox/homologação (`npm run deploy:sandbox`), com banco, secrets e endereço próprios. O destino de sandbox fica em `sandbox/deploy-sandbox.ts`/`sandbox/deploy-target.ts` e é apenas orquestração de deploy (não é regra de negócio); detalhes e motivo em [Implantação e operação](04-implantacao-e-operacao.md#d-worker-separado-de-sandboxhomologação-opcional-recomendado).

O configurador atua como **orquestrador**, não como agregador de repositórios:

- **baixa o motor Redoma** quando o projeto ainda não o tem (`npm install`, que roda `scripts/bootstrap.mjs` antes de instalar as dependências) ou quando o usuário força (`npm run bootstrap -- --force`);
- **atualiza o motor** quando o usuário confirma (`npm run update`), substituindo apenas `redoma/` e `deps/`;
- **publica o código do Factory** a partir deste repositório privado (`site-factory`), sempre pela branch `main` e depois dos testes;
- **baixa adaptadores de pagamento sob demanda** pelo catálogo `payment-providers.json` + `scripts/payments.mjs` para `sandbox/payments/providers/` e logos em `sandbox/public/assets/providers/`; o núcleo do Factory não contém regras de provedor e os adaptadores não guardam segredos;
- **não baixa** Chancela, task-manager, finance-manager ou moljud-research para dentro do Factory no MVP. Se algum dia forem usados, serão **Workers separados**, cada um publicado do seu próprio repositório e conectados por URL/chave;
- **sites criados são dados** no banco SQLite do Worker (não são baixados de repositório nem geram deploy).

Em resumo: o Git guarda o Factory; o Redoma é uma dependência de build baixada para o disco; os sites são dados no banco; provedores de pagamento são adaptadores baixados sob demanda e escolhidos por site no painel.

**Importante sobre pagamentos:** como a Cloudflare exige que o código execute dentro do bundle do Worker, **instalar um adaptador novo exige novo build/deploy**. Já trocar entre provedores instalados, mudar ambiente (teste/produção) ou alterar credenciais de um site é feito no painel **sem deploy**. Detalhes em [Loja, pagamentos e clientes](07-loja-e-pagamentos.md).

## 2. Papel de cada repositório

| Repositório / item | O que é | Entra no Git do Factory? | Como é usado |
|---|---|---|---|
| `Moljud-Open-Source/Redoma` | Motor e template TypeScript para Cloudflare Workers/Linux (servidor, banco, arquivos, cron, secrets, testes, deploy) | **Não** | Baixado para `redoma/` e `deps/` por `scripts/bootstrap.mjs` no `npm install`; atualizado por `npm run update` (decisão do usuário) |
| `redoma/` e `deps/` (locais) | Cópia baixada do motor e do contrato | **Não** (`.gitignore`) | Presentes somente na máquina/CI depois do bootstrap; nunca editados manualmente; qualquer alteração é perdida no próximo update |
| `site-factory` (este projeto, privado) | Aplicação Factory: `sandbox/`, `scripts/bootstrap.mjs`, documentação e configuração | É o próprio projeto | Escrito aqui; publicado por GitHub Actions/`npm run deploy` |
| `Moljud-Open-Source/Chancela` | Identidade/login/permissões centralizados (Google OAuth, apps, tokens) | Não no MVP | Opcional no futuro como **outro Worker**, separado; o Factory usaria login próprio + link para SSO |
| `Moljud-Open-Source/task-manager`, `finance-manager`, `moljud-research` | Aplicações completas construídas sobre Redoma/Chancela | Não | Referência de padrões e, quando muito, itens de catálogo; se instaladas, cada uma roda como Worker próprio |
| `MateusMoutinhoOrg/Emissario`, `MateusMoutinhoOrg/Agnos` | Referências externas de produto (backoffice, agente, gerador de scaffold) | Não | Consulta conceitual; não são dependências |
| `payment-providers.json` + `scripts/payments.mjs` | Catálogo versionado e instalador de adaptadores de pagamento (Mercado Pago, Stripe, PagSeguro/PagBank, Asaas, Pagar.me, InfinitePay e novos provedores) | Sim (catálogo e script) | `node scripts/payments.mjs add <id>` baixa o adaptador para `sandbox/payments/providers/<id>.ts`; logo em `sandbox/public/assets/providers/<id>.svg` |
| Adaptador baixado (`sandbox/payments/providers/<id>.ts`) | Regras de um provedor: criar checkout, validar webhook, campos de credencial e métodos suportados | Conforme escolha; sem segredos | Instalado sob demanda; removido com `node scripts/payments.mjs remove <id>`; novo adaptador exige build/deploy |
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
10. **Adaptadores de pagamento (sob demanda):** o catálogo `payment-providers.json` lista os provedores com logo, versão, formas de pagamento, campos de credencial e origem do adaptador. `node scripts/payments.mjs add <id>` baixa o código do adaptador para `sandbox/payments/providers/<id>.ts` e registra a instalação local (`provider_downloads`/estado do build). O build seguinte inclui o adaptador no Worker; no painel o site escolhe o provedor instalado, o ambiente e as credenciais, que ficam **cifradas por site** no SQLite (`site_payments`). `remove <id>` tira o adaptador de provedores não usados ou desativa o pagamento do site com aviso até reinstalar/trocar. Nenhum segredo de provedor é baixado ou versionado.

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
| `node scripts/payments.mjs list` | Lista o catálogo de provedores de pagamento com logo, versão e se o adaptador está instalado | Não |
| `node scripts/payments.mjs add <id>` | Baixa o adaptador do provedor escolhido do catálogo/origem configurada para `sandbox/payments/providers/<id>.ts` | Sim |
| `node scripts/payments.mjs remove <id>` | Remove o adaptador (recusa/avisa se algum site usa; desativa com confirmação) | Não |

**Importante:** `scripts/bootstrap.mjs` usa o `git` instalado na máquina (ou no runner de CI). Se o `git` não estiver disponível, o `npm install` falha com uma mensagem dizendo para instalá-lo. Uma máquina offline só consegue rodar se já tiver `redoma/` e `deps/` baixados antes ou se usar um cache/local com o motor presente.

Os scripts extras do projeto em `package.json` (`deploy:sandbox`, `deploy:sandbox:check` e `secret:sandbox`) são preservados pelo `npm run update`: o Redoma atualiza apenas os scripts que ele próprio define, sem remover os específicos do Factory.

## 5. O que não é feito

- **Não há monorepo** com cópia de Chancela, task-manager, finance-manager ou moljud-research dentro de `sandbox/`.
- **Não há submódulos Git** desses repositórios no MVP (evita acoplamento e builds maiores; se um dia uma biblioteca compartilhada for necessária, a decisão será explícita — pacote npm ou submódulo — com justificativa).
- **Não há download de sites a partir de repositórios:** o conteúdo dos sites vem dos modelos internos do Factory e do agente de IA.
- **Não há deploy automático de mudanças não testadas:** toda publicação passa por `npm run test`/checks do Redoma.
- **Não há atualização silenciosa do motor em produção:** baixar o Redoma na instalação é controlado pelo `package.json`/lock; atualizar a versão é uma decisão consciente (`npm run update`).
- **Não há segredo no bootstrap:** o script baixa somente código público do motor; nenhum token é necessário nem gravado.
- **Não há carregamento dinâmico de código em produção:** instalar um adaptador de pagamento novo é uma decisão de build/deploy; o painel só ativa/altera entre os adaptadores já incluídos no Worker.
- **Não há credenciais em adaptadores, catálogo ou repositório:** cada site guarda as suas cifradas com `FACTORY_MASTER_KEY`.

## 6. Como funciona a “última versão”

| O quê | Fonte da verdade | Quando atualiza | O que preserva |
|---|---|---|---|
| Motor Redoma (`redoma/`, `deps/`) | Branch `main` de `Moljud-Open-Source/Redoma` | Na primeira instalação (`npm install` → bootstrap) ou em `npm run update` (decisão do usuário) | `sandbox/`, docs e dados |
| Aplicação Factory (`sandbox/`, docs, scripts) | Branch `main` do repositório privado `site-factory` | A cada push + deploy (GitHub Actions/`npm run deploy`) | Dados no Durable Object e secrets do Worker |
| Configurações do agente e chaves cifradas | Banco `settings` no Worker | Imediatamente ao salvar no painel | — |
| Sites, loja, pedidos e analytics | Bancos `sites`/`views`/`orders`/`products`/`customers` etc. no Worker | Imediatamente | — |
| Adaptadores de pagamento (`sandbox/payments/providers/`, logos) | Catálogo `payment-providers.json` + origem configurada | Ao rodar `scripts/payments.mjs add/remove` e gerar novo build/deploy | Dados dos sites, credenciais cifradas e pedidos |
| Credenciais de pagamento de cada site | Banco `site_payments` (cifradas) | Imediatamente ao salvar no painel | Pedidos antigos preservam o provedor usado na época |
| Outros Workers Moljud (se um dia usados) | Repositório próprio de cada um | Quando cada um for publicado do seu repositório | Banco próprio de cada Worker |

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

## 7. Outros Workers da Moljud no futuro (opcional)

Se o projeto evoluir para usar o Chancela (login central) ou outros apps da Moljud, o padrão continua sem agregação:

1. Cada repositório é publicado como **seu próprio Worker** na Cloudflare (ou na conta indicada pelo cliente).
2. O Factory guarda apenas a URL e as credenciais de integração (ex.: `CHANCELA_URL` e uma chave `chk_…` em secrets), nunca o código do outro projeto.
3. Cada um tem seu próprio banco e ciclo de atualização; a integração é por HTTP.
4. O assistente local pode, no futuro, oferecer publicar esses Workers separadamente — sempre a partir do repositório oficial de cada um e com confirmação.

## 8. Segurança da cadeia de suprimentos

- Repositório **privado** e histórico no GitHub; acesso apenas de quem participa do projeto.
- O motor Redoma é baixado por HTTPS/Git do repositório oficial; para produção, fixe um commit/tag confiável em `updateFrom` e revise o diff antes de `npm run update`.
- `package-lock.json` fixa as versões das dependências npm; o Redoma atualiza o próprio lock no `npm run update`.
- Tokens da Cloudflare com escopo mínimo (Workers Scripts Edit etc.) guardados só em GitHub Secrets/ambiente do assistente; nunca no repositório.
- Toda alteração de código passa por revisão/diff e testes antes de produção.
- Chave mestra e segredos do Worker não são afetados por deploy de código; se a chave mestra for trocada, as chaves cifradas precisam ser recadastradas.
- O assistente local escuta apenas `127.0.0.1` e não persiste credenciais em disco.
- Adaptadores de pagamento são baixados de origem conhecida no catálogo, revisáveis no diff antes do build/deploy e não contêm segredos; para produção, fixe versão/commit no catálogo e revise o adaptador baixado.
- `redoma/` e `deps/` ficam fora do Git; um clone limpo não carrega código de motor potencialmente desatualizado, e o CI sempre baixa a versão definida em `package.json`.

## 9. Implicações para o desenvolvimento

- O trabalho de código acontece somente em `sandbox/` e na documentação; `scripts/bootstrap.mjs` é a única ferramenta de projeto fora do sandbox e só cuida do download do motor.
- O destino de deploy de sandbox/homologação (`npm run deploy:sandbox`) também fica em `sandbox/` (`deploy-sandbox.ts` e `deploy-target.ts`) e só orquestra o Wrangler com outro nome de Worker; não altera `redoma/` nem o Worker de produção.
- `redoma/` e `deps/` nunca são editados manualmente e nunca são commitados; se o motor precisar mudar, a mudança acontece no repositório oficial do Redoma e chega por `npm run update`/`bootstrap`.
- O deploy é o único momento em que o Worker muda de versão; criar/editar/publicar sites é operação de banco em tempo de execução.
- Novos recursos do Factory (ex.: uploads em R2, chat público, domínios por site) entram como novas migrações e rotas neste repositório, sem importar repositórios inteiros da Moljud.
- Provedores de pagamento entram como adaptadores no catálogo (`payment-providers.json`), com logo em `sandbox/public/assets/providers/<id>.svg`, campos de credencial, métodos suportados e validação de webhook; o núcleo e os dados dos sites não mudam ao acrescentar provedor.
- O assistente local (Fase 4) é a camada de conveniência sobre esse modelo: valida token, garante que o motor foi baixado, publica o Factory, configura secrets e cria o administrador. O mesmo configurador atende aos dois ambientes (Local e Cloudflare Create Application) por meio do radio de ambiente.
