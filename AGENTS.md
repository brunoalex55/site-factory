# Site Factory

O repositório versiona apenas o Factory. O motor Redoma (`redoma/` e `deps/`) é baixado sob demanda por `npm install` / `npm run bootstrap` e não é versionado. Depois que ele existir, leia `redoma/AGENTS.md` antes de alterar o app.

## Projeto

Fábrica de sites dinâmica na Cloudflare (Workers), sem VPS. Cada site é configuração/conteúdo no SQLite do Durable Object; o mesmo Worker renderiza todos. Login inicial é administrador próprio (senha com hash + sessão); Google OAuth é opcional. Backoffice em `/admin`, agente de IA opcional com chave criptografada no banco, analytics sem cookies.

## Regras próprias

- Escrever código do app apenas em `sandbox/`; `scripts/` guarda somente ferramentas de bootstrap do projeto. Editar `README.md`, `AGENTS.md` e `docs/` quando o usuário pedir documentação.
- `redoma/` e `deps/` são baixados do repositório oficial do Redoma; nunca commitar essas pastas nem editá-las manualmente.
- Nunca gravar tokens, chaves ou segredos em arquivos do repositório; usar `deps.secrets.get("NOME")` para segredos do Worker. O assistente local só usa credenciais em memória durante a configuração.
- Rodar `npm run test` antes de dizer que uma alteração está pronta.
- Não rodar deploy sem o usuário pedir.
- Textos da interface em português do Brasil, salvo pedido contrário.
- Documentação sempre em português (`docs/pt-BR`) e inglês (`docs/en`), mantendo os dois idiomas em sincronia; diagramas em `docs/diagrams`.
