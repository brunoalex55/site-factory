# Política de segurança / Security policy

## Versões suportadas / Supported versions

Somente o branch `main` do Site Factory recebe correções. / Only the `main` branch of Site Factory receives fixes.

## Como reportar / How to report

- **Não** abra issue pública com detalhes exploráveis. / Do **not** open a public issue with exploitable details.
- Envie um aviso privado aos mantenedores da organização [Moljud-Open-Source](https://github.com/Moljud-Open-Source) (security advisory no repositório) com: área afetada, passos de reprodução e impacto.
- Nunca inclua tokens, chaves (`chk_...`, `sk-...`), senhas ou secrets do Worker; se um segredo vazou, revogue-o imediatamente na Cloudflare/Google e gere outro.

## Escopo / Scope

- Worker `site-factory` (BackOffice, login Google/Chancela, APIs públicas e administrativas, configurador local).
- Fora do escopo: repositórios de terceiros, problemas de conta Cloudflare/Google do usuário e ambientes Moljud separados (reporte no repositório de cada um).

## Boas práticas / Good practices

- Segredos apenas em Worker secrets, GitHub Secrets ou banco cifrado (AES-GCM).
- `FACTORY_MASTER_KEY` forte e exclusiva por ambiente.
- Mutações administrativas exigem `X-Factory-CSRF: 1`; nunca desative CSP/headers de segurança.
- Mantenha dependências e o motor Redoma atualizados (`npm run update`).
