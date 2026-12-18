import type { Db } from "./db.ts";
import {
  DEFAULT_THEME,
  TEMPLATES,
  ValidationError,
  normalizeContent,
  normalizeTheme,
  templateContent,
  validateSlug,
} from "./sites.ts";

export interface SiteRow {
  id: string;
  slug: string;
  name: string;
  template: string;
  status: string;
  is_primary: number;
  theme: string;
  content: string;
  briefing: string;
  store_enabled: number;
  store_mode: string;
  customer_mode: string;
  customer_google_enabled: number;
  store_currency: string;
  created_at: number;
  updated_at: number;
  published_at: number | null;
  view_count?: number;
}

export interface Site {
  id: string;
  slug: string;
  name: string;
  template: string;
  status: "draft" | "published";
  isPrimary: boolean;
  theme: typeof DEFAULT_THEME;
  content: { sections: Record<string, unknown>[] };
  briefing: string;
  storeEnabled: boolean;
  storeMode: "simple" | "full";
  customerMode: "guest" | "optional" | "required";
  customerGoogleEnabled: boolean;
  storeCurrency: string;
  createdAt: number;
  updatedAt: number;
  publishedAt: number | null;
  viewCount?: number;
}

function parsed<T>(raw: string, fallback: T): T {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function toSite(row: SiteRow): Site {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    template: row.template,
    status: row.status === "published" ? "published" : "draft",
    isPrimary: Boolean(row.is_primary),
    theme: parsed(row.theme, { ...DEFAULT_THEME }),
    content: parsed(row.content, { sections: [] }),
    briefing: row.briefing,
    storeEnabled: Boolean(row.store_enabled),
    storeMode: row.store_mode === "full" ? "full" : "simple",
    customerMode: row.customer_mode === "optional" || row.customer_mode === "required" ? row.customer_mode : "guest",
    customerGoogleEnabled: Boolean(row.customer_google_enabled),
    storeCurrency: row.store_currency || "BRL",
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    publishedAt: row.published_at ?? null,
    viewCount: row.view_count,
  };
}

export function publicSite(site: Site) {
  return {
    id: site.id,
    slug: site.slug,
    name: site.name,
    template: site.template,
    status: site.status,
    isPrimary: site.isPrimary,
    theme: site.theme,
    content: site.content,
    briefing: site.briefing,
    storeEnabled: site.storeEnabled,
    storeMode: site.storeMode,
    customerMode: site.customerMode,
    customerGoogleEnabled: site.customerGoogleEnabled,
    storeCurrency: site.storeCurrency,
    createdAt: site.createdAt,
    updatedAt: site.updatedAt,
    publishedAt: site.publishedAt,
    viewCount: site.viewCount ?? 0,
  };
}

function text(value: unknown, label: string, max: number, required = false): string {
  if (value === undefined || value === null) {
    if (required) throw new ValidationError(`Informe ${label}.`);
    return "";
  }
  if (typeof value !== "string") throw new ValidationError(`O campo ${label} precisa ser texto.`);
  const clean = value.trim();
  if (required && !clean) throw new ValidationError(`Informe ${label}.`);
  if (clean.length > max) throw new ValidationError(`O campo ${label} passou do limite de ${max} caracteres.`);
  return clean;
}

function templateId(value: unknown): string {
  const id = String(value ?? "consultoria");
  if (!TEMPLATES.some((template) => template.id === id)) {
    throw new ValidationError("Escolha um modelo de site válido.");
  }
  return id;
}

export async function listSites(db: Db): Promise<Site[]> {
  const rows = await db.query<SiteRow>(
    `SELECT s.*, (SELECT COUNT(*) FROM views v WHERE v.site_id = s.id) AS view_count
     FROM sites s ORDER BY s.created_at DESC`,
  );
  return rows.map(toSite);
}

export async function getSiteById(db: Db, id: string): Promise<Site | null> {
  const [row] = await db.query<SiteRow>(
    `SELECT s.*, (SELECT COUNT(*) FROM views v WHERE v.site_id = s.id) AS view_count FROM sites s WHERE s.id = ?`,
    id,
  );
  return row ? toSite(row) : null;
}

export async function getSiteBySlug(db: Db, slug: string): Promise<Site | null> {
  const [row] = await db.query<SiteRow>("SELECT * FROM sites WHERE slug = ?", slug);
  return row ? toSite(row) : null;
}

export async function getPrimaryPublishedSite(db: Db): Promise<Site | null> {
  const [row] = await db.query<SiteRow>(
    "SELECT * FROM sites WHERE is_primary = 1 AND status = 'published' ORDER BY published_at DESC LIMIT 1",
  );
  return row ? toSite(row) : null;
}

export async function createSite(
  db: Db,
  input: { name: unknown; slug?: unknown; template?: unknown; briefing?: unknown },
): Promise<Site> {
  const name = text(input.name, "o nome do site", 120, true);
  const slug = validateSlug(input.slug === undefined || input.slug === "" ? name : input.slug);
  const template = templateId(input.template);
  const briefing = text(input.briefing, "o briefing", 4000);
  const initial = templateContent(template);
  const now = Date.now();
  const id = `site_${crypto.randomUUID()}`;
  try {
    await db.query(
      `INSERT INTO sites (id, slug, name, template, status, is_primary, theme, content, briefing,
        store_enabled, store_mode, customer_mode, customer_google_enabled, store_currency, created_at, updated_at, published_at)
       VALUES (?, ?, ?, ?, 'draft', 0, ?, ?, ?, 0, 'simple', 'guest', 1, 'BRL', ?, ?, NULL)`,
      id, slug, name, template, JSON.stringify(initial.theme), JSON.stringify(initial.content), briefing, now, now,
    );
  } catch (e) {
    if (String(e).includes("UNIQUE")) throw new ValidationError("Este endereço já está em uso por outro site.");
    throw e;
  }
  return (await getSiteById(db, id))!;
}

export async function updateSite(db: Db, id: string, input: Record<string, unknown>): Promise<Site> {
  const current = await getSiteById(db, id);
  if (!current) throw new ValidationError("Site não encontrado.");

  const assignments: string[] = [];
  const params: (string | number | null)[] = [];
  const add = (column: string, value: string | number | null) => {
    assignments.push(`${column} = ?`);
    params.push(value);
  };

  if (input.name !== undefined) add("name", text(input.name, "o nome do site", 120, true));
  if (input.slug !== undefined) add("slug", validateSlug(input.slug));
  if (input.theme !== undefined) add("theme", JSON.stringify(normalizeTheme(input.theme)));
  if (input.content !== undefined) add("content", JSON.stringify(normalizeContent(input.content)));
  if (input.briefing !== undefined) add("briefing", text(input.briefing, "o briefing", 4000));
  if (input.storeEnabled !== undefined) add("store_enabled", input.storeEnabled ? 1 : 0);
  if (input.storeMode !== undefined) {
    const mode = String(input.storeMode);
    if (mode !== "simple" && mode !== "full") throw new ValidationError("Escolha checkout simples ou loja completa.");
    add("store_mode", mode);
  }
  if (input.customerMode !== undefined) {
    const mode = String(input.customerMode);
    if (mode !== "guest" && mode !== "optional" && mode !== "required") {
      throw new ValidationError("Escolha um modo de cliente válido: visitante, opcional ou obrigatório.");
    }
    add("customer_mode", mode);
  }
  if (input.customerGoogleEnabled !== undefined) add("customer_google_enabled", input.customerGoogleEnabled ? 1 : 0);
  if (input.storeCurrency !== undefined) {
    const currency = String(input.storeCurrency).trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(currency)) throw new ValidationError("Use um código de moeda de 3 letras, como BRL.");
    add("store_currency", currency);
  }

  if (assignments.length > 0) {
    add("updated_at", Date.now());
    try {
      await db.query(`UPDATE sites SET ${assignments.join(", ")} WHERE id = ?`, ...params, id);
    } catch (e) {
      if (String(e).includes("UNIQUE")) throw new ValidationError("Este endereço já está em uso por outro site.");
      throw e;
    }
  }
  return (await getSiteById(db, id))!;
}

export async function publishSite(db: Db, id: string): Promise<Site> {
  const site = await getSiteById(db, id);
  if (!site) throw new ValidationError("Site não encontrado.");
  if (site.content.sections.length === 0) throw new ValidationError("Adicione pelo menos uma seção antes de publicar.");
  const now = Date.now();
  await db.query(
    "UPDATE sites SET status = 'published', published_at = COALESCE(published_at, ?), updated_at = ? WHERE id = ?",
    now, now, id,
  );
  return (await getSiteById(db, id))!;
}

export async function unpublishSite(db: Db, id: string): Promise<Site> {
  const site = await getSiteById(db, id);
  if (!site) throw new ValidationError("Site não encontrado.");
  await db.query("UPDATE sites SET status = 'draft', is_primary = 0, updated_at = ? WHERE id = ?", Date.now(), id);
  return (await getSiteById(db, id))!;
}

export async function makePrimary(db: Db, id: string): Promise<Site> {
  const site = await getSiteById(db, id);
  if (!site) throw new ValidationError("Site não encontrado.");
  if (site.status !== "published") throw new ValidationError("Publique o site antes de torná-lo principal.");
  await db.query(
    "UPDATE sites SET is_primary = CASE WHEN id = ? THEN 1 ELSE 0 END, updated_at = ? WHERE is_primary = 1 OR id = ?",
    id, Date.now(), id,
  );
  return (await getSiteById(db, id))!;
}

export async function deleteSite(db: Db, id: string): Promise<void> {
  const site = await getSiteById(db, id);
  if (!site) throw new ValidationError("Site não encontrado.");
  await db.batch([
    ["DELETE FROM order_items WHERE order_id IN (SELECT id FROM orders WHERE site_id = ?)", id],
    ["DELETE FROM payment_events WHERE order_id IN (SELECT id FROM orders WHERE site_id = ?)", id],
    ["DELETE FROM orders WHERE site_id = ?", id],
    ["DELETE FROM customer_sessions WHERE site_id = ?", id],
    ["DELETE FROM customers WHERE site_id = ?", id],
    ["DELETE FROM products WHERE site_id = ?", id],
    ["DELETE FROM coupons WHERE site_id = ?", id],
    ["DELETE FROM shipping_options WHERE site_id = ?", id],
    ["DELETE FROM site_payments WHERE site_id = ?", id],
    ["DELETE FROM views WHERE site_id = ?", id],
    ["DELETE FROM sites WHERE id = ?", id],
  ]);
}
