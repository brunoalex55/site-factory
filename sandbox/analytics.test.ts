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

async function setupAndLogin(app: App): Promise<string> {
  await app.fetch("/api/setup", {
    method: "POST",
    headers: JSON_HEADERS,
    body: JSON.stringify({ mode: "password", email: "admin@example.com", password: "senha-forte-123" }),
  });
  const login = await app.fetch("/api/auth/login", {
    method: "POST",
    headers: JSON_HEADERS,
    body: JSON.stringify({ email: "admin@example.com", password: "senha-forte-123" }),
  });
  return cookieOf(login);
}

function adminHeaders(cookie: string) {
  return { ...JSON_HEADERS, Cookie: cookie, "X-Factory-CSRF": "1" };
}

interface AnalyticsBody {
  analytics: {
    period: { days: number; from: string; to: string; siteId: string | null };
    totals: { viewsPeriod: number; viewsToday: number; sitesWithViews: number };
    series: { day: string; views: number }[];
    sites: { id: string; slug: string; name: string; views: number }[];
    topPages: { path: string; views: number }[];
    countries: { country: string; views: number }[];
    devices: { device: string; views: number }[];
  };
}

export default function ({ test, assert }: Tests) {
  test("analytics agrega visualizações por período, site, página e dispositivo", async (app) => {
    assert.equal((await app.fetch("/api/admin/analytics")).status, 401);

    const cookie = await setupAndLogin(app);
    const created = await app.fetch("/api/admin/sites", {
      method: "POST",
      headers: adminHeaders(cookie),
      body: JSON.stringify({ name: "Consultoria Aurora", slug: "consultoria-aurora", template: "consultoria" }),
    });
    const site = ((await created.json()) as { site: { id: string } }).site;
    const draft = await app.fetch("/api/admin/sites", {
      method: "POST",
      headers: adminHeaders(cookie),
      body: JSON.stringify({ name: "Rascunho", slug: "rascunho", template: "landing" }),
    });
    const draftId = ((await draft.json()) as { site: { id: string } }).site.id;

    const mobile = { "User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile Safari" };
    const desktop = { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120" };
    const bot = { "User-Agent": "Googlebot/2.1" };

    // Site em rascunho não registra visualizações.
    assert.equal((await app.fetch("/s/rascunho", { headers: desktop })).status, 404);
    assert.equal((await app.fetch("/s/consultoria-aurora", { headers: desktop })).status, 404);

    await app.fetch(`/api/admin/sites/${site.id}/publish`, {
      method: "POST",
      headers: adminHeaders(cookie),
      body: "{}",
    });
    await app.fetch(`/api/admin/sites/${site.id}/primary`, {
      method: "POST",
      headers: adminHeaders(cookie),
      body: "{}",
    });

    assert.equal((await app.fetch("/s/consultoria-aurora", { headers: mobile })).status, 200);
    assert.equal((await app.fetch("/s/consultoria-aurora", { headers: mobile })).status, 200);
    assert.equal((await app.fetch("/s/consultoria-aurora", { headers: desktop })).status, 200);
    assert.equal((await app.fetch("/s/consultoria-aurora", { headers: bot })).status, 200);
    // "/" serve o site principal e registra no caminho "/".
    assert.equal((await app.fetch("/", { headers: desktop })).status, 200);

    const weekRes = await app.fetch("/api/admin/analytics?days=7", { headers: { Cookie: cookie } });
    assert.equal(weekRes.status, 200);
    const week = ((await weekRes.json()) as AnalyticsBody).analytics;
    assert.equal(week.period.days, 7);
    assert.equal(week.series.length, 7);
    assert.equal(week.series.reduce((sum, point) => sum + point.views, 0), 4);
    assert.equal(week.totals.viewsPeriod, 4);
    assert.equal(week.totals.viewsToday, 4);
    assert.equal(week.totals.sitesWithViews, 1);
    assert.equal(week.topPages[0].path, "/s/consultoria-aurora");
    assert.equal(week.topPages[0].views, 3);
    assert.equal(week.topPages[1].path, "/");
    assert.equal(week.topPages[1].views, 1);
    const devices = Object.fromEntries(week.devices.map((row) => [row.device, row.views]));
    assert.equal(devices.mobile, 2);
    assert.equal(devices.desktop, 2);
    assert.equal(week.countries.length, 1);
    assert.equal(week.countries[0].country.length, 2);
    assert.equal(week.countries[0].views, 4);
    const siteRows = Object.fromEntries(week.sites.map((row) => [row.id, row.views]));
    assert.equal(siteRows[site.id], 4);
    assert.equal(siteRows[draftId], 0);

    const filteredRes = await app.fetch(`/api/admin/analytics?days=30&siteId=${draftId}`, { headers: { Cookie: cookie } });
    const filtered = ((await filteredRes.json()) as AnalyticsBody).analytics;
    assert.equal(filtered.period.days, 30);
    assert.equal(filtered.period.siteId, draftId);
    assert.equal(filtered.series.length, 30);
    assert.equal(filtered.totals.viewsPeriod, 0);
    assert.equal(filtered.sites.length, 1);
    assert.equal(filtered.sites[0].views, 0);
    assert.equal(filtered.topPages.length, 0);

    const ninetyRes = await app.fetch(`/api/admin/analytics?days=90&siteId=${site.id}`, { headers: { Cookie: cookie } });
    const ninety = ((await ninetyRes.json()) as AnalyticsBody).analytics;
    assert.equal(ninety.period.days, 90);
    assert.equal(ninety.series.length, 90);
    assert.equal(ninety.totals.viewsPeriod, 4);

    const fallbackRes = await app.fetch("/api/admin/analytics?days=abc", { headers: { Cookie: cookie } });
    const fallback = ((await fallbackRes.json()) as AnalyticsBody).analytics;
    assert.equal(fallback.period.days, 30);
  });

  test("cron diário remove visualizações com mais de 365 dias", async (app) => {
    const cookie = await setupAndLogin(app);
    const created = await app.fetch("/api/admin/sites", {
      method: "POST",
      headers: adminHeaders(cookie),
      body: JSON.stringify({ name: "Consultoria Aurora", slug: "consultoria-aurora", template: "consultoria" }),
    });
    const site = ((await created.json()) as { site: { id: string } }).site;
    await app.fetch(`/api/admin/sites/${site.id}/publish`, {
      method: "POST",
      headers: adminHeaders(cookie),
      body: "{}",
    });
    await app.fetch("/s/consultoria-aurora", { headers: { "User-Agent": "Mozilla/5.0 Chrome/120" } });

    const before = ((await (await app.fetch("/api/admin/analytics?days=30", { headers: { Cookie: cookie } })).json()) as AnalyticsBody).analytics;
    assert.equal(before.totals.viewsPeriod, 1);

    await app.runCron("2030-01-01T03:00:00Z");

    const relogin = await app.fetch("/api/auth/login", {
      method: "POST",
      headers: JSON_HEADERS,
      body: JSON.stringify({ email: "admin@example.com", password: "senha-forte-123" }),
    });
    const newCookie = cookieOf(relogin);
    const after = ((await (await app.fetch("/api/admin/analytics?days=30", { headers: { Cookie: newCookie } })).json()) as AnalyticsBody).analytics;
    assert.equal(after.totals.viewsPeriod, 0);
    assert.equal(after.topPages.length, 0);
  });
}
