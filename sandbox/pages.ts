import { escapeAttr, escapeHtml } from "./utils.ts";

function layout(options: {
  title: string;
  description?: string;
  body: string;
  script?: string;
  noindex?: boolean;
}) {
  return `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="description" content="${escapeAttr(options.description ?? "Site Factory — fábrica de sites dinâmica na Cloudflare.")}">
  ${options.noindex ? `<meta name="robots" content="noindex, nofollow">` : ""}
  <title>${escapeHtml(options.title)}</title>
  <link rel="stylesheet" href="/assets/factory.css">
</head>
<body>
${options.body}
${options.script ? `<script src="/assets/${escapeAttr(options.script)}" defer></script>` : ""}
</body>
</html>`;
}

export function renderLanding(options: { siteName: string; needsSetup: boolean }): string {
  const action = options.needsSetup
    ? `<a class="btn btn-primary" href="/setup">Configurar agora</a>`
    : `<a class="btn btn-primary" href="/admin">Abrir painel</a>`;
  return layout({
    title: `${options.siteName} — Site Factory`,
    body: `
<header class="topbar">
  <div class="brand">${escapeHtml(options.siteName)}</div>
  <nav class="topnav">
    <a href="/admin/login">Entrar</a>
    ${options.needsSetup ? `<a href="/setup">Configurar</a>` : ""}
  </nav>
</header>
<main class="landing">
  <section class="hero-card">
    <span class="eyebrow">Site Factory</span>
    <h1>Uma fábrica de sites dinâmica na Cloudflare</h1>
    <p class="lead">Crie, edite e publique sites servidos pelo mesmo Worker, sem VPS e sem um repositório para cada projeto. O conteúdo fica no banco de dados do Durable Object.</p>
    <div class="actions">
      ${action}
      <a class="btn btn-ghost" href="/admin/login">Já tenho acesso</a>
    </div>
    <ul class="feature-list">
      <li>Painel em português, com prévia antes de publicar</li>
      <li>Modelos prontos e editor de seções</li>
      <li>Login próprio com senha e Google</li>
      <li>Analytics sem cookies e agente de IA opcional</li>
    </ul>
  </section>
</main>
<footer class="footer">${options.needsSetup ? "Primeiro acesso? Comece pela configuração inicial." : "Ambiente já configurado."}</footer>`,
  });
}

export function renderSetupPage(options: {
  status: { needsSetup: boolean; setupTokenRequired: boolean };
  origin: string;
}): string {
  const tokenField = options.status.setupTokenRequired
    ? `<label class="field">
        <span>Token de configuração (FACTORY_SETUP_TOKEN)</span>
        <input type="password" name="setupToken" id="setupToken" autocomplete="off" required>
        <small>Cadastrado como secret do Worker. Sem ele, a configuração inicial é recusada.</small>
      </label>`
    : "";
  return layout({
    title: "Configuração inicial — Site Factory",
    script: "setup.js",
    noindex: true,
    body: `
<header class="topbar">
  <div class="brand">Site Factory</div>
  <nav class="topnav"><a href="/">Início</a></nav>
</header>
<main class="auth-wrap">
  <section class="card wide">
    <span class="eyebrow">Configuração inicial</span>
    <h1>Crie o primeiro administrador</h1>
    <p class="muted">Esta página só pode ser usada enquanto não existir nenhum administrador. Depois disso, ela fica bloqueada.</p>

    <fieldset class="env-box">
      <legend>Ambiente de configuração</legend>
      <div class="radio-row">
        <label class="radio-pill"><input type="radio" name="environment" value="local" id="envLocal"> Local (localhost)</label>
        <label class="radio-pill"><input type="radio" name="environment" value="cloudflare" id="envCloudflare" checked> Cloudflare (Create Application)</label>
      </div>
      <p id="envText" class="env-text">O Worker já foi publicado pela Cloudflare a partir do repositório conectado. A configuração é feita aqui em /setup e os segredos do Worker são cadastrados no painel da Cloudflare. Este modo não pede token da Cloudflare no navegador.</p>
      <p class="hint">Em qualquer um dos modos, os dados ficam em SQLite no Durable Object e as credenciais são cifradas no banco; nada de token ou chave é gravado em arquivos do repositório.</p>
    </fieldset>

    <form id="setupForm" class="form" novalidate>
      ${tokenField}
      <div class="grid-2">
        <label class="field">
          <span>E-mail do administrador</span>
          <input type="email" name="email" id="email" autocomplete="email" required placeholder="admin@exemplo.com">
        </label>
        <label class="field">
          <span>Nome (opcional)</span>
          <input type="text" name="name" id="name" autocomplete="name" maxlength="120" placeholder="Seu nome">
        </label>
      </div>

      <fieldset class="choice-box">
        <legend>Como você quer entrar no painel?</legend>
        <div class="radio-row">
          <label class="radio-pill"><input type="radio" name="mode" value="password" checked> E-mail e senha</label>
          <label class="radio-pill"><input type="radio" name="mode" value="google"> Login com Google</label>
          <label class="radio-pill"><input type="radio" name="mode" value="both"> Ambos</label>
        </div>
      </fieldset>

      <div id="passwordFields" class="grid-2">
        <label class="field">
          <span>Senha</span>
          <input type="password" name="password" id="password" autocomplete="new-password" minlength="8" placeholder="Pelo menos 8 caracteres">
          <small>Use pelo menos 8 caracteres. Uma frase fácil de lembrar é uma boa escolha.</small>
        </label>
        <label class="field">
          <span>Confirmar senha</span>
          <input type="password" name="confirmPassword" id="confirmPassword" autocomplete="new-password" minlength="8">
        </label>
      </div>

      <div id="googleFields" class="google-box" hidden>
        <h2>Credenciais do Google OAuth</h2>
        <p class="muted">No Google Cloud, crie um OAuth Client ID do tipo Web application e cadastre exatamente este endereço de retorno:</p>
        <div class="copy-row">
          <code id="googleRedirect">${escapeHtml(options.origin)}/auth/google/callback</code>
          <button type="button" class="btn btn-small" id="copyRedirect">Copiar</button>
        </div>
        <div class="grid-2">
          <label class="field">
            <span>Client ID</span>
            <input type="text" name="googleClientId" id="googleClientId" autocomplete="off">
          </label>
          <label class="field">
            <span>Client Secret</span>
            <input type="password" name="googleClientSecret" id="googleClientSecret" autocomplete="off">
          </label>
        </div>
        <p class="hint">O Client Secret é cifrado automaticamente pelo Worker antes de ir para o banco.</p>
      </div>

      <div id="formError" class="alert alert-error" role="alert" hidden></div>
      <div class="form-actions">
        <button type="submit" class="btn btn-primary" id="submitBtn">Criar administrador</button>
      </div>
    </form>
  </section>
</main>`,
  });
}

export function renderLoginPage(options: {
  siteName: string;
  authMode: "password" | "google" | "both";
}): string {
  const showPassword = options.authMode !== "google";
  const showGoogle = options.authMode !== "password";
  const intro = options.authMode === "google"
    ? "Entre com sua conta Google autorizada para acessar o painel."
    : options.authMode === "both"
      ? "Use seu e-mail e senha ou sua conta Google para entrar."
      : "Use seu e-mail e senha para entrar.";
  return layout({
    title: `Entrar — ${options.siteName}`,
    script: "login.js",
    noindex: true,
    body: `
<header class="topbar">
  <div class="brand">${escapeHtml(options.siteName)}</div>
  <nav class="topnav"><a href="/">Início</a></nav>
</header>
<main class="auth-wrap">
  <section class="card narrow">
    <span class="eyebrow">Painel administrativo</span>
    <h1>Entrar no painel</h1>
    <p class="muted">${intro}</p>
    ${showPassword ? `
    <form id="loginForm" class="form" novalidate>
      <label class="field">
        <span>E-mail</span>
        <input type="email" name="email" id="email" autocomplete="username" required>
      </label>
      <label class="field">
        <span>Senha</span>
        <input type="password" name="password" id="password" autocomplete="current-password" required>
      </label>
      <div id="formError" class="alert alert-error" role="alert" hidden></div>
      <button type="submit" class="btn btn-primary btn-block" id="submitBtn">Entrar</button>
    </form>` : ""}
    ${showGoogle ? `${showPassword ? `<div class="divider"><span>ou</span></div>` : ""}
    <a class="btn btn-ghost btn-block" href="/auth/google/start?purpose=admin">Entrar com Google</a>` : ""}
    <p class="hint center">Após 8 tentativas erradas, o acesso fica bloqueado temporariamente por 15 minutos.</p>
  </section>
</main>`,
  });
}

export function renderAdminPage(options: { siteName: string }): string {
  return layout({
    title: `Painel — ${options.siteName}`,
    script: "admin.js",
    noindex: true,
    body: `
<div class="admin-shell">
  <header class="admin-top">
    <div class="brand">${escapeHtml(options.siteName)}</div>
    <nav class="admin-tabs" aria-label="Seções do painel">
      <button type="button" class="tab active" data-tab="overview">Início</button>
      <button type="button" class="tab" data-tab="sites">Sites</button>
      <button type="button" class="tab" data-tab="analytics">Analytics</button>
      <button type="button" class="tab" data-tab="admins">Administradores</button>
      <button type="button" class="tab" data-tab="account">Conta e login</button>
      <button type="button" class="tab" data-tab="domains">Domínios</button>
      <button type="button" class="tab" data-tab="ai">IA e contexto</button>
    </nav>
    <div class="admin-user">
      <span id="adminWho" class="who"></span>
      <button type="button" class="btn btn-small" id="logoutBtn">Sair</button>
    </div>
  </header>
  <main id="app" class="admin-main" aria-live="polite">
    <div class="card"><p class="muted">Carregando painel…</p></div>
  </main>
</div>
<div id="toast" class="toast" role="status" hidden></div>`,
  });
}
