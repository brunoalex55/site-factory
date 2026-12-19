# 01 — Conceito

[Índice](../../README.md) · [English](../en/01-concept.md) · Próximo: [Arquitetura](02-arquitetura.md)

## 1. O problema

Publicar um site novo normalmente exige repetir várias etapas para cada projeto: criar repositório, configurar hospedagem, instalar banco, montar autenticação, integrar um gerador de conteúdo, configurar analytics e implantar. Para quem não programa, cada uma dessas etapas é uma barreira; para quem programa, é trabalho repetido em todo projeto.

## 2. A ideia em uma frase

**Um único Worker na Cloudflare que funciona como fábrica de sites:** o administrador entra no painel, informa um briefing, um agente de IA monta o conteúdo estruturado, o site é revisado e publicado em um endereço próprio — sem criar repositório novo e sem novo deploy.

## 3. O que o produto resolve

| Antes (por site) | Com o Site Factory |
|---|---|
| Novo repositório e novo deploy | Um site novo é um registro no banco; fica no ar em segundos |
| Hospedagem, HTTPS e banco configurados à mão | Tudo já vem da Cloudflare e do Redoma |
| Login e permissões implementados do zero | Login de administrador próprio já incluído; Google opcional |
| Chaves de IA espalhadas em arquivos | Chave cadastrada no painel e criptografada no banco |
| Analytics com cookies e scripts de terceiros | Contagem feita pelo próprio Worker, sem cookies |
| Prompt e custo de IA sem controle | Tela de configuração do agente com janela de contexto e presets |
| Cada alteração de texto exige programador | Editor visual de seções no backoffice; a IA ajuda a escrever |

### O que ele entrega, na prática

1. **Criação de sites por briefing:** nome, tipo, público, serviços, tom e cores ⇒ conteúdo em JSON validado.
2. **Publicação imediata:** `/s/<slug>` para cada site; um site publicado pode ser marcado como principal e ocupar a raiz `/`.
3. **Backoffice completo e simples:** sites, chaves de API, agente/janela de contexto, analytics e conta.
4. **Segurança desde o início:** hash de senha, sessões, proteção CSRF, limite de tentativas, criptografia de segredos e escape de HTML.
5. **Operação barata:** plano gratuito da Cloudflare é suficiente para começar; o único custo variável é o uso do provedor de IA.

## 4. O que o produto é — e o que não é

### É

- Uma **fábrica de sites baseada em seções** (hero, serviços, diferenciais, sobre, depoimentos, FAQ, chamada para ação, contato), combinadas em modelos como Consultoria editorial (visual escuro/serifado com indicadores, temas/tecnologias, índice, carreira/experiência, projetos/open source e agora/em andamento), Consultoria, Landing page, Portfólio e Catálogo de serviços.
- Um **painel administrativo** em português, pensado para uma pessoa leiga, com modos padrão seguros e opções avançadas escondidas.
- Um **ambiente único de produção** (multi-site lógico): todos os sites vivem no mesmo Worker e no mesmo banco, isolados por registro, slug e domínio.

### Não é (no MVP)

- Um construtor visual de arrastar e soltar com layouts ilimitados.
- Um ambiente físico separado por cliente (outro Worker/repositório por site). Isso fica para necessidades enterprise futuras.
- Um sistema com VPS, Docker, banco externo ou processo Node em produção. **Node roda apenas no computador do usuário** para instalar dependências, testar e executar o assistente de configuração.
- Um chat público em cada site (o agente do MVP é o construtor no backoffice; o chat público é evolução natural reutilizando a mesma base).

## 5. Conceitos fundamentais

| Conceito | Definição |
|---|---|
| **Factory** | O Worker `site-factory` publicado na Cloudflare; contém painel, sites, banco e APIs. |
| **Redoma** | Motor/template em TypeScript sobre o qual o Factory é construído. Não é um ambiente separado; é o código-base. |
| **Site** | Registro com `slug`, nome, modelo, tema, conteúdo JSON, briefing e status (`draft` ou `published`). |
| **Seção** | Bloco de conteúdo tipado (ex.: `hero`, `services`, `faq`) com campos validados. |
| **Modelo (template)** | Conjunto inicial de seções e cores para um tipo de site (Consultoria editorial, Consultoria, Landing, Portfólio, Catálogo). |
| **Tema** | Cores do site (primária, fundo, superfície, texto e destaque), validadas como hexadecimal. |
| **Briefing** | Texto curto que descreve o negócio, usado pelo agente de IA para gerar ou regenerar o conteúdo. |
| **Agente construtor** | Módulo do backoffice que chama um provedor compatível com OpenAI e devolve JSON validado nas seções permitidas. |
| **Janela de contexto** | Orçamento de tokens do agente: espaço para instruções + briefing, limitado pelo tamanho da janela do modelo menos a reserva de resposta. |
| **Site principal** | Site publicado marcado para responder na raiz `/` do endereço do Factory. |
| **Prévia** | Renderização do site salvo, visível apenas para administradores autenticados. |
| **Publicado / rascunho** | `published` aparece para visitantes; `draft` só aparece na prévia do backoffice. |
| **Analytics sem cookies** | Registro de visualização no banco: site, caminho, dia, país, dispositivo e referenciador; sem IP armazenado. |
| **Chave mestra** | Segredo `FACTORY_MASTER_KEY` do Worker, usado para criptografar/descriptografar segredos guardados no banco (chave de IA, segredo do Google). |
| **Assistente local** | Programa em Node executado no computador que abre `http://localhost:4321`, guia a configuração e publica. Opcionalmente atua como **orquestrador de componentes Moljud**, publicando Chancela, task-manager, finance-manager e moljud-research como Workers separados. |
| **Ambiente** | Onde uma parte do sistema roda: computador local (assistente/desenvolvimento), GitHub (código e deploy) e Cloudflare (produção). |

## 6. Pessoas e casos de uso

- **Dono da entrega (você):** cria as contas, gera o token da Cloudflare, responde às telas do assistente, aprova o site de demonstração e acompanha o painel.
- **Administrador do painel:** cria e edita sites, cadastra a chave de IA, ajusta o contexto do agente, publica e vê analytics.
- **Visitante:** acessa o site público por `/s/<slug>` ou domínio próprio; não precisa de login e não é rastreado por cookies.
- **Desenvolvedor/agente de código:** implementa e mantém o código em `sandbox/`, seguindo as regras do Redoma e rodando os testes antes de cada envio.

Exemplos de uso: site de consultoria, landing page de lançamento, portfólio profissional, catálogo de serviços, página de produto/serviço com FAQ e contato.

## 7. Ambientes

O sistema tem **um ambiente de produção com todos os sites** e ambientes de apoio que não hospedam o site:

![Diagrama de ambientes](../diagrams/environments.svg)

1. **Computador local:** assistente gráfico (`localhost:4321`) usado uma vez para configurar e publicar; `npm run dev` para desenvolvimento com dados locais separados.
2. **GitHub (privado):** código-fonte, histórico, Secrets e GitHub Actions; cada push na `main` testa e publica.
3. **Cloudflare (produção):** Worker `site-factory`, banco SQLite do Durable Object, painel `/admin` e todos os sites; opcionalmente, outros Workers Moljud (Chancela e apps) publicados pelo orquestrador do assistente, cada um com URL, banco e secrets próprios.
4. **Serviços externos:** provedor de IA (OpenAI, OpenRouter, Groq etc.) e Google (login opcional). Não guardam os dados do Factory além do que é enviado nas chamadas.

Detalhes de acesso e endereços estão em [Produto e experiência](03-produto-e-experiencia.md) e [Implantação](04-implantacao-e-operacao.md).

## 8. Princípios de produto

1. **Simples por padrão:** três telas para configurar; formulários em vez de JSON para quem está começando; presets em vez de números técnicos quando possível.
2. **Sem VPS:** tudo em Cloudflare Workers; Node só no computador como ferramenta.
3. **Um deploy, muitos sites:** criar site é operação de banco, não de infraestrutura.
4. **Segurança por padrão:** segredos nunca no repositório; senha com hash; sessão segura; chaves de IA criptografadas e sempre mascaradas ao voltar para a tela.
5. **Português do Brasil:** toda a interface e mensagens de erro são humanas e acionáveis.
6. **Transparência:** o que for opcional (Google, IA) pode ser pulado e configurado depois.

## 9. Critérios de sucesso

- Uma pessoa leiga consegue configurar e publicar em poucos minutos seguindo o assistente.
- Criar um segundo site não exige terminal, repositório novo nem deploy.
- O agente gera um site válido a partir de um briefing; sem chave de IA, o site ainda pode ser criado e editado manualmente.
- Nenhuma chave aparece no repositório, em logs ou de volta na interface depois de salva.
- Visitas aos sites aparecem no painel sem cookies e sem scripts de terceiros.
