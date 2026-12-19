import type { Tests } from "../deps/testing.ts";
import type { Site } from "./site-store.ts";
import {
  IRIS_REFUSAL,
  SECTION_SCHEMAS,
  TEMPLATES,
  ValidationError,
  normalizeAgent,
  normalizeContent,
  normalizeSections,
  normalizeSeo,
  normalizeTheme,
  templateContent,
} from "./sites.ts";
import { schemaGuide } from "./agent.ts";
import { renderSite } from "./render.ts";

function makeSite(overrides: Partial<Site> = {}): Site {
  const initial = templateContent("editorial");
  return {
    id: "site_editorial",
    slug: "consultoria-editorial",
    name: "Consultoria Exemplo",
    template: "editorial",
    status: "published",
    isPrimary: false,
    theme: normalizeTheme(initial.theme),
    content: normalizeContent(initial.content),
    seo: normalizeSeo((initial as { seo?: unknown }).seo ?? {}),
    agent: normalizeAgent((initial as { agent?: unknown }).agent ?? {}),
    briefing: "",
    createdAt: 1,
    updatedAt: 1,
    publishedAt: 1,
    ...overrides,
  };
}

function expectValidationError(assert: Tests["assert"], run: () => unknown) {
  let caught: unknown;
  try {
    run();
  } catch (error) {
    caught = error;
  }
  assert(caught instanceof ValidationError, "Era esperado um ValidationError.");
}

export default function ({ test, assert }: Tests) {
  test("modelos incluem o editorial em primeiro lugar e mantêm os clássicos", () => {
    assert.equal(TEMPLATES[0]?.id, "editorial");
    for (const id of ["editorial", "consultoria", "landing", "portfolio", "catalogo"]) {
      assert(TEMPLATES.some((template) => template.id === id), `Modelo ausente: ${id}`);
    }
  });

  test("templateContent editorial e consultoria geram tema escuro e conteúdo editorial válido", () => {
    for (const template of ["editorial", "consultoria"]) {
      const initial = templateContent(template);
      assert.equal(initial.theme.background, "#0a0a0b");
      assert.equal(initial.theme.surface, "#121214");
      assert.equal(initial.theme.text, "#f4f2ee");
      assert.equal(initial.theme.primary, "#e8e3d8");
      assert.equal(initial.theme.accent, "#d7b56d");
      const normalized = normalizeContent(initial.content);
      assert(normalized.sections.length > 0 && normalized.sections.length <= 12, `Limite de seções em ${template}`);
      const types = normalized.sections.map((section) => section.type);
      for (const type of ["hero", "stack", "stats", "index", "experience", "projects", "now", "services", "contact"]) {
        assert(types.includes(type), `Seção ausente em ${template}: ${type}`);
      }
      const hero = normalized.sections.find((section) => section.type === "hero");
      assert(Boolean(hero && typeof hero.terminal === "string" && hero.terminal.length > 0), "Hero editorial sem terminal");
    }
  });

  test("templateContent mantém os temas claros dos modelos clássicos", () => {
    for (const template of ["landing", "portfolio", "catalogo"]) {
      const initial = templateContent(template);
      assert.equal(initial.theme.background, "#ffffff");
      assert.equal(initial.theme.text, "#0f172a");
      normalizeContent(initial.content);
    }
  });

  test("normalizeSections aceita as novas seções e seus campos", () => {
    const sections = normalizeSections([
      { type: "hero", title: "Título editorial", terminal: "$ echo ok\nconsultoria" },
      { type: "stats", title: "Números", subtitle: "Resumo", items: [{ value: "10+", label: "Projetos", note: "Nota" }] },
      { type: "stack", title: "Temas", items: [{ name: "TypeScript" }] },
      { type: "index", title: "Índice", items: [{ num: "01", title: "Serviços", description: "Descrição", href: "#servicos" }] },
      { type: "experience", title: "Carreira", subtitle: "Trajetória", items: [{ period: "2024", role: "Consultor", company: "Estúdio", description: "Texto" }] },
      { type: "projects", title: "Projetos", items: [{ name: "Projeto", description: "Descrição", tag: "open source", link: "https://example.com/projeto" }] },
      { type: "now", title: "Agora", text: "Em andamento", link: { label: "Blog", href: "#contato" } },
    ]);
    assert.equal(sections.length, 7);
    assert.equal(sections[0].terminal, "$ echo ok\nconsultoria");
    const stats = sections.find((section) => section.type === "stats");
    const statItems = stats?.items as Record<string, unknown>[];
    assert.equal(statItems[0].value, "10+");
    assert.equal(statItems[0].label, "Projetos");
    const projects = sections.find((section) => section.type === "projects");
    const projectItems = projects?.items as Record<string, unknown>[];
    assert.equal(projectItems[0].link, "https://example.com/projeto");
    const now = sections.find((section) => section.type === "now");
    assert.equal((now?.link as Record<string, unknown>).href, "#contato");
  });

  test("normalizeSections rejeita campos obrigatórios inválidos, URL insegura e excesso de seções", () => {
    const invalidInputs: unknown[] = [
      [{ type: "stats", items: [{ value: "10", label: "" }] }],
      [{ type: "stats", items: [{ value: "1234567890123456789012345", label: "Rótulo" }] }],
      [{ type: "stack", items: [{ name: "" }] }],
      [{ type: "index", items: [{ title: "" }] }],
      [{ type: "index", items: [{ title: "Sem link", href: "x".repeat(501) }] }],
      [{ type: "experience", title: "Carreira", items: [{ role: "" }] }],
      [{ type: "projects", title: "Projetos", items: [{ name: "Projeto", link: "javascript:alert(1)" }] }],
      [{ type: "projects", title: "Projetos", items: [{ name: "Projeto", link: "ftp://exemplo.com/arquivo" }] }],
      [{ type: "now", title: "Agora", text: "" }],
      [{ type: "now", title: "Agora", text: "x".repeat(1201) }],
      [{ type: "hero", title: "Oi", terminal: "x".repeat(1001) }],
      Array.from({ length: 13 }, (_, index) => ({ type: "stack", title: `Tema ${index}` })),
    ];
    for (const input of invalidInputs) {
      expectValidationError(assert, () => normalizeSections(input));
    }
    expectValidationError(assert, () => normalizeSections([
      { type: "stack", items: [] },
      { type: "stack", items: [] },
    ]));
  });

  test("todos os modelos são one-page e o modelo mateus semeia tema escuro, SEO e a Iris", () => {
    assert(TEMPLATES.every((template) => template.onePage === true), "Todo modelo precisa ser one-page.");
    const initial = templateContent("mateus") as { seo?: Record<string, unknown>; agent?: Record<string, unknown> };
    assert.equal(initial.seo?.language, "en");
    assert(String(initial.seo?.title).includes("Mateus Moutinho"));
    assert.equal(initial.agent?.enabled, true);
    assert.equal(initial.agent?.name, "Iris");
    assert.equal(initial.agent?.refusal, IRIS_REFUSAL);
  });

  test("páginas públicas recebem SEO completo e a prévia força noindex", () => {
    const site = makeSite({
      seo: normalizeSeo({
        title: "Consultoria Exemplo — Marca",
        description: "Descrição otimizada para buscas.",
        keywords: "consultoria, estratégia",
        author: "Equipe Exemplo",
        language: "pt-BR",
        robots: "index, follow",
        ogImage: "https://example.com/og.jpg",
        twitterHandle: "@exemplo",
      }),
    });
    const html = renderSite(site, { url: "https://example.com/consultoria" });
    assert(html.includes('<html lang="pt-BR">'));
    assert(html.includes("<title>Consultoria Exemplo — Marca</title>"));
    assert(html.includes('<meta name="description" content="Descrição otimizada para buscas.">'));
    assert(html.includes('<meta name="robots" content="index, follow">'));
    assert(html.includes('<meta name="keywords" content="consultoria, estratégia">'));
    assert(html.includes('<meta name="author" content="Equipe Exemplo">'));
    assert(html.includes('<link rel="canonical" href="https://example.com/consultoria">'));
    assert(html.includes('<meta property="og:title" content="Consultoria Exemplo — Marca">'));
    assert(html.includes('<meta property="og:image" content="https://example.com/og.jpg">'));
    assert(html.includes('<meta name="twitter:site" content="@exemplo">'));
    assert(html.includes('<script type="application/ld+json">'));
    assert(html.includes('"@type":"Person"'));
    assert(html.includes('"name":"Equipe Exemplo"'));

    const preview = renderSite(site, { preview: true });
    assert(preview.includes('<meta name="robots" content="noindex, nofollow">'));
    assert(!preview.includes('rel="canonical"'));
  });

  test("renderSite editorial aplica o visual editorial, renderiza as seções e é seguro", () => {
    const site = makeSite();
    const html = renderSite(site);
    assert(html.includes('<body class="site-editorial" data-one-page="true">'));
    assert(html.includes(".site-editorial .site-hero h1"));
    assert(html.includes('"Cormorant Garamond", Georgia, "Times New Roman", serif'));
    assert(html.includes('"JetBrains Mono", ui-monospace'));
    assert(html.includes('rel="stylesheet" href="https://fonts.googleapis.com/css2'));
    assert(html.includes("--site-primary:#e8e3d8"));
    assert(html.includes("--site-bg:#0a0a0b"));
    assert(html.includes("--site-surface:#121214"));
    assert(html.includes("--site-accent:#d7b56d"));
    assert(html.includes('class="site-hero site-hero-editorial"'));
    assert(html.includes('class="site-terminal"'));
    assert(html.includes('<p class="terminal-line">$ whoami</p>'));
    assert(html.includes('class="italic"'));
    assert(html.includes('que <span class="italic">importam</span>'));
    for (const id of ["inicio", "indicadores", "temas", "indice", "carreira", "projetos", "agora", "servicos", "contato"]) {
      assert(html.includes(`id="${id}"`), `Seção não renderizada: ${id}`);
    }
    assert(html.includes('class="stats-grid"'));
    assert(html.includes('class="stat-value"'));
    assert(html.includes('class="stack-list"'));
    assert(html.includes('class="index-list"'));
    assert(html.includes('class="timeline-item"'));
    assert(html.includes('class="projects-grid"'));
    assert(html.includes('class="project-card"'));
    assert(html.includes('class="project-link"'));
    assert(html.includes('href="#servicos"'));
    assert(html.includes('href="#contato"'));
    assert(html.includes("mailto:contato@exemplo.com"));
    assert(html.includes("https://exemplo.com/projetos/kit-arquitetura"));
    assert(html.includes('href="https://exemplo.com/blog"'));
    assert(!/<script(?![^>]*type="application\/ld\+json")/i.test(html), "Só é permitido JSON-LD como script no site.");
    const preview = renderSite(site, { preview: true });
    assert(preview.includes("Prévia administrativa"));
    assert(preview.includes("site-editorial"));
  });

  test("site de consultoria existente também recebe o visual editorial", () => {
    const initial = templateContent("consultoria");
    const site = makeSite({
      template: "consultoria",
      theme: normalizeTheme(initial.theme),
      content: normalizeContent(initial.content),
    });
    const html = renderSite(site);
    assert(html.includes('class="site-editorial"'));
    assert(html.includes("Cormorant Garamond"));
  });

  test("renderSite escapa conteúdo malicioso nos novos campos e sanitiza links", () => {
    const payload = "<script>x</script>";
    const sections = normalizeSections([
      { type: "hero", title: `Olá ${payload}`, terminal: `$ echo ${payload}` },
      { type: "stats", title: `Stats ${payload}`, items: [{ value: payload, label: payload, note: payload }] },
      { type: "stack", items: [{ name: payload }] },
      { type: "index", items: [{ title: payload, description: payload, href: "javascript:alert(1)" }] },
      { type: "experience", title: `Carreira ${payload}`, items: [{ period: payload, role: payload, company: payload, description: payload }] },
      { type: "projects", title: `Projetos ${payload}`, items: [{ name: payload, description: payload, tag: payload, link: "https://example.com/projeto" }] },
      { type: "now", title: `Agora ${payload}`, text: payload, link: { label: payload, href: "#contato" } },
    ]);
    const html = renderSite(makeSite({ content: { sections } }));
    assert(!/<script(?![^>]*type="application\/ld\+json")/i.test(html));
    assert(!html.includes("javascript:"));
    assert(html.includes("&lt;script&gt;x&lt;/script&gt;"));

    const rawHtml = renderSite(makeSite({
      content: {
        sections: [
          { type: "index", items: [{ title: "Perigo", href: "javascript:alert(1)" }, { title: "Seguro", href: "#contato" }] },
          { type: "projects", items: [{ name: "Link ruim", link: "javascript:alert(1)" }] },
          { type: "now", title: "Agora", text: "Texto", link: { label: "Ruim", href: "javascript:alert(1)" } },
        ],
      },
    }));
    assert(!rawHtml.includes("javascript:"));
    assert(rawHtml.includes('href="#contato"'));
  });

  test("modelos clássicos continuam sem o visual editorial e mantêm as variáveis de tema", () => {
    const initial = templateContent("landing");
    const site = makeSite({
      template: "landing",
      theme: normalizeTheme(initial.theme),
      content: normalizeContent(initial.content),
    });
    const html = renderSite(site);
    assert(!html.includes("site-editorial"));
    assert(!html.includes("Cormorant Garamond"));
    assert(html.includes("--site-primary:#dc2626"));
    assert(html.includes("--site-on-primary:#ffffff"));
    assert(html.includes('<body data-one-page="true">'));
    assert(html.includes('id="inicio"'));
    assert(html.includes('id="diferenciais"'));
    assert(html.includes('href="#contato"'));
  });

  test("guia do agente deriva dos esquemas e cita as seções novas, o terminal e os modelos", () => {
    const guide = schemaGuide();
    for (const schema of SECTION_SCHEMAS) {
      assert(guide.includes(`- ${schema.type}:`), `Seção ausente no guia do agente: ${schema.type}`);
    }
    assert(guide.includes("terminal"), "O campo hero.terminal precisa aparecer no guia.");
    assert(guide.includes("items: lista de {value*, label*, note}"), "Indicadores precisam ser descritos como lista.");
    assert(guide.includes("items: lista de {period, role*, company, description}"), "Experiências precisam ser descritas como lista.");
    for (const template of TEMPLATES) {
      assert(guide.includes(`${template.id} (${template.label})`), `Modelo ausente no guia: ${template.id}`);
    }
    assert(guide.includes("editorial (Consultoria editorial)"));
    assert(guide.includes('{"sections":[{"type":"hero",...}]}'));
  });

  test("editor do painel cobre todos os tipos de campo e o conteúdo editorial sobrevive a salvar e reabrir", () => {
    const fieldKinds = ["text", "textarea", "url", "email", "link", "list"];
    const itemKinds = ["text", "textarea", "url", "email"];
    for (const schema of SECTION_SCHEMAS) {
      for (const field of schema.fields) {
        assert(fieldKinds.includes(field.type), `Tipo de campo sem editor: ${schema.type}.${field.name} (${field.type})`);
        assert(Boolean(field.label && field.label.trim()), `Campo sem rótulo: ${schema.type}.${field.name}`);
        if (field.type !== "list") continue;
        const itemFields = field.itemFields ?? [];
        assert(itemFields.length > 0, `Lista sem campos de item: ${schema.type}.${field.name}`);
        for (const itemField of itemFields) {
          assert(itemKinds.includes(itemField.type), `Tipo de item sem editor: ${schema.type}.${field.name}.${itemField.name} (${itemField.type})`);
          assert(Boolean(itemField.label && itemField.label.trim()), `Item sem rótulo: ${schema.type}.${field.name}.${itemField.name}`);
        }
      }
    }

    const initial = templateContent("editorial");
    const theme = normalizeTheme(initial.theme);
    assert.equal(normalizeTheme(theme), theme, "O tema editorial precisa sobreviver ao normalizeTheme.");

    const first = normalizeContent(initial.content);
    const reopened = JSON.parse(JSON.stringify(first)) as unknown;
    const second = normalizeContent(reopened);
    assert.equal(second, first, "O conteúdo editorial precisa sobreviver a salvar e reabrir sem mudanças.");

    for (const section of second.sections) {
      const schema = SECTION_SCHEMAS.find((item) => item.type === section.type);
      assert(Boolean(schema), `Seção sem esquema: ${String(section.type)}`);
      for (const field of schema?.fields ?? []) {
        assert(field.name in section, `Campo ausente no conteúdo salvo: ${String(section.type)}.${field.name}`);
      }
    }

    const hero = second.sections.find((section) => section.type === "hero");
    assert(Boolean(hero && typeof hero.terminal === "string" && hero.terminal.length > 0), "O terminal editorial precisa ser preservado.");

    const html = renderSite(makeSite({ theme, content: second }));
    assert(html.includes("--site-bg:#0a0a0b"));
    assert(html.includes("--site-surface:#121214"));
    assert(html.includes('class="site-terminal"'));
    assert(html.includes('class="site-editorial"'));
  });

  test("site consultoria antigo, só com seções clássicas, continua validando e renderizando", () => {
    const sections = normalizeSections([
      { type: "hero", eyebrow: "Consultoria", title: "Consultoria financeira", subtitle: "Planejamento com clareza.", primaryCta: { label: "Fale conosco", href: "#contato" } },
      { type: "services", title: "Serviços", subtitle: "Como posso ajudar", items: [{ title: "Diagnóstico", description: "Leitura do cenário." }] },
      { type: "contact", title: "Contato", email: "contato@example.com", phone: "+55 11 99999-0000", address: "São Paulo", hours: "Seg a sex" },
    ]);
    assert.equal(sections.length, 3);

    const site = makeSite({
      template: "consultoria",
      theme: normalizeTheme({ primary: "#0f766e", surface: "#f0fdfa", background: "#ffffff", text: "#0f172a", accent: "#f97316" }),
      content: { sections },
    });
    const html = renderSite(site);
    assert(html.includes('id="servicos"'), "A seção clássica de serviços precisa ser renderizada.");
    assert(html.includes('id="contato"'), "A seção clássica de contato precisa ser renderizada.");
    assert(html.includes("Diagnóstico"));
    assert(html.includes("--site-primary:#0f766e"));
    assert(html.includes("--site-bg:#ffffff"));
    assert(html.includes('class="site-editorial"'));
    assert(!html.includes('class="site-terminal"'), "Conteúdo clássico não deve ganhar terminal.");
    assert(!html.includes('class="stats-grid"'), "Conteúdo clássico não deve ganhar indicadores.");
  });

  test("hierarquia de headings e nomes acessíveis nas seções editoriais", () => {
    const html = renderSite(makeSite());
    const headings = Array.from(html.matchAll(/<h([1-6])\b/g)).map((match) => Number(match[1]));
    assert.equal(headings.filter((level) => level === 1).length, 1, "O site editorial precisa ter exatamente um h1.");
    assert.equal(headings[0], 1, "O primeiro heading precisa ser o h1 do hero.");
    assert(headings.filter((level) => level === 2).length >= 8, "Cada seção precisa de h2.");
    assert(headings.filter((level) => level === 3).length >= 6, "Itens de experiência, projetos e serviços precisam de h3.");
    assert(headings.every((level) => level <= 3), "Não deve haver headings além de h3.");
    let previous = 0;
    for (const level of headings) {
      assert(level <= previous + 1, `Hierarquia de headings pulou de h${previous} para h${level}.`);
      previous = level;
    }

    const sectionTags = Array.from(html.matchAll(/<section\b[^>]*>/g)).map((match) => match[0]);
    assert(sectionTags.length >= 9, "Todas as seções editoriais precisam ser renderizadas como <section>.");
    for (const tag of sectionTags) {
      assert(tag.includes('aria-labelledby="') || tag.includes('aria-label="'), `Seção sem nome acessível: ${tag}`);
    }
    for (const match of html.matchAll(/aria-labelledby="([^"]+)"/g)) {
      assert(html.includes(`id="${match[1]}"`), `aria-labelledby aponta para id inexistente: ${match[1]}`);
    }

    const withoutTitle = renderSite(makeSite({
      content: {
        sections: normalizeSections([
          { type: "stack", items: [{ name: "TypeScript" }] },
          { type: "stats", items: [{ value: "1", label: "Ano" }] },
        ]),
      },
    }));
    assert(withoutTitle.includes('aria-label="Temas e tecnologias"'));
    assert(withoutTitle.includes('aria-label="Indicadores"'));
    assert.equal((withoutTitle.match(/<h1\b/g) ?? []).length, 1, "Sem hero, o nome do site vira o h1 oculto.");

    const withoutHero = renderSite(makeSite({
      content: { sections: normalizeSections([{ type: "services", title: "Serviços", items: [] }]) },
    }));
    assert((withoutHero.match(/<h1\b/g) ?? []).length === 1);
    assert(withoutHero.includes('<h1 class="visually-hidden">Consultoria Exemplo</h1>'));
  });

  test("nenhum ID duplicado no HTML editorial, inclusive com cta e contato juntos", () => {
    const idsOf = (html: string) => Array.from(html.matchAll(/\bid="([^"]+)"/g)).map((match) => match[1]);
    const editorialHtml = renderSite(makeSite());
    const ids = idsOf(editorialHtml);
    assert(ids.length > 0);
    assert.equal(new Set(ids).size, ids.length, `IDs duplicados no editorial: ${ids.join(", ")}`);
    assert(ids.includes("inicio") && ids.includes("indicadores") && ids.includes("contato"));

    const withCta = renderSite(makeSite({
      content: {
        sections: normalizeSections([
          { type: "hero", title: "Olá" },
          { type: "cta", title: "Vamos conversar", button: { label: "Falar", href: "#contato" } },
          { type: "contact", title: "Contato", email: "contato@example.com" },
        ]),
      },
    }));
    const ctaIds = idsOf(withCta);
    assert.equal(new Set(ctaIds).size, ctaIds.length, `IDs duplicados com cta: ${ctaIds.join(", ")}`);
    assert(ctaIds.includes("chamada") && ctaIds.includes("contato"));
  });

  test("imagens e links editoriais são escapados, seguros e sem recursos externos", () => {
    const withImage = renderSite(makeSite({
      content: {
        sections: normalizeSections([
          {
            type: "hero",
            title: "Título",
            image: "https://example.com/foto.jpg",
            imageAlt: 'Foto "principal" <script>alert(1)</script>',
          },
          {
            type: "about",
            title: "Sobre",
            body: "Texto",
            image: "https://example.com/sobre.jpg",
            imageAlt: "Equipe no escritório",
          },
        ]),
      },
    }));
    assert(withImage.includes('src="https://example.com/foto.jpg"'));
    assert(withImage.includes('alt="Foto &quot;principal&quot; &lt;script&gt;alert(1)&lt;/script&gt;"'));
    assert(withImage.includes('alt="Equipe no escritório"'));

    const raw = renderSite(makeSite({
      content: {
        sections: [
          { type: "hero", title: "Perigo", image: "javascript:alert(1)", primaryCta: { label: "Ir", href: "javascript:alert(1)" } },
          { type: "now", title: "Agora", text: "Texto", link: { label: "Ir", href: "javascript:alert(1)" } },
          { type: "index", title: "Índice", items: [{ title: "Item", href: "javascript:alert(1)" }] },
          { type: "projects", title: "Projetos", items: [{ name: "P", link: "javascript:alert(1)" }] },
        ],
      },
    }));
    assert(!raw.includes("javascript:"), "Links e imagens inseguros não devem chegar ao HTML.");
    assert(!raw.includes("<img"), "Imagem com URL inválida não deve ser renderizada.");
    assert(raw.includes('href="#"'), "Link inválido deve cair no fallback seguro #.");
    assert(raw.includes('<div class="index-row">'), "Item de índice sem link seguro não deve virar âncora.");
    assert(!raw.includes('class="project-link"'), "Projeto sem URL http(s) segura não deve ganhar link.");

    const html = renderSite(makeSite());
    assert(!/<script(?![^>]*type="application\/ld\+json")/i.test(html), "Só é permitido JSON-LD como script no site.");
    assert(!/<script[^>]+src=/i.test(html), "Sem agente ativo, nenhum script externo deve ser carregado.");
    assert(!/@import/i.test(html), "CSS não deve usar @import.");
    assert(!/url\(\s*['"]?https?:/i.test(html), "CSS deve carregar as fontes apenas pelo <link> permitido.");
    assert(html.includes("https://fonts.googleapis.com/css2?family=Cormorant+Garamond"), "As fontes editoriais podem usar o Google Fonts.");
    assert(html.includes("https://fonts.gstatic.com"), "O preconnect de fontes é permitido.");
  });

  test("CSS editorial garante movimento reduzido, foco, âncoras e contenção responsiva", () => {
    const html = renderSite(makeSite());
    assert(html.includes("@media (prefers-reduced-motion: reduce)"));
    assert(html.includes("scroll-behavior:auto"));
    assert(html.includes(":focus-visible"));
    assert(html.includes("[id] { scroll-margin-top:80px; }"));
    assert(/\.site-editorial \.terminal-body \{[^}]*overflow-x:auto/.test(html), "Terminal precisa conter linhas longas com overflow-x:auto.");
    assert(/\.site-editorial \.terminal-line \{[^}]*white-space:pre;/.test(html), "Linhas do terminal precisam usar white-space:pre.");
    assert(html.includes("minmax(min(210px, 100%), 1fr)"), "Grid de indicadores precisa encolher em telas estreitas.");
    assert(html.includes("minmax(min(250px, 100%), 1fr)"), "Grid de projetos precisa encolher em telas estreitas.");
    assert(html.includes("overflow-wrap:anywhere"), "Textos longos precisam quebrar sem estourar a página.");
  });
}
