# Site Factory

Regras do Redoma estão em `redoma/AGENTS.md`: leia antes de qualquer alteração.

## Projeto

Fábrica de sites dinâmica na Cloudflare (Workers), sem VPS. Cada site é configuração/conteúdo no SQLite do Durable Object; o mesmo Worker renderiza todos. Login inicial é administrador próprio (senha com hash + sessão); Google/Chancela entram depois. Backoffice em `/admin`, agente de IA opcional com chave criptografada no banco, analytics sem cookies.

## Regras próprias

- Escrever apenas em `sandbox/` (mais `README.md`/`AGENTS.md` quando o usuário pedir).
- Nunca gravar tokens, chaves ou segredos em arquivos do repositório; usar `deps.secrets.get("NOME")` para segredos do Worker.
- Rodar `npm run test` antes de dizer que uma alteração está pronta.
- Não rodar deploy sem o usuário pedir.
- Textos da interface em português do Brasil, salvo pedido contrário.
