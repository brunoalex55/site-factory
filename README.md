# Site Factory

Fábrica de sites dinâmica rodando 100% na Cloudflare, construída sobre o [Redoma](https://github.com/Moljud-Open-Source/Redoma).

O objetivo é criar e publicar sites de qualquer tipo (consultoria, landing page, portfólio, catálogo de serviços etc.) sem novo deploy por site: cada projeto é configuração e conteúdo guardados no banco; o mesmo Worker renderiza todos.

## Estado atual

- Base Redoma recém-criada (o exemplo de encurtador de links ainda está em `sandbox/`).
- Próximas etapas: login de administrador próprio, backoffice, renderizador de seções, agente de IA e analytics.

## Decisões já tomadas

- **Hospedagem:** somente Cloudflare Workers (sem VPS). O Redoma já entrega banco SQLite (Durable Object), buckets/arquivos, cron e secrets.
- **Login inicial:** administrador próprio (e-mail + senha com hash no SQLite, sessão em cookie seguro). Google OAuth e Chancela ficam para depois, como métodos adicionais.
- **Sem Google no MVP:** o domínio de testes é `brunoalexandre.com`; o primeiro deploy pode usar o endereço `*.workers.dev`.
- **Deploy:** automático pelo GitHub Actions usando `CLOUDFLARE_API_TOKEN` e `CLOUDFLARE_ACCOUNT_ID` guardados nos Secrets do GitHub.
- **Agente:** a chave do provedor de IA (OpenAI/OpenRouter/Groq) é cadastrada pelo backoffice e guardada criptografada no banco; nunca no repositório.
- **Arquivos:** no MVP, imagens por URL e conteúdo em JSON no SQLite. Uploads (R2) só quando precisar de bucket.

## Como rodar

Requer Node.js 22.18 ou mais novo.

```bash
npm install
npm run dev
npm run test
```

Antes do primeiro deploy, o projeto já está nomeado como `site-factory` (`npm run rename` já foi executado).

## Onde fica cada coisa

- `sandbox/` — a aplicação (é o único lugar que editamos).
- `deps/` — o contrato do Redoma (o que a aplicação pode usar).
- `redoma/` — o motor do Redoma (não editar; `npm run update` substitui).
- `redoma/README.md` — manual de comandos, deploy e servidor Linux.

## Segredos

Nunca versionar tokens. Os valores são cadastrados pelo usuário no painel da Cloudflare/GitHub ou com `npm run secret set NOME`:

| Nome | Para que serve | Onde fica |
| --- | --- | --- |
| `CLOUDFLARE_API_TOKEN` | Deploy pelo GitHub Actions | GitHub Secrets |
| `CLOUDFLARE_ACCOUNT_ID` | Identificar a conta no deploy | GitHub Secrets |
| Chave do provedor de IA | Agente/construtor | Criptografada no banco, cadastrada no backoffice |

## Licença

MIT — veja [LICENSE](LICENSE). Aplicação construída sobre o template Redoma.
