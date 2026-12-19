import type { Deps } from "../deps/index.ts";
import type { Db } from "./db.ts";
import { readEncryptedSetting, readSettings, inputBudgetChars, type SettingsRow } from "./settings.ts";
import { SECTION_SCHEMAS, TEMPLATES, ValidationError, normalizeContent } from "./sites.ts";

export class AgentError extends Error {
  status: number;
  constructor(message: string, status = 502) {
    super(message);
    this.status = status;
  }
}

export function schemaGuide(): string {
  const lines = SECTION_SCHEMAS.map((section) => {
    const fields = section.fields.map((field) => {
      if (field.type === "list") {
        const items = (field.itemFields ?? []).map((item) => `${item.name}${item.required ? "*" : ""}`).join(", ");
        return `${field.name}: lista de {${items}}`;
      }
      if (field.type === "link") return `${field.name}: {label, href}`;
      return `${field.name}${field.required ? "*" : ""}`;
    });
    return `- ${section.type}: ${fields.join("; ")}`;
  });
  const templates = TEMPLATES.map((template) => `${template.id} (${template.label})`).join(", ");
  return `Modelos de site disponíveis: ${templates}.\n\nSeções permitidas (cada tipo no máximo uma vez, até 12 seções):\n${lines.join("\n")}\n\nFormato de resposta: {"sections":[{"type":"hero",...}]}. Não inclua HTML, scripts ou texto fora do JSON.`;
}

export function prepareBriefing(text: string, settings: SettingsRow): string {
  const budget = inputBudgetChars(settings);
  const prompt = String(settings.agent_system_prompt ?? "");
  const max = Math.max(200, budget - prompt.length - schemaGuide().length - 400);
  const clean = text.trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max);
  const atWord = cut.replace(/\s+\S*$/, "");
  return `${atWord || cut}…`;
}

function extractJson(content: string): unknown {
  const withoutFence = content.replace(/```(?:json)?/gi, "").replace(/```/g, "").trim();
  const start = withoutFence.indexOf("{");
  const end = withoutFence.lastIndexOf("}");
  if (start < 0 || end <= start) throw new ValidationError("A IA não retornou um objeto JSON.");
  try {
    return JSON.parse(withoutFence.slice(start, end + 1));
  } catch {
    throw new ValidationError("A IA retornou um JSON inválido.");
  }
}

interface ProviderPayload {
  choices?: { message?: { content?: unknown } }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
}

async function recordUsage(
  db: Db,
  input: { siteId: string; provider: string; model: string; prompt: number; completion: number; total: number; ok: boolean; error?: string },
): Promise<void> {
  try {
    await db.query(
      `INSERT INTO agent_usage (site_id, provider, model, prompt_tokens, completion_tokens, total_tokens, ok, error, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      input.siteId,
      input.provider.slice(0, 120),
      input.model.slice(0, 120),
      Math.max(0, Math.floor(input.prompt)),
      Math.max(0, Math.floor(input.completion)),
      Math.max(0, Math.floor(input.total)),
      input.ok ? 1 : 0,
      String(input.error ?? "").slice(0, 500),
      Date.now(),
    );
  } catch (e) {
    console.error("Não foi possível registrar o uso do agente:", e);
  }
}

export async function generateSiteContent(
  deps: Deps,
  db: Db,
  siteId: string,
  briefingInput: string,
): Promise<{ sections: Record<string, unknown>[] }> {
  const settings = await readSettings(db);
  if (!settings.ai_api_key_enc) {
    throw new AgentError("Conecte uma IA em IA e contexto antes de gerar conteúdo.", 400);
  }
  let apiKey: string | null = null;
  try {
    apiKey = await readEncryptedSetting<string>(db, deps.secrets, "ai_api_key_enc");
  } catch {
    apiKey = null;
  }
  if (!apiKey) {
    throw new AgentError("Não foi possível ler a chave de IA. Confira o FACTORY_MASTER_KEY do Worker.", 400);
  }

  const briefing = prepareBriefing(briefingInput, settings);
  if (!briefing) throw new AgentError("Escreva um briefing antes de gerar o conteúdo.", 400);

  const base = String(settings.ai_base_url).replace(/\/+$/, "");
  let provider = "";
  try {
    provider = new URL(base).hostname;
  } catch {
    provider = base;
  }
  const system = `${settings.agent_system_prompt}\n\n${schemaGuide()}`;
  const user = `Crie o conteúdo de um site em português do Brasil a partir do briefing abaixo. Use apenas os tipos de seção permitidos.\n\nBriefing:\n${briefing}`;
  const model = String(settings.ai_model);

  let response: Response;
  try {
    response = await deps.http.fetch(`${base}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
        temperature: Number(settings.agent_temperature) || 0.7,
        max_tokens: Number(settings.agent_max_output_tokens) || 1800,
        response_format: { type: "json_object" },
      }),
    });
  } catch {
    await recordUsage(db, { siteId, provider, model, prompt: 0, completion: 0, total: 0, ok: false, error: "network" });
    throw new AgentError("Não foi possível conectar ao provedor de IA. Confira a URL e tente novamente.", 502);
  }

  if (!response.ok) {
    await recordUsage(db, { siteId, provider, model, prompt: 0, completion: 0, total: 0, ok: false, error: `HTTP ${response.status}` });
    throw new AgentError(`O provedor de IA recusou a geração (HTTP ${response.status}). Confira a chave, o modelo e os créditos.`, 502);
  }

  let payload: ProviderPayload;
  try {
    payload = (await response.json()) as ProviderPayload;
  } catch {
    await recordUsage(db, { siteId, provider, model, prompt: 0, completion: 0, total: 0, ok: false, error: "invalid_json" });
    throw new AgentError("O provedor de IA retornou uma resposta inválida.", 502);
  }

  const usage = payload.usage ?? {};
  const promptTokens = Number(usage.prompt_tokens) || 0;
  const completionTokens = Number(usage.completion_tokens) || 0;
  const totalTokens = Number(usage.total_tokens) || promptTokens + completionTokens;
  const content = payload.choices?.[0]?.message?.content;
  if (typeof content !== "string" || !content.trim()) {
    await recordUsage(db, { siteId, provider, model, prompt: promptTokens, completion: completionTokens, total: totalTokens, ok: false, error: "empty_response" });
    throw new AgentError("A IA não retornou conteúdo. Tente novamente com um briefing mais específico.", 502);
  }

  let normalized;
  try {
    const parsed = extractJson(content);
    normalized = normalizeContent(parsed);
  } catch (e) {
    const message = e instanceof ValidationError ? e.message : "A resposta da IA não pôde ser validada.";
    await recordUsage(db, { siteId, provider, model, prompt: promptTokens, completion: completionTokens, total: totalTokens, ok: false, error: message });
    throw new AgentError(`A IA respondeu em um formato inválido: ${message}`, 502);
  }

  await recordUsage(db, {
    siteId, provider, model,
    prompt: promptTokens, completion: completionTokens, total: totalTokens,
    ok: true,
  });
  return normalized;
}
