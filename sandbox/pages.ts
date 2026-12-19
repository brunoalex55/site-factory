import { escapeAttr, escapeHtml } from "./utils.ts";

const FAVICON =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='14' fill='%23f97316'/%3E%3Cpath d='M20 44V20h24v7H29v5h12v6H29v6z' fill='%231a0a00'/%3E%3C/svg%3E";

const ICONS: Record<string, string> = {
  overview: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  sites: '<path d="M4 6h16M4 12h16M4 18h16"/><circle cx="7" cy="6" r="1.4" fill="currentColor"/><circle cx="7" cy="12" r="1.4" fill="currentColor"/><circle cx="7" cy="18" r="1.4" fill="currentColor"/>',
  connections: '<path d="M10 13a5 5 0 0 0 7.07 0l2-2a5 5 0 0 0-7.07-7.07l-1.1 1.1"/><path d="M14 11a5 5 0 0 0-7.07 0l-2 2a5 5 0 1 0 7.07 7.07l1.1-1.1"/>',
  contacts: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3.5 7l8.5 6 8.5-6"/>',
  analytics: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  admins: '<circle cx="9" cy="8" r="3.2"/><path d="M3 20a6 6 0 0 1 12 0"/><path d="M16 11a3 3 0 1 0-1.4-5.6"/><path d="M17 20a5.5 5.5 0 0 0-3-4.9"/>',
  account: '<circle cx="12" cy="8" r="3.2"/><path d="M5 20a7 7 0 0 1 14 0"/>',
  domains: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a15 15 0 0 1 0 18M12 3a15 15 0 0 0 0 18"/>',
  ai: '<path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/>',
  bolt: '<path d="M13 2L4 14h6l-1 8 9-12h-6z"/>',
};

function icon(name: string): string {
  return `<svg class="ico" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] ?? ICONS.overview}</svg>`;
}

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
  <link rel="icon" href="${FAVICON}">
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
    : `<a class="btn btn-primary" href="/admin">Abrir BackOffice</a>`;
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
      <li>BackOffice em português, com prévia antes de publicar</li>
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
      <p id="envText" class="env-text">O Worker já foi publicado pela Cloudflare a partir do repositório conectado. A configuração é feita aqui em /setup e o restante (Conexões, Chancela, Contatos, IA) no próprio BackOffice; secrets opcionais do Worker podem ser cadastrados no painel da Cloudflare. Este modo não pede token da Cloudflare no navegador.</p>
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
        <legend>Como você quer entrar no BackOffice?</legend>
        <div class="radio-row">
          <label class="radio-pill"><input type="radio" name="mode" value="google" checked> Login com Google (recomendado)</label>
          <label class="radio-pill"><input type="radio" name="mode" value="both"> Google e senha</label>
          <label class="radio-pill"><input type="radio" name="mode" value="password"> E-mail e senha</label>
        </div>
        <p class="hint">O acesso é preferencialmente pelo Google. Você poderá adicionar outros Gmail autorizados depois no BackOffice.</p>
      </fieldset>

      <div id="passwordFields" class="grid-2" hidden>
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

      <div id="googleFields" class="google-box">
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
        <p class="hint">O Client Secret é cifrado automaticamente pelo Worker antes de ir para o banco. No Google Cloud, se o app estiver em modo de teste, adicione cada Gmail autorizado como usuário de teste ou publique o app.</p>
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
  chancelaEnabled?: boolean;
}): string {
  const showPassword = options.authMode !== "google";
  const showGoogle = options.authMode !== "password";
  const intro = options.authMode === "google"
    ? "Entre com sua conta Google autorizada para acessar o BackOffice."
    : options.authMode === "both"
      ? "Entre com sua conta Google (preferencial) ou com e-mail e senha."
      : "Use seu e-mail e senha para entrar.";
  const googleButton = `<a class="btn btn-primary btn-block" href="/auth/google/start?purpose=admin">${icon("account")} Entrar com Google</a>`;
  const passwordForm = `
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
      <button type="submit" class="btn ${showGoogle ? "btn-ghost" : "btn-primary"} btn-block" id="submitBtn">Entrar</button>
    </form>`;
  const chancelaButton = options.chancelaEnabled
    ? `<div class="divider"><span>ou</span></div>
    <a class="btn btn-ghost btn-block" href="/auth/chancela">${icon("connections")} Entrar com Chancela</a>`
    : "";
  return layout({
    title: `Entrar — ${options.siteName}`,
    script: "login.js",
    noindex: true,
    body: `
<header class="topbar">
  <div class="brand">${escapeHtml(options.siteName)} <span class="brand-sub">BackOffice</span></div>
  <nav class="topnav"><a href="/">Início</a></nav>
</header>
<main class="auth-wrap">
  <section class="card narrow">
    <span class="eyebrow">BackOffice</span>
    <h1>Entrar no BackOffice</h1>
    <p class="muted">${intro}</p>
    ${showGoogle ? googleButton : ""}
    ${showGoogle && showPassword ? `<div class="divider"><span>ou entre com e-mail e senha</span></div>` : ""}
    ${showPassword ? passwordForm : ""}
    ${chancelaButton}
    ${showGoogle ? `<p class="hint center">Seu Gmail precisa estar cadastrado em Administradores no BackOffice. No primeiro login a conta Google é vinculada.</p>` : ""}
    <p class="hint center">Após 8 tentativas erradas, o acesso fica bloqueado temporariamente por 15 minutos.</p>
  </section>
</main>`,
  });
}

export function renderAdminPage(options: { siteName: string }): string {
  return layout({
    title: `BackOffice — ${options.siteName}`,
    script: "admin.js",
    noindex: true,
    body: `
<div class="admin-shell">
  <aside class="admin-side">
    <div class="admin-brand brand"><span class="brand-mark" aria-hidden="true">${icon("bolt")}</span><span>${escapeHtml(options.siteName)} <span class="brand-sub">BackOffice</span></span></div>
    <nav class="admin-tabs" aria-label="Seções do BackOffice">
      <button type="button" class="tab active" data-tab="overview">${icon("overview")}<span>Início</span></button>
      <button type="button" class="tab" data-tab="sites">${icon("sites")}<span>Sites</span></button>
      <button type="button" class="tab" data-tab="connections">${icon("connections")}<span>Conexões</span></button>
      <button type="button" class="tab" data-tab="contacts">${icon("contacts")}<span>Contatos</span></button>
      <button type="button" class="tab" data-tab="analytics">${icon("analytics")}<span>Analytics</span></button>
      <button type="button" class="tab" data-tab="admins">${icon("admins")}<span>Administradores</span></button>
      <button type="button" class="tab" data-tab="account">${icon("account")}<span>Conta e login</span></button>
      <button type="button" class="tab" data-tab="domains">${icon("domains")}<span>Domínios</span></button>
      <button type="button" class="tab" data-tab="ai">${icon("ai")}<span>IA e contexto</span></button>
    </nav>
    <div class="admin-user">
      <span id="adminWho" class="who"></span>
      <button type="button" class="btn btn-small btn-ghost" id="logoutBtn">Sair</button>
    </div>
  </aside>
  <main id="app" class="admin-main" aria-live="polite">
    <div class="card"><p class="muted">Carregando o BackOffice…</p></div>
  </main>
</div>
<div id="toast" class="toast" role="status" hidden></div>`,
  });
}
