import type { Deps } from "../deps/index.ts";
import type { Db } from "./db.ts";
import { requireAdmin, requireAdminMutation } from "./api.ts";
import { AgentError, answerPublicAgent, generateSiteContent, generateSiteDesign } from "./agent.ts";
import { recordView } from "./analytics.ts";
import { renderSite, renderSiteNotFound } from "./render.ts";
import { requestSignature, saveAgentSummary } from "./public-api-helpers.ts";
import {
  createSite,
  deleteSite,
  getPrimaryPublishedSite,
  getPublishedAgentSite,
  getSiteById,
  getSiteBySlug,
  listSites,
  makePrimary,
  publicSite,
  publishSite,
  unpublishSite,
  updateSite,
} from "./site-store.ts";
import { DEFAULT_THEME, SECTION_SCHEMAS, TEMPLATES, ValidationError } from "./sites.ts";
import { error, html, htmlPreview, json, readJson } from "./utils.ts";

function statusFor(error: unknown): number {
  if (error instanceof ValidationError) {
    const message = error.message;
    if (message.includes("não encontrado")) return 404;
    if (message.includes("já está em uso")) return 409;
    return 400;
  }
  return 500;
}

function messageFor(error: unknown): string {
  return error instanceof Error ? error.message : "Não foi possível concluir a operação.";
}

export function registerSiteApi(server: Deps["server"], deps: Deps, db: Db): void {
  server.route("GET", "/api/admin/meta", async (request) => {
    const guard = await requireAdmin(request, db);
    if (!guard.ok) return guard.response;
    return json({
      templates: TEMPLATES,
      sections: SECTION_SCHEMAS,
      theme: DEFAULT_THEME,
      onePage: true,
    });
  });

  server.route("GET", "/api/admin/sites", async (request) => {
    const guard = await requireAdmin(request, db);
    if (!guard.ok) return guard.response;
    const sites = await listSites(db);
    return json({ sites: sites.map(publicSite) });
  });

  server.route("POST", "/api/admin/sites", async (request) => {
    const guard = await requireAdminMutation(request, db);
    if (!guard.ok) return guard.response;
    const body = await readJson<Record<string, unknown>>(request);
    if (!body) return error("Dados inválidos.", 400);
    try {
      const site = await createSite(db, {
        name: body.name,
        slug: body.slug,
        template: body.template,
        briefing: body.briefing,
      });
      return json({ site: publicSite(site) }, 201);
    } catch (e) {
      return error(messageFor(e), statusFor(e));
    }
  });

  server.route("GET", "/api/admin/sites/:id", async (request, params) => {
    const guard = await requireAdmin(request, db);
    if (!guard.ok) return guard.response;
    const site = await getSiteById(db, params.id ?? "");
    if (!site) return error("Site não encontrado.", 404);
    return json({ site: publicSite(site) });
  });

  server.route("PUT", "/api/admin/sites/:id", async (request, params) => {
    const guard = await requireAdminMutation(request, db);
    if (!guard.ok) return guard.response;
    const body = await readJson<Record<string, unknown>>(request);
    if (!body) return error("Dados inválidos.", 400);
    try {
      const site = await updateSite(db, params.id ?? "", body);
      return json({ site: publicSite(site) });
    } catch (e) {
      return error(messageFor(e), statusFor(e));
    }
  });

  server.route("DELETE", "/api/admin/sites/:id", async (request, params) => {
    const guard = await requireAdminMutation(request, db);
    if (!guard.ok) return guard.response;
    try {
      await deleteSite(db, params.id ?? "");
      return json({ ok: true });
    } catch (e) {
      return error(messageFor(e), statusFor(e));
    }
  });

  server.route("POST", "/api/admin/sites/:id/publish", async (request, params) => {
    const guard = await requireAdminMutation(request, db);
    if (!guard.ok) return guard.response;
    try {
      return json({ site: publicSite(await publishSite(db, params.id ?? "")) });
    } catch (e) {
      return error(messageFor(e), statusFor(e));
    }
  });

  server.route("POST", "/api/admin/sites/:id/unpublish", async (request, params) => {
    const guard = await requireAdminMutation(request, db);
    if (!guard.ok) return guard.response;
    try {
      return json({ site: publicSite(await unpublishSite(db, params.id ?? "")) });
    } catch (e) {
      return error(messageFor(e), statusFor(e));
    }
  });

  server.route("POST", "/api/admin/sites/:id/primary", async (request, params) => {
    const guard = await requireAdminMutation(request, db);
    if (!guard.ok) return guard.response;
    try {
      return json({ site: publicSite(await makePrimary(db, params.id ?? "")) });
    } catch (e) {
      return error(messageFor(e), statusFor(e));
    }
  });

  server.route("POST", "/api/admin/sites/:id/generate", async (request, params) => {
    const guard = await requireAdminMutation(request, db);
    if (!guard.ok) return guard.response;
    const site = await getSiteById(db, params.id ?? "");
    if (!site) return error("Site não encontrado.", 404);
    const body = (await readJson<{ briefing?: unknown }>(request)) ?? {};
    const briefing = typeof body.briefing === "string" ? body.briefing : site.briefing;
    if (!briefing.trim()) return error("Escreva um briefing antes de gerar o conteúdo com IA.", 400);
    try {
      const generated = await generateSiteContent(deps, db, site.id, briefing);
      const updated = await updateSite(db, site.id, {
        briefing,
        content: generated,
      });
      return json({ site: publicSite(updated) });
    } catch (e) {
      if (e instanceof AgentError) return error(e.message, e.status);
      return error(messageFor(e), statusFor(e));
    }
  });

  server.route("POST", "/api/admin/sites/:id/ai-design", async (request, params) => {
    const guard = await requireAdminMutation(request, db);
    if (!guard.ok) return guard.response;
    const site = await getSiteById(db, params.id ?? "");
    if (!site) return error("Site não encontrado.", 404);
    const body = (await readJson<{ instruction?: unknown }>(request)) ?? {};
    const instruction = typeof body.instruction === "string" ? body.instruction : "";
    if (!instruction.trim()) return error("Descreva o que a IA deve criar ou ajustar no site.", 400);
    try {
      const design = await generateSiteDesign(deps, db, site, instruction);
      const updated = await updateSite(db, site.id, {
        theme: design.theme,
        seo: design.seo,
        content: design.content,
      });
      return json({ site: publicSite(updated) });
    } catch (e) {
      if (e instanceof AgentError) return error(e.message, e.status);
      return error(messageFor(e), statusFor(e));
    }
  });

  server.route("GET", "/api/admin/sites/:id/preview", async (request, params) => {
    const guard = await requireAdmin(request, db);
    if (!guard.ok) return guard.response;
    const site = await getSiteById(db, params.id ?? "");
    if (!site) return error("Site não encontrado.", 404);
    return htmlPreview(renderSite(site, { preview: true }), 200, { "X-Robots-Tag": "noindex, nofollow" });
  });
}

export function registerPublicSites(server: Deps["server"], deps: Deps, db: Db): void {
  server.route("POST", "/api/agent/messages", async (request) => {
    const body = await readJson<Record<string, unknown>>(request);
    if (!body) return error("Dados inválidos.", 400);
    let site = null;
    if (typeof body.siteId === "string" && body.siteId.trim()) {
      const guard = await requireAdmin(request, db);
      if (!guard.ok) return guard.response;
      site = await getSiteById(db, body.siteId.trim());
      if (!site) return error("Site não encontrado.", 404);
    } else if (typeof body.slug === "string" && body.slug.trim()) {
      const slug = body.slug.trim();
      if (slug.length > 80) return error("Informe um site válido.", 400);
      site = await getSiteBySlug(db, slug);
      if (!site || site.status !== "published") return error("Site não encontrado ou não publicado.", 404);
    } else {
      // Compatibilidade com o site real: sem slug/siteId, usa o site principal publicado.
      // Sem principal, usa um site publicado com agente ativo (preferindo o modelo mateus).
      site = await getPrimaryPublishedSite(db);
      if (!site) site = await getPublishedAgentSite(db);
      if (!site) return error("Nenhum site principal publicado para responder agora.", 404);
    }
    try {
      const result = await answerPublicAgent(deps, db, {
        site,
        messages: body.messages,
        message: body.message,
      });
      const message = { role: "assistant", content: result.reply };
      return json({
        reply: result.reply,
        message,
        signature: requestSignature(body),
      });
    } catch (e) {
      if (e instanceof AgentError) return error(e.message, e.status);
      return error("Não foi possível falar com o agente público agora.", 502);
    }
  });

  server.route("POST", "/api/agent/summaries", async (request) => {
    const body = await readJson<Record<string, unknown>>(request);
    if (!body) return error("Dados inválidos.", 400);
    try {
      const saved = await saveAgentSummary(db, body);
      return json({ ok: true, id: saved.id }, 201);
    } catch (e) {
      const err = e as Error & { status?: number };
      return error(err.message || "Não foi possível guardar o resumo.", err.status ?? 400);
    }
  });

  server.route("GET", "/s/:slug", async (request, params) => {
    const site = await getSiteBySlug(db, params.slug ?? "");
    if (!site || site.status !== "published") {
      return html(renderSiteNotFound(), 404, { "X-Robots-Tag": "noindex" });
    }
    await recordView(db, request, site.id, `/s/${site.slug}`);
    return html(renderSite(site));
  });
}

export async function renderRootSite(db: Db, request: Request): Promise<Response | null> {
  const site = await getPrimaryPublishedSite(db);
  if (!site) return null;
  await recordView(db, request, site.id, "/");
  return html(renderSite(site));
}
