import type { Deps } from "../deps/index.ts";
import type { Db } from "./db.ts";
import { adminCanUseGoogle, createSession, findAdminByEmail, sessionCookie } from "./auth.ts";
import { decryptJson } from "./crypto.ts";
import { readSettings } from "./settings.ts";
import { error, originOf, parseCookies, redirect } from "./utils.ts";

// Integracao opcional com o Chancela (login central da Moljud). Pode ser
// configurada pelo BackOffice (aba Conexoes -> Chancela), com a chave cifrada
// no banco, ou pelos secrets antigos CHANCELA_URL/CHANCELA_API_KEY do Worker.
// O login proprio (Google) continua sendo o principal.

export const CHANCELA_COOKIE = "chancela_app_session";
const CHANCELA_KEY_PATTERN = /^chk_[A-Za-z0-9_-]{10,200}$/;

export type ChancelaConfig = { url: string; key: string; source: "panel" | "secret" };

export function normalizeChancelaUrl(value: unknown): string | null {
  const raw = String(value ?? "").trim();
  if (!raw) return "";
  try {
    const parsed = new URL(raw);
    const local = parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1";
    if (parsed.protocol !== "https:" && !(parsed.protocol === "http:" && local)) return null;
    return parsed.origin;
  } catch {
    return null;
  }
}

export function isValidChancelaKey(value: unknown): boolean {
  return CHANCELA_KEY_PATTERN.test(String(value ?? "").trim());
}

function configFrom(urlValue: unknown, keyValue: unknown): { url: string; key: string } | null {
  const url = normalizeChancelaUrl(urlValue);
  const key = String(keyValue ?? "").trim();
  if (!url || !key || !CHANCELA_KEY_PATTERN.test(key)) return null;
  return { url, key };
}

export function chancelaSecretsConfig(deps: Deps): { url: string; key: string } | null {
  let rawUrl = "";
  let key = "";
  try { rawUrl = deps.secrets.get("CHANCELA_URL").trim(); } catch { rawUrl = ""; }
  try { key = deps.secrets.get("CHANCELA_API_KEY").trim(); } catch { key = ""; }
  return configFrom(rawUrl, key);
}

export async function readChancelaConfig(db: Db, deps: Deps): Promise<ChancelaConfig | null> {
  const settings = await readSettings(db);
  const panelUrl = (settings.chancela_url || "").trim();
  const panelKeyEnc = settings.chancela_api_key_enc || "";
  const fromSecrets = chancelaSecretsConfig(deps);
  // O BackOffice tem prioridade, mas completa o que faltar com os secrets
  // antigos do Worker (facilita configurar só a URL ou só a chave pelo painel).
  if (!panelUrl && !panelKeyEnc) {
    return fromSecrets ? { ...fromSecrets, source: "secret" } : null;
  }
  let panelKey = "";
  if (panelKeyEnc) {
    try { panelKey = (await decryptJson<string>(panelKeyEnc, deps.secrets, db)) ?? ""; } catch { panelKey = ""; }
  }
  const url = panelUrl || fromSecrets?.url || "";
  const key = panelKey.trim() || fromSecrets?.key || "";
  const merged = configFrom(url, key);
  return merged ? { ...merged, source: "panel" } : null;
}

export async function chancelaConfigured(db: Db, deps: Deps): Promise<boolean> {
  return Boolean(await readChancelaConfig(db, deps));
}

export async function chancelaPublicStatus(db: Db, deps: Deps) {
  const settings = await readSettings(db);
  const config = await readChancelaConfig(db, deps);
  const secretConfigured = Boolean(chancelaSecretsConfig(deps));
  return {
    configured: Boolean(config),
    url: config?.url ?? "",
    apiKeySet: Boolean(config?.key),
    source: config?.source ?? "",
    panelUrl: settings.chancela_url || "",
    panelApiKeySet: Boolean(settings.chancela_api_key_enc),
    secretConfigured,
  };
}

type ResolveAnswer = {
  valid?: boolean;
  next?: string | null;
  email?: string;
  admin?: boolean;
  root?: boolean;
  set_cookie?: string | null;
  error?: string;
};

export async function handleChancelaLogin(request: Request, deps: Deps, db: Db): Promise<Response> {
  const config = await readChancelaConfig(db, deps);
  if (!config) return redirect("/admin/login");
  const url = new URL(request.url);
  const code = url.searchParams.get("chancela_code") ?? "";
  const cookie = parseCookies(request)[CHANCELA_COOKIE] ?? "";
  const token = code || cookie;
  const returnUrl = `${originOf(request)}/auth/chancela`;
  let response: Response;
  try {
    response = await deps.http.fetch(`${config.url}/api/v1/sessions/resolve`, {
      method: "POST",
      headers: { Authorization: `Bearer ${config.key}`, "Content-Type": "application/json" },
      body: JSON.stringify(token ? { token, return_url: returnUrl } : { return_url: returnUrl }),
    });
  } catch {
    return error("Não foi possível falar com o Chancela agora. Tente novamente ou use o login com Google.", 502);
  }
  let data: ResolveAnswer;
  try {
    data = (await response.json()) as ResolveAnswer;
  } catch {
    return error("Resposta inválida do Chancela.", 502);
  }
  if (response.status === 401) {
    return error("O Chancela recusou a credencial deste Worker. Confira a chave do Chancela na aba Conexões do BackOffice.", 502);
  }
  if (response.status === 422) {
    return error("O endereço deste Worker não está cadastrado como site do app no Chancela.", 403);
  }
  if (!response.ok) {
    return error("O Chancela não conseguiu resolver o login agora.", 502);
  }
  const extra: Record<string, string> = {};
  if (typeof data.set_cookie === "string" && data.set_cookie) extra["Set-Cookie"] = data.set_cookie;
  if (typeof data.next === "string" && data.next) {
    const next = /^https?:\/\//i.test(data.next) ? data.next : `${config.url}${data.next.startsWith("/") ? "" : "/"}${data.next}`;
    return redirect(next, 302, extra);
  }
  if (data.valid !== true) {
    return error("Não foi possível validar sua sessão no Chancela. Entre novamente.", 401);
  }
  const email = typeof data.email === "string" ? data.email.trim().toLowerCase() : "";
  if (!email) return error("O Chancela não retornou um e-mail válido.", 502);
  const admin = await findAdminByEmail(db, email);
  if (!admin) {
    return error("Não existe administrador do BackOffice com este e-mail. Peça para adicionarem seu Gmail na aba Administradores.", 403);
  }
  if (!adminCanUseGoogle(admin)) {
    return error("Este administrador não tem acesso por Google/Chancela. Entre com e-mail e senha.", 403);
  }
  const session = await createSession(db, admin.id);
  const headers = new Headers({ Location: "/admin", "Cache-Control": "no-store" });
  if (extra["Set-Cookie"]) headers.append("Set-Cookie", extra["Set-Cookie"]);
  headers.append("Set-Cookie", sessionCookie(request, session.token));
  return new Response(null, { status: 302, headers });
}
