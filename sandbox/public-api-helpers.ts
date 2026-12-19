import type { Deps } from "../deps/index.ts";
import type { Db } from "./db.ts";
import { randomId } from "./crypto.ts";
import { getPrimaryPublishedSite, getSiteById, getSiteBySlug } from "./site-store.ts";

// Endpoints usados pelo site real do Mateus (/scripts/chatbot.js):
// - /api/agent/messages responde { message: { role, content }, signature }
// - /api/agent/summaries guarda um resumo anonimo da conversa
// Os contratos antigos ({ reply }, { slug }) continuam aceitos.

export function requestSignature(body: Record<string, unknown>): string {
  const value = typeof body.signature === "string" ? body.signature.trim() : "";
  if (value) return value.slice(0, 200);
  return "site:" + randomId("").replace(/-/g, "").slice(0, 20);
}

function sanitizeSummaryMessages(input: unknown): { role: string; content: string }[] {
  if (!Array.isArray(input)) return [];
  const out: { role: string; content: string }[] = [];
  for (const item of input.slice(-16)) {
    if (!item || typeof item !== "object") continue;
    const raw = item as Record<string, unknown>;
    const role = raw.role === "assistant" ? "assistant" : raw.role === "user" ? "user" : "";
    const content = typeof raw.content === "string" ? raw.content.trim().slice(0, 1200) : "";
    if (role && content) out.push({ role, content });
  }
  return out;
}

export async function saveAgentSummary(db: Db, body: Record<string, unknown>): Promise<{ id: string }> {
  const messages = sanitizeSummaryMessages(body.messages);
  if (messages.length < 2) {
    const err = new Error("Envie a conversa para gerar o resumo.");
    (err as Error & { status?: number }).status = 400;
    throw err;
  }
  const lines = messages.map((item) => `${item.role === "user" ? "Visitante" : "Agente"}: ${item.content}`);
  const summary = lines.join("\n").slice(0, 6000);
  const id = randomId("sum_");
  await db.query(
    "INSERT INTO agent_summaries (id, site_id, summary, message_count, created_at) VALUES (?, ?, ?, ?, ?)",
    id, typeof body.siteId === "string" ? body.siteId.slice(0, 128) : "", summary, messages.length, Date.now(),
  );
  return { id };
}

export async function resolvePublicAgentSite(
  db: Db,
  body: Record<string, unknown>,
): Promise<{ site: Awaited<ReturnType<typeof getSiteBySlug>> }> {
  if (typeof body.siteId === "string" && body.siteId.trim()) {
    return { site: await getSiteById(db, body.siteId.trim()) };
  }
  const slug = typeof body.slug === "string" ? body.slug.trim() : "";
  if (slug) return { site: await getSiteBySlug(db, slug) };
  // O site real nao envia slug: usa o site principal publicado.
  return { site: await getPrimaryPublishedSite(db) };
}
