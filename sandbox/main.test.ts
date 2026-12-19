import type { Tests } from "../deps/testing.ts";

type App = {
  fetch: (path: string, init?: RequestInit) => Promise<Response>;
  runCron: (time: string | Date) => Promise<void>;
};

const JSON_HEADERS = { "Content-Type": "application/json" };

function cookieOf(response: Response, name = "factory_session"): string {
  const raw = response.headers.get("set-cookie") ?? "";
  const match = raw.match(new RegExp(`${name}=([^;]*)`));
  return match ? `${name}=${match[1]}` : "";
}

async function setupPassword(app: App, email = "admin@example.com", password = "senha-forte-123") {
  const res = await app.fetch("/api/setup", {
    method: "POST",
    headers: JSON_HEADERS,
    body: JSON.stringify({ mode: "password", email, password, name: "Admin Teste" }),
  });
  return res;
}

async function login(app: App, email: string, password: string) {
  return app.fetch("/api/auth/login", {
    method: "POST",
    headers: JSON_HEADERS,
    body: JSON.stringify({ email, password }),
  });
}

async function loginCookie(app: App, email = "admin@example.com", password = "senha-forte-123") {
  const res = await login(app, email, password);
  return { res, cookie: cookieOf(res) };
}

function adminHeaders(cookie: string, extra: Record<string, string> = {}) {
  return { ...JSON_HEADERS, Cookie: cookie, "X-Factory-CSRF": "1", ...extra };
}

function b64url(value: unknown): string {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

export default function ({ test, assert }: Tests) {
  test("healthz, página inicial e redirecionamentos de configuração/login", async (app) => {
    const health = await app.fetch("/healthz");
    assert.equal(health.status, 200);
    assert.equal(await health.json(), { ok: true, name: "site-factory" });

    const home = await app.fetch("/");
    assert.equal(home.status, 302);
    assert.equal(home.headers.get("Location"), "/setup");
    assert.equal(home.headers.get("Cache-Control"), "no-store");

    const admin = await app.fetch("/admin");
    assert.equal(admin.status, 302);
    assert.equal(admin.headers.get("Location"), "/setup");

    const loginPage = await app.fetch("/admin/login");
    assert.equal(loginPage.status, 302);
    assert.equal(loginPage.headers.get("Location"), "/setup");

    const status = (await (await app.fetch("/api/setup/status")).json()) as { needsSetup: boolean; setupTokenRequired: boolean };
    assert.equal(status, { needsSetup: true, setupTokenRequired: false });
  });

  test("configuração inicial: página com radio de ambiente, validação e bloqueio após o primeiro admin", async (app) => {
    const setupPage = await app.fetch("/setup");
    assert.equal(setupPage.status, 200);
    assert.equal(setupPage.headers.get("X-Robots-Tag"), "noindex, nofollow");
    assert(setupPage.headers.get("Content-Security-Policy")?.includes("base-uri 'none'") === true);
    const setupHtml = await setupPage.text();
    assert(setupHtml.includes('<meta name="robots" content="noindex, nofollow">'));
    assert(/value="cloudflare"[^>]*checked/.test(setupHtml));
    assert(setupHtml.includes("Local (localhost)"));
    assert(setupHtml.includes("Ambiente de configuração"));

    const missingEmail = await app.fetch("/api/setup", {
      method: "POST",
      headers: JSON_HEADERS,
      body: JSON.stringify({ mode: "password", email: "", password: "senha-forte-123" }),
    });
    assert.equal(missingEmail.status, 400);

    const weak = await setupPassword(app, "admin@example.com", "curta");
    assert.equal(weak.status, 400);

    const created = await setupPassword(app);
    assert.equal(created.status, 201);
    const body = (await created.json()) as { admin: { email: string; hasPassword: boolean }; next: string };
    assert.equal(body.admin.email, "admin@example.com");
    assert.equal(body.admin.hasPassword, true);
    assert.equal(body.next, "/admin/login");

    const landing = await app.fetch("/");
    assert.equal(landing.status, 200);
    assert(landing.headers.get("Content-Security-Policy")?.includes("frame-ancestors 'none'") === true);
    assert.equal(landing.headers.get("X-Frame-Options"), "DENY");
    assert.equal(landing.headers.get("X-Content-Type-Options"), "nosniff");
    assert.equal(landing.headers.get("X-Robots-Tag"), null);
    const landingHtml = await landing.text();
    assert(landingHtml.includes("Site Factory"));
    assert(landingHtml.includes("/admin"));
    assert.equal(landingHtml.includes("noindex"), false);

    const status = (await (await app.fetch("/api/setup/status")).json()) as { needsSetup: boolean };
    assert.equal(status.needsSetup, false);

    const again = await setupPassword(app, "outro@example.com", "outra-senha-123");
    assert.equal(again.status, 409);

    const setupAfter = await app.fetch("/setup");
    assert.equal(setupAfter.status, 302);
    assert.equal(setupAfter.headers.get("Location"), "/admin/login");
  });

  test("token de configuração opcional é exigido quando FACTORY_SETUP_TOKEN existe", {
    secrets: { FACTORY_SETUP_TOKEN: "token-setup-secreto" },
  }, async (app) => {
    const status = (await (await app.fetch("/api/setup/status")).json()) as { setupTokenRequired: boolean };
    assert.equal(status.setupTokenRequired, true);

    const blocked = await app.fetch("/api/setup", {
      method: "POST",
      headers: JSON_HEADERS,
      body: JSON.stringify({ mode: "password", email: "admin@example.com", password: "senha-forte-123" }),
    });
    assert.equal(blocked.status, 403);

    const wrong = await app.fetch("/api/setup", {
      method: "POST",
      headers: { ...JSON_HEADERS, "X-Setup-Token": "errado" },
      body: JSON.stringify({ mode: "password", email: "admin@example.com", password: "senha-forte-123" }),
    });
    assert.equal(wrong.status, 403);

    const ok = await app.fetch("/api/setup", {
      method: "POST",
      headers: { ...JSON_HEADERS, "X-Setup-Token": "token-setup-secreto" },
      body: JSON.stringify({ mode: "password", email: "admin@example.com", password: "senha-forte-123" }),
    });
    assert.equal(ok.status, 201);
  });

  test("login por senha, cookie, sessão, logout e bloqueio após 8 falhas", async (app) => {
    await setupPassword(app);

    const badEmail = await login(app, "ninguem@example.com", "qualquer-senha");
    assert.equal(badEmail.status, 401);
    assert.equal(((await badEmail.json()) as { error: string }).error, "E-mail ou senha inválidos.");

    const first = await login(app, "ADMIN@example.com", "senha-forte-123");
    assert.equal(first.status, 200);
    const firstCookie = cookieOf(first);
    assert(firstCookie.startsWith("factory_session="));
    const setCookie = first.headers.get("set-cookie") ?? "";
    assert(setCookie.includes("HttpOnly"));
    assert(setCookie.includes("SameSite=Lax"));
    assert(setCookie.includes("Path=/"));
    assert(setCookie.includes("Max-Age=604800"));

    const adminPage = await app.fetch("/admin", { headers: { Cookie: firstCookie } });
    assert.equal(adminPage.status, 200);
    assert.equal(adminPage.headers.get("X-Robots-Tag"), "noindex, nofollow");
    assert((await adminPage.text()).includes('<meta name="robots" content="noindex, nofollow">'));

    const me = await app.fetch("/api/auth/me", { headers: { Cookie: firstCookie } });
    assert.equal(me.status, 200);
    assert.equal(((await me.json()) as { admin: { email: string } }).admin.email, "admin@example.com");

    const noSession = await app.fetch("/api/admin/overview");
    assert.equal(noSession.status, 401);

    const overview = await app.fetch("/api/admin/overview", { headers: { Cookie: firstCookie } });
    assert.equal(overview.status, 200);
    const overviewBody = (await overview.json()) as { counts: { sites: number; visits30d: number } };
    assert.equal(overviewBody.counts.sites, 0);
    assert.equal(overviewBody.counts.visits30d, 0);

    const logoutBlocked = await app.fetch("/api/auth/logout", {
      method: "POST",
      headers: { Cookie: firstCookie },
    });
    assert.equal(logoutBlocked.status, 403);

    const logout = await app.fetch("/api/auth/logout", {
      method: "POST",
      headers: adminHeaders(firstCookie),
    });
    assert.equal(logout.status, 200);
    const cleared = logout.headers.get("set-cookie") ?? "";
    assert(cleared.includes("Max-Age=0"));

    const afterLogout = await app.fetch("/api/auth/me", { headers: { Cookie: firstCookie } });
    assert.equal(afterLogout.status, 401);

    for (let i = 0; i < 8; i++) {
      const failed = await login(app, "admin@example.com", "senha-errada");
      assert.equal(failed.status, 401);
    }
    const locked = await login(app, "admin@example.com", "senha-forte-123");
    assert.equal(locked.status, 429);
    assert(((await locked.json()) as { error: string }).error.includes("Muitas tentativas"));

    // Blocking one account does not block another admin account (tested via a fresh app would
    // repeat setup); here we confirm a different e-mail stays generic, not locked.
    const otherEmail = await login(app, "outro@example.com", "senha-forte-123");
    assert.equal(otherEmail.status, 401);
    assert.equal(((await otherEmail.json()) as { error: string }).error, "E-mail ou senha inválidos.");
  });

  test("sessões expiradas são removidas pelo cron diário", async (app) => {
    await setupPassword(app);
    const { cookie } = await loginCookie(app);
    assert.equal((await app.fetch("/api/auth/me", { headers: { Cookie: cookie } })).status, 200);
    await app.runCron("2030-01-01T03:00:00Z");
    assert.equal((await app.fetch("/api/auth/me", { headers: { Cookie: cookie } })).status, 401);
  });

  test("troca de senha exige senha atual e invalida a antiga", async (app) => {
    await setupPassword(app);
    const { cookie } = await loginCookie(app);

    const noCsrf = await app.fetch("/api/auth/change-password", {
      method: "POST",
      headers: { ...JSON_HEADERS, Cookie: cookie },
      body: JSON.stringify({ currentPassword: "senha-forte-123", newPassword: "nova-senha-456" }),
    });
    assert.equal(noCsrf.status, 403);

    const wrongCurrent = await app.fetch("/api/auth/change-password", {
      method: "POST",
      headers: adminHeaders(cookie),
      body: JSON.stringify({ currentPassword: "errada", newPassword: "nova-senha-456" }),
    });
    assert.equal(wrongCurrent.status, 400);

    const shortNew = await app.fetch("/api/auth/change-password", {
      method: "POST",
      headers: adminHeaders(cookie),
      body: JSON.stringify({ currentPassword: "senha-forte-123", newPassword: "curta" }),
    });
    assert.equal(shortNew.status, 400);

    const changed = await app.fetch("/api/auth/change-password", {
      method: "POST",
      headers: adminHeaders(cookie),
      body: JSON.stringify({ currentPassword: "senha-forte-123", newPassword: "nova-senha-456" }),
    });
    assert.equal(changed.status, 200);

    const oldLogin = await login(app, "admin@example.com", "senha-forte-123");
    assert.equal(oldLogin.status, 401);
    const newLogin = await login(app, "admin@example.com", "nova-senha-456");
    assert.equal(newLogin.status, 200);
  });

  test("administradores adicionais: CSRF, Origin, remoção de si/último e sessão revogada", async (app) => {
    await setupPassword(app);
    const { cookie } = await loginCookie(app);
    const me = (await (await app.fetch("/api/auth/me", { headers: { Cookie: cookie } })).json()) as { admin: { id: string } };

    const demoteLast = await app.fetch(`/api/admin/admins/${me.admin.id}`, {
      method: "PUT",
      headers: adminHeaders(cookie),
      body: JSON.stringify({ role: "editor" }),
    });
    assert.equal(demoteLast.status, 400);

    const withoutCsrf = await app.fetch("/api/admin/admins", {
      method: "POST",
      headers: { ...JSON_HEADERS, Cookie: cookie },
      body: JSON.stringify({ email: "equipe@example.com", password: "senha-equipe-123" }),
    });
    assert.equal(withoutCsrf.status, 403);

    const badOrigin = await app.fetch("/api/admin/admins", {
      method: "POST",
      headers: adminHeaders(cookie, { Origin: "https://site-malicioso.example" }),
      body: JSON.stringify({ email: "equipe@example.com", password: "senha-equipe-123" }),
    });
    assert.equal(badOrigin.status, 403);

    const created = await app.fetch("/api/admin/admins", {
      method: "POST",
      headers: adminHeaders(cookie),
      body: JSON.stringify({ email: "equipe@example.com", name: "Equipe", password: "senha-equipe-123" }),
    });
    assert.equal(created.status, 201);
    const createdText = await created.clone().text();
    assert(!createdText.includes("pass_hash"));
    assert(!createdText.includes("senha-equipe-123"));
    const createdBody = (await created.json()) as { admin: { id: string; email: string; hasPassword: boolean } };
    assert.equal(createdBody.admin.email, "equipe@example.com");
    assert.equal(createdBody.admin.hasPassword, true);

    const duplicate = await app.fetch("/api/admin/admins", {
      method: "POST",
      headers: adminHeaders(cookie),
      body: JSON.stringify({ email: "EQUIPE@example.com", password: "outra-senha-123" }),
    });
    assert.equal(duplicate.status, 409);

    const googleOnly = await app.fetch("/api/admin/admins", {
      method: "POST",
      headers: adminHeaders(cookie),
      body: JSON.stringify({ email: "google@example.com", name: "Somente Google" }),
    });
    assert.equal(googleOnly.status, 201);
    const googleOnlyBody = (await googleOnly.json()) as { admin: { id: string; hasPassword: boolean } };
    assert.equal(googleOnlyBody.admin.hasPassword, false);

    const list = (await (await app.fetch("/api/admin/admins", { headers: { Cookie: cookie } })).json()) as {
      admins: { id: string; email: string }[];
      currentAdminId: string;
    };
    assert.equal(list.admins.length, 3);
    assert.equal(list.currentAdminId, me.admin.id);

    const selfDelete = await app.fetch(`/api/admin/admins/${me.admin.id}`, {
      method: "DELETE",
      headers: adminHeaders(cookie),
    });
    assert.equal(selfDelete.status, 409);

    const { cookie: teamCookie } = await loginCookie(app, "equipe@example.com", "senha-equipe-123");
    const teamMe = await app.fetch("/api/auth/me", { headers: { Cookie: teamCookie } });
    assert.equal(teamMe.status, 200);

    const removed = await app.fetch(`/api/admin/admins/${createdBody.admin.id}`, {
      method: "DELETE",
      headers: adminHeaders(cookie),
    });
    assert.equal(removed.status, 200);

    const revoked = await app.fetch("/api/auth/me", { headers: { Cookie: teamCookie } });
    assert.equal(revoked.status, 401);

    const resetPassword = await app.fetch(`/api/admin/admins/${googleOnlyBody.admin.id}`, {
      method: "PUT",
      headers: adminHeaders(cookie),
      body: JSON.stringify({ password: "senha-definida-123" }),
    });
    assert.equal(resetPassword.status, 200);
    const newLogin = await login(app, "google@example.com", "senha-definida-123");
    assert.equal(newLogin.status, 200);
  });

  test("sem FACTORY_MASTER_KEY, Worker gera a chave interna e salva credenciais sem configuração manual", {
    http: async (request) => {
      const url = new URL(request.url);
      if (url.href === "https://api.openai.com/v1/models") {
        if (request.headers.get("Authorization") === "Bearer sk-teste-sem-mestra") {
          return Response.json({ data: [{ id: "gpt-4o-mini" }] });
        }
        return new Response("unauthorized", { status: 401 });
      }
      return new Response("not mocked", { status: 500 });
    },
  }, async (app) => {
    const googleSetup = await app.fetch("/api/setup", {
      method: "POST",
      headers: JSON_HEADERS,
      body: JSON.stringify({
        mode: "both",
        email: "google@example.com",
        password: "senha-forte-123",
        google: { clientId: "cid", clientSecret: "segredo-google" },
      }),
    });
    assert.equal(googleSetup.status, 201);
    assert(!(await googleSetup.clone().text()).includes("segredo-google"));

    const { cookie } = await loginCookie(app, "google@example.com", "senha-forte-123");
    const settings = (await (await app.fetch("/api/admin/settings", { headers: { Cookie: cookie } })).json()) as {
      settings: { masterKeySet: boolean; aiKeySet: boolean; googleSecretSet: boolean; googleEnabled: boolean };
    };
    assert.equal(settings.settings.masterKeySet, true);
    assert.equal(settings.settings.aiKeySet, false);
    assert.equal(settings.settings.googleSecretSet, true);
    assert.equal(settings.settings.googleEnabled, true);

    const saveKey = await app.fetch("/api/admin/settings", {
      method: "PUT",
      headers: adminHeaders(cookie),
      body: JSON.stringify({ aiApiKey: "sk-teste-sem-mestra" }),
    });
    assert.equal(saveKey.status, 200);
    assert(!(await saveKey.clone().text()).includes("sk-teste-sem-mestra"));
    const saveKeyBody = (await saveKey.json()) as { settings: { aiKeySet: boolean } };
    assert.equal(saveKeyBody.settings.aiKeySet, true);

    const tested = await app.fetch("/api/admin/settings/test-ai", {
      method: "POST",
      headers: adminHeaders(cookie),
      body: "{}",
    });
    assert.equal(tested.status, 200);
    assert.equal(await tested.json(), { ok: true, models: 1 });
  });

  test("configurações de IA cifradas, teste de conexão e remoção da chave", {
    secrets: { FACTORY_MASTER_KEY: "chave-mestra-de-teste-com-32-bytes" },
    http: async (request) => {
      const url = new URL(request.url);
      if (url.href === "https://api.openai.com/v1/models") {
        if (request.headers.get("Authorization") === "Bearer sk-teste-segredo") {
          return Response.json({ data: [{ id: "gpt-4o-mini" }] });
        }
        return new Response("unauthorized", { status: 401 });
      }
      return new Response("not mocked", { status: 500 });
    },
  }, async (app) => {
    await setupPassword(app);
    const { cookie } = await loginCookie(app);

    const initial = (await (await app.fetch("/api/admin/settings", { headers: { Cookie: cookie } })).json()) as {
      settings: { masterKeySet: boolean; aiKeySet: boolean; aiBaseUrl: string; inputBudgetChars: number };
    };
    assert.equal(initial.settings.masterKeySet, true);
    assert.equal(initial.settings.aiKeySet, false);
    assert.equal(initial.settings.aiBaseUrl, "https://api.openai.com/v1");

    const saved = await app.fetch("/api/admin/settings", {
      method: "PUT",
      headers: adminHeaders(cookie),
      body: JSON.stringify({
        aiBaseUrl: "https://api.openai.com/v1/",
        aiModel: "gpt-4o-mini",
        aiApiKey: "sk-teste-segredo",
        agentTemperature: 0.5,
        agentMaxOutputTokens: 900,
        agentContextWindow: 4096,
        agentSystemPrompt: "Você é um agente de teste.",
      }),
    });
    assert.equal(saved.status, 200);
    const savedText = await saved.clone().text();
    assert(!savedText.includes("sk-teste-segredo"));
    const savedBody = (await saved.json()) as {
      settings: {
        aiKeySet: boolean;
        aiBaseUrl: string;
        agentTemperature: number;
        agentMaxOutputTokens: number;
        agentContextWindow: number;
        inputBudgetChars: number;
      };
    };
    assert.equal(savedBody.settings.aiKeySet, true);
    assert.equal(savedBody.settings.aiBaseUrl, "https://api.openai.com/v1");
    assert.equal(savedBody.settings.agentTemperature, 0.5);
    assert.equal(savedBody.settings.agentMaxOutputTokens, 900);
    assert.equal(savedBody.settings.agentContextWindow, 4096);
    assert.equal(savedBody.settings.inputBudgetChars, (4096 - 900 - 512) * 4);

    const fetched = await app.fetch("/api/admin/settings", { headers: { Cookie: cookie } });
    assert(!(await fetched.text()).includes("sk-teste-segredo"));

    const tested = await app.fetch("/api/admin/settings/test-ai", {
      method: "POST",
      headers: adminHeaders(cookie),
      body: "{}",
    });
    assert.equal(tested.status, 200);
    assert.equal(await tested.json(), { ok: true, models: 1 });

    const invalidUrl = await app.fetch("/api/admin/settings", {
      method: "PUT",
      headers: adminHeaders(cookie),
      body: JSON.stringify({ aiBaseUrl: "https://api.openai.com/v1/chat/completions" }),
    });
    assert.equal(invalidUrl.status, 400);

    const invalidBudget = await app.fetch("/api/admin/settings", {
      method: "PUT",
      headers: adminHeaders(cookie),
      body: JSON.stringify({ agentMaxOutputTokens: 4000, agentContextWindow: 4096 }),
    });
    assert.equal(invalidBudget.status, 400);

    const cleared = await app.fetch("/api/admin/settings", {
      method: "PUT",
      headers: adminHeaders(cookie),
      body: JSON.stringify({ clearAiKey: true }),
    });
    assert.equal(cleared.status, 200);
    assert.equal(((await cleared.json()) as { settings: { aiKeySet: boolean } }).settings.aiKeySet, false);

    const testWithoutKey = await app.fetch("/api/admin/settings/test-ai", {
      method: "POST",
      headers: adminHeaders(cookie),
      body: "{}",
    });
    assert.equal(testWithoutKey.status, 400);
  });

  test("credenciais do Google cifradas, nunca retornadas e removíveis", {
    secrets: { FACTORY_MASTER_KEY: "chave-mestra-de-teste-com-32-bytes" },
  }, async (app) => {
    await setupPassword(app);
    const { cookie } = await loginCookie(app);

    const noSecret = await app.fetch("/api/admin/settings", {
      method: "PUT",
      headers: adminHeaders(cookie),
      body: JSON.stringify({ googleClientId: "cid.apps.googleusercontent.com", googleEnabled: true }),
    });
    assert.equal(noSecret.status, 400);

    const saved = await app.fetch("/api/admin/settings", {
      method: "PUT",
      headers: adminHeaders(cookie),
      body: JSON.stringify({
        googleClientId: "cid.apps.googleusercontent.com",
        googleClientSecret: "segredo-google-super-secreto",
        googleEnabled: true,
      }),
    });
    assert.equal(saved.status, 200);
    const savedText = await saved.clone().text();
    assert(!savedText.includes("segredo-google-super-secreto"));
    const savedBody = (await saved.json()) as {
      settings: { googleClientId: string; googleSecretSet: boolean; googleEnabled: boolean };
    };
    assert.equal(savedBody.settings.googleClientId, "cid.apps.googleusercontent.com");
    assert.equal(savedBody.settings.googleSecretSet, true);
    assert.equal(savedBody.settings.googleEnabled, true);

    const loginPage = await app.fetch("/admin/login");
    const loginHtml = await loginPage.text();
    assert(loginHtml.includes("Entrar com Google"));

    const cleared = await app.fetch("/api/admin/settings", {
      method: "PUT",
      headers: adminHeaders(cookie),
      body: JSON.stringify({ clearGoogleSecret: true }),
    });
    assert.equal(cleared.status, 200);
    const clearedBody = (await cleared.json()) as {
      settings: { googleSecretSet: boolean; googleEnabled: boolean };
    };
    assert.equal(clearedBody.settings.googleSecretSet, false);
    assert.equal(clearedBody.settings.googleEnabled, false);
  });

  test("primeiro administrador e login com Google: state, vínculo e rejeição de conta externa", {
    secrets: { FACTORY_MASTER_KEY: "chave-mestra-de-teste-com-32-bytes" },
    http: async (request) => {
      const url = new URL(request.url);
      if (url.hostname === "oauth2.googleapis.com") {
        const idToken = googleState.idToken;
        if (!idToken) return Response.json({ error: "invalid_grant" }, { status: 400 });
        return Response.json({ id_token: idToken });
      }
      return new Response("not mocked", { status: 500 });
    },
  }, async (app) => {
    const setup = await app.fetch("/api/setup", {
      method: "POST",
      headers: JSON_HEADERS,
      body: JSON.stringify({
        mode: "google",
        email: "google@example.com",
        name: "Google Admin",
        google: { clientId: "cid-google", clientSecret: "segredo-google" },
      }),
    });
    assert.equal(setup.status, 201);
    const setupBody = (await setup.json()) as { admin: { hasPassword: boolean } };
    assert.equal(setupBody.admin.hasPassword, false);

    const startUrl = async () => {
      const start = await app.fetch("/auth/google/start");
      assert.equal(start.status, 302);
      const location = new URL(start.headers.get("Location") ?? "");
      assert.equal(location.hostname, "accounts.google.com");
      assert.equal(location.searchParams.get("client_id"), "cid-google");
      const redirectUri = location.searchParams.get("redirect_uri") ?? "";
      assert(redirectUri.endsWith("/auth/google/callback"));
      return start;
    };

    const makeToken = (overrides: Record<string, unknown> = {}) => {
      const now = Math.floor(Date.now() / 1000);
      return [
        b64url({ alg: "RS256", typ: "JWT" }),
        b64url({
          aud: "cid-google",
          iss: "https://accounts.google.com",
          sub: "google-sub-1",
          email: "google@example.com",
          email_verified: true,
          exp: now + 3600,
          ...overrides,
        }),
        "assinatura",
      ].join(".");
    };

    const start1 = await startUrl();
    const state1 = new URL(start1.headers.get("Location") ?? "").searchParams.get("state") ?? "";
    googleState.idToken = makeToken({ aud: "outro-app" });
    const badAud = await app.fetch(`/auth/google/callback?code=abc&state=${encodeURIComponent(state1)}`);
    assert.equal(badAud.status, 401);

    const start2 = await startUrl();
    const state2 = new URL(start2.headers.get("Location") ?? "").searchParams.get("state") ?? "";
    googleState.idToken = makeToken();
    const callback = await app.fetch(`/auth/google/callback?code=abc&state=${encodeURIComponent(state2)}`);
    assert.equal(callback.status, 302);
    assert.equal(callback.headers.get("Location"), "/admin");
    const cookie = cookieOf(callback);
    assert(cookie.startsWith("factory_session="));

    const me = await app.fetch("/api/auth/me", { headers: { Cookie: cookie } });
    assert.equal(me.status, 200);
    const meBody = (await me.json()) as { admin: { email: string; googleLinked: boolean; hasPassword: boolean } };
    assert.equal(meBody.admin.email, "google@example.com");
    assert.equal(meBody.admin.googleLinked, true);
    assert.equal(meBody.admin.hasPassword, false);

    const replay = await app.fetch(`/auth/google/callback?code=abc&state=${encodeURIComponent(state2)}`);
    assert.equal(replay.status, 400);

    const passwordLogin = await login(app, "google@example.com", "qualquer-senha");
    assert.equal(passwordLogin.status, 401);

    // A Google account that is not an admin cannot enter.
    const start3 = await startUrl();
    const state3 = new URL(start3.headers.get("Location") ?? "").searchParams.get("state") ?? "";
    googleState.idToken = makeToken({ sub: "outro-sub", email: "estranho@example.com" });
    const stranger = await app.fetch(`/auth/google/callback?code=abc&state=${encodeURIComponent(state3)}`);
    assert.equal(stranger.status, 403);
  });

  test("casca do painel e endpoints administrativos exigem sessão", async (app) => {
    await setupPassword(app);
    const { cookie } = await loginCookie(app);
    const page = await app.fetch("/admin", { headers: { Cookie: cookie } });
    assert.equal(page.status, 200);
    const html = await page.text();
    assert(html.includes("admin.js"));
    assert(html.includes("Início"));

    const noCookie = await app.fetch("/admin");
    assert.equal(noCookie.status, 302);
    assert.equal(noCookie.headers.get("Location"), "/admin/login");

    const loginWhenLogged = await app.fetch("/admin/login", { headers: { Cookie: cookie } });
    assert.equal(loginWhenLogged.status, 302);
    assert.equal(loginWhenLogged.headers.get("Location"), "/admin");

    for (const path of ["/api/admin/overview", "/api/admin/settings", "/api/admin/admins"]) {
      const res = await app.fetch(path);
      assert.equal(res.status, 401);
    }
  });

  test("sites: criação por modelo, validação, prévia, publicação, principal, escape e exclusão", async (app) => {
    await setupPassword(app);
    const { cookie } = await loginCookie(app);

    const meta = (await (await app.fetch("/api/admin/meta", { headers: { Cookie: cookie } })).json()) as {
      templates: { id: string }[];
      sections: { type: string }[];
    };
    assert(meta.templates.some((template) => template.id === "consultoria"));
    assert(meta.sections.some((section) => section.type === "hero"));

    const reserved = await app.fetch("/api/admin/sites", {
      method: "POST",
      headers: adminHeaders(cookie),
      body: JSON.stringify({ name: "Admin", slug: "admin", template: "consultoria" }),
    });
    assert.equal(reserved.status, 400);

    const invalidTemplate = await app.fetch("/api/admin/sites", {
      method: "POST",
      headers: adminHeaders(cookie),
      body: JSON.stringify({ name: "Teste", slug: "teste", template: "inexistente" }),
    });
    assert.equal(invalidTemplate.status, 400);

    const created = await app.fetch("/api/admin/sites", {
      method: "POST",
      headers: adminHeaders(cookie),
      body: JSON.stringify({
        name: "Consultoria Aurora",
        slug: "consultoria-aurora",
        template: "consultoria",
        briefing: "Consultoria financeira para pequenas empresas.",
      }),
    });
    assert.equal(created.status, 201);
    const createdBody = (await created.json()) as {
      site: {
        id: string;
        slug: string;
        status: string;
        isPrimary: boolean;
        content: { sections: { type: string }[] };
        theme: Record<string, string>;
      };
    };
    const site = createdBody.site;
    assert.equal(site.slug, "consultoria-aurora");
    assert.equal(site.status, "draft");
    assert.equal(site.isPrimary, false);
    assert(site.content.sections.some((section) => section.type === "hero"));
    assert(/^#[0-9a-f]{6}$/.test(site.theme.primary));

    const duplicate = await app.fetch("/api/admin/sites", {
      method: "POST",
      headers: adminHeaders(cookie),
      body: JSON.stringify({ name: "Outra", slug: "consultoria-aurora", template: "landing" }),
    });
    assert.equal(duplicate.status, 409);

    const list = (await (await app.fetch("/api/admin/sites", { headers: { Cookie: cookie } })).json()) as {
      sites: { id: string; slug: string; viewCount: number }[];
    };
    assert.equal(list.sites.length, 1);
    assert.equal(list.sites[0].id, site.id);

    const draftPublic = await app.fetch("/s/consultoria-aurora", { headers: { "User-Agent": "Mozilla/5.0 Chrome/120" } });
    assert.equal(draftPublic.status, 404);

    const badTheme = await app.fetch(`/api/admin/sites/${site.id}`, {
      method: "PUT",
      headers: adminHeaders(cookie),
      body: JSON.stringify({ theme: { primary: "azul" } }),
    });
    assert.equal(badTheme.status, 400);

    const badLink = await app.fetch(`/api/admin/sites/${site.id}`, {
      method: "PUT",
      headers: adminHeaders(cookie),
      body: JSON.stringify({
        content: { sections: [{ type: "hero", title: "Oi", primaryCta: { label: "Perigo", href: "javascript:alert(1)" } }] },
      }),
    });
    assert.equal(badLink.status, 400);

    const updated = await app.fetch(`/api/admin/sites/${site.id}`, {
      method: "PUT",
      headers: adminHeaders(cookie),
      body: JSON.stringify({
        name: "Consultoria Aurora",
        theme: { primary: "#0f766e", surface: "#f0fdfa", background: "#ffffff", text: "#0f172a", accent: "#f97316" },
        content: {
          sections: [
            { type: "hero", eyebrow: "Consultoria", title: "Olá <script>alert(1)</script>", subtitle: "Planejamento com clareza.", primaryCta: { label: "Fale conosco", href: "#contato" } },
            { type: "contact", title: "Contato", email: "contato@example.com", phone: "+55 11 99999-0000", address: "São Paulo", hours: "Seg a sex" },
          ],
        },
      }),
    });
    assert.equal(updated.status, 200);

    const previewUnauthorized = await app.fetch(`/api/admin/sites/${site.id}/preview`);
    assert.equal(previewUnauthorized.status, 401);
    const preview = await app.fetch(`/api/admin/sites/${site.id}/preview`, { headers: { Cookie: cookie } });
    assert.equal(preview.status, 200);
    assert.equal(preview.headers.get("X-Robots-Tag"), "noindex, nofollow");
    const previewHtml = await preview.text();
    assert(previewHtml.includes("Prévia administrativa"));
    assert(previewHtml.includes("&lt;script&gt;alert(1)&lt;/script&gt;"));
    assert(!previewHtml.includes("<script>alert(1)</script>"));

    const publish = await app.fetch(`/api/admin/sites/${site.id}/publish`, {
      method: "POST",
      headers: adminHeaders(cookie),
    });
    assert.equal(publish.status, 200);
    assert.equal(((await publish.json()) as { site: { status: string } }).site.status, "published");

    const publicPage = await app.fetch("/s/consultoria-aurora", {
      headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0) Chrome/120" },
    });
    assert.equal(publicPage.status, 200);
    const publicHtml = await publicPage.text();
    assert(publicHtml.includes("Consultoria Aurora"));
    assert(publicHtml.includes("&lt;script&gt;alert(1)&lt;/script&gt;"));
    assert(!publicHtml.includes("<script>alert(1)</script>"));
    assert(publicHtml.includes("--site-primary:#0f766e"));

    const botView = await app.fetch("/s/consultoria-aurora", { headers: { "User-Agent": "Googlebot/2.1" } });
    assert.equal(botView.status, 200);

    const overview = (await (await app.fetch("/api/admin/overview", { headers: { Cookie: cookie } })).json()) as {
      counts: { sites: number; publishedSites: number; visits30d: number };
      checklist: { hasSite: boolean; hasPublishedSite: boolean };
    };
    assert.equal(overview.counts.sites, 1);
    assert.equal(overview.counts.publishedSites, 1);
    assert.equal(overview.counts.visits30d, 1);
    assert.equal(overview.checklist.hasSite, true);
    assert.equal(overview.checklist.hasPublishedSite, true);

    const unpublish = await app.fetch(`/api/admin/sites/${site.id}/unpublish`, {
      method: "POST",
      headers: adminHeaders(cookie),
    });
    assert.equal(unpublish.status, 200);

    const primaryDraft = await app.fetch(`/api/admin/sites/${site.id}/primary`, {
      method: "POST",
      headers: adminHeaders(cookie),
    });
    assert.equal(primaryDraft.status, 400);

    await app.fetch(`/api/admin/sites/${site.id}/publish`, { method: "POST", headers: adminHeaders(cookie) });
    const primary = await app.fetch(`/api/admin/sites/${site.id}/primary`, {
      method: "POST",
      headers: adminHeaders(cookie),
    });
    assert.equal(primary.status, 200);
    assert.equal(((await primary.json()) as { site: { isPrimary: boolean } }).site.isPrimary, true);

    const root = await app.fetch("/", { headers: { "User-Agent": "Mozilla/5.0 Chrome/120" } });
    assert.equal(root.status, 200);
    assert((await root.text()).includes("Consultoria Aurora"));

    const deleted = await app.fetch(`/api/admin/sites/${site.id}`, {
      method: "DELETE",
      headers: adminHeaders(cookie),
    });
    assert.equal(deleted.status, 200);
    const afterDelete = await app.fetch("/s/consultoria-aurora");
    assert.equal(afterDelete.status, 404);
    const home = await app.fetch("/");
    assert.equal(home.status, 200);
    assert((await home.text()).includes("Uma fábrica de sites dinâmica"));
  });

  test("agente de IA: exige chave, gera seções válidas e rejeita resposta inválida", {
    secrets: { FACTORY_MASTER_KEY: "chave-mestra-de-teste-com-32-bytes" },
    http: async (request) => {
      const url = new URL(request.url);
      if (url.href === "https://api.openai.com/v1/models") {
        return Response.json({ data: [{ id: "gpt-4o-mini" }] });
      }
      if (url.href === "https://api.openai.com/v1/chat/completions") {
        assert.equal(request.headers.get("Authorization"), "Bearer sk-agente-teste");
        const payload = (await request.json()) as { messages: { role: string; content: string }[] };
        const briefing = payload.messages[payload.messages.length - 1].content;
        if (briefing.includes("quebrado")) {
          return Response.json({ choices: [{ message: { content: "isto não é json" } }] });
        }
        return Response.json({
          choices: [{
            message: {
              content: JSON.stringify({
                sections: [
                  { type: "hero", eyebrow: "Clínica", title: "Cuidado que acolhe", subtitle: "Atendimento humano.", primaryCta: { label: "Agendar", href: "#contato" } },
                  { type: "contact", title: "Contato", email: "contato@example.com", phone: "+55 11 90000-0000", address: "São Paulo", hours: "Seg a sex" },
                ],
              }),
            },
          }],
          usage: { prompt_tokens: 120, completion_tokens: 80, total_tokens: 200 },
        });
      }
      return new Response("not mocked", { status: 500 });
    },
  }, async (app) => {
    await setupPassword(app);
    const { cookie } = await loginCookie(app);

    const created = await app.fetch("/api/admin/sites", {
      method: "POST",
      headers: adminHeaders(cookie),
      body: JSON.stringify({ name: "Clínica Vida", slug: "clinica-vida", template: "consultoria", briefing: "Clínica odontológica familiar." }),
    });
    const site = ((await created.json()) as { site: { id: string } }).site;

    const noKey = await app.fetch(`/api/admin/sites/${site.id}/generate`, {
      method: "POST",
      headers: adminHeaders(cookie),
      body: JSON.stringify({ briefing: "Clínica odontológica familiar." }),
    });
    assert.equal(noKey.status, 400);
    assert(((await noKey.json()) as { error: string }).error.includes("Conecte uma IA"));

    await app.fetch("/api/admin/settings", {
      method: "PUT",
      headers: adminHeaders(cookie),
      body: JSON.stringify({ aiApiKey: "sk-agente-teste", aiModel: "gpt-4o-mini", aiBaseUrl: "https://api.openai.com/v1" }),
    });

    const noBriefing = await app.fetch(`/api/admin/sites/${site.id}/generate`, {
      method: "POST",
      headers: adminHeaders(cookie),
      body: JSON.stringify({ briefing: "" }),
    });
    assert.equal(noBriefing.status, 400);

    const generated = await app.fetch(`/api/admin/sites/${site.id}/generate`, {
      method: "POST",
      headers: adminHeaders(cookie),
      body: JSON.stringify({ briefing: "Clínica odontológica familiar em São Paulo." }),
    });
    assert.equal(generated.status, 200);
    const generatedSite = ((await generated.json()) as {
      site: { content: { sections: { type: string; title: string }[] }; briefing: string };
    }).site;
    assert.equal(generatedSite.content.sections.length, 2);
    assert.equal(generatedSite.content.sections[0].type, "hero");
    assert.equal(generatedSite.content.sections[0].title, "Cuidado que acolhe");
    assert.equal(generatedSite.briefing, "Clínica odontológica familiar em São Paulo.");

    const broken = await app.fetch(`/api/admin/sites/${site.id}/generate`, {
      method: "POST",
      headers: adminHeaders(cookie),
      body: JSON.stringify({ briefing: "briefing quebrado" }),
    });
    assert.equal(broken.status, 502);
    assert(((await broken.json()) as { error: string }).error.includes("formato inválido"));

    const unauthorized = await app.fetch(`/api/admin/sites/${site.id}/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ briefing: "x" }),
    });
    assert.equal(unauthorized.status, 401);

    const usageRes = await app.fetch("/api/admin/ai/usage", { headers: { Cookie: cookie } });
    assert.equal(usageRes.status, 200);
    const usage = ((await usageRes.json()) as {
      usage: {
        requests: number;
        failed: number;
        promptTokens: number;
        completionTokens: number;
        totalTokens: number;
        models: { model: string; requests: number; tokens: number }[];
      };
    }).usage;
    assert.equal(usage.requests, 2);
    assert.equal(usage.failed, 1);
    assert.equal(usage.promptTokens, 120);
    assert.equal(usage.completionTokens, 80);
    assert.equal(usage.totalTokens, 200);
    assert.equal(usage.models[0].model, "gpt-4o-mini");
    assert.equal(usage.models[0].requests, 2);
    assert.equal(usage.models[0].tokens, 200);
    assert.equal((await app.fetch("/api/admin/ai/usage")).status, 401);
  });
}

const googleState: { idToken: string } = { idToken: "" };
