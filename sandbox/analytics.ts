import type { Db } from "./db.ts";

const BOT_RE = /bot|crawler|spider|crawl|slurp|bingpreview|facebookexternalhit|embedly|pinterest|whatsapp|telegrambot|preview|monitor|uptime|curl|wget/i;
const DAY_MS = 86_400_000;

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

function utcDayStart(now: Date): number {
  return Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
}

function isoDay(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

export interface AnalyticsSummary {
  period: { days: number; from: string; to: string; siteId: string | null };
  totals: { viewsPeriod: number; viewsToday: number; sitesWithViews: number };
  series: { day: string; views: number }[];
  sites: { id: string; slug: string; name: string; views: number }[];
  topPages: { path: string; views: number }[];
  countries: { country: string; views: number }[];
  devices: { device: string; views: number }[];
}

export async function analyticsSummary(
  db: Db,
  options: { days: number; siteId?: string; now?: Date } = { days: 30 },
): Promise<AnalyticsSummary> {
  const now = options.now ?? new Date();
  const days = Math.min(365, Math.max(1, Math.trunc(options.days) || 30));
  const todayStart = utcDayStart(now);
  const fromStart = todayStart - (days - 1) * DAY_MS;
  const from = isoDay(fromStart);
  const today = isoDay(todayStart);
  const siteId = options.siteId?.trim() || null;

  const filter = siteId ? "site_id = ? AND day >= ? AND day <= ?" : "day >= ? AND day <= ?";
  const filterParams: (string | number)[] = siteId ? [siteId, from, today] : [from, today];

  const [periodRow] = await db.query<{ views: number }>(
    `SELECT COUNT(*) AS views FROM views WHERE ${filter}`,
    ...filterParams,
  );
  const [todayRow] = await db.query<{ views: number }>(
    `SELECT COUNT(*) AS views FROM views WHERE ${siteId ? "site_id = ? AND day = ?" : "day = ?"}`,
    ...(siteId ? [siteId, today] : [today]),
  );
  const [sitesRow] = await db.query<{ sites: number }>(
    `SELECT COUNT(DISTINCT site_id) AS sites FROM views WHERE ${filter}`,
    ...filterParams,
  );

  const seriesRows = await db.query<{ day: string; views: number }>(
    `SELECT day, COUNT(*) AS views FROM views WHERE ${filter} GROUP BY day ORDER BY day ASC`,
    ...filterParams,
  );
  const byDay = new Map(seriesRows.map((row) => [row.day, Number(row.views)]));
  const series: { day: string; views: number }[] = [];
  for (let index = 0; index < days; index++) {
    const day = isoDay(fromStart + index * DAY_MS);
    series.push({ day, views: byDay.get(day) ?? 0 });
  }

  const siteRows = siteId
    ? await db.query<{ id: string; slug: string; name: string; views: number }>(
        `SELECT s.id, s.slug, s.name, COUNT(v.id) AS views
         FROM sites s LEFT JOIN views v ON v.site_id = s.id AND v.day >= ? AND v.day <= ?
         WHERE s.id = ? GROUP BY s.id ORDER BY views DESC, s.name ASC`,
        from,
        today,
        siteId,
      )
    : await db.query<{ id: string; slug: string; name: string; views: number }>(
        `SELECT s.id, s.slug, s.name, COUNT(v.id) AS views
         FROM sites s LEFT JOIN views v ON v.site_id = s.id AND v.day >= ? AND v.day <= ?
         GROUP BY s.id ORDER BY views DESC, s.name ASC`,
        from,
        today,
      );

  const pageRows = await db.query<{ path: string; views: number }>(
    `SELECT path, COUNT(*) AS views FROM views WHERE ${filter} GROUP BY path ORDER BY views DESC, path ASC LIMIT 10`,
    ...filterParams,
  );
  const countryRows = await db.query<{ country: string; views: number }>(
    `SELECT country, COUNT(*) AS views FROM views WHERE ${filter} GROUP BY country ORDER BY views DESC, country ASC LIMIT 12`,
    ...filterParams,
  );
  const deviceRows = await db.query<{ device: string; views: number }>(
    `SELECT device, COUNT(*) AS views FROM views WHERE ${filter} GROUP BY device ORDER BY views DESC, device ASC LIMIT 6`,
    ...filterParams,
  );

  return {
    period: { days, from, to: today, siteId },
    totals: {
      viewsPeriod: Number(periodRow?.views ?? 0),
      viewsToday: Number(todayRow?.views ?? 0),
      sitesWithViews: Number(sitesRow?.sites ?? 0),
    },
    series,
    sites: siteRows.map((row) => ({
      id: row.id,
      slug: row.slug,
      name: row.name,
      views: Number(row.views ?? 0),
    })),
    topPages: pageRows.map((row) => ({ path: row.path, views: Number(row.views ?? 0) })),
    countries: countryRows.map((row) => ({ country: row.country, views: Number(row.views ?? 0) })),
    devices: deviceRows.map((row) => ({ device: row.device, views: Number(row.views ?? 0) })),
  };
}

export interface AgentUsageSummary {
  days: number;
  from: string;
  to: string;
  requests: number;
  failed: number;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  models: { provider: string; model: string; requests: number; tokens: number }[];
}

export async function agentUsageSummary(db: Db, now: Date = new Date()): Promise<AgentUsageSummary> {
  const days = 30;
  const todayStart = utcDayStart(now);
  const fromStart = todayStart - (days - 1) * DAY_MS;
  const from = isoDay(fromStart);
  const to = isoDay(todayStart);
  const [row] = await db.query<{
    requests: number;
    failed: number;
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
  }>(
    `SELECT COUNT(*) AS requests,
            COALESCE(SUM(CASE WHEN ok = 0 THEN 1 ELSE 0 END), 0) AS failed,
            COALESCE(SUM(prompt_tokens), 0) AS prompt_tokens,
            COALESCE(SUM(completion_tokens), 0) AS completion_tokens,
            COALESCE(SUM(total_tokens), 0) AS total_tokens
     FROM agent_usage WHERE created_at >= ?`,
    fromStart,
  );
  const models = await db.query<{ provider: string; model: string; requests: number; tokens: number }>(
    `SELECT provider, model, COUNT(*) AS requests, COALESCE(SUM(total_tokens), 0) AS tokens
     FROM agent_usage WHERE created_at >= ?
     GROUP BY provider, model ORDER BY tokens DESC, requests DESC LIMIT 5`,
    fromStart,
  );
  return {
    days,
    from,
    to,
    requests: Number(row?.requests ?? 0),
    failed: Number(row?.failed ?? 0),
    promptTokens: Number(row?.prompt_tokens ?? 0),
    completionTokens: Number(row?.completion_tokens ?? 0),
    totalTokens: Number(row?.total_tokens ?? 0),
    models: models.map((item) => ({
      provider: item.provider,
      model: item.model,
      requests: Number(item.requests ?? 0),
      tokens: Number(item.tokens ?? 0),
    })),
  };
}
