import type { Db } from "./db.ts";
import { decryptJson, encryptJson } from "./crypto.ts";
import type { Deps } from "../deps/index.ts";

export const DEFAULT_SYSTEM_PROMPT =
  "Você é um redator e designer de sites profissionais em português do Brasil. " +
  "Responda SEMPRE apenas com um objeto JSON válido no formato {\"sections\":[...]} usando os tipos de seção permitidos. " +
  "Crie textos claros, persuasivos, originais e adequados ao briefing. Não invente informações falsas sobre a empresa; " +
  "use marcadores razoáveis quando faltar um dado. Não inclua HTML, scripts nem explicações fora do JSON.";

export const DEFAULTS = {
  site_name: "Site Factory",
  ai_base_url: "https://api.openai.com/v1",
  ai_model: "gpt-4o-mini",
  agent_system_prompt: DEFAULT_SYSTEM_PROMPT,
  agent_temperature: "0.7",
  agent_max_output_tokens: "1800",
  agent_context_window: "8192",
  google_client_id: "",
  google_enabled: "0",
  auth_mode: "",
  chancela_url: "",
};

export type AuthMode = "password" | "google" | "both";

export function effectiveAuthMode(settings: SettingsRow): AuthMode {
  const googleReady = Boolean(settings.google_client_id) && Boolean(settings.google_client_secret_enc) && settings.google_enabled === "1";
  const raw = settings.auth_mode;
  if (raw === "password") return "password";
  if (raw === "both") return googleReady ? "both" : "password";
  if (raw === "google") return googleReady ? "google" : "password";
  // Login preferencialmente pelo Google: com credenciais Google salvas, ele é o padrão.
  return googleReady ? "google" : "password";
}

export type SettingsRow = Record<string, string>;

export async function readRawSettings(db: Db): Promise<SettingsRow> {
  const rows = await db.query<{ key: string; value: string }>("SELECT key, value FROM settings");
  const out: SettingsRow = {};
  for (const row of rows) out[row.key] = row.value;
  return out;
}

export async function readSettings(db: Db): Promise<SettingsRow> {
  return { ...DEFAULTS, ...(await readRawSettings(db)) };
}

export async function setSettings(db: Db, values: Record<string, string>): Promise<void> {
  const now = Date.now();
  const entries = Object.entries(values);
  if (entries.length === 0) return;
  await db.batch(
    entries.map(([key, value]) => [
      "INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
      key,
      String(value),
      now,
    ]),
  );
}

export function inputBudgetChars(settings: SettingsRow): number {
  const window = Math.max(256, Number(settings.agent_context_window) || 8192);
  const output = Math.max(64, Number(settings.agent_max_output_tokens) || 1800);
  const inputTokens = Math.max(256, window - output - 512);
  return inputTokens * 4;
}

export function publicSettings(settings: SettingsRow) {
  return {
    siteName: settings.site_name,
    aiBaseUrl: settings.ai_base_url,
    aiModel: settings.ai_model,
    aiKeySet: Boolean(settings.ai_api_key_enc),
    agentSystemPrompt: settings.agent_system_prompt,
    agentTemperature: Number(settings.agent_temperature),
    agentMaxOutputTokens: Number(settings.agent_max_output_tokens),
    agentContextWindow: Number(settings.agent_context_window),
    googleClientId: settings.google_client_id,
    googleSecretSet: Boolean(settings.google_client_secret_enc),
    googleEnabled: settings.google_enabled === "1" || effectiveAuthMode(settings) !== "password",
    authMode: effectiveAuthMode(settings),
    inputBudgetChars: inputBudgetChars(settings),
    masterKeySet: true,
    chancelaUrl: settings.chancela_url || "",
    chancelaApiKeySet: Boolean(settings.chancela_api_key_enc),
  };
}

export async function saveSecretSetting(
  db: Db,
  secrets: Deps["secrets"],
  key: "ai_api_key_enc" | "google_client_secret_enc",
  value: unknown,
): Promise<void> {
  if (typeof value !== "string" || !value.trim()) return;
  const encrypted = await encryptJson(value.trim(), secrets, db);
  await setSettings(db, { [key]: encrypted });
}

export async function readEncryptedSetting<T>(db: Db, secrets: Deps["secrets"], key: string): Promise<T | null> {
  const settings = await readSettings(db);
  const payload = settings[key];
  if (!payload) return null;
  try {
    return await decryptJson<T>(payload, secrets, db);
  } catch {
    return null;
  }
}
