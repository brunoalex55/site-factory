import type { Deps } from "../deps/index.ts";
import type { Db } from "./db.ts";
import { adminCanUseGoogle, createSession, findAdminByEmail, sessionCookie } from "./auth.ts";
import { error, originOf, parseCookies, redirect } from "./utils.ts";

// Integracao opcional com o Chancela (login central da Moljud), configurada
// pelos secrets CHANCELA_URL e CHANCELA_API_KEY. Funciona como uma segunda
// porta de entrada: o login proprio (Google) continua sendo o principal.

export const CHANCELA_COOKIE = "chancela_app_session";

export function chancelaConfig(deps: Deps): { url: string; key: string } | null {
  let rawUrl = "";
  let key = "";
  try { rawUrl = deps.secrets.get("CHANCELA_URL").trim(); } catch { rawUrl = ""; }
  try { key = deps.secrets.get("CHANCELA_API_KEY").trim(); } catch { key = ""; }
  if (!rawUrl || !key || !/^chk_[A-Za-z0-9_-]{10,200}$/.test(key)) return null;
  try {
    const parsed = new URL(rawUrl);
    const local = parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1";
    if (parsed.protocol !== "https:" && !(parsed.protocol === "http:" && local)) return null;
    return { url: parsed.origin, key };
  } catch {
    return null;
  }
}

export function chancelaConfigured(deps: Deps): boolean {
  return Boolean(chancelaConfig(deps));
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
  const config = chancelaConfig(deps);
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
    return error("O Chancela recusou a credencial deste Worker. Confira CHANCELA_API_KEY.", 502);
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
