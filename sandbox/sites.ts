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

function normalizeList(value: unknown, schema: FieldSchema): Record<string, string>[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) throw new ValidationError(`O campo "${schema.label}" precisa ser uma lista.`);
  if (value.length > 20) throw new ValidationError(`A lista "${schema.label}" pode ter no máximo 20 itens.`);
  const fields = schema.itemFields ?? [];
  return value.map((item, index) => {
    if (!item || typeof item !== "object") throw new ValidationError(`O item ${index + 1} de "${schema.label}" é inválido.`);
    const raw = item as Record<string, unknown>;
    const out: Record<string, string> = {};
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
    return out;
  });
}

export function normalizeSections(input: unknown): Record<string, unknown>[] {
  if (!Array.isArray(input)) throw new ValidationError("O conteúdo do site precisa ter uma lista de seções.");
  if (input.length > 12) throw new ValidationError("O site pode ter no máximo 12 seções.");
  const seen = new Set<string>();
  const sections: Record<string, unknown>[] = [];
  for (const item of input) {
    if (!item || typeof item !== "object") throw new ValidationError("Seção inválida no conteúdo do site.");
    const raw = item as Record<string, unknown>;
    const type = String(raw.type ?? "");
    const schema = SCHEMA_BY_TYPE.get(type);
    if (!schema) throw new ValidationError(`Tipo de seção desconhecido: "${type}".`);
    if (seen.has(type)) throw new ValidationError(`A seção "${schema.label}" só pode aparecer uma vez no site.`);
    seen.add(type);
    const out: Record<string, unknown> = { type };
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
    sections.push(out);
  }
  return sections;
}

export function normalizeContent(input: unknown): { sections: Record<string, unknown>[] } {
  const raw = input && typeof input === "object" ? (input as Record<string, unknown>) : {};
  return { sections: normalizeSections(raw.sections) };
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
  { id: "editorial", label: "Consultoria editorial" },
  { id: "consultoria", label: "Consultoria" },
  { id: "landing", label: "Landing page" },
  { id: "portfolio", label: "Portfólio" },
  { id: "catalogo", label: "Catálogo de serviços" },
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
