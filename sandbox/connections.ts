import type { Deps } from "../deps/index.ts";
import type { Db } from "./db.ts";
import { decryptJson, encryptJson } from "./crypto.ts";
import { safeHttpUrl } from "./utils.ts";

// Ambientes Moljud vinculados a este Worker. Cada ambiente continua sendo um
// Worker separado; aqui guardamos so o endereco, o tipo e (cifrada) a chave de
// servico usada para testar o /healthz. Nenhuma chave volta para o navegador.

export const CONNECTION_KINDS = [
  { kind: "chancela", label: "Chancela", hint: "Login central e diretorio da Moljud" },
  { kind: "task-manager", label: "Task Manager", hint: "Quadro de tarefas" },
  { kind: "finance-manager", label: "Finance Manager", hint: "Financas e cobrancas" },
  { kind: "moljud-research", label: "Moljud Research", hint: "Pesquisa e arquivos (R2)" },
  { kind: "redoma", label: "Redoma", hint: "Motor de publicacao" },
  { kind: "site-factory", label: "Site Factory", hint: "Outro Site Factory" },
  { kind: "custom", label: "Outro Worker", hint: "Qualquer Worker com /healthz" },
];

export interface ConnectionRow {
  id: string;
  name: string;
  kind: string;
  url: string;
  api_key_enc: string;
  enabled: number;
  last_status: string;
  last_latency_ms: number;
  last_detail: string;
  last_checked_at: number | null;
  created_at: number;
  updated_at: number;
}

export function publicConnection(row: ConnectionRow) {
  return {
    id: row.id,
    name: row.name,
    kind: CONNECTION_KINDS.some((item) => item.kind === row.kind) ? row.kind : "custom",
    url: row.url,
    apiKeySet: Boolean(row.api_key_enc),
    enabled: Boolean(row.enabled),
    lastStatus: row.last_status || "untested",
    lastLatencyMs: row.last_latency_ms || 0,
    lastDetail: row.last_detail || "",
    lastCheckedAt: row.last_checked_at ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function cleanUrl(value: unknown): string {
  const safe = safeHttpUrl(value);
  if (!safe) throw new Error("Informe uma URL http(s) válida para o Worker.");
  const url = new URL(safe);
  url.hash = "";
  url.search = "";
  const path = url.pathname.replace(/\/+$/, "").replace(/\/healthz$/i, "");
  return `${url.origin}${path === "/" ? "" : path}`;
}

function cleanText(value: unknown, label: string, max: number, required = false): string {
  const text = String(value ?? "").trim();
  if (required && !text) throw new Error(`Informe ${label}.`);
  if (text.length > max) throw new Error(`${label} é longo demais.`);
  return text;
}

export async function listConnections(db: Db): Promise<ConnectionRow[]> {
  return db.query<ConnectionRow>("SELECT * FROM connections ORDER BY name COLLATE NOCASE ASC");
}

export async function getConnection(db: Db, id: string): Promise<ConnectionRow | null> {
  const [row] = await db.query<ConnectionRow>("SELECT * FROM connections WHERE id = ?", id);
  return row ?? null;
}

export async function createConnection(
  db: Db,
  deps: Deps,
  input: Record<string, unknown>,
  id: string,
): Promise<ConnectionRow> {
  const name = cleanText(input.name, "o nome do ambiente", 80, true);
  const url = cleanUrl(input.url);
  const kind = typeof input.kind === "string" && CONNECTION_KINDS.some((item) => item.kind === input.kind) ? input.kind : "custom";
  const apiKey = typeof input.apiKey === "string" ? input.apiKey.trim() : "";
  if (apiKey.length > 2000) throw new Error("A chave de serviço é longa demais.");
  const encrypted = apiKey ? await encryptJson(apiKey, deps.secrets, db) : "";
  const now = Date.now();
  await db.query(
    `INSERT INTO connections (id, name, kind, url, api_key_enc, enabled, last_status, last_latency_ms, last_detail, last_checked_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, '', 0, '', NULL, ?, ?)`,
    id, name, kind, url, encrypted, input.enabled === false || input.enabled === 0 ? 0 : 1, now, now,
  );
  return (await getConnection(db, id))!;
}

export async function updateConnection(
  db: Db,
  deps: Deps,
  id: string,
  input: Record<string, unknown>,
): Promise<ConnectionRow> {
  const current = await getConnection(db, id);
  if (!current) throw new Error("Ambiente não encontrado.");
  const name = input.name === undefined ? current.name : cleanText(input.name, "o nome do ambiente", 80, true);
  const url = input.url === undefined ? current.url : cleanUrl(input.url);
  const kind = typeof input.kind === "string" && CONNECTION_KINDS.some((item) => item.kind === input.kind)
    ? input.kind
    : input.kind === undefined ? current.kind : "custom";
  const enabled = input.enabled === undefined ? current.enabled : input.enabled === false || input.enabled === 0 ? 0 : 1;
  let keyEnc = current.api_key_enc;
  if (input.clearApiKey === true) keyEnc = "";
  if (typeof input.apiKey === "string" && input.apiKey.trim()) {
    const apiKey = input.apiKey.trim();
    if (apiKey.length > 2000) throw new Error("A chave de serviço é longa demais.");
    keyEnc = await encryptJson(apiKey, deps.secrets, db);
  }
  await db.query(
    `UPDATE connections SET name = ?, kind = ?, url = ?, api_key_enc = ?, enabled = ?, updated_at = ? WHERE id = ?`,
    name, kind, url, keyEnc, enabled, Date.now(), id,
  );
  return (await getConnection(db, id))!;
}

export async function deleteConnection(db: Db, id: string): Promise<void> {
  const current = await getConnection(db, id);
  if (!current) throw new Error("Ambiente não encontrado.");
  await db.query("DELETE FROM connections WHERE id = ?", id);
}

export async function connectionApiKey(db: Db, deps: Deps, row: ConnectionRow): Promise<string> {
  if (!row.api_key_enc) return "";
  try {
    return (await decryptJson<string>(row.api_key_enc, deps.secrets, db)) ?? "";
  } catch {
    return "";
  }
}

export async function testConnection(
  db: Db,
  deps: Deps,
  id: string,
): Promise<{ connection: ConnectionRow; ok: boolean; status: string; latencyMs: number; detail: string }> {
  const row = await getConnection(db, id);
  if (!row) throw new Error("Ambiente não encontrado.");
  const key = await connectionApiKey(db, deps, row);
  if (row.api_key_enc && !key) {
    const detail = "Não foi possível ler a chave salva. Salve a chave novamente.";
    await db.query(
      "UPDATE connections SET last_status = 'offline', last_latency_ms = 0, last_detail = ?, last_checked_at = ?, updated_at = ? WHERE id = ?",
      detail, Date.now(), Date.now(), row.id,
    );
    return { connection: (await getConnection(db, id))!, ok: false, status: "offline", latencyMs: 0, detail };
  }
  const started = Date.now();
  let ok = false;
  let detail = "";
  let status = "offline";
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    let response: Response;
    try {
      response = await deps.http.fetch(`${row.url}/healthz`, {
        method: "GET",
        headers: key ? { Authorization: `Bearer ${key}` } : {},
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }
    const latencyMs = Math.max(0, Date.now() - started);
    ok = response.ok;
    status = ok ? "online" : "offline";
    if (!ok) detail = `O Worker respondeu HTTP ${response.status}.`;
    await db.query(
      "UPDATE connections SET last_status = ?, last_latency_ms = ?, last_detail = ?, last_checked_at = ?, updated_at = ? WHERE id = ?",
      status, latencyMs, detail, Date.now(), Date.now(), row.id,
    );
    return { connection: (await getConnection(db, id))!, ok, status, latencyMs, detail };
  } catch (e) {
    const latencyMs = Math.max(0, Date.now() - started);
    detail = e instanceof Error && e.name === "AbortError"
      ? "Tempo esgotado ao chamar o /healthz."
      : "Não foi possível conectar ao Worker.";
    await db.query(
      "UPDATE connections SET last_status = ?, last_latency_ms = ?, last_detail = ?, last_checked_at = ?, updated_at = ? WHERE id = ?",
      "offline", latencyMs, detail, Date.now(), Date.now(), row.id,
    );
    return { connection: (await getConnection(db, id))!, ok: false, status, latencyMs, detail };
  }
}

export function connectionPresets(deps: Deps) {
  let chancelaUrl = "";
  try {
    chancelaUrl = safeHttpUrl(deps.secrets.get("CHANCELA_URL"));
  } catch {
    chancelaUrl = "";
  }
  let chancelaKey = false;
  try {
    chancelaKey = Boolean(deps.secrets.get("CHANCELA_API_KEY")?.trim());
  } catch {
    chancelaKey = false;
  }
  return {
    kinds: CONNECTION_KINDS,
    chancela: { configured: Boolean(chancelaUrl && chancelaKey), url: chancelaUrl, apiKeySet: chancelaKey },
  };
}
