# 07 — Loja, pagamentos e clientes

[Índice](../../README.md) · [English](../en/07-store-and-payments.md) · Anterior: [Repositórios e atualizações](06-repositorios-e-atualizacoes.md) · [Referência técnica](05-referencia-tecnica.md)

> Esta é a especificação do MVP ampliado. Cada site pode ser apenas uma página institucional, um **checkout simples** ou uma **loja completa**, com o provedor de pagamento e o modo de cliente escolhidos no painel.

## 1. Visão geral

O Factory deixa de ser só um publicador de sites: cada site pode vender produtos ou serviços sem novo deploy e sem repositório próprio. A loja, os clientes, os pedidos e a configuração de pagamento ficam no SQLite do Worker, isolados por site (`site_id`).

Três decisões ficam no painel, por site:

| Decisão | Valores | Onde |
|---|---|---|
| Vender | desligado, **checkout simples** ou **loja completa** | Site → Loja e pagamentos |
| Quem pode comprar | **só visitante**, **conta opcional** ou **conta obrigatória** | Site → Loja e pagamentos |
| Como receber | provedor escolhido + credenciais + ambiente (teste/produção) | Site → Loja e pagamentos |

### 1.1 Opções livres e independentes

As escolhas são **livres e combináveis**, nunca uma combinação fechada:

- Pode existir **checkout simples com conta obrigatória**, **loja completa só para visitantes**, **checkout simples com conta opcional**, ou qualquer outra combinação.
- Cada site escolhe seu próprio modo de venda, modo de cliente, provedor, ambiente e credenciais; um site não afeta o outro.
- Qualquer opção pode ser **alterada depois no painel**, sem recriar o site e sem perder produtos, clientes ou pedidos: mudar de simples para completa preserva o catálogo e os pedidos; voltar para simples apenas esconde carrinho/frete; mudar o modo de cliente vale para os próximos checkouts e não apaga pedidos antigos.
- O provedor pode ser trocado por outro adaptador instalado; pedidos antigos guardam o provedor usado na época e continuam consultáveis.
- O administrador também escolhe livremente suas formas de login: pode ter **senha, Google ou ambos**, e pode definir, trocar ou remover a senha e vincular o Google quando os dois estiverem disponíveis.
- Os padrões iniciais (checkout simples, só visitante, venda desligada) são apenas sugestões de conveniência: o administrador pode mudar tudo na hora que quiser.
- Novos provedores podem ser adicionados ao catálogo e instalados sob demanda, sem mudar as regras do núcleo.

![Fluxo de loja e pagamento](../diagrams/store-payment-flow.svg)

## 2. Modos de venda

| Recurso | Checkout simples | Loja completa |
|---|---|---|
| Catálogo de produtos/serviços | Sim | Sim |
| Botão “Comprar” direto (sem carrinho) | Sim | — |
| Carrinho com vários itens e quantidades | Não | Sim |
| Estoque por produto | Sim | Sim |
| Cupom de desconto | Sim (quando cadastrado) | Sim |
| Opções de frete/entrega | Opcional | Sim (quando cadastradas) |
| Pedido, status e histórico no painel | Sim | Sim |
| Histórico de pedidos para o cliente | Sim (conforme modo de cliente) | Sim (conforme modo de cliente) |

### 2.1 Checkout simples

Ideal para consultorias, serviços e vendas de um item por vez:

1. O site mostra os produtos/serviços ativos com preço e botão **Comprar**.
2. O botão abre `/s/<slug>/checkout?product=<id>` (sem carrinho).
3. O cliente informa nome, e-mail, telefone e, se o produto exigir envio, escolhe a opção de frete.
4. Escolhe a forma de pagamento suportada pelo provedor (Pix, cartão, boleto).
5. O pedido é criado como `pending` e o provedor gera o checkout.
6. O cliente é levado ao checkout hospedado do provedor ou recebe Pix/boleto; o site acompanha o pedido em `/s/<slug>/pedido/<token>`.
7. O webhook confirma o pagamento e o painel atualiza o pedido para `paid`.

### 2.2 Loja completa

Fluxo de e-commerce sem criar tema ou código:

- Catálogo com imagem (URL `https`), categoria, descrição, preço em centavos e estoque opcional (vazio = ilimitado).
- Carrinho salvo no navegador (`localStorage`), com adição, alteração de quantidade e remoção.
- Cupons por site:
  - `percent`: percentual de desconto (inteiro de 1 a 100);
  - `fixed`: valor fixo em centavos;
  - subtotal mínimo, limite opcional de usos, validade opcional e ativação.
- Opções de frete/entrega por site: nome, valor em centavos, observação e ativação. Sem opções cadastradas, o frete é zero.
- Estoque reservado na criação do pedido e devolvido se o pedido for cancelado, falhar ou expirar sem pagamento.
- Histórico de pedidos no painel e, para o cliente, em “Meus pedidos” quando o modo de cliente permitir conta.

## 3. Modo de cliente (escolhido no painel)

Cada site escolhe independentemente:

| Modo | Comportamento | Conta de cliente |
|---|---|---|
| **Só visitante** (`guest`) | Compra sem cadastro; pedido guarda nome, e-mail, telefone e endereço informados; acompanhamento pelo link com token do pedido | Interface de conta oculta |
| **Conta opcional** (`optional`) | Visitante compra normalmente; quem quiser pode criar conta e entrar para ver histórico | Cadastro e login disponíveis |
| **Conta obrigatória** (`required`) | É preciso entrar ou criar conta antes de finalizar o pedido | Checkout exige sessão de cliente |

Regras:

- O administrador pode **alterar o modo a qualquer momento** no painel; pedidos antigos continuam válidos.
- Clientes são isolados por site: o mesmo e-mail em dois sites gera duas contas independentes.
- Cadastro de cliente: nome, e-mail, telefone (opcional) e senha (mínimo 8 caracteres, PBKDF2-SHA256 com sal), **ou** conta Google.
- **Login com Google para clientes:** quando o Google OAuth está configurado no Factory e o administrador habilita essa opção no site, o cliente vê os botões “Entrar com Google” e “Criar conta com Google” na área do cliente e no checkout (modo opcional/obrigatório). No primeiro acesso com Google, o e-mail verificado cria automaticamente a conta daquele cliente naquele site (`google_sub` vinculado); quem já tem conta com o mesmo e-mail tem a conta existente vinculada ao Google. O cliente criado só com Google pode definir uma senha depois em **Minha conta**. Contas Google são isoladas por site e nunca dão acesso ao `/admin`.
- Login de cliente: e-mail e senha e/ou Google; cookie `HttpOnly`, `SameSite=Lax`, com `Path=/s/<slug>` para não vazar entre sites; validade de 7 dias.
- O administrador escolhe livremente por site se o login com Google para clientes está habilitado (`customer_google_enabled`), independente do login Google dos administradores.
- Sessão expirada ou logout não apagam pedidos já feitos.
- Cliente cadastrado vê em “Meus pedidos” nome, data, itens, total e status dos seus pedidos naquele site.
- Visitante consulta o pedido pelo link `/s/<slug>/pedido/<token>` (token aleatório impossível de adivinhar).
- LGPD: guardar apenas o necessário para atender o pedido e a conta; senhas com hash; sem dados de cartão no Factory.

## 4. Administradores e formas de login

- O primeiro administrador é criado em `/setup` (ou pelo assistente local) com e-mail, nome e senha — ou com Google, e depois pode definir senha em **Conta**.
- Em **Configurações → Administradores**, o administrador atual pode:
  - adicionar outro administrador (e-mail, nome e senha inicial, ou somente Google);
  - remover outro administrador (nunca a si mesmo nem o último administrador);
  - redefinir a senha de outro administrador.
- Todos os administradores do MVP têm o mesmo poder (papel `admin`); papéis diferentes ficam para depois.
- **Qualquer administrador pode entrar das duas formas**, desde que cada uma esteja disponível:
  - **E-mail e senha**, se ele tiver senha definida;
  - **Conta Google**, quando o Google OAuth estiver configurado e o e-mail verificado da conta Google coincidir com o e-mail do administrador. No primeiro acesso, o `sub` do Google é vinculado automaticamente àquele administrador.
- Na tela de login, o formulário de e-mail e senha aparece sempre e o botão **Entrar com Google** aparece quando o Google está configurado.
- Um administrador criado só com Google pode usar o Google imediatamente e definir uma senha depois em **Conta → Trocar senha**.
- Trocar a senha exige a senha atual quando ela existe; a sessão continua válida.
- Limite de segurança: 8 falhas de senha por e-mail em 15 minutos bloqueiam temporariamente novas tentativas; a mensagem não revela se o e-mail existe.
- O login com Google só cria sessão para e-mail já cadastrado como administrador; não cria administrador sozinho.

## 5. Provedores de pagamento e adaptadores

### 5.1 Lista e logos no painel

O painel **Loja e pagamentos** lista o catálogo de provedores com **logo**, nome, situação (`disponível`, `instalado`, `não instalado`) e formas suportadas:

- **Mercado Pago** — Pix, cartão, boleto;
- **Stripe** — cartão, Pix (Brasil), assinaturas;
- **PagSeguro / PagBank** — Pix, cartão, boleto;
- **Asaas** — Pix, boleto, cartão;
- **Pagar.me** — Pix, cartão, boleto;
- **InfinitePay** — Pix, cartão, checkout simples.

O catálogo é extensível: na primeira entrega, esses **seis provedores** são implementados como adaptadores de referência; os próximos provedores brasileiros entram usando o mesmo formato/contrato como base, com seu próprio logo em `sandbox/public/assets/providers/<id>.svg`, declarando formas de pagamento, campos de credencial e URL de webhook — sem alterar o núcleo do Factory. Os logos servem para identificação do serviço; as marcas pertencem aos respectivos titulares.

### 5.2 Adaptadores baixados sob demanda

O núcleo do Factory não contém regras específicas de cada provedor. Cada provedor é um **adaptador** separado, obtido sob demanda, no mesmo espírito do bootstrap do Redoma — mas **todo esse código é do seu projeto**, nunca do Redoma: o motor não conhece loja, métodos de pagamento, provedores, clientes nem administração; ele só oferece rotas, SQLite, HTTP de saída, secrets, cron e testes. Métodos de pagamento (`pix`, `card`, `boleto`), credenciais, checkout e webhooks ficam em `sandbox/payments/` e nos scripts/catálogo do projeto.

```text
payment-providers.json        catálogo: id, nome, logo, repo/url do adaptador, versão
scripts/payments.mjs          lista, baixa, atualiza e remove adaptadores
sandbox/payments/providers/   adaptadores baixados (gerados/versionados conforme escolha)
site_payments (SQLite)        provedor ativo, ambiente e credenciais cifradas de cada site
```

- `node scripts/payments.mjs list` mostra o catálogo e o que já está instalado.
- `node scripts/payments.mjs add <id>` baixa o adaptador escolhido da origem configurada para `sandbox/payments/providers/<id>.ts` e registra o provedor no catálogo instalado.
- `node scripts/payments.mjs remove <id>` remove o adaptador de um provedor que não esteja em uso por sites ativos (ou pede confirmação para desativar antes).
- Como o Worker na Cloudflare precisa do código no bundle, **baixar um adaptador novo exige novo build/deploy**. Dentro do painel, o provedor já instalado pode ser escolhido, ativado, configurado, **alterado** e ter suas credenciais trocadas sem novo deploy.
- Os adaptadores baixados não contêm segredos: credenciais ficam cifradas no banco por site.
- Se o adaptador de um provedor já usado por algum site for removido, o site fica com pagamento desativado com aviso até reinstalar o adaptador ou trocar de provedor.

![Adaptadores de pagamento](../diagrams/payment-adapters-flow.svg)

### 5.3 Configuração por site

Cada site tem seu próprio registro `site_payments`:

- `provider`: id do provedor escolhido (`mercadopago`, `stripe`, `pagseguro`, `asaas`, `pagarme`, `infinitepay` ou futuro);
- `enabled`: liga/desliga o checkout daquele site;
- `mode`: `sandbox` (teste/homologação) ou `production`, escolhido por site; o adaptador usa o endpoint correspondente do provedor;
- credenciais específicas do adaptador, por exemplo `accessToken`, `secretKey`, `webhookSecret`, `handle`, cifradas em conjunto com AES-GCM 256 bits (chave derivada de `FACTORY_MASTER_KEY`), **separadas por ambiente** (`sandbox` e `production`) para trocar de ambiente sem misturar chaves;
- configurações não secretas, como título exibido no checkout, instruções e URL de retorno.

Regras:

- **Conta por site:** cada site usa a conta/credencial do seu dono; o dinheiro cai direto na conta do provedor configurada naquele site.
- O painel nunca devolve credenciais nem chaves; mostra apenas “Chave salva” e permite substituir ou remover.
- Sem `FACTORY_MASTER_KEY`, o painel explica o que fazer e não salva credenciais em texto puro.
- Trocar de provedor exige confirmação porque credenciais do provedor antigo não são aproveitadas.
- Alterar credenciais ou ambiente de um site não afeta os outros sites.

### 5.4 Checkout e webhooks

O Factory não armazena dados de cartão. Por padrão usa **checkout hospedado** do provedor:

1. O cliente clica em pagar no checkout do site.
2. O Worker valida itens, estoque, cupom, frete e cliente; cria um pedido `pending` com token público.
3. O adaptador chama a API do provedor via `deps.http` com as credenciais do site e recebe:
   - uma URL de checkout hospedado para redirecionar o cliente; ou
   - dados de Pix copia-e-cola/QR code; ou
   - link/linha digitável de boleto.
4. O pedido guarda id externo e dados públicos do pagamento (nunca credenciais).
5. O provedor chama o webhook público:
   `https://<endereço>/api/payments/webhook/<provider>/<siteId>`
6. O adaptador verifica a assinatura/token do webhook, identifica o pedido pelo id externo/referência e devolve o novo status.
7. O Worker grava o evento em `payment_events` (idempotente por `provider + event_id`), atualiza o pedido para `paid`, `failed`, `canceled` ou `refunded`, confirma o uso do cupom e o pagamento.
8. O cliente vê o novo status em `/s/<slug>/pedido/<token>`.

Status do pedido: `pending`, `paid`, `failed`, `canceled`, `refunded`.

Formas de pagamento no checkout dependem do que o adaptador e a conta do provedor suportam: `pix`, `card`, `boleto`. O adaptador rejeita método não suportado com mensagem clara antes de chamar o provedor.

## 6. Backoffice: telas de loja e pagamentos

### 6.1 No editor do site — aba “Loja e pagamentos”

- **Vender neste site:** desligado / checkpoint simples / loja completa.
- **Modo de cliente:** só visitante / conta opcional / conta obrigatória.
- **Provedor ativo:** cartões com logo, provedor instalado, ambiente (teste ou produção), situação e botão **Alterar**.
- **Credenciais do provedor:** campos definidos pelo adaptador (senha), botão **Salvar credenciais**, aviso de criptografia e botão **Remover**.
- **Produtos/serviços:** lista com nome, preço, estoque, ativo; botões Novo, Editar, Excluir; cadastro com imagem URL, categoria, descrição, estoque opcional e ativo.
- **Cupons:** lista e criação/edição/remoção (código, tipo percentual/fixo, valor, subtotal mínimo, limite, validade, ativo).
- **Frete e entrega:** opções por site (nome, valor, observação, ativo).
- **Webhook:** URL copiável por provedor/site para cadastrar no painel do provedor.

### 6.2 Pedidos, clientes e pagamentos

- **Pedidos:** filtros por site e status; tabela com número/data, cliente, itens, total, método, provedor, status, botão Detalhes. Detalhes mostram itens, endereço, referência externa e histórico de eventos do webhook.
- **Clientes:** por site, com nome, e-mail, telefone, quantidade de pedidos e total gasto (pedidos pagos). Visível conforme o modo de cliente e os dados existentes.
- **Analytics:** vendas pagas por período e site (total e quantidade), além das visitas já existentes.
- **Configurações → Administradores:** lista de administradores, método disponível (senha/Google), adicionar, remover (respeitando último administrador) e redefinir senha.

## 7. Segurança, privacidade e limites

- **Credenciais de pagamento:** AES-GCM 256 bits por site, chave derivada via SHA-256 de `FACTORY_MASTER_KEY`; IV aleatório de 12 bytes por valor; nunca retornadas pela API nem renderizadas no HTML.
- **Isolamento entre sites:** pedidos, produtos, cupons, clientes, sessões de clientes e configurações têm `site_id`; APIs públicas resolvem o site pelo slug e nunca aceitam outro `site_id`.
- **Webhooks:** verify de assinatura/token pelo adaptador; eventos repetidos não duplicam efeito; payload salvo para auditoria sem expor segredos.
- **CSRF/XSS:** todas as mutações administrativas exigem `X-Factory-CSRF: 1` e `Origin` compatível; renderização escapa textos; conteúdo do site não executa HTML/JS arbitrário.
- **Senhas:** administradores e clientes usam PBKDF2-SHA256 com sal; nunca texto puro.
- **Dados de cartão:** o Factory não coleta nem armazena número de cartão; o checkout é hospedado pelo provedor.
- **LGPD:** coletar nome, e-mail, telefone e endereço apenas quando necessários; não guardar IP do visitante no analytics; permitir exclusão de conta de cliente e de dados pessoais sob solicitação do titular.
- **Boas práticas do provedor:** taxas, prazos de liberação, antifraude e obrigações fiscais são da conta do provedor de cada site.

## 8. Critérios de aceite (pagamentos e loja)

- [ ] Administrador escolhe no painel: não vender, checkout simples ou loja completa, e o modo de cliente (`guest`/`optional`/`required`).
- [ ] Administrador adiciona/remove outros administradores; último administrador não pode ser removido.
- [ ] Administrador com senha e Google vinculado consegue entrar pelos dois métodos; administrador só-Google pode definir senha e passar a entrar pelos dois.
- [ ] Painel lista provedores com logo e situação; adaptador instalado pode ser escolhido, alterado e configurado por site sem novo deploy.
- [ ] Credenciais de pagamento são cifradas por site, nunca aparecem na API e exigem `FACTORY_MASTER_KEY`; trocar/remover funciona.
- [ ] Produtos, cupons e frete têm CRUD no painel; site em checkout simples vende um item direto; loja completa vende carrinho com vários itens.
- [ ] Estoque é reservado no pedido e devolvido em cancelamento/falha; cupom respeita mínimo, validade e limite.
- [ ] Checkout cria pedido `pending`, chama o adaptador e redireciona/retorna dados do pagamento; webhook válido confirma e é idempotente.
- [ ] Webhook sem assinatura/token válido é rejeitado com 401/403 e não altera pedido.
- [ ] Cliente em modo `optional` pode comprar como visitante ou criar conta; em `required`, só compra logado; contas são isoladas por site.
- [ ] Cliente cadastrado vê seus pedidos e status; visitante consulta pelo link com token do pedido.
- [ ] Pedidos feitos como visitante continuam consultáveis e não são apagados ao mudar o modo de cliente.
- [ ] Testes automatizados do Redoma cobrem autenticação, loja, checkout, cupom, estoque, webhook e isolamento entre sites.
