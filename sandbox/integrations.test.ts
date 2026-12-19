import type { Tests } from "../deps/testing.ts";

type App = {
  fetch: (path: string, init?: RequestInit) => Promise<Response>;
};

const JSON_HEADERS = { "Content-Type": "application/json" };

function cookieOf(response: Response, name = "factory_session"): string {
  const match = (response.headers.get("set-cookie") ?? "").match(new RegExp(`${name}=([^;]*)`));
  return match ? `${name}=${match[1]}` : "";
}

function adminHeaders(cookie: string, extra: Record<string, string> = {}) {
  return { ...JSON_HEADERS, Cookie: cookie, "X-Factory-CSRF": "1", ...extra };
}

async function setupAndLogin(app: App, email = "admin@example.com") {
  const created = await app.fetch("/api/setup", {
    method: "POST",
    headers: JSON_HEADERS,
    body: JSON.stringify({ mode: "password", email, password: "senha-forte-123" }),
  });
  const login = await app.fetch("/api/auth/login", {
    method: "POST",
    headers: JSON_HEADERS,
    body: JSON.stringify({ email, password: "senha-forte-123" }),
  });
  return { setupStatus: created.status, cookie: cookieOf(login) };
}

export default function ({ test, assert }: Tests) {
  function b64url(value: unknown): string {
    return Buffer.from(JSON.stringify(value)).toString("base64url");
  }

  function fakeIdToken(claims: Record<string, unknown>): string {
    return `${b64url({ alg: "none", typ: "JWT" })}.${b64url(claims)}.sig`;
  }

  test("login com Google é preferencial, cria admins Gmail e informa erros do Google", {
    secrets: { FACTORY_MASTER_KEY: "chave-mestra-de-teste-com-32-bytes" },
    http: async (request) => {
      const url = new URL(request.url);
      if (url.href === "https://oauth2.googleapis.com/token") {
        const body = new URLSearchParams(await request.text());
        assert.equal(body.get("client_secret"), "segredo-google-teste");
        const accounts: Record<string, { email: string; sub: string }> = {
          "codigo-admin": { email: "admin@example.com", sub: "sub-admin" },
          "codigo-novo": { email: "novo@gmail.com", sub: "sub-novo" },
          "codigo-terceiro": { email: "terceiro@gmail.com", sub: "sub-terceiro" },
        };
        const account = accounts[body.get("code") ?? ""] ?? { email: "desconhecido@gmail.com", sub: "sub-x" };
        return Response.json({
          id_token: fakeIdToken({
            aud: "cid-teste",
            iss: "https://accounts.google.com",
            exp: Math.floor(Date.now() / 1000) + 3600,
            email_verified: true,
            email: account.email,
            sub: account.sub,
          }),
        });
      }
      return new Response("not mocked", { status: 500 });
    },
  }, async (app) => {
    const created = await app.fetch("/api/setup", {
      method: "POST",
      headers: JSON_HEADERS,
      body: JSON.stringify({
        email: "admin@example.com",
        google: { clientId: "cid-teste", clientSecret: "segredo-google-teste" },
      }),
    });
    assert.equal(created.status, 201);
    const createdBody = (await created.json()) as { admin: { hasPassword: boolean; authMethod: string } };
    assert.equal(createdBody.admin.hasPassword, false);
    assert.equal(createdBody.admin.authMethod, "google");

    const loginPage = await (await app.fetch("/admin/login")).text();
    assert(loginPage.includes("Entrar com Google"));
    assert(!loginPage.includes('id="loginForm"'));

    const denied = await app.fetch("/auth/google/callback?error=access_denied");
    assert.equal(denied.status, 403);
    assert(((await denied.json()) as { error: string }).error.includes("usuário de teste"));

    // O primeiro login Google vincula a conta e cria a sessão do BackOffice.
    const start = await app.fetch("/auth/google/start?purpose=admin");
    const state = new URL(start.headers.get("Location") ?? "").searchParams.get("state") ?? "";
    const callback = await app.fetch(`/auth/google/callback?code=codigo-admin&state=${encodeURIComponent(state)}`);
    assert.equal(callback.status, 302);
    const cookie = cookieOf(callback);
    assert(cookie.startsWith("factory_session="));

    // Adicionar um Gmail novo sem senha libera o acesso pelo Google.
    const addGmail = await app.fetch("/api/admin/admins", {
      method: "POST",
      headers: adminHeaders(cookie),
      body: JSON.stringify({ email: "novo@gmail.com", name: "Novo", authMethod: "google" }),
    });
    assert.equal(addGmail.status, 201);
    const added = ((await addGmail.json()) as {
      admin: { authMethod: string; hasPassword: boolean; canGoogle: boolean };
    }).admin;
    assert.equal(added.authMethod, "google");
    assert.equal(added.hasPassword, false);
    assert.equal(added.canGoogle, true);

    const list = (await (await app.fetch("/api/admin/admins", { headers: { Cookie: cookie } })).json()) as {
      admins: { email: string; googleLinked: boolean }[];
      googleEnabled: boolean;
    };
    assert.equal(list.googleEnabled, true);
    assert.equal(list.admins.length, 2);
    assert.equal(list.admins.find((item) => item.email === "novo@gmail.com")?.googleLinked, false);

    // Um Gmail fora da lista continua bloqueado com orientação clara.
    const thirdStart = await app.fetch("/auth/google/start?purpose=admin");
    const thirdState = new URL(thirdStart.headers.get("Location") ?? "").searchParams.get("state") ?? "";
    const blocked = await app.fetch(`/auth/google/callback?code=codigo-terceiro&state=${encodeURIComponent(thirdState)}`);
    assert.equal(blocked.status, 403);
    assert(((await blocked.json()) as { error: string }).error.includes("Administradores"));

    // O Gmail recém-adicionado entra e tem google_sub vinculado no primeiro login.
    const newStart = await app.fetch("/auth/google/start?purpose=admin");
    const newState = new URL(newStart.headers.get("Location") ?? "").searchParams.get("state") ?? "";
    const newCallback = await app.fetch(`/auth/google/callback?code=codigo-novo&state=${encodeURIComponent(newState)}`);
    assert.equal(newCallback.status, 302);
    assert(cookieOf(newCallback).startsWith("factory_session="));
    const after = (await (await app.fetch("/api/admin/admins", { headers: { Cookie: cookie } })).json()) as {
      admins: { email: string; googleLinked: boolean }[];
    };
    assert.equal(after.admins.find((item) => item.email === "novo@gmail.com")?.googleLinked, true);
  });

  test("conexões Moljud: CRUD, chave cifrada e teste /healthz", {
    secrets: { FACTORY_MASTER_KEY: "chave-mestra-de-teste-com-32-bytes" },
    http: async (request) => {
      const url = new URL(request.url);
      if (url.href === "https://task.example.workers.dev/healthz") {
        return request.headers.get("Authorization") === "Bearer chave-secreta-123"
          ? Response.json({ ok: true })
          : new Response("unauthorized", { status: 401 });
      }
      return new Response("not mocked", { status: 500 });
    },
  }, async (app) => {
    const { cookie } = await setupAndLogin(app);

    const listBefore = (await (await app.fetch("/api/admin/connections", { headers: { Cookie: cookie } })).json()) as {
      connections: unknown[];
      presets: { kinds: { kind: string }[]; chancela: { configured: boolean } };
    };
    assert.equal(listBefore.connections.length, 0);
    assert(listBefore.presets.kinds.some((item) => item.kind === "task-manager"));
    assert.equal(listBefore.presets.chancela.configured, false);

    const noCsrf = await app.fetch("/api/admin/connections", {
      method: "POST",
      headers: { ...JSON_HEADERS, Cookie: cookie },
      body: JSON.stringify({ name: "Task Manager", kind: "task-manager", url: "https://task.example.workers.dev", apiKey: "chave-secreta-123" }),
    });
    assert.equal(noCsrf.status, 403);

    const created = await app.fetch("/api/admin/connections", {
      method: "POST",
      headers: adminHeaders(cookie),
      body: JSON.stringify({ name: "Task Manager", kind: "task-manager", url: "https://task.example.workers.dev/healthz", apiKey: "chave-secreta-123" }),
    });
    assert.equal(created.status, 201);
    const createdText = await created.clone().text();
    assert(!createdText.includes("chave-secreta-123"));
    const connection = ((await created.json()) as {
      connection: { id: string; url: string; apiKeySet: boolean; kind: string; lastStatus: string };
    }).connection;
    assert.equal(connection.url, "https://task.example.workers.dev");
    assert.equal(connection.apiKeySet, true);
    assert.equal(connection.lastStatus, "untested");

    const tested = await app.fetch(`/api/admin/connections/${connection.id}/test`, {
      method: "POST",
      headers: adminHeaders(cookie),
      body: "{}",
    });
    assert.equal(tested.status, 200);
    const testedBody = (await tested.json()) as {
      ok: boolean;
      status: string;
      connection: { lastStatus: string; lastLatencyMs: number };
    };
    assert.equal(testedBody.ok, true);
    assert.equal(testedBody.status, "online");
    assert.equal(testedBody.connection.lastStatus, "online");

    const updated = await app.fetch(`/api/admin/connections/${connection.id}`, {
      method: "PUT",
      headers: adminHeaders(cookie),
      body: JSON.stringify({ name: "Task Manager Moljud", clearApiKey: true }),
    });
    assert.equal(updated.status, 200);
    assert.equal(((await updated.json()) as { connection: { apiKeySet: boolean; name: string } }).connection.apiKeySet, false);

    const offline = await app.fetch(`/api/admin/connections/${connection.id}/test`, {
      method: "POST",
      headers: adminHeaders(cookie),
      body: "{}",
    });
    assert.equal(offline.status, 200);
    assert.equal(((await offline.json()) as { ok: boolean }).ok, false);

    const removed = await app.fetch(`/api/admin/connections/${connection.id}`, {
      method: "DELETE",
      headers: adminHeaders(cookie),
    });
    assert.equal(removed.status, 200);
    const listAfter = (await (await app.fetch("/api/admin/connections", { headers: { Cookie: cookie } })).json()) as { connections: unknown[] };
    assert.equal(listAfter.connections.length, 0);
  });

  test("contatos do site: recebimento público e gestão no BackOffice", async (app) => {
    const created = await app.fetch("/api/contact-requests", {
      method: "POST",
      headers: JSON_HEADERS,
      body: JSON.stringify({
        nome: "Maria Silva",
        email: "maria@example.com",
        whatsapp: "(11) 98888-7777",
        servico: "Chatbot",
        mensagem: "Quero um chatbot para meu site.",
      }),
    });
    assert.equal(created.status, 201);
    const id = ((await created.json()) as { id: string }).id;
    assert(id.startsWith("cnt_"));

    const invalid = await app.fetch("/api/contact-requests", {
      method: "POST",
      headers: JSON_HEADERS,
      body: JSON.stringify({ nome: "Maria", email: "invalido", mensagem: "Mensagem com mais de dez." }),
    });
    assert.equal(invalid.status, 400);
    assert.equal(((await invalid.json()) as { field: string }).field, "email");

    assert.equal((await app.fetch("/api/admin/contact-requests")).status, 401);

    const { cookie } = await setupAndLogin(app);
    const list = (await (await app.fetch("/api/admin/contact-requests", { headers: { Cookie: cookie } })).json()) as {
      contacts: { id: string; nome: string; email: string; whatsapp: string; status: string }[];
    };
    assert.equal(list.contacts.length, 1);
    assert.equal(list.contacts[0].nome, "Maria Silva");
    assert.equal(list.contacts[0].whatsapp, "11988887777");
    assert.equal(list.contacts[0].status, "new");

    const marked = await app.fetch(`/api/admin/contact-requests/${id}`, {
      method: "PATCH",
      headers: adminHeaders(cookie),
      body: JSON.stringify({ status: "read" }),
    });
    assert.equal(marked.status, 200);
    assert.equal(((await marked.json()) as { contact: { status: string } }).contact.status, "read");

    const removed = await app.fetch(`/api/admin/contact-requests/${id}`, {
      method: "DELETE",
      headers: adminHeaders(cookie),
    });
    assert.equal(removed.status, 200);
    const empty = (await (await app.fetch("/api/admin/contact-requests", { headers: { Cookie: cookie } })).json()) as { contacts: unknown[] };
    assert.equal(empty.contacts.length, 0);
  });

  test("site real: agente público no contrato do chatbot e resumo de conversa", {
    secrets: { FACTORY_MASTER_KEY: "chave-mestra-de-teste-com-32-bytes" },
    http: async (request) => {
      const url = new URL(request.url);
      if (url.href === "https://api.openai.com/v1/chat/completions") {
        return Response.json({
          choices: [{ message: { content: "Olá! Sou a Iris." } }],
          usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
        });
      }
      return new Response("not mocked", { status: 500 });
    },
  }, async (app) => {
    const { cookie } = await setupAndLogin(app);
    await app.fetch("/api/admin/settings", {
      method: "PUT",
      headers: adminHeaders(cookie),
      body: JSON.stringify({ aiApiKey: "sk-teste-site-real" }),
    });
    const created = await app.fetch("/api/admin/sites", {
      method: "POST",
      headers: adminHeaders(cookie),
      body: JSON.stringify({ name: "Site Real", slug: "site-real", template: "dinamico" }),
    });
    assert.equal(created.status, 201);
    const site = ((await created.json()) as { site: { id: string } }).site;
    const enabled = await app.fetch(`/api/admin/sites/${site.id}`, {
      method: "PUT",
      headers: adminHeaders(cookie),
      body: JSON.stringify({ agent: { enabled: true, name: "Iris" } }),
    });
    assert.equal(enabled.status, 200);

    const noSite = await app.fetch("/api/agent/messages", {
      method: "POST",
      headers: JSON_HEADERS,
      body: JSON.stringify({ messages: [{ role: "user", content: "Olá" }] }),
    });
    assert.equal(noSite.status, 404);

    const published = await app.fetch(`/api/admin/sites/${site.id}/publish`, { method: "POST", headers: adminHeaders(cookie) });
    assert.equal(published.status, 200);

    const fallback = await app.fetch("/api/agent/messages", {
      method: "POST",
      headers: JSON_HEADERS,
      body: JSON.stringify({ messages: [{ role: "user", content: "Olá" }] }),
    });
    assert.equal(fallback.status, 200);

    const primary = await app.fetch(`/api/admin/sites/${site.id}/primary`, { method: "POST", headers: adminHeaders(cookie) });
    assert.equal(primary.status, 200);

    const reply = await app.fetch("/api/agent/messages", {
      method: "POST",
      headers: JSON_HEADERS,
      body: JSON.stringify({ messages: [{ role: "user", content: "Olá" }], signature: "sig-teste" }),
    });
    assert.equal(reply.status, 200);
    const replyBody = (await reply.json()) as {
      reply: string;
      signature: string;
      message: { role: string; content: string };
    };
    assert.equal(replyBody.reply, "Olá! Sou a Iris.");
    assert.equal(replyBody.signature, "sig-teste");
    assert.equal(replyBody.message.role, "assistant");
    assert.equal(replyBody.message.content, "Olá! Sou a Iris.");

    const summary = await app.fetch("/api/agent/summaries", {
      method: "POST",
      headers: JSON_HEADERS,
      body: JSON.stringify({
        messages: [{ role: "user", content: "Olá" }, { role: "assistant", content: "Oi!" }],
      }),
    });
    assert.equal(summary.status, 201);
    assert(((await summary.json()) as { id: string }).id.startsWith("sum_"));

    const invalidSummary = await app.fetch("/api/agent/summaries", {
      method: "POST",
      headers: JSON_HEADERS,
      body: JSON.stringify({ messages: [] }),
    });
    assert.equal(invalidSummary.status, 400);
  });

  test("Chancela pelo BackOffice: URL e chave cifrada, login e remoção", {
    secrets: { FACTORY_MASTER_KEY: "chave-mestra-de-teste-com-32-bytes" },
    http: async (request) => {
      const url = new URL(request.url);
      if (url.href === "https://chancela.example.workers.dev/api/v1/sessions/resolve") {
        if (request.headers.get("Authorization") !== "Bearer chk_1234567890abcdef") {
          return new Response("unauthorized", { status: 401 });
        }
        return Response.json({ valid: true, email: "admin@example.com" });
      }
      return new Response("not mocked", { status: 500 });
    },
  }, async (app) => {
    const { cookie } = await setupAndLogin(app);
    const key = "chk_1234567890abcdef";

    const before = (await (await app.fetch("/api/admin/connections", { headers: { Cookie: cookie } })).json()) as {
      presets: { chancela: { configured: boolean } };
    };
    assert.equal(before.presets.chancela.configured, false);
    const loginBefore = await (await app.fetch("/admin/login")).text();
    assert(!loginBefore.includes("Entrar com Chancela"));

    const badUrl = await app.fetch("/api/admin/settings", {
      method: "PUT",
      headers: adminHeaders(cookie),
      body: JSON.stringify({ chancelaUrl: "ftp://chancela.example.workers.dev" }),
    });
    assert.equal(badUrl.status, 400);
    const badKey = await app.fetch("/api/admin/settings", {
      method: "PUT",
      headers: adminHeaders(cookie),
      body: JSON.stringify({ chancelaUrl: "https://chancela.example.workers.dev", chancelaApiKey: "chave-errada" }),
    });
    assert.equal(badKey.status, 400);

    const saved = await app.fetch("/api/admin/settings", {
      method: "PUT",
      headers: adminHeaders(cookie),
      body: JSON.stringify({ chancelaUrl: "https://chancela.example.workers.dev/", chancelaApiKey: key }),
    });
    assert.equal(saved.status, 200);
    const savedText = await saved.text();
    assert(!savedText.includes(key));
    const savedSettings = (JSON.parse(savedText) as {
      settings: { chancelaUrl: string; chancelaApiKeySet: boolean };
    }).settings;
    assert.equal(savedSettings.chancelaUrl, "https://chancela.example.workers.dev");
    assert.equal(savedSettings.chancelaApiKeySet, true);

    const after = (await (await app.fetch("/api/admin/connections", { headers: { Cookie: cookie } })).json()) as {
      presets: {
        chancela: {
          configured: boolean;
          url: string;
          apiKeySet: boolean;
          source: string;
          panelUrl: string;
          panelApiKeySet: boolean;
          secretConfigured: boolean;
        };
      };
    };
    assert.equal(after.presets.chancela.configured, true);
    assert.equal(after.presets.chancela.url, "https://chancela.example.workers.dev");
    assert.equal(after.presets.chancela.apiKeySet, true);
    assert.equal(after.presets.chancela.source, "panel");
    assert.equal(after.presets.chancela.panelUrl, "https://chancela.example.workers.dev");
    assert.equal(after.presets.chancela.panelApiKeySet, true);
    assert.equal(after.presets.chancela.secretConfigured, false);

    const loginPage = await (await app.fetch("/admin/login")).text();
    assert(loginPage.includes("Entrar com Chancela"));

    // O login pelo Chancela usa a URL e a chave salvas no painel.
    // A conta precisa permitir acesso por Google/Chancela.
    const admins = (await (await app.fetch("/api/admin/admins", { headers: { Cookie: cookie } })).json()) as {
      admins: { id: string }[];
    };
    const enableGoogle = await app.fetch(`/api/admin/admins/${admins.admins[0].id}`, {
      method: "PUT",
      headers: adminHeaders(cookie),
      body: JSON.stringify({ authMethod: "both" }),
    });
    assert.equal(enableGoogle.status, 200);
    const chancelaLogin = await app.fetch("/auth/chancela");
    assert.equal(chancelaLogin.status, 302);
    assert.equal(chancelaLogin.headers.get("Location"), "/admin");
    assert(cookieOf(chancelaLogin).startsWith("factory_session="));

    const cleared = await app.fetch("/api/admin/settings", {
      method: "PUT",
      headers: adminHeaders(cookie),
      body: JSON.stringify({ chancelaUrl: "", clearChancelaApiKey: true }),
    });
    assert.equal(cleared.status, 200);
    const clearedSettings = (await cleared.json()) as { settings: { chancelaUrl: string; chancelaApiKeySet: boolean } };
    assert.equal(clearedSettings.settings.chancelaUrl, "");
    assert.equal(clearedSettings.settings.chancelaApiKeySet, false);

    const afterClear = (await (await app.fetch("/api/admin/connections", { headers: { Cookie: cookie } })).json()) as {
      presets: { chancela: { configured: boolean } };
    };
    assert.equal(afterClear.presets.chancela.configured, false);
    const loginAfterClear = await (await app.fetch("/admin/login")).text();
    assert(!loginAfterClear.includes("Entrar com Chancela"));
  });

  test("Chancela: secrets antigos do Worker servem de fallback e o painel tem prioridade", {
    secrets: {
      FACTORY_MASTER_KEY: "chave-mestra-de-teste-com-32-bytes",
      CHANCELA_URL: "https://chancela-secret.example.workers.dev",
      CHANCELA_API_KEY: "chk_secretkey1234567890",
    },
  }, async (app) => {
    const { cookie } = await setupAndLogin(app);
    const fromSecret = (await (await app.fetch("/api/admin/connections", { headers: { Cookie: cookie } })).json()) as {
      presets: {
        chancela: { configured: boolean; url: string; source: string; secretConfigured: boolean };
      };
    };
    assert.equal(fromSecret.presets.chancela.configured, true);
    assert.equal(fromSecret.presets.chancela.url, "https://chancela-secret.example.workers.dev");
    assert.equal(fromSecret.presets.chancela.source, "secret");
    assert.equal(fromSecret.presets.chancela.secretConfigured, true);

    // Configurar só a URL pelo painel mantém a chave que já estava nos secrets.
    const saved = await app.fetch("/api/admin/settings", {
      method: "PUT",
      headers: adminHeaders(cookie),
      body: JSON.stringify({ chancelaUrl: "https://chancela-painel.example.workers.dev" }),
    });
    assert.equal(saved.status, 200);
    const merged = (await (await app.fetch("/api/admin/connections", { headers: { Cookie: cookie } })).json()) as {
      presets: { chancela: { configured: boolean; url: string; source: string } };
    };
    assert.equal(merged.presets.chancela.configured, true);
    assert.equal(merged.presets.chancela.url, "https://chancela-painel.example.workers.dev");
    assert.equal(merged.presets.chancela.source, "panel");
  });
}
