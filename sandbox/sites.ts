import { cleanSlug, safeHttpUrl, safeHref } from "./utils.ts";

export class ValidationError extends Error {}

export const RESERVED_SLUGS = new Set([
  "admin", "api", "setup", "assets", "auth", "s", "preview", "healthz",
  "favicon.ico", "robots.txt", "sitemap.xml",
]);

export function validateSlug(input: unknown): string {
  const slug = cleanSlug(input);
  if (slug.length < 2 || slug.length > 60) throw new ValidationError("O endereço (slug) deve ter de 2 a 60 caracteres.");
  if (!/^[a-z0-9][a-z0-9-]*[a-z0-9]$/.test(slug)) {
    throw new ValidationError("Use apenas letras minúsculas, números e hífen no endereço (slug).");
  }
  if (RESERVED_SLUGS.has(slug)) throw new ValidationError(`O endereço "${slug}" é reservado pelo sistema. Escolha outro.`);
  return slug;
}

const HEX = /^#[0-9a-fA-F]{6}$/;

export const DEFAULT_THEME = {
  primary: "#2563eb",
  surface: "#f8fafc",
  background: "#ffffff",
  text: "#0f172a",
  accent: "#f59e0b",
};

export interface SiteSeo {
  title: string;
  description: string;
  keywords: string;
  author: string;
  language: string;
  robots: string;
  canonical: string;
  ogImage: string;
  siteUrl: string;
  twitterHandle: string;
}

export interface SiteAgent {
  enabled: boolean;
  name: string;
  greeting: string;
  allowedTopics: string;
  blockedTopics: string;
  refusal: string;
  suggestions: string[];
}

export const IRIS_REFUSAL =
  "Não falo qualquer coisa. Eu sou a Íris, uma IA que apresenta o Mateus Moutinho, e só afirmo o que está nos meus arquivos. Se a informação não estiver lá, eu digo que não sei e não invento.\n\nPosso falar da carreira dele, dos projetos, da stack, dos serviços que ele oferece e de curiosidades como gostos e música.\n\nHá coisas que eu não faço:\n\nCitar nomes de sócios, colegas ou clientes, salvo exceções autorizadas.\nDar nota numérica às habilidades dele.\nFalar de política, religião, família, relacionamentos, endereço ou documentos.\nInventar preços ou políticas.\nO que você quer saber sobre ele?";

export const DEFAULT_AGENT: SiteAgent = {
  enabled: false,
  name: "Agente",
  greeting: "Olá! Sou o agente deste site. Posso responder com base no conteúdo publicado aqui.",
  allowedTopics: "o conteúdo deste site",
  blockedTopics:
    "assuntos fora do conteúdo do site, dados pessoais sensíveis, política, religião, família, relacionamentos, endereço, documentos, preços ou políticas inventados",
  refusal: "Não tenho essa informação no conteúdo deste site e não vou inventar. Posso responder apenas sobre o que está publicado aqui.",
  suggestions: [],
};

const AGENT_LIMITS = { name: 60, greeting: 500, allowedTopics: 500, blockedTopics: 500, refusal: 1800 };

export function normalizeAgent(input: unknown): SiteAgent {
  const raw = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const out: SiteAgent = { ...DEFAULT_AGENT, suggestions: [] };
  if (raw.enabled !== undefined) out.enabled = raw.enabled === true || raw.enabled === "1" || raw.enabled === 1;
  for (const key of Object.keys(AGENT_LIMITS) as (keyof typeof AGENT_LIMITS)[]) {
    const value = raw[key];
    if (value === undefined || value === null) continue;
    if (typeof value !== "string") throw new ValidationError(`O campo do agente "${key}" precisa ser texto.`);
    const clean = value.trim();
    if (clean.length > AGENT_LIMITS[key]) {
      throw new ValidationError(`O campo do agente "${key}" passou do limite de ${AGENT_LIMITS[key]} caracteres.`);
    }
    out[key] = clean;
  }
  if (!out.name) out.name = DEFAULT_AGENT.name;
  if (raw.suggestions !== undefined && raw.suggestions !== null) {
    if (!Array.isArray(raw.suggestions)) throw new ValidationError("As sugestões do agente precisam ser uma lista.");
    out.suggestions = raw.suggestions.slice(0, 6).map((item) => {
      if (typeof item !== "string") throw new ValidationError("Cada sugestão do agente precisa ser texto.");
      return item.trim().slice(0, 120);
    }).filter(Boolean);
  }
  return out;
}

export const DEFAULT_SEO: SiteSeo = {
  title: "",
  description: "",
  keywords: "",
  author: "",
  language: "pt-BR",
  robots: "index, follow",
  canonical: "",
  ogImage: "",
  siteUrl: "",
  twitterHandle: "",
};

const SEO_LIMITS: Record<keyof SiteSeo, number> = {
  title: 120,
  description: 320,
  keywords: 300,
  author: 120,
  language: 20,
  robots: 80,
  canonical: 500,
  ogImage: 1000,
  siteUrl: 500,
  twitterHandle: 60,
};

export function normalizeSeo(input: unknown): SiteSeo {
  const raw = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const out: SiteSeo = { ...DEFAULT_SEO };
  for (const key of Object.keys(DEFAULT_SEO) as (keyof SiteSeo)[]) {
    const value = raw[key];
    if (value === undefined || value === null) continue;
    if (typeof value !== "string") throw new ValidationError(`O campo de SEO "${key}" precisa ser texto.`);
    const clean = value.trim();
    if (clean.length > SEO_LIMITS[key]) {
      throw new ValidationError(`O campo de SEO "${key}" passou do limite de ${SEO_LIMITS[key]} caracteres.`);
    }
    if (key === "canonical" || key === "ogImage" || key === "siteUrl") {
      if (!clean) {
        out[key] = "";
        continue;
      }
      const safe = safeHttpUrl(clean);
      if (!safe) throw new ValidationError(`O campo de SEO "${key}" deve ser uma URL http(s) válida.`);
      out[key] = safe;
      continue;
    }
    if (key === "language") {
      if (clean && !/^[A-Za-z]{2,8}(-[A-Za-z0-9]{2,8})*$/.test(clean)) {
        throw new ValidationError('O idioma de SEO deve usar o formato de idioma, como "pt-BR" ou "en".');
      }
      out.language = clean || DEFAULT_SEO.language;
      continue;
    }
    if (key === "robots") {
      out.robots = clean || DEFAULT_SEO.robots;
      continue;
    }
    out[key] = clean;
  }
  return out;
}

const THEME_LABELS: Record<string, string> = {
  primary: "cor primária",
  surface: "cor de superfície",
  background: "cor de fundo",
  text: "cor do texto",
  accent: "cor de destaque",
};

export function normalizeTheme(input: unknown) {
  const raw = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const theme: Record<string, string> = { ...DEFAULT_THEME };
  for (const key of Object.keys(DEFAULT_THEME)) {
    const value = raw[key];
    if (value === undefined || value === null || value === "") continue;
    if (typeof value !== "string" || !HEX.test(value.trim())) {
      throw new ValidationError(`A ${THEME_LABELS[key]} deve estar no formato hexadecimal #rrggbb.`);
    }
    theme[key] = value.trim().toLowerCase();
  }
  return theme as typeof DEFAULT_THEME;
}

type FieldKind = "text" | "textarea" | "url" | "email" | "link";

export interface FieldSchema {
  name: string;
  label: string;
  type: FieldKind | "list";
  max?: number;
  required?: boolean;
  itemFields?: { name: string; label: string; type: FieldKind; max?: number; required?: boolean }[];
  itemLabel?: string;
}

export interface SectionSchema {
  type: string;
  label: string;
  description: string;
  fields: FieldSchema[];
}

export const SECTION_SCHEMAS: SectionSchema[] = [
  {
    type: "hero",
    label: "Abertura (Hero)",
    description: "Primeira dobra do site com título, chamada e botões.",
    fields: [
      { name: "eyebrow", label: "Sobretítulo", type: "text", max: 120 },
      { name: "title", label: "Título", type: "text", max: 200, required: true },
      { name: "subtitle", label: "Subtítulo", type: "textarea", max: 600 },
      { name: "primaryCta", label: "Botão principal", type: "link" },
      { name: "secondaryCta", label: "Botão secundário", type: "link" },
      { name: "image", label: "Imagem (URL https)", type: "url" },
      { name: "imageAlt", label: "Texto alternativo da imagem", type: "text", max: 200 },
      { name: "terminal", label: "Terminal (uma linha por linha)", type: "textarea", max: 1000 },
    ],
  },
  {
    type: "stats",
    label: "Indicadores",
    description: "Números e marcos em destaque.",
    fields: [
      { name: "title", label: "Título", type: "text", max: 200 },
      { name: "subtitle", label: "Subtítulo", type: "text", max: 300 },
      {
        name: "items", label: "Indicadores", type: "list", itemLabel: "indicador",
        itemFields: [
          { name: "value", label: "Valor", type: "text", max: 24, required: true },
          { name: "label", label: "Rótulo", type: "text", max: 80, required: true },
          { name: "note", label: "Nota", type: "textarea", max: 200 },
        ],
      },
    ],
  },
  {
    type: "stack",
    label: "Temas e tecnologias",
    description: "Temas, ferramentas e tecnologias de atuação.",
    fields: [
      { name: "title", label: "Título", type: "text", max: 200 },
      {
        name: "items", label: "Temas", type: "list", itemLabel: "tema",
        itemFields: [
          { name: "name", label: "Nome", type: "text", max: 60, required: true },
        ],
      },
    ],
  },
  {
    type: "index",
    label: "Índice",
    description: "Lista numerada de atalhos para as seções e temas do site.",
    fields: [
      { name: "title", label: "Título", type: "text", max: 200 },
      {
        name: "items", label: "Itens", type: "list", itemLabel: "item",
        itemFields: [
          { name: "num", label: "Número", type: "text", max: 4 },
          { name: "title", label: "Título", type: "text", max: 120, required: true },
          { name: "description", label: "Descrição", type: "textarea", max: 240 },
          { name: "href", label: "Link interno ou externo (ex.: #servicos)", type: "text", max: 500 },
        ],
      },
    ],
  },
  {
    type: "experience",
    label: "Carreira / experiência",
    description: "Trajetória profissional em formato de linha do tempo.",
    fields: [
      { name: "title", label: "Título", type: "text", max: 200, required: true },
      { name: "subtitle", label: "Subtítulo", type: "text", max: 300 },
      {
        name: "items", label: "Experiências", type: "list", itemLabel: "experiência",
        itemFields: [
          { name: "period", label: "Período", type: "text", max: 60 },
          { name: "role", label: "Cargo", type: "text", max: 160, required: true },
          { name: "company", label: "Empresa", type: "text", max: 160 },
          { name: "description", label: "Descrição", type: "textarea", max: 1000 },
        ],
      },
    ],
  },
  {
    type: "projects",
    label: "Projetos / open source",
    description: "Projetos, produtos e contribuições open source.",
    fields: [
      { name: "title", label: "Título", type: "text", max: 200, required: true },
      { name: "subtitle", label: "Subtítulo", type: "text", max: 300 },
      {
        name: "items", label: "Projetos", type: "list", itemLabel: "projeto",
        itemFields: [
          { name: "name", label: "Nome", type: "text", max: 160, required: true },
          { name: "description", label: "Descrição", type: "textarea", max: 1000 },
          { name: "tag", label: "Tag", type: "text", max: 80 },
          { name: "link", label: "Link (URL https)", type: "url" },
        ],
      },
    ],
  },
  {
    type: "now",
    label: "Agora / em andamento",
    description: "Destaque sobre o que está em andamento no momento.",
    fields: [
      { name: "title", label: "Título", type: "text", max: 200, required: true },
      { name: "text", label: "Texto", type: "textarea", max: 1200, required: true },
      { name: "link", label: "Link", type: "link" },
    ],
  },
  {
    type: "services",
    label: "Serviços",
    description: "Lista de serviços com título e descrição.",
    fields: [
      { name: "title", label: "Título", type: "text", max: 200, required: true },
      { name: "subtitle", label: "Subtítulo", type: "text", max: 300 },
      {
        name: "items", label: "Serviços", type: "list", itemLabel: "serviço",
        itemFields: [
          { name: "title", label: "Nome", type: "text", max: 160, required: true },
          { name: "description", label: "Descrição", type: "textarea", max: 1000 },
        ],
      },
    ],
  },
  {
    type: "features",
    label: "Diferenciais",
    description: "Lista de diferenciais ou benefícios.",
    fields: [
      { name: "title", label: "Título", type: "text", max: 200, required: true },
      { name: "subtitle", label: "Subtítulo", type: "text", max: 300 },
      {
        name: "items", label: "Diferenciais", type: "list", itemLabel: "diferencial",
        itemFields: [
          { name: "title", label: "Nome", type: "text", max: 160, required: true },
          { name: "description", label: "Descrição", type: "textarea", max: 1000 },
        ],
      },
    ],
  },
  {
    type: "about",
    label: "Sobre",
    description: "História, apresentação ou texto institucional.",
    fields: [
      { name: "title", label: "Título", type: "text", max: 200, required: true },
      { name: "body", label: "Texto (parágrafos separados por linha em branco)", type: "textarea", max: 4000, required: true },
      { name: "image", label: "Imagem (URL https)", type: "url" },
      { name: "imageAlt", label: "Texto alternativo da imagem", type: "text", max: 200 },
    ],
  },
  {
    type: "testimonials",
    label: "Depoimentos",
    description: "Depoimentos de clientes.",
    fields: [
      { name: "title", label: "Título", type: "text", max: 200, required: true },
      {
        name: "items", label: "Depoimentos", type: "list", itemLabel: "depoimento",
        itemFields: [
          { name: "quote", label: "Depoimento", type: "textarea", max: 1000, required: true },
          { name: "author", label: "Autor", type: "text", max: 160, required: true },
          { name: "role", label: "Cargo/empresa", type: "text", max: 160 },
        ],
      },
    ],
  },
  {
    type: "faq",
    label: "Perguntas frequentes",
    description: "Perguntas e respostas.",
    fields: [
      { name: "title", label: "Título", type: "text", max: 200, required: true },
      {
        name: "items", label: "Perguntas", type: "list", itemLabel: "pergunta",
        itemFields: [
          { name: "question", label: "Pergunta", type: "text", max: 240, required: true },
          { name: "answer", label: "Resposta", type: "textarea", max: 2000, required: true },
        ],
      },
    ],
  },
  {
    type: "cta",
    label: "Chamada final",
    description: "Faixa com chamada para ação.",
    fields: [
      { name: "title", label: "Título", type: "text", max: 200, required: true },
      { name: "text", label: "Texto", type: "textarea", max: 800 },
      { name: "button", label: "Botão", type: "link" },
    ],
  },
  {
    type: "contact",
    label: "Contato",
    description: "Dados de contato e horário.",
    fields: [
      { name: "title", label: "Título", type: "text", max: 200, required: true },
      { name: "text", label: "Texto", type: "textarea", max: 800 },
      { name: "email", label: "E-mail", type: "email", max: 200 },
      { name: "phone", label: "Telefone/WhatsApp", type: "text", max: 80 },
      { name: "address", label: "Endereço", type: "text", max: 240 },
      { name: "hours", label: "Horário", type: "text", max: 160 },
    ],
  },
];

const SCHEMA_BY_TYPE = new Map(SECTION_SCHEMAS.map((schema) => [schema.type, schema]));

function text(value: unknown, name: string, max: number): string {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string" && typeof value !== "number") throw new ValidationError(`O campo "${name}" precisa ser texto.`);
  const clean = String(value).trim();
  if (clean.length > max) throw new ValidationError(`O campo "${name}" passou do limite de ${max} caracteres.`);
  return clean;
}

function requiredText(value: unknown, name: string, max: number): string {
  const clean = text(value, name, max);
  if (!clean) throw new ValidationError(`Preencha o campo obrigatório "${name}".`);
  return clean;
}

function link(value: unknown, name: string): { label: string; href: string } | null | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "object") throw new ValidationError(`O campo "${name}" precisa ter rótulo e link.`);
  const raw = value as Record<string, unknown>;
  const label = text(raw.label, `${name} (rótulo)`, 80);
  const hrefRaw = text(raw.href, `${name} (link)`, 500);
  if (!label && !hrefRaw) return undefined;
  if (!label) throw new ValidationError(`Informe o rótulo do campo "${name}".`);
  const href = safeHref(hrefRaw);
  if (hrefRaw && href === "#" && hrefRaw !== "#") throw new ValidationError(`O link do campo "${name}" não é permitido.`);
  return { label, href: hrefRaw || "#" };
}

function imageUrl(value: unknown, name: string): string {
  const raw = text(value, name, 1000);
  if (!raw) return "";
  const safe = safeHttpUrl(raw);
  if (!safe) throw new ValidationError(`O campo "${name}" deve ser uma URL http(s) válida.`);
  return safe;
}

function emailField(value: unknown, name: string): string {
  const raw = text(value, name, 200);
  if (!raw) return "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw)) throw new ValidationError(`O campo "${name}" precisa ser um e-mail válido.`);
  return raw;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

const DYNAMIC_LIMITS = {
  maxSections: 12,
  maxDepth: 5,
  maxKeys: 40,
  maxList: 50,
  maxString: 4000,
  maxSectionChars: 30000,
  maxContentChars: 120000,
};

const DYNAMIC_KEY_RE = /^[A-Za-z_][A-Za-z0-9_-]{0,47}$/;
const DYNAMIC_TYPE_RE = /^[a-z0-9][a-z0-9_-]{0,47}$/;
const IMAGE_KEYS = new Set(["image", "imageurl", "img", "src", "photo", "avatar", "icon", "logo", "ogimage"]);
const LINK_KEYS = new Set(["href", "link", "url", "action", "cta"]);

function sanitizeDynamicString(value: string, label: string, key?: string): string {
  const clean = value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").trim();
  if (clean.length > DYNAMIC_LIMITS.maxString) {
    throw new ValidationError(`O campo "${label}" passou do limite de ${DYNAMIC_LIMITS.maxString} caracteres.`);
  }
  const lower = String(key ?? "").toLowerCase();
  if (!clean) return "";
  if (IMAGE_KEYS.has(lower)) {
    const safe = safeHttpUrl(clean);
    if (!safe) throw new ValidationError(`O campo "${label}" deve ser uma URL http(s) válida.`);
    return safe;
  }
  if (LINK_KEYS.has(lower)) {
    const safe = safeHref(clean);
    if (safe === "#" && clean !== "#" && /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(clean)) {
      throw new ValidationError(`O link do campo "${label}" não é permitido.`);
    }
    return /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(clean) || clean.startsWith("/") || clean.startsWith("#") ? safe : clean;
  }
  return clean;
}

function sanitizeDynamicValue(value: unknown, label: string, depth = 0, key?: string): unknown {
  if (value === undefined || value === null) return undefined;
  if (typeof value === "string") return sanitizeDynamicString(value, label, key);
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new ValidationError(`O campo "${label}" precisa ser um número válido.`);
    return value;
  }
  if (typeof value === "boolean") return value;
  if (Array.isArray(value)) {
    if (value.length > DYNAMIC_LIMITS.maxList) {
      throw new ValidationError(`A lista "${label}" pode ter no máximo ${DYNAMIC_LIMITS.maxList} itens.`);
    }
    if (depth >= DYNAMIC_LIMITS.maxDepth) {
      throw new ValidationError(`O campo "${label}" passou do limite de aninhamento.`);
    }
    const out: unknown[] = [];
    value.forEach((item, index) => {
      const clean = sanitizeDynamicValue(item, `${label} (item ${index + 1})`, depth + 1);
      if (clean !== undefined) out.push(clean);
    });
    return out;
  }
  if (isPlainObject(value)) {
    if (depth >= DYNAMIC_LIMITS.maxDepth) {
      throw new ValidationError(`O campo "${label}" passou do limite de aninhamento.`);
    }
    const keys = Object.keys(value).filter((name) => value[name] !== undefined && value[name] !== null);
    if (keys.length > DYNAMIC_LIMITS.maxKeys) {
      throw new ValidationError(`O campo "${label}" passou do limite de ${DYNAMIC_LIMITS.maxKeys} propriedades.`);
    }
    const out: Record<string, unknown> = {};
    for (const name of keys) {
      if (!DYNAMIC_KEY_RE.test(name)) {
        throw new ValidationError(`O nome de campo "${name}" em "${label}" é inválido. Use letras, números, hífen e sublinhado.`);
      }
      const clean = sanitizeDynamicValue(value[name], `${label}.${name}`, depth + 1, name);
      if (clean !== undefined) out[name] = clean;
    }
    return out;
  }
  throw new ValidationError(`O campo "${label}" tem um tipo de valor não suportado.`);
}

function sanitizeExtraFields(
  raw: Record<string, unknown>,
  target: Record<string, unknown>,
  declared: Set<string>,
  label: string,
): void {
  for (const key of Object.keys(raw)) {
    if (key === "type" || declared.has(key)) continue;
    const clean = sanitizeDynamicValue(raw[key], `${label}.${key}`, 0, key);
    if (clean !== undefined) target[key] = clean;
  }
}

function normalizeList(value: unknown, schema: FieldSchema): Record<string, unknown>[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) throw new ValidationError(`O campo "${schema.label}" precisa ser uma lista.`);
  if (value.length > 20) throw new ValidationError(`A lista "${schema.label}" pode ter no máximo 20 itens.`);
  const fields = schema.itemFields ?? [];
  const declared = new Set(fields.map((field) => field.name));
  return value.map((item, index) => {
    if (!item || typeof item !== "object") throw new ValidationError(`O item ${index + 1} de "${schema.label}" é inválido.`);
    const raw = item as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const field of fields) {
      const label = `${field.label} (item ${index + 1})`;
      const max = field.max ?? 1000;
      let parsed: string;
      if (field.type === "url") parsed = imageUrl(raw[field.name], label);
      else if (field.type === "email") parsed = emailField(raw[field.name], label);
      else if (field.required) parsed = requiredText(raw[field.name], label, max);
      else parsed = text(raw[field.name], label, max);
      out[field.name] = parsed;
    }
    sanitizeExtraFields(raw, out, declared, `${schema.label} (item ${index + 1})`);
    return out;
  });
}

export function normalizeSections(input: unknown): Record<string, unknown>[] {
  if (!Array.isArray(input)) throw new ValidationError("O conteúdo do site precisa ter uma lista de seções.");
  if (input.length > DYNAMIC_LIMITS.maxSections) {
    throw new ValidationError(`O site pode ter no máximo ${DYNAMIC_LIMITS.maxSections} seções.`);
  }
  const seenKnown = new Set<string>();
  const sections: Record<string, unknown>[] = [];
  for (const item of input) {
    if (!isPlainObject(item)) throw new ValidationError("Seção inválida no conteúdo do site.");
    const raw = item;
    const type = String(raw.type ?? "").trim().toLowerCase().replace(/\s+/g, "-");
    if (!type || !DYNAMIC_TYPE_RE.test(type)) {
      throw new ValidationError("Tipo de seção inválido. Use letras minúsculas, números, hífen ou sublinhado.");
    }
    const schema = SCHEMA_BY_TYPE.get(type);
    const out: Record<string, unknown> = { type };
    if (!schema) {
      // Seções personalizadas (inclusive geradas por IA) têm estrutura livre,
      // mas todos os campos passam pelo saneamento com limites seguros.
      const sanitized = sanitizeDynamicValue(raw, `Seção "${type}"`);
      if (!isPlainObject(sanitized)) throw new ValidationError(`Seção "${type}" inválida.`);
      delete sanitized.type;
      Object.assign(out, sanitized);
      if (JSON.stringify(out).length > DYNAMIC_LIMITS.maxSectionChars) {
        throw new ValidationError(`A seção "${type}" passou do limite de ${DYNAMIC_LIMITS.maxSectionChars} caracteres.`);
      }
      sections.push(out);
      continue;
    }
    if (seenKnown.has(type)) throw new ValidationError(`A seção "${schema.label}" só pode aparecer uma vez no site.`);
    seenKnown.add(type);
    const declared = new Set(schema.fields.map((field) => field.name));
    for (const field of schema.fields) {
      const value = raw[field.name];
      const max = field.max ?? 500;
      if (field.type === "list") out[field.name] = normalizeList(value, field);
      else if (field.type === "link") out[field.name] = link(value, field.label) ?? undefined;
      else if (field.type === "url") out[field.name] = imageUrl(value, field.label);
      else if (field.type === "email") out[field.name] = emailField(value, field.label);
      else if (field.required) out[field.name] = requiredText(value, field.label, max);
      else out[field.name] = text(value, field.label, max);
    }
    sanitizeExtraFields(raw, out, declared, `Seção "${schema.label}"`);
    if (JSON.stringify(out).length > DYNAMIC_LIMITS.maxSectionChars) {
      throw new ValidationError(`A seção "${schema.label}" passou do limite de ${DYNAMIC_LIMITS.maxSectionChars} caracteres.`);
    }
    sections.push(out);
  }
  return sections;
}

export function normalizeContent(input: unknown): { sections: Record<string, unknown>[] } {
  const raw = input && typeof input === "object" ? (input as Record<string, unknown>) : {};
  const sections = normalizeSections(raw.sections);
  if (JSON.stringify(sections).length > DYNAMIC_LIMITS.maxContentChars) {
    throw new ValidationError(`O conteúdo do site passou do limite de ${DYNAMIC_LIMITS.maxContentChars} caracteres.`);
  }
  return { sections };
}

const CONTACT = {
  title: "Vamos conversar",
  text: "Respondemos em até um dia útil.",
  email: "contato@exemplo.com",
  phone: "+55 11 99999-0000",
  address: "São Paulo, SP",
  hours: "Segunda a sexta, das 9h às 18h",
};

export const TEMPLATES = [
  { id: "editorial", label: "Consultoria editorial", onePage: true },
  { id: "mateus", label: "Site pessoal (Mateus Moutinho)", onePage: true },
  { id: "consultoria", label: "Consultoria", onePage: true },
  { id: "landing", label: "Landing page", onePage: true },
  { id: "portfolio", label: "Portfólio", onePage: true },
  { id: "catalogo", label: "Catálogo de serviços", onePage: true },
  { id: "dinamico", label: "Site dinâmico (estrutura livre)", onePage: true },
];

export function templateContent(template: string) {
  const palette = {
    primary: "#2563eb", surface: "#f8fafc", background: "#ffffff", text: "#0f172a", accent: "#f59e0b",
  };
  if (template === "portfolio") {
    return {
      theme: { ...palette, primary: "#7c3aed", accent: "#06b6d4" },
      content: {
        sections: [
          { type: "hero", eyebrow: "Portfólio", title: "Projetos que unem design e resultado", subtitle: "Conheça uma seleção de trabalhos e vamos conversar sobre a sua ideia.", primaryCta: { label: "Solicitar orçamento", href: "#contato" }, secondaryCta: { label: "Sobre mim", href: "#sobre" } },
          { type: "about", title: "Sobre", body: "Trabalho com criação de marcas, sites e experiências digitais para negócios de diferentes tamanhos.\n\nCada projeto começa pela escuta e termina em uma entrega que representa de verdade quem você é." },
          { type: "services", title: "O que eu faço", subtitle: "Serviços sob medida para o seu momento.", items: [{ title: "Identidade visual", description: "Logo, paleta de cores e aplicações." }, { title: "Sites e landing pages", description: "Páginas rápidas, responsivas e fáceis de atualizar." }] },
          { type: "contact", ...CONTACT },
        ],
      },
    };
  }
  if (template === "landing") {
    return {
      theme: { ...palette, primary: "#dc2626", accent: "#f59e0b" },
      content: {
        sections: [
          { type: "hero", eyebrow: "Oferta especial", title: "Uma solução simples para o seu problema", subtitle: "Apresente sua oferta em poucos segundos e leve o visitante direto para a ação.", primaryCta: { label: "Quero saber mais", href: "#contato" }, secondaryCta: { label: "Ver benefícios", href: "#diferenciais" } },
          { type: "features", title: "Por que escolher", subtitle: "Pontos que fazem a diferença no seu dia a dia.", items: [{ title: "Rápido de começar", description: "Sem burocracia e sem etapas desnecessárias." }, { title: "Atendimento próximo", description: "Você fala com quem entende do assunto." }, { title: "Resultado claro", description: "Foco no que realmente importa para você." }] },
          { type: "cta", title: "Pronto para começar?", text: "Fale com a nossa equipe e receba uma proposta personalizada.", button: { label: "Falar agora", href: "#contato" } },
          { type: "contact", ...CONTACT },
        ],
      },
    };
  }
  if (template === "catalogo") {
    return {
      theme: { ...palette, primary: "#0e7490", accent: "#f59e0b" },
      content: {
        sections: [
          { type: "hero", eyebrow: "Catálogo de serviços", title: "Soluções para o seu negócio", subtitle: "Conheça os serviços disponíveis e solicite um orçamento sem compromisso.", primaryCta: { label: "Pedir orçamento", href: "#contato" }, secondaryCta: { label: "Ver serviços", href: "#servicos" } },
          { type: "services", title: "Serviços disponíveis", subtitle: "Escolha o que mais combina com a sua necessidade.", items: [{ title: "Consultoria inicial", description: "Diagnóstico rápido com recomendações práticas." }, { title: "Plano personalizado", description: "Um plano detalhado conforme os seus objetivos." }, { title: "Acompanhamento", description: "Suporte contínuo para implementar as melhorias." }] },
          { type: "faq", title: "Perguntas frequentes", items: [{ question: "Como funciona o atendimento?", answer: "Atendemos online e presencialmente, com agendamento prévio." }, { question: "Quanto tempo leva?", answer: "Depende do escopo; informamos o prazo na proposta." }] },
          { type: "contact", ...CONTACT },
        ],
      },
    };
  }
  if (template === "dinamico") {
    return {
      theme: {
        primary: "#f97316",
        surface: "#141416",
        background: "#050506",
        text: "#f5f5f4",
        accent: "#fbbf24",
      },
      content: normalizeContent({
        sections: [
          {
            type: "hero",
            eyebrow: "Site dinâmico",
            title: "Um site feito do zero, do seu jeito",
            subtitle: "Estrutura livre: peça à IA para criar ou reescrever qualquer bloco, campo ou visual.",
            primaryCta: { label: "Falar com a IA", href: "#contato" },
            secondaryCta: { label: "Ver o que é possível", href: "#recursos" },
          },
          {
            type: "recursos",
            title: "Estrutura livre",
            subtitle: "Seções personalizadas podem ter qualquer combinação de textos, listas, links e imagens.",
            items: [
              { title: "Seções sob medida", description: "Crie tipos próprios de seção ou edite os blocos prontos." },
              { title: "Edição completa", description: "Tudo o que a IA criar aparece no editor para ajustar." },
              { title: "Publicação em um clique", description: "Prévia ao vivo antes de publicar o site." },
            ],
          },
          { type: "contact", ...CONTACT },
        ],
      }),
    };
  }
  if (template === "mateus") {
    return {
      theme: {
        primary: "#a493ff",
        surface: "#131315",
        background: "#0a0a0b",
        text: "#f2efe9",
        accent: "#4be3c9",
      },
      seo: {
        title: "Mateus Moutinho — Backend Developer",
        description:
          "Mateus Moutinho, backend developer focused on sandboxes and AI agents. Career, open source projects, services and contact.",
        keywords:
          "Mateus Moutinho, backend developer, sandboxes, AI agents, Go, C, Lua, Python, LLMs, open source, Agnos, Emissário, OUI",
        author: "Mateus Moutinho",
        language: "en",
        robots: "index, follow",
        canonical: "",
        ogImage: "",
        siteUrl: "https://site.mateusmoutinho.com.br",
        twitterHandle: "",
      } satisfies SiteSeo,
      agent: {
        enabled: true,
        name: "Iris",
        greeting:
          "Olá, eu sou a Iris, a agente de IA do Mateus — pergunte sobre os serviços, os projetos ou a carreira dele.",
        allowedTopics:
          "carreira, projetos, stack, serviços que ele oferece, gostos, música e demais curiosidades presentes nos arquivos do site",
        blockedTopics:
          "citar nomes de sócios, colegas ou clientes salvo exceções autorizadas; dar nota numérica às habilidades dele; falar de política, religião, família, relacionamentos, endereço ou documentos; inventar preços ou políticas",
        refusal: IRIS_REFUSAL,
        suggestions: [
          "Que serviços o Mateus oferece?",
          "O que é o Agnos?",
          "Fale sobre a carreira do Mateus",
          "Como entro em contato?",
        ],
      } satisfies SiteAgent,
      content: {
        sections: [
          {
            type: "hero",
            eyebrow: "Backend · Sandboxes · AI Agents",
            title: "Mateus Moutinho",
            subtitle:
              "Backend developer focused on sandboxes and AI agents. I also work on infrastructure and front-end.",
            primaryCta: { label: "Talk to Iris", href: "#contato" },
            secondaryCta: { label: "See services", href: "#servicos" },
            terminal:
              "~ whoami\nmateus moutinho · backend dev\n~ ls projects/\nagnos/  emissario/  cwebstudio/  darwin/\n~ cd projects/agnos && agnos build\n→ verify · regenerate · go build\n✓ build ok",
          },
          {
            type: "stack",
            title: "Technologies and topics",
            items: [
              { name: "C" },
              { name: "Lua" },
              { name: "Go" },
              { name: "Python" },
              { name: "AI Agents" },
              { name: "LLMs" },
              { name: "Sandboxes" },
              { name: "AWS Lambda" },
              { name: "PostgreSQL" },
              { name: "WebAssembly" },
              { name: "Cryptography" },
              { name: "Back-office automation" },
            ],
          },
          {
            type: "stats",
            title: "By the numbers",
            items: [
              { value: "6+", label: "Open source projects", note: "CWebStudio, Darwin, VibeScript and more, at OUI." },
              { value: "4", label: "Everyday languages", note: "C · Lua · Go · Python" },
              { value: "2", label: "Products in the works", note: "Agnos and Emissário." },
              { value: "3", label: "Service formats", note: "Chatbots, back-office, POCs and MVPs." },
            ],
          },
          {
            type: "index",
            title: "Index",
            items: [
              { num: "01", title: "Career", description: "Omnijus, OUI and what comes next", href: "#carreira" },
              { num: "02", title: "Open Source Projects", description: "Libraries and runtimes in C and Lua", href: "#projetos" },
              { num: "03", title: "In progress", description: "Agnos and Emissário", href: "#agora" },
              { num: "04", title: "Services", description: "Chatbots, back-office, POCs and MVPs", href: "#servicos" },
              { num: "05", title: "Contact", description: "Form and direct channels", href: "#contato" },
              { num: "06", title: "AI Agent", description: "Talk to Iris", href: "#contato" },
            ],
          },
          {
            type: "experience",
            title: "Career",
            subtitle:
              "From serverless engines in Python to high-performance libraries in C and Lua — and now, tooling for sandboxes and AI agents.",
            items: [
              {
                period: "2026 — Today",
                role: "Agnos & Emissário",
                company: "Own projects",
                description:
                  "Working on stabilizing Agnos, a harness factory for building Go projects, and on Emissário, a control system for public AI agents inside a website.",
              },
              {
                period: "2024 — 2026",
                role: "Founding member",
                company: "OUI",
                description:
                  "One of the founding members of OUI, building open source programs and libraries focused on high performance and back-office automation. We built automations for banks.",
              },
              {
                period: "2021 — 2022",
                role: "Backend",
                company: "Omnijus",
                description: "Built a form and PDF generation engine using AWS Lambda, PostgreSQL and Python.",
              },
            ],
          },
          {
            type: "projects",
            title: "Open Source Projects",
            subtitle:
              "Libraries, runtimes and tools built at OUI with a focus on high performance — mostly single-file and with no external dependencies.",
            items: [
              {
                name: "CWebStudio",
                tag: "OUI Collection · 2024 — 2026",
                description:
                  "Web framework in C. A single-file library for HTTP routes, JSON and static files, with the HyDration mechanism to generate dynamic front-ends straight from C.",
                link: "https://github.com/OUIsolutions/CWebStudio",
              },
              {
                name: "DoTheWorld",
                tag: "C",
                description:
                  "Cold database with encryption, in C. File handling, atomic transactions, SHA-256 hashing and a non-relational database in a single include.",
                link: "https://github.com/OUIsolutions/DoTheWorld",
              },
              {
                name: "Darwin",
                tag: "Lua",
                description:
                  "Lua runtime for building Lua and C projects. Turns scripts into standalone executables, embeds files and mixes in native code.",
                link: "https://github.com/OUIsolutions/Darwin",
              },
              {
                name: "LuaCEmbed",
                tag: "Lua · C",
                description:
                  "A Lua wrapper that makes C interoperability easy: drive Lua from C, build libraries and evaluate code safely.",
                link: "https://github.com/OUIsolutions/LuaCEmbed",
              },
              {
                name: "VibeScript",
                tag: "Lua · LLM",
                description:
                  "A fully batteries-included Lua runtime built for LLM automations: direct model access, file operations and dependency-free executables.",
                link: "https://github.com/OUIsolutions/VibeScript",
              },
              {
                name: "BearHttpsClient",
                tag: "C",
                description:
                  "HTTPS client written in C. Lightweight and cross-platform — Windows, Linux and WebAssembly — with support for JSON, upload and download.",
                link: "https://github.com/OUIsolutions/BearHttpsClient",
              },
            ],
          },
          {
            type: "now",
            title: "Now",
            text: "Stabilizing Agnos, a harness factory for Go projects, and building Emissário, a control system for public AI agents inside a website.",
            link: { label: "See projects in progress", href: "#projetos" },
          },
          {
            type: "services",
            title: "Services",
            subtitle: "Three ways to work together, from implementing Emissário to a SaaS built from scratch.",
            items: [
              {
                title: "Chatbots with Emissário",
                description:
                  "Emissário implementation support: a public AI agent on your website, controlled by you. A complete website, with a contact form and the pages you choose. A public, GPT-style AI agent, controlled from the back-office.",
              },
              {
                title: "Back-office Applications",
                description:
                  "Internal systems that automate your business operations. Built automating back-office work for banks at OUI. Starting at R$ 2,000.",
              },
              {
                title: "POCs and MVPs",
                description:
                  "Get your idea off the ground with a proof of concept or a minimum viable product. Starting at R$ 1,500. Full SaaS, built to order: starting at R$ 15,000.",
              },
            ],
          },
          {
            type: "contact",
            title: "Contact",
            text: "Tell me what you need. I'll reply on whichever channel you prefer.",
            email: "contato@mateusmoutinho.com.br",
            phone: "+55 11 98333-1701",
            address: "GitHub: github.com/mateusmoutinho",
            hours: "English · Português",
          },
        ],
      },
    };
  }
  // Modelo editorial (e consultoria, que assume o mesmo visual editorial).
  return {
    theme: {
      primary: "#e8e3d8",
      surface: "#121214",
      background: "#0a0a0b",
      text: "#f4f2ee",
      accent: "#d7b56d",
    },
    content: {
      sections: [
        {
          type: "hero",
          eyebrow: "Consultoria técnica · Arquitetura · IA aplicada",
          title: "Clareza técnica para decisões que importam",
          subtitle: "Consultoria independente para arquitetar produtos, organizar plataformas e aplicar inteligência artificial com critério.",
          primaryCta: { label: "Conversar", href: "#contato" },
          secondaryCta: { label: "Ver serviços", href: "#servicos" },
          terminal: "$ whoami\nconsultoria técnica independente\n$ foco\narquitetura · plataforma · IA aplicada\n$ status\ndisponível para novos projetos",
        },
        {
          type: "stack",
          title: "Temas e tecnologias",
          items: [
            { name: "Arquitetura de software" },
            { name: "Cloud e plataformas" },
            { name: "IA aplicada" },
            { name: "TypeScript" },
            { name: "Dados e integrações" },
            { name: "Segurança" },
            { name: "Observabilidade" },
            { name: "Liderança técnica" },
          ],
        },
        {
          type: "stats",
          title: "Indicadores",
          subtitle: "Números representativos de uma prática focada em clareza e resultado.",
          items: [
            { value: "12+", label: "Anos de experiência", note: "Atuação em produtos digitais e plataformas críticas." },
            { value: "40+", label: "Projetos acompanhados", note: "De diagnósticos pontuais a programas de longo prazo." },
            { value: "3", label: "Frentes de trabalho", note: "Estratégia técnica, arquitetura e IA aplicada." },
          ],
        },
        {
          type: "index",
          title: "Índice",
          items: [
            { num: "01", title: "Serviços", description: "Consultoria, diagnósticos e acompanhamento técnico.", href: "#servicos" },
            { num: "02", title: "Carreira", description: "Uma trajetória entre engenharia, produto e estratégia.", href: "#carreira" },
            { num: "03", title: "Projetos", description: "Ferramentas abertas e experimentos aplicados.", href: "#projetos" },
            { num: "04", title: "Contato", description: "Vamos conversar sobre o próximo desafio.", href: "#contato" },
          ],
        },
        {
          type: "experience",
          title: "Carreira",
          subtitle: "Uma trajetória entre engenharia, produto e estratégia.",
          items: [
            { period: "2022 — atual", role: "Consultor técnico independente", company: "Projetos próprios", description: "Apoio times de produto e tecnologia em decisões de arquitetura, organização de plataformas e adoção responsável de IA." },
            { period: "2018 — 2022", role: "Líder de arquitetura", company: "Empresa de tecnologia", description: "Conduzi a evolução de sistemas distribuídos e a padronização das práticas de engenharia entre múltiplos times." },
            { period: "2014 — 2018", role: "Engenheiro de software", company: "Produto digital", description: "Construí serviços e integrações com foco em confiabilidade, performance e experiência do usuário." },
          ],
        },
        {
          type: "projects",
          title: "Projetos e open source",
          subtitle: "Ferramentas e experimentos que aplicam as ideias na prática.",
          items: [
            { name: "Kit de arquitetura para serviços", description: "Modelo aberto de referência para estruturar serviços, contratos e observabilidade desde o primeiro dia.", tag: "open source", link: "https://exemplo.com/projetos/kit-arquitetura" },
            { name: "Painel de métricas abertas", description: "Coletânea de indicadores para acompanhar a saúde de plataformas e produtos digitais.", tag: "ferramenta", link: "https://exemplo.com/projetos/painel-metricas" },
            { name: "Notas sobre IA aplicada", description: "Série de textos e exemplos práticos sobre avaliação, custo e governança de modelos.", tag: "estudos" },
          ],
        },
        {
          type: "now",
          title: "Agora",
          text: "Estou escrevendo sobre avaliação de sistemas de IA e ajudando times a transformar arquiteturas complexas em plataformas mais simples de operar.",
          link: { label: "Acompanhar no blog", href: "https://exemplo.com/blog" },
        },
        {
          type: "services",
          title: "Como posso ajudar",
          subtitle: "Serviços sob medida para o seu momento.",
          items: [
            { title: "Diagnóstico técnico", description: "Leitura do cenário, identificação de riscos e prioridades em um plano objetivo." },
            { title: "Arquitetura e plataforma", description: "Desenho de sistemas, integrações e padrões de engenharia que sustentam o crescimento." },
            { title: "IA aplicada", description: "Estratégia, avaliação e acompanhamento de iniciativas de IA com foco em valor real." },
          ],
        },
        { type: "contact", ...CONTACT },
      ],
    },
  };
}
