import type { Deps } from "../deps/index.ts";
import type { Db } from "./db.ts";
import {
  adminAuthMethod,
  adminCanUsePassword,
  adminCount,
  checkCsrf,
  clearSessionCookie,
  createAdmin,
  deleteAdmin,
  destroySession,
  findAdminById,
  finishGoogleOAuth,
  getAdminSession,
  googleConfigured,
  listAdmins,
  loginWithPassword,
  normalizeAdminAuthMethod,
  publicAdmin,
  setAdminAuthMethod,
  setAdminPassword,
  startGoogleOAuth,
  updateAdminProfile,
  type AdminSession,
} from "./auth.ts";
import { agentUsageSummary, analyticsSummary } from "./analytics.ts";
import { connectionPresets, createConnection, deleteConnection, listConnections, publicConnection, testConnection, updateConnection } from "./connections.ts";
import { createContactRequest, deleteContactRequest, listContactRequests, publicContact, updateContactStatus } from "./contacts.ts";
import { chancelaPublicStatus, isValidChancelaKey, normalizeChancelaUrl } from "./chancela.ts";
import { decryptJson, encryptJson, randomId, verifyPassword } from "./crypto.ts";
import { handleSetup, setupStatus } from "./onboarding.ts";
import { readSettings, publicSettings, setSettings } from "./settings.ts";
import { error, json, readJson } from "./utils.ts";

type Guard = { ok: true; session: AdminSession } | { ok: false; response: Response };

export async function requireAdmin(request: Request, db: Db): Promise<Guard> {
  const session = await getAdminSession(request, db);
  if (!session) return { ok: false, response: error("Sessão expirada ou inexistente. Entre novamente.", 401) };
  return { ok: true, session };
}

export async function requireAdminMutation(request: Request, db: Db): Promise<Guard> {
  const guard = await requireAdmin(request, db);
  if (!guard.ok) return guard;
  const csrf = checkCsrf(request);
  if (csrf) return { ok: false, response: csrf };
  return guard;
}

function parseInteger(value: unknown, min: number, max: number): number | null {
  const num = typeof value === "number" ? value : typeof value === "string" && value.trim() !== "" ? Number(value) : NaN;
  if (!Number.isInteger(num) || num < min || num > max) return null;
  return num;
}

export function registerApi(server: Deps["server"], deps: Deps, db: Db): void {
  // --- Setup --------------------------------------------------------------

  server.route("GET", "/api/setup/status", async () => {
    return json(await setupStatus(db, deps));
  });

  server.route("POST", "/api/setup", async (request) => {
    return handleSetup(request, deps, db);
  });

  // --- Authentication -----------------------------------------------------

  server.route("POST", "/api/auth/login", async (request) => {
    const body = (await readJson<{ email?: unknown; password?: unknown }>(request)) ?? {};
    return loginWithPassword(request, db, body.email, body.password);
  });

  server.route("POST", "/api/auth/logout", async (request) => {
    const guard = await requireAdminMutation(request, db);
    if (!guard.ok) return guard.response;
    await destroySession(db, guard.session.tokenHash);
    return json({ ok: true }, 200, { "Set-Cookie": clearSessionCookie(request) });
  });

  server.route("GET", "/api/auth/me", async (request) => {
    const session = await getAdminSession(request, db);
    if (!session) return error("Sessão expirada ou inexistente. Entre novamente.", 401);
    return json({ admin: publicAdmin(session.admin) });
  });

  server.route("POST", "/api/auth/change-password", async (request) => {
    const guard = await requireAdminMutation(request, db);
    if (!guard.ok) return guard.response;
    const body = (await readJson<{ currentPassword?: unknown; newPassword?: unknown }>(request)) ?? {};
    const admin = guard.session.admin;
    if (adminCanUsePassword(admin) && admin.pass_hash && admin.pass_salt) {
      const current = typeof body.currentPassword === "string" ? body.currentPassword : "";
      if (!current || !(await verifyPassword(current, admin.pass_hash, admin.pass_salt, admin.pass_iterations))) {
        return error("A senha atual está incorreta.", 400);
      }
    }
    if (typeof body.newPassword !== "string" || body.newPassword.length < 8) {
      return error("A nova senha precisa ter pelo menos 8 caracteres.", 400);
    }
    if (body.newPassword.length > 200) return error("A nova senha é longa demais.", 400);
    await setAdminPassword(db, admin.id, body.newPassword);
    if (adminAuthMethod(admin) === "google") {
      await setAdminAuthMethod(db, admin.id, "both");
    }
    return json({ ok: true });
  });

  server.route("GET", "/auth/google/start", async (request) => {
    return startGoogleOAuth(request, db);
  });

  server.route("GET", "/auth/google/callback", async (request) => {
    return finishGoogleOAuth(request, deps, db);
  });

  // --- Overview -----------------------------------------------------------

  server.route("GET", "/api/admin/overview", async (request) => {
    const guard = await requireAdmin(request, db);
    if (!guard.ok) return guard.response;
    const now = Date.now();
    const today = new Date(now).toISOString().slice(0, 10);
    const since30 = new Date(now - 29 * 86_400_000).toISOString().slice(0, 10);
    const [siteRow] = await db.query<{ sites: number; published: number }>(
      `SELECT COUNT(*) AS sites, COALESCE(SUM(CASE WHEN status = 'published' THEN 1 ELSE 0 END), 0) AS published FROM sites`,
    );
    const [viewRow] = await db.query<{ visits30: number; visitsToday: number }>(
      "SELECT COALESCE(SUM(CASE WHEN day >= ? AND day <= ? THEN 1 ELSE 0 END), 0) AS visits30, COALESCE(SUM(CASE WHEN day = ? THEN 1 ELSE 0 END), 0) AS visitsToday FROM views",
      since30, today, today,
    );
    const settings = await readSettings(db);
    const google = await googleConfigured(db);
    const adminTotal = await adminCount(db);
    const sites = Number(siteRow?.sites ?? 0);
    const published = Number(siteRow?.published ?? 0);
    return json({
      siteName: settings.site_name,
      counts: {
        sites,
        publishedSites: published,
        visits30d: Number(viewRow?.visits30 ?? 0),
        visitsToday: Number(viewRow?.visitsToday ?? 0),
      },
      checklist: {
        hasSite: sites > 0,
        hasPublishedSite: published > 0,
        aiConfigured: Boolean(settings.ai_api_key_enc),
        googleConfigured: google.enabled,
        hasAdmin: adminTotal > 0,
      },
      agent: {
        aiKeySet: Boolean(settings.ai_api_key_enc),
        aiModel: settings.ai_model,
        aiBaseUrl: settings.ai_base_url,
        aiKeyError: false,
      },
    });
  });

  // --- Analytics and AI usage ---------------------------------------------

  server.route("GET", "/api/admin/analytics", async (request) => {
    const guard = await requireAdmin(request, db);
    if (!guard.ok) return guard.response;
    const url = new URL(request.url);
    const rawDays = url.searchParams.get("days") ?? "";
    const days = rawDays === "7" || rawDays === "30" || rawDays === "90" ? Number(rawDays) : 30;
    const rawSite = (url.searchParams.get("siteId") ?? "").trim();
    if (rawSite.length > 128) return error("Site inválido para o filtro de analytics.", 400);
    const analytics = await analyticsSummary(db, { days, siteId: rawSite || undefined });
    return json({ analytics });
  });

  server.route("GET", "/api/admin/ai/usage", async (request) => {
    const guard = await requireAdmin(request, db);
    if (!guard.ok) return guard.response;
    return json({ usage: await agentUsageSummary(db) });
  });

  // --- Administrators -----------------------------------------------------

  server.route("GET", "/api/admin/admins", async (request) => {
    const guard = await requireAdmin(request, db);
    if (!guard.ok) return guard.response;
    const admins = await listAdmins(db);
    const google = await googleConfigured(db);
    return json({ admins: admins.map(publicAdmin), currentAdminId: guard.session.admin.id, googleEnabled: google.enabled });
  });

  server.route("POST", "/api/admin/admins", async (request) => {
    const guard = await requireAdminMutation(request, db);
    if (!guard.ok) return guard.response;
    const body = (await readJson<Record<string, unknown>>(request)) ?? {};
    let password: string | undefined;
    if (body.password !== undefined && body.password !== null && body.password !== "") {
      if (typeof body.password !== "string" || body.password.length < 8) {
        return error("A senha inicial precisa ter pelo menos 8 caracteres.", 400);
      }
      password = body.password;
    }
    try {
      const admin = await createAdmin(db, {
        email: String(body.email ?? ""),
        name: typeof body.name === "string" ? body.name : "",
        password,
        role: typeof body.role === "string" && body.role.trim() ? body.role.trim().slice(0, 30) : "admin",
        authMethod: typeof body.authMethod === "string" ? body.authMethod : undefined,
      });
      return json({ admin: publicAdmin(admin) }, 201);
    } catch (e) {
      const message = e instanceof Error ? e.message : "Não foi possível criar o administrador.";
      return error(message, message.includes("existe") ? 409 : 400);
    }
  });

  server.route("PUT", "/api/admin/admins/:id", async (request, params) => {
    const guard = await requireAdminMutation(request, db);
    if (!guard.ok) return guard.response;
    const target = await findAdminById(db, params.id ?? "");
    if (!target) return error("Administrador não encontrado.", 404);
    const body = (await readJson<Record<string, unknown>>(request)) ?? {};
    let requestedMethod: "password" | "google" | "both" | null = null;
    if (body.authMethod !== undefined) {
      requestedMethod = normalizeAdminAuthMethod(body.authMethod);
      if (!requestedMethod) return error('Escolha um método de login válido: "password", "google" ou "both".', 400);
    }
    const currentMethod = adminAuthMethod(target);
    const wantsPassword = body.password !== undefined && body.password !== null && body.password !== "";
    try {
      if (requestedMethod === "google" && wantsPassword) {
        return error("Para acesso somente com Google, não informe senha.", 400);
      }
      if (wantsPassword) {
        if (typeof body.password !== "string" || body.password.length < 8) {
          return error("A nova senha precisa ter pelo menos 8 caracteres.", 400);
        }
        if (target.id === guard.session.admin.id && adminCanUsePassword(target) && target.pass_hash && target.pass_salt) {
          const current = typeof body.currentPassword === "string" ? body.currentPassword : "";
          if (!current || !(await verifyPassword(current, target.pass_hash, target.pass_salt, target.pass_iterations))) {
            return error("Para alterar a própria senha por aqui, informe a senha atual.", 400);
          }
        }
        await setAdminPassword(db, target.id, body.password);
      }
      let nextMethod = requestedMethod;
      if (!nextMethod && wantsPassword && currentMethod === "google") nextMethod = "both";
      if (nextMethod && nextMethod !== currentMethod) {
        if (nextMethod === "google") {
          await setAdminAuthMethod(db, target.id, "google");
        } else {
          const willHavePassword = wantsPassword || Boolean(target.pass_hash);
          if (!willHavePassword) {
            return error("Defina uma senha antes de liberar o acesso por senha.", 400);
          }
          await setAdminAuthMethod(db, target.id, nextMethod);
        }
      }
      if (body.name !== undefined || body.role !== undefined) {
        await updateAdminProfile(db, target.id, { name: body.name, role: body.role });
      }
    } catch (e) {
      return error(e instanceof Error ? e.message : "Não foi possível atualizar o administrador.", 400);
    }
    const updated = await findAdminById(db, target.id);
    return json({ admin: updated ? publicAdmin(updated) : null });
  });

  server.route("DELETE", "/api/admin/admins/:id", async (request, params) => {
    const guard = await requireAdminMutation(request, db);
    if (!guard.ok) return guard.response;
    try {
      await deleteAdmin(db, params.id ?? "", guard.session.admin.id);
      return json({ ok: true });
    } catch (e) {
      const message = e instanceof Error ? e.message : "Não foi possível remover o administrador.";
      return error(message, message.includes("encontrado") ? 404 : 409);
    }
  });

  // --- Connections (Moljud Workers) ---------------------------------------

  server.route("GET", "/api/admin/connections", async (request) => {
    const guard = await requireAdmin(request, db);
    if (!guard.ok) return guard.response;
    const rows = await listConnections(db);
    return json({
      connections: rows.map(publicConnection),
      presets: await connectionPresets(db, deps),
    });
  });

  server.route("POST", "/api/admin/connections", async (request) => {
    const guard = await requireAdminMutation(request, db);
    if (!guard.ok) return guard.response;
    const body = await readJson<Record<string, unknown>>(request);
    if (!body) return error("Dados inválidos.", 400);
    try {
      const row = await createConnection(db, deps, body, randomId("conn_"));
      return json({ connection: publicConnection(row) }, 201);
    } catch (e) {
      return error(e instanceof Error ? e.message : "Não foi possível salvar o ambiente.", 400);
    }
  });

  server.route("PUT", "/api/admin/connections/:id", async (request, params) => {
    const guard = await requireAdminMutation(request, db);
    if (!guard.ok) return guard.response;
    const body = await readJson<Record<string, unknown>>(request);
    if (!body) return error("Dados inválidos.", 400);
    try {
      const row = await updateConnection(db, deps, params.id ?? "", body);
      return json({ connection: publicConnection(row) });
    } catch (e) {
      const message = e instanceof Error ? e.message : "Não foi possível atualizar o ambiente.";
      return error(message, message.includes("encontrado") ? 404 : 400);
    }
  });

  server.route("DELETE", "/api/admin/connections/:id", async (request, params) => {
    const guard = await requireAdminMutation(request, db);
    if (!guard.ok) return guard.response;
    try {
      await deleteConnection(db, params.id ?? "");
      return json({ ok: true });
    } catch (e) {
      const message = e instanceof Error ? e.message : "Não foi possível remover o ambiente.";
      return error(message, message.includes("encontrado") ? 404 : 400);
    }
  });

  server.route("POST", "/api/admin/connections/:id/test", async (request, params) => {
    const guard = await requireAdminMutation(request, db);
    if (!guard.ok) return guard.response;
    try {
      const result = await testConnection(db, deps, params.id ?? "");
      return json({ connection: publicConnection(result.connection), ok: result.ok, status: result.status, latencyMs: result.latencyMs, detail: result.detail });
    } catch (e) {
      const message = e instanceof Error ? e.message : "Não foi possível testar o ambiente.";
      return error(message, message.includes("encontrado") ? 404 : 502);
    }
  });

  // --- Contact requests ---------------------------------------------------

  server.route("POST", "/api/contact-requests", async (request) => {
    const body = await readJson<Record<string, unknown>>(request);
    if (!body) return error("Dados inválidos.", 400);
    try {
      const row = await createContactRequest(db, body);
      return json({ id: row.id, ok: true }, 201);
    } catch (e) {
      const err = e as Error & { field?: string; status?: number };
      return json({ error: err.message || "Não foi possível enviar agora.", field: err.field ?? "" }, err.status ?? 400);
    }
  });

  server.route("GET", "/api/admin/contact-requests", async (request) => {
    const guard = await requireAdmin(request, db);
    if (!guard.ok) return guard.response;
    const rows = await listContactRequests(db);
    return json({ contacts: rows.map(publicContact) });
  });

  server.route("PATCH", "/api/admin/contact-requests/:id", async (request, params) => {
    const guard = await requireAdminMutation(request, db);
    if (!guard.ok) return guard.response;
    const body = (await readJson<Record<string, unknown>>(request)) ?? {};
    try {
      const row = await updateContactStatus(db, params.id ?? "", body.status);
      return json({ contact: publicContact(row) });
    } catch (e) {
      const message = e instanceof Error ? e.message : "Não foi possível atualizar o contato.";
      return error(message, message.includes("encontrado") ? 404 : 400);
    }
  });

  server.route("DELETE", "/api/admin/contact-requests/:id", async (request, params) => {
    const guard = await requireAdminMutation(request, db);
    if (!guard.ok) return guard.response;
    try {
      await deleteContactRequest(db, params.id ?? "");
      return json({ ok: true });
    } catch (e) {
      const message = e instanceof Error ? e.message : "Não foi possível remover o contato.";
      return error(message, message.includes("encontrado") ? 404 : 400);
    }
  });

  // --- Settings -----------------------------------------------------------

  server.route("GET", "/api/admin/settings", async (request) => {
    const guard = await requireAdmin(request, db);
    if (!guard.ok) return guard.response;
    const settings = await readSettings(db);
    return json({ settings: publicSettings(settings) });
  });

  server.route("PUT", "/api/admin/settings", async (request) => {
    const guard = await requireAdminMutation(request, db);
    if (!guard.ok) return guard.response;
    const body = await readJson<Record<string, unknown>>(request);
    if (!body) return error("Dados inválidos.", 400);

    const updates: Record<string, string> = {};
    const current = await readSettings(db);

    if (body.siteName !== undefined) {
      const value = String(body.siteName ?? "").trim();
      if (!value || value.length > 80) return error("O nome do painel deve ter de 1 a 80 caracteres.", 400);
      updates.site_name = value;
    }
    if (body.aiBaseUrl !== undefined) {
      const raw = String(body.aiBaseUrl ?? "").trim().replace(/\/+$/, "");
      if (!raw || raw.length > 500 || !URL.canParse(raw)) return error("Informe uma URL base de IA válida (ex.: https://api.openai.com/v1).", 400);
      const url = new URL(raw);
      if (url.protocol !== "https:" && url.protocol !== "http:") return error("A URL da IA precisa começar com http:// ou https://.", 400);
      if (url.pathname.endsWith("/chat/completions")) return error("Informe só a URL base, sem /chat/completions.", 400);
      updates.ai_base_url = url.href.replace(/\/+$/, "");
    }
    if (body.aiModel !== undefined) {
      const value = String(body.aiModel ?? "").trim();
      if (!value || value.length > 120) return error("Informe um modelo de IA válido.", 400);
      updates.ai_model = value;
    }
    if (body.agentSystemPrompt !== undefined) {
      const value = String(body.agentSystemPrompt ?? "").trim();
      if (!value || value.length > 8000) return error("O prompt do agente deve ter de 1 a 8.000 caracteres.", 400);
      updates.agent_system_prompt = value;
    }
    if (body.agentTemperature !== undefined) {
      const num = typeof body.agentTemperature === "number" ? body.agentTemperature : Number(body.agentTemperature);
      if (!Number.isFinite(num) || num < 0 || num > 1) return error("A temperatura deve ficar entre 0 e 1.", 400);
      updates.agent_temperature = String(Math.round(num * 100) / 100);
    }
    if (body.agentMaxOutputTokens !== undefined) {
      const value = parseInteger(body.agentMaxOutputTokens, 64, 32768);
      if (value === null) return error("O limite de resposta em tokens deve ser um inteiro entre 64 e 32.768.", 400);
      updates.agent_max_output_tokens = String(value);
    }
    if (body.agentContextWindow !== undefined) {
      const value = parseInteger(body.agentContextWindow, 512, 1_000_000);
      if (value === null) return error("A janela de contexto deve ser um inteiro entre 512 e 1.000.000 de tokens.", 400);
      updates.agent_context_window = String(value);
    }
    if (body.googleClientId !== undefined) {
      const value = String(body.googleClientId ?? "").trim();
      if (value.length > 500) return error("O Client ID do Google é longo demais.", 400);
      updates.google_client_id = value;
    }

    if (body.chancelaUrl !== undefined) {
      const raw = body.chancelaUrl;
      const value = String(raw ?? "").trim();
      if (!value) {
        updates.chancela_url = "";
      } else {
        const normalized = normalizeChancelaUrl(value);
        if (!normalized) return error("Informe uma URL http(s) válida para o Chancela (ex.: https://chancela.workers.dev).", 400);
        updates.chancela_url = normalized;
      }
    }

    const clearAiKey = body.clearAiKey === true;
    const clearGoogleSecret = body.clearGoogleSecret === true;
    const clearChancelaApiKey = body.clearChancelaApiKey === true;
    const aiApiKey = typeof body.aiApiKey === "string" ? body.aiApiKey.trim() : "";
    const googleClientSecret = typeof body.googleClientSecret === "string" ? body.googleClientSecret.trim() : "";
    const chancelaApiKey = typeof body.chancelaApiKey === "string" ? body.chancelaApiKey.trim() : "";

    if (aiApiKey) {
      if (aiApiKey.length > 2000) return error("A chave de IA é longa demais.", 400);
      try {
        updates.ai_api_key_enc = await encryptJson(aiApiKey, deps.secrets, db);
      } catch (e) {
        return error(e instanceof Error ? e.message : "Não foi possível cifrar a chave de IA.", 400);
      }
    } else if (clearAiKey) {
      updates.ai_api_key_enc = "";
    }

    if (googleClientSecret) {
      if (googleClientSecret.length > 2000) return error("O Client Secret do Google é longo demais.", 400);
      try {
        updates.google_client_secret_enc = await encryptJson(googleClientSecret, deps.secrets, db);
        updates.google_enabled = "1";
        if (updates.auth_mode === undefined && current.auth_mode !== "both") updates.auth_mode = "google";
      } catch (e) {
        return error(e instanceof Error ? e.message : "Não foi possível cifrar o segredo do Google.", 400);
      }
    } else if (clearGoogleSecret) {
      updates.google_client_secret_enc = "";
      updates.google_enabled = "0";
      if (updates.auth_mode === undefined) updates.auth_mode = "password";
    }

    if (chancelaApiKey) {
      if (!isValidChancelaKey(chancelaApiKey)) {
        return error("A chave do Chancela deve começar com chk_ e ter de 10 a 200 caracteres.", 400);
      }
      try {
        updates.chancela_api_key_enc = await encryptJson(chancelaApiKey, deps.secrets, db);
      } catch (e) {
        return error(e instanceof Error ? e.message : "Não foi possível cifrar a chave do Chancela.", 400);
      }
    } else if (clearChancelaApiKey) {
      updates.chancela_api_key_enc = "";
    }

    if (body.authMode !== undefined) {
      const value = String(body.authMode ?? "").trim();
      if (value !== "password" && value !== "google" && value !== "both") {
        return error('Escolha um método de login válido: "password", "google" ou "both".', 400);
      }
      updates.auth_mode = value;
      updates.google_enabled = value === "password" ? "0" : "1";
    }

    if (body.googleEnabled !== undefined) {
      const enabled = body.googleEnabled === true || body.googleEnabled === "1" || body.googleEnabled === 1;
      updates.google_enabled = enabled ? "1" : "0";
      if (updates.auth_mode === undefined) {
        updates.auth_mode = enabled ? (current.auth_mode === "both" ? "both" : "google") : "password";
      }
    }

    const merged = { ...current, ...updates };
    if (updates.agent_max_output_tokens !== undefined || updates.agent_context_window !== undefined) {
      const windowTokens = Number(merged.agent_context_window) || 8192;
      const outputTokens = Number(merged.agent_max_output_tokens) || 1800;
      if (windowTokens <= outputTokens + 512) {
        return error("A janela de contexto precisa ser maior que o limite de resposta + 512 tokens.", 400);
      }
    }
    if (merged.google_enabled === "1" || merged.auth_mode === "google" || merged.auth_mode === "both") {
      if (!merged.google_client_id || !merged.google_client_secret_enc) {
        return error("Informe o Client ID e o Client Secret do Google antes de ativar o login.", 400);
      }
    }

    if (Object.keys(updates).length > 0) await setSettings(db, updates);
    const updated = await readSettings(db);
    return json({ settings: publicSettings(updated) });
  });

  server.route("POST", "/api/admin/settings/test-ai", async (request) => {
    const guard = await requireAdminMutation(request, db);
    if (!guard.ok) return guard.response;
    const settings = await readSettings(db);
    if (!settings.ai_api_key_enc) return error("Salve uma chave de IA antes de testar a conexão.", 400);
    const apiKey = await readEncryptedKey(db, deps);
    if (!apiKey) return error("Não foi possível ler a chave de IA. Salve a chave novamente no painel.", 400);
    const base = settings.ai_base_url.replace(/\/+$/, "");
    let response: Response;
    try {
      response = await deps.http.fetch(`${base}/models`, {
        headers: { Authorization: `Bearer ${apiKey}` },
      });
    } catch {
      return error("Não foi possível conectar ao provedor de IA. Confira a URL e a internet do Worker.", 502);
    }
    if (!response.ok) {
      return error("O provedor de IA recusou a conexão. Confira a chave, a URL e os créditos.", 502);
    }
    let count = 0;
    try {
      const payload = (await response.json()) as { data?: unknown[] };
      count = Array.isArray(payload.data) ? payload.data.length : 0;
    } catch {
      count = 0;
    }
    return json({ ok: true, models: count });
  });
}

async function readEncryptedKey(db: Db, deps: Deps): Promise<string | null> {
  try {
    const settings = await readSettings(db);
    if (!settings.ai_api_key_enc) return null;
    return await decryptJson<string>(settings.ai_api_key_enc, deps.secrets, db);
  } catch {
    return null;
  }
}
