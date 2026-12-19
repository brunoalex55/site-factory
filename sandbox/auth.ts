import type { Deps } from "../deps/index.ts";
import type { Db } from "./db.ts";
import {
  encryptJson,
  hashPassword,
  randomId,
  randomToken,
  sha256,
  timingSafeEqual,
  verifyPassword,
} from "./crypto.ts";
import { cookieHeader, error, json, originOf, parseCookies, validEmail } from "./utils.ts";
import { effectiveAuthMode, readEncryptedSetting, readSettings, setSettings } from "./settings.ts";

export const SESSION_COOKIE = "factory_session";
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const LOCK_AFTER = 8;
const LOCK_WINDOW_MS = 15 * 60 * 1000;

export interface Admin {
  id: string;
  email: string;
  name: string;
  role: string;
  auth_method?: string;
  google_sub: string | null;
  pass_hash: string | null;
  pass_salt: string | null;
  pass_iterations: number;
  created_at: number;
  updated_at: number;
}

export type AdminAuthMethod = "password" | "google" | "both";

export function normalizeAdminAuthMethod(value: unknown): AdminAuthMethod | null {
  const raw = String(value ?? "").trim();
  if (raw === "password" || raw === "google" || raw === "both") return raw;
  return null;
}

export function adminAuthMethod(admin: Pick<Admin, "auth_method" | "pass_hash">): AdminAuthMethod {
  const stored = normalizeAdminAuthMethod(admin.auth_method);
  if (stored === "google") return "google";
  if (stored === "password" || stored === "both") {
    return admin.pass_hash ? stored : "google";
  }
  // Bases antigas: quem não tem senha só entra com Google.
  return admin.pass_hash ? "password" : "google";
}

export function adminCanUsePassword(admin: Pick<Admin, "auth_method" | "pass_hash">): boolean {
  return adminAuthMethod(admin) !== "google" && Boolean(admin.pass_hash);
}

export function adminCanUseGoogle(admin: Pick<Admin, "auth_method" | "pass_hash">): boolean {
  return adminAuthMethod(admin) !== "password";
}

export async function adminCount(db: Db): Promise<number> {
  const [row] = await db.query<{ n: number }>("SELECT COUNT(*) AS n FROM admins");
  return row?.n ?? 0;
}

export async function findAdminByEmail(db: Db, email: string): Promise<Admin | null> {
  const [row] = await db.query<Admin>("SELECT * FROM admins WHERE email = ? COLLATE NOCASE", email.trim().toLowerCase());
  return row ?? null;
}

export async function findAdminById(db: Db, id: string): Promise<Admin | null> {
  const [row] = await db.query<Admin>("SELECT * FROM admins WHERE id = ?", id);
  return row ?? null;
}

export async function listAdmins(db: Db): Promise<Admin[]> {
  return db.query<Admin>("SELECT * FROM admins ORDER BY created_at ASC, email ASC");
}

export async function createAdmin(
  db: Db,
  input: { email: string; name?: string; password?: string; googleSub?: string | null; role?: string; authMethod?: string },
): Promise<Admin> {
  const email = validEmail(input.email);
  if (!email) throw new Error("Informe um e-mail válido para o administrador.");
  const explicitMethod = input.authMethod === undefined || input.authMethod === null || input.authMethod === ""
    ? null
    : normalizeAdminAuthMethod(input.authMethod);
  if (input.authMethod !== undefined && input.authMethod !== null && input.authMethod !== "" && !explicitMethod) {
    throw new Error('Escolha o acesso do administrador: "password", "google" ou "both".');
  }
  const wantsPasswordInput = input.password !== undefined && input.password !== null && input.password !== "";
  const method: AdminAuthMethod = explicitMethod ?? (wantsPasswordInput ? "password" : "google");
  const now = Date.now();
  const id = randomId("adm_");
  let hash: string | null = null;
  let salt: string | null = null;
  let iterations = 60000;
  if (method === "google") {
    if (wantsPasswordInput) {
      throw new Error("Para acesso somente com Google, não informe senha inicial.");
    }
  } else {
    if (typeof input.password !== "string" || input.password.length < 8) {
      throw new Error("A senha precisa ter pelo menos 8 caracteres.");
    }
    if (input.password.length > 200) throw new Error("A senha é longa demais.");
    const derived = await hashPassword(input.password);
    hash = derived.hash;
    salt = derived.salt;
    iterations = derived.iterations;
  }
  try {
    await db.query(
      "INSERT INTO admins (id, email, name, role, auth_method, pass_hash, pass_salt, pass_iterations, google_sub, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      id, email, String(input.name ?? "").trim().slice(0, 120),
      input.role === "admin" || !input.role ? "admin" : input.role,
      method, hash, salt, iterations, input.googleSub ?? null, now, now,
    );
  } catch (e) {
    if (String(e).includes("UNIQUE")) throw new Error("Já existe um administrador com este e-mail.");
    throw e;
  }
  return (await findAdminById(db, id))!;
}

export async function setAdminAuthMethod(db: Db, adminId: string, method: AdminAuthMethod): Promise<void> {
  await db.query("UPDATE admins SET auth_method = ?, updated_at = ? WHERE id = ?", method, Date.now(), adminId);
}

export function loginReachable(admins: Admin[], authMode: "password" | "google" | "both"): boolean {
  if (authMode === "password") return admins.some((admin) => adminCanUsePassword(admin));
  if (authMode === "google") return admins.some((admin) => adminCanUseGoogle(admin));
  return admins.some((admin) => adminCanUsePassword(admin)) || admins.some((admin) => adminCanUseGoogle(admin));
}

export async function setAdminPassword(db: Db, adminId: string, password: string): Promise<void> {
  if (typeof password !== "string" || password.length < 8) throw new Error("A senha precisa ter pelo menos 8 caracteres.");
  if (password.length > 200) throw new Error("A senha é longa demais.");
  const derived = await hashPassword(password);
  await db.query(
    "UPDATE admins SET pass_hash = ?, pass_salt = ?, pass_iterations = ?, updated_at = ? WHERE id = ?",
    derived.hash, derived.salt, derived.iterations, Date.now(), adminId,
  );
}

export async function updateAdminProfile(db: Db, adminId: string, input: { name?: unknown; role?: unknown }): Promise<void> {
  const current = await findAdminById(db, adminId);
  if (!current) throw new Error("Administrador não encontrado.");
  const name = input.name === undefined ? current.name : String(input.name ?? "").trim().slice(0, 120);
  const role = input.role === undefined ? current.role : String(input.role ?? "").trim();
  if (!role || role.length > 30) throw new Error("Papel inválido.");
  if (current.role === "admin" && role !== "admin") {
    const others = await db.query<{ n: number }>("SELECT COUNT(*) AS n FROM admins WHERE id <> ? AND role = 'admin'", adminId);
    if ((others[0]?.n ?? 0) === 0) throw new Error("O sistema precisa de pelo menos um administrador com papel admin.");
  }
  await db.query("UPDATE admins SET name = ?, role = ?, updated_at = ? WHERE id = ?", name, role, Date.now(), adminId);
}

export async function deleteAdmin(db: Db, targetId: string, actorId: string): Promise<void> {
  if (targetId === actorId) throw new Error("Você não pode remover a própria conta.");
  const target = await findAdminById(db, targetId);
  if (!target) throw new Error("Administrador não encontrado.");
  if (await adminCount(db) <= 1) throw new Error("O sistema precisa de pelo menos um administrador.");
  await db.batch([
    ["DELETE FROM sessions WHERE admin_id = ?", targetId],
    ["DELETE FROM admins WHERE id = ?", targetId],
  ]);
}

export async function createSession(db: Db, adminId: string): Promise<{ token: string; expiresAt: number }> {
  const token = randomToken(32);
  const tokenHash = await sha256(token);
  const now = Date.now();
  const expiresAt = now + SESSION_TTL_MS;
  await db.query("INSERT INTO sessions (token_hash, admin_id, expires_at, created_at) VALUES (?, ?, ?, ?)", tokenHash, adminId, expiresAt, now);
  return { token, expiresAt };
}

export function sessionCookie(request: Request, token: string): string {
  return cookieHeader(SESSION_COOKIE, token, Math.floor(SESSION_TTL_MS / 1000), request);
}

export function clearSessionCookie(request: Request): string {
  return cookieHeader(SESSION_COOKIE, "", 0, request);
}

export interface AdminSession {
  admin: Admin;
  tokenHash: string;
}

export async function getAdminSession(request: Request, db: Db): Promise<AdminSession | null> {
  const token = parseCookies(request)[SESSION_COOKIE];
  if (!token) return null;
  const tokenHash = await sha256(token);
  const [row] = await db.query<Admin & { expires_at: number }>(
    "SELECT a.*, s.expires_at FROM sessions s JOIN admins a ON a.id = s.admin_id WHERE s.token_hash = ?",
    tokenHash,
  );
  if (!row) return null;
  if (row.expires_at <= Date.now()) {
    await db.query("DELETE FROM sessions WHERE token_hash = ?", tokenHash);
    return null;
  }
  const { expires_at: _expiresAt, ...admin } = row;
  return { admin, tokenHash };
}

export async function destroySession(db: Db, tokenHash: string): Promise<void> {
  await db.query("DELETE FROM sessions WHERE token_hash = ?", tokenHash);
}

export function checkCsrf(request: Request): Response | null {
  const method = request.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") return null;
  if (request.headers.get("X-Factory-CSRF") !== "1") {
    return error("Requisição bloqueada: falta o cabeçalho de segurança X-Factory-CSRF.", 403);
  }
  const origin = request.headers.get("Origin");
  if (origin) {
    try {
      if (new URL(origin).origin !== new URL(request.url).origin) {
        return error("Requisição bloqueada: origem diferente deste painel.", 403);
      }
    } catch {
      return error("Requisição bloqueada: origem inválida.", 403);
    }
  }
  return null;
}

interface AttemptRow {
  failures: number;
  first_at: number;
  locked_until: number;
}

async function attemptKey(scope: string, email: string): Promise<string> {
  return `${scope}:${await sha256(email.trim().toLowerCase())}`;
}

export async function checkLocked(db: Db, scope: string, email: string): Promise<Response | null> {
  const key = await attemptKey(scope, email);
  const [row] = await db.query<AttemptRow>("SELECT failures, first_at, locked_until FROM login_attempts WHERE key = ?", key);
  if (!row) return null;
  const now = Date.now();
  if (row.locked_until > now) {
    const minutes = Math.max(1, Math.ceil((row.locked_until - now) / 60000));
    return error(`Muitas tentativas. Tente novamente em ${minutes} minuto(s).`, 429);
  }
  if (row.locked_until > 0 && row.locked_until <= now) {
    await db.query("DELETE FROM login_attempts WHERE key = ?", key);
  } else if (now - row.first_at > LOCK_WINDOW_MS) {
    await db.query("DELETE FROM login_attempts WHERE key = ?", key);
  }
  return null;
}

export async function registerFailure(db: Db, scope: string, email: string): Promise<void> {
  const key = await attemptKey(scope, email);
  const now = Date.now();
  const [row] = await db.query<AttemptRow>("SELECT failures, first_at, locked_until FROM login_attempts WHERE key = ?", key);
  if (!row || now - row.first_at > LOCK_WINDOW_MS) {
    await db.query(
      "INSERT INTO login_attempts (key, failures, first_at, locked_until) VALUES (?, 1, ?, 0) ON CONFLICT(key) DO UPDATE SET failures = 1, first_at = excluded.first_at, locked_until = 0",
      key, now,
    );
    return;
  }
  const failures = row.failures + 1;
  const lockedUntil = failures >= LOCK_AFTER ? now + LOCK_WINDOW_MS : 0;
  await db.query(
    "INSERT INTO login_attempts (key, failures, first_at, locked_until) VALUES (?, ?, ?, ?) ON CONFLICT(key) DO UPDATE SET failures = excluded.failures, first_at = excluded.first_at, locked_until = excluded.locked_until",
    key, failures, row.first_at, lockedUntil,
  );
}

export async function clearFailures(db: Db, scope: string, email: string): Promise<void> {
  await db.query("DELETE FROM login_attempts WHERE key = ?", await attemptKey(scope, email));
}

export async function loginWithPassword(
  request: Request,
  db: Db,
  emailInput: unknown,
  passwordInput: unknown,
): Promise<Response> {
  const normalized = String(emailInput ?? "").trim().toLowerCase();
  const email = validEmail(normalized) ?? normalized.slice(0, 254);
  const password = String(passwordInput ?? "");
  if (!email || !password || password.length > 200) {
    return error("E-mail ou senha inválidos.", 401);
  }
  const locked = await checkLocked(db, "admin", email);
  if (locked) return locked;
  const admin = await findAdminByEmail(db, email);
  let ok = false;
  if (admin && admin.pass_hash && admin.pass_salt && adminCanUsePassword(admin)) {
    ok = await verifyPassword(password, admin.pass_hash, admin.pass_salt, admin.pass_iterations);
  }
  if (!admin || !ok) {
    await registerFailure(db, "admin", email || "empty");
    return error("E-mail ou senha inválidos.", 401);
  }
  await clearFailures(db, "admin", email);
  const session = await createSession(db, admin.id);
  return json({ admin: publicAdmin(admin) }, 200, { "Set-Cookie": sessionCookie(request, session.token) });
}

export function publicAdmin(admin: Admin) {
  return {
    id: admin.id,
    email: admin.email,
    name: admin.name,
    role: admin.role,
    authMethod: adminAuthMethod(admin),
    hasPassword: Boolean(admin.pass_hash),
    googleLinked: Boolean(admin.google_sub),
    canPassword: adminCanUsePassword(admin),
    canGoogle: adminCanUseGoogle(admin),
  };
}

// --- Google OAuth ---------------------------------------------------------

export async function googleConfigured(db: Db): Promise<{ clientId: string; enabled: boolean; secretSet: boolean }> {
  const settings = await readSettings(db);
  const allowed = effectiveAuthMode(settings) !== "password";
  return {
    clientId: settings.google_client_id,
    enabled: allowed && settings.google_enabled === "1" && Boolean(settings.google_client_id) && Boolean(settings.google_client_secret_enc),
    secretSet: Boolean(settings.google_client_secret_enc),
  };
}

export async function startGoogleOAuth(request: Request, db: Db): Promise<Response> {
  const config = await googleConfigured(db);
  if (!config.enabled) return error("O login com Google ainda não está configurado no painel.", 400);
  const state = randomToken(24);
  const stateHash = await sha256(state);
  const now = Date.now();
  await db.query(
    "INSERT INTO oauth_states (state_hash, expires_at, created_at) VALUES (?, ?, ?)",
    stateHash, now + 10 * 60 * 1000, now,
  );
  const redirectUri = `${originOf(request)}/auth/google/callback`;
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id", config.clientId);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", "openid email profile");
  url.searchParams.set("state", state);
  url.searchParams.set("prompt", "select_account");
  return Response.redirect(url.toString(), 302);
}

function decodeJwtPayload(token: string): Record<string, unknown> | null {
  try {
    const part = token.split(".")[1];
    if (!part) return null;
    const base64 = part.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(part.length / 4) * 4, "=");
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return null;
  }
}

export async function finishGoogleOAuth(request: Request, deps: Deps, db: Db): Promise<Response> {
  const url = new URL(request.url);
  const oauthError = url.searchParams.get("error");
  if (oauthError) {
    if (oauthError === "access_denied") {
      return error(
        "O Google recusou o acesso. Confira se o e-mail está autorizado no Google Cloud (em modo de teste, adicione o Gmail como usuário de teste ou publique o app) e tente novamente.",
        403,
      );
    }
    return error("O Google não concluiu o login. Tente novamente.", 400);
  }
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  if (!code || !state) return error("Resposta inválida do Google.", 400);
  const stateHash = await sha256(state);
  const [row] = await db.query<{ expires_at: number }>(
    "SELECT expires_at FROM oauth_states WHERE state_hash = ?",
    stateHash,
  );
  await db.query("DELETE FROM oauth_states WHERE state_hash = ?", stateHash);
  if (!row || row.expires_at < Date.now()) return error("A tentativa de login expirou. Tente novamente.", 400);

  const settings = await readSettings(db);
  const secret = await readEncryptedSetting<string>(db, deps.secrets, "google_client_secret_enc");
  if (effectiveAuthMode(settings) === "password" || settings.google_enabled !== "1" || !settings.google_client_id || !secret) {
    return error("Login com Google não está configurado.", 400);
  }

  const body = new URLSearchParams({
    code,
    client_id: settings.google_client_id,
    client_secret: secret,
    redirect_uri: `${originOf(request)}/auth/google/callback`,
    grant_type: "authorization_code",
  });
  let payload: { id_token?: string; error?: string };
  try {
    const response = await deps.http.fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
    });
    payload = (await response.json()) as { id_token?: string; error?: string };
    if (!response.ok) throw new Error(payload.error || "token exchange failed");
  } catch {
    return error("Não foi possível concluir o login com Google. Tente novamente.", 502);
  }
  const claims = payload.id_token ? decodeJwtPayload(payload.id_token) : null;
  if (!claims) return error("Resposta do Google inválida.", 401);
  const issuerOk = claims.iss === "accounts.google.com" || claims.iss === "https://accounts.google.com";
  const expires = typeof claims.exp === "number" ? claims.exp : 0;
  if (claims.aud !== settings.google_client_id || !issuerOk || expires * 1000 < Date.now()) {
    return error("Resposta do Google inválida.", 401);
  }
  if (claims.email_verified !== true && claims.email_verified !== "true") {
    return error("O e-mail da conta Google não está verificado.", 401);
  }
  const email = validEmail(claims.email);
  const sub = typeof claims.sub === "string" ? claims.sub : "";
  if (!email || !sub) return error("A conta Google não retornou um e-mail válido.", 401);

  const admin = await findAdminByEmail(db, email);
  if (!admin) {
    return error(
      "Não existe administrador com este e-mail. Peça a um administrador para adicionar seu Gmail na aba Administradores do BackOffice.",
      403,
    );
  }
  if (!adminCanUseGoogle(admin)) {
    return error("Este administrador não tem acesso por Google. Entre com e-mail e senha.", 403);
  }
  if (admin.google_sub && admin.google_sub !== sub) return error("Esta conta já está vinculada a outro Google.", 409);
  if (!admin.google_sub) {
    try {
      await db.query("UPDATE admins SET google_sub = ?, updated_at = ? WHERE id = ?", sub, Date.now(), admin.id);
    } catch (e) {
      if (String(e).includes("UNIQUE")) return error("Este Google já está vinculado a outro administrador.", 409);
      throw e;
    }
  }
  const session = await createSession(db, admin.id);
  return new Response(null, {
    status: 302,
    headers: { Location: "/admin", "Set-Cookie": sessionCookie(request, session.token), "Cache-Control": "no-store" },
  });
}

export async function saveGoogleCredentials(
  db: Db,
  secrets: Deps["secrets"],
  clientId: string,
  clientSecret: string,
): Promise<void> {
  if (!clientId || !clientSecret) throw new Error("Informe o Client ID e o Client Secret do Google.");
  const encrypted = await encryptJson(clientSecret, secrets, db);
  await setSettings(db, { google_client_id: clientId.trim(), google_client_secret_enc: encrypted, google_enabled: "1" });
}

export async function timingEqual(a: string, b: string): Promise<boolean> {
  return timingSafeEqual(a, b);
}
