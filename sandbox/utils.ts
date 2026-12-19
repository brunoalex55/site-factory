// Shared HTTP helpers.

export function json(data: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      ...headers,
    },
  });
}

export function error(message: string, status = 400, extra: Record<string, unknown> = {}): Response {
  return json({ error: message, ...extra }, status);
}

export async function readJson<T = Record<string, unknown>>(request: Request): Promise<T | null> {
  const text = await request.text();
  if (!text || text.length > 1_000_000) return null;
  try {
    const value = JSON.parse(text);
    return value && typeof value === "object" ? (value as T) : null;
  } catch {
    return null;
  }
}

export function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function escapeAttr(value: unknown): string {
  return escapeHtml(value).replace(/\n/g, " ");
}

export function parseCookies(request: Request): Record<string, string> {
  const header = request.headers.get("Cookie") ?? "";
  const out: Record<string, string> = {};
  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index < 0) continue;
    const key = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();
    if (key) {
      try {
        out[key] = decodeURIComponent(value);
      } catch {
        out[key] = value;
      }
    }
  }
  return out;
}

export function cookieHeader(name: string, value: string, maxAge: number, request: Request, path = "/"): string {
  const secure = new URL(request.url).protocol === "https:" ? "; Secure" : "";
  const encoded = value ? encodeURIComponent(value) : "";
  return `${name}=${encoded}; HttpOnly; SameSite=Lax; Path=${path}; Max-Age=${maxAge}${secure}`;
}

export function redirect(location: string, status = 302, headers: Record<string, string> = {}): Response {
  return new Response(null, { status, headers: { Location: location, "Cache-Control": "no-store", ...headers } });
}

const BASE_CSP =
  "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; img-src 'self' http: https: data:; font-src 'self' data: https://fonts.gstatic.com; connect-src 'self'; form-action 'self'; base-uri 'none'";

export function html(body: string, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(body, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Content-Security-Policy": `${BASE_CSP}; frame-ancestors 'none'`,
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "DENY",
      "Referrer-Policy": "strict-origin-when-cross-origin",
      "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=()",
      ...headers,
    },
  });
}

// Resposta HTML que pode ser exibida no iframe de prévia do mesmo BackOffice.
// O restante do site continua bloqueando qualquer enquadramento.
export function htmlPreview(body: string, status = 200, headers: Record<string, string> = {}): Response {
  const response = html(body, status, headers);
  const outHeaders = new Headers(response.headers);
  outHeaders.set("Content-Security-Policy", `${BASE_CSP}; frame-ancestors 'self'`);
  outHeaders.set("X-Frame-Options", "SAMEORIGIN");
  return new Response(body, { status, headers: outHeaders });
}

export function originOf(request: Request): string {
  const url = new URL(request.url);
  const forwarded = request.headers.get("X-Forwarded-Proto");
  return `${forwarded || url.protocol.replace(":", "")}://${url.host}`;
}

export function cleanSlug(input: unknown): string {
  return String(input ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

export function isoDay(date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

export function utcDay(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

export function validEmail(value: unknown): string | null {
  const email = String(value ?? "").trim().toLowerCase();
  if (email.length < 5 || email.length > 254) return null;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
}

export function safeHttpUrl(value: unknown): string {
  const text = String(value ?? "").trim();
  if (!text) return "";
  if (!URL.canParse(text)) return "";
  const url = new URL(text);
  return url.protocol === "http:" || url.protocol === "https:" ? url.href : "";
}

export function safeHref(value: unknown): string {
  const text = String(value ?? "").trim();
  if (!text) return "#";
  if (/^#[A-Za-z0-9_-]*$/.test(text)) return text;
  if (/^\/(?!\/)[^\s]*$/.test(text)) return text;
  if (/^(mailto:|tel:)/i.test(text)) return text;
  const url = safeHttpUrl(text);
  return url || "#";
}
