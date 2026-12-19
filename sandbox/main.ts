import type { Deps } from "../deps/index.ts";
import { adminCount, getAdminSession } from "./auth.ts";
import { registerApi } from "./api.ts";
import { chancelaConfigured, handleChancelaLogin } from "./chancela.ts";
import { openDb } from "./db.ts";
import { MATEUS_HOME_HTML } from "./mateus-home.ts";
import { renderAdminPage, renderLanding, renderLoginPage, renderSetupPage } from "./pages.ts";
import { setupStatus } from "./onboarding.ts";
import { registerPublicSites, registerSiteApi, renderRootSite } from "./site-api.ts";
import { effectiveAuthMode, readSettings } from "./settings.ts";
import { html, redirect } from "./utils.ts";

const NOINDEX = { "X-Robots-Tag": "noindex, nofollow" };

export default function main(deps: Deps) {
  const { server, databases, cron } = deps;
  const db = openDb(databases);

  registerApi(server, deps, db);
  registerSiteApi(server, deps, db);
  registerPublicSites(server, deps, db);

  server.route("GET", "/healthz", async () => {
    return Response.json({ ok: true, name: "site-factory" });
  });

  server.route("GET", "/", async (request) => {
    const primary = await renderRootSite(db, request);
    if (primary) return primary;
    // Sem site principal publicado, a raiz exibe o site real do Mateus.
    return html(MATEUS_HOME_HTML);
  });

  server.route("GET", "/index.html", async (request) => {
    const primary = await renderRootSite(db, request);
    if (primary) return primary;
    return html(MATEUS_HOME_HTML);
  });

  server.route("GET", "/factory", async () => {
    const settings = await readSettings(db);
    const needsSetup = (await adminCount(db)) === 0;
    return html(renderLanding({ siteName: settings.site_name, needsSetup }));
  });

  server.route("GET", "/pt", async () => redirect("/versions/pt/index.html"));

  server.route("GET", "/setup", async (request) => {
    if ((await adminCount(db)) > 0) return redirect("/admin/login");
    const status = await setupStatus(db, deps);
    const origin = new URL(request.url).origin;
    return html(renderSetupPage({ status, origin }), 200, NOINDEX);
  });

  server.route("GET", "/admin/login", async (request) => {
    if ((await adminCount(db)) === 0) return redirect("/setup");
    if (await getAdminSession(request, db)) return redirect("/admin");
    const settings = await readSettings(db);
    return html(
      renderLoginPage({
        siteName: settings.site_name,
        authMode: effectiveAuthMode(settings),
        chancelaEnabled: await chancelaConfigured(db, deps),
      }),
      200,
      NOINDEX,
    );
  });

  server.route("GET", "/auth/chancela", async (request) => handleChancelaLogin(request, deps, db));

  server.route("GET", "/admin", async (request) => {
    if ((await adminCount(db)) === 0) return redirect("/setup");
    const session = await getAdminSession(request, db);
    if (!session) return redirect("/admin/login");
    const settings = await readSettings(db);
    return html(renderAdminPage({ siteName: settings.site_name }), 200, NOINDEX);
  });

  cron.schedule("0 3 * * *", async (time) => {
    const now = time.getTime();
    const cutoff = new Date(now - 365 * 86_400_000).toISOString().slice(0, 10);
    await db.batch([
      ["DELETE FROM sessions WHERE expires_at <= ?", now],
      ["DELETE FROM oauth_states WHERE expires_at <= ?", now],
      ["DELETE FROM login_attempts WHERE first_at <= ? AND locked_until <= ?", now - 86_400_000, now],
      ["DELETE FROM views WHERE day < ?", cutoff],
      ["DELETE FROM agent_summaries WHERE created_at <= ?", now - 180 * 86_400_000],
    ]);
  });
}
