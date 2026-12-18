import type { Db } from "./db.ts";

const BOT_RE = /bot|crawler|spider|crawl|slurp|bingpreview|facebookexternalhit|embedly|pinterest|whatsapp|telegrambot|preview|monitor|uptime|curl|wget/i;

export function isBot(userAgent: string): boolean {
  return !userAgent || BOT_RE.test(userAgent);
}

function deviceOf(userAgent: string): string {
  if (/ipad|tablet|kindle|playbook|silk/i.test(userAgent)) return "tablet";
  if (/mobile|iphone|ipod|android/i.test(userAgent)) return "mobile";
  return "desktop";
}

function referrerHost(request: Request): string {
  const raw = request.headers.get("Referer") ?? "";
  if (!raw || !URL.canParse(raw)) return "";
  try {
    const host = new URL(raw).hostname.toLowerCase();
    const own = new URL(request.url).hostname.toLowerCase();
    return host === own ? "" : host.slice(0, 120);
  } catch {
    return "";
  }
}

export async function recordView(db: Db, request: Request, siteId: string, path: string): Promise<void> {
  const userAgent = request.headers.get("User-Agent") ?? "";
  if (isBot(userAgent)) return;
  const cf = (request as Request & { cf?: { country?: string } }).cf;
  const country = typeof cf?.country === "string" ? cf.country.slice(0, 2).toUpperCase() : "";
  try {
    await db.query(
      "INSERT INTO views (site_id, path, day, country, device, referrer, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
      siteId,
      path.slice(0, 500),
      new Date().toISOString().slice(0, 10),
      country,
      deviceOf(userAgent),
      referrerHost(request),
      Date.now(),
    );
  } catch (e) {
    console.error("Não foi possível registrar a visualização:", e);
  }
}
