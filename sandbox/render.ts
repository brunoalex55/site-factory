import type { Site } from "./site-store.ts";
import { DEFAULT_AGENT, DEFAULT_SEO, type SiteSeo } from "./sites.ts";
import { escapeAttr, escapeHtml, safeHref, safeHttpUrl } from "./utils.ts";

const SECTION_IDS: Record<string, string> = {
  hero: "inicio",
  services: "servicos",
  features: "diferenciais",
  about: "sobre",
  testimonials: "depoimentos",
  faq: "faq",
  cta: "chamada",
  contact: "contato",
  stats: "indicadores",
  stack: "temas",
  index: "indice",
  experience: "carreira",
  projects: "projetos",
  now: "agora",
};

const SECTION_LABELS: Record<string, string> = {
  services: "Serviços",
  features: "Diferenciais",
  about: "Sobre",
  testimonials: "Depoimentos",
  faq: "Perguntas",
  cta: "Chamada",
  contact: "Contato",
  stats: "Números",
  stack: "Temas",
  index: "Índice",
  experience: "Carreira",
  projects: "Projetos",
  now: "Agora",
};

function color(value: unknown, fallback: string): string {
  return typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value) ? value : fallback;
}

function contrastInk(hex: string): string {
  const clean = hex.replace("#", "");
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.6 ? "#101828" : "#ffffff";
}

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function link(value: unknown): { label: string; href: string } | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  const label = text(raw.label).trim();
  if (!label) return null;
  return { label, href: safeHref(raw.href) };
}

function image(value: unknown): string {
  return safeHttpUrl(value);
}

function paragraphs(value: unknown): string {
  return text(value)
    .split(/\n\s*\n/)
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => `<p>${escapeHtml(part).replace(/\n/g, "<br>")}</p>`)
    .join("");
}

function items(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? (value.filter((item) => item && typeof item === "object") as Record<string, unknown>[]) : [];
}

function editorialTitle(value: unknown): string {
  const raw = text(value).trim();
  if (!raw) return "";
  let tailStart = raw.length;
  while (tailStart > 0 && !/\s/.test(raw[tailStart - 1])) tailStart--;
  const head = raw.slice(0, tailStart);
  const tail = raw.slice(tailStart);
  if (head.trim() && tail) {
    return `${escapeHtml(head)}<span class="italic">${escapeHtml(tail)}</span>`;
  }
  return `<span class="italic">${escapeHtml(raw)}</span>`;
}

function terminalLines(value: unknown): string {
  return text(value)
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => `<p class="terminal-line">${escapeHtml(line)}</p>`)
    .join("");
}

function indexHref(value: unknown): string {
  const raw = text(value).trim();
  if (!raw) return "";
  const safe = safeHref(raw);
  if (safe === "#" && raw !== "#") return "";
  return safe;
}

function sectionLabelAttr(id: string, hasTitle: boolean, fallback: string): string {
  return hasTitle
    ? ` aria-labelledby="${escapeAttr(`${id}-title`)}"`
    : ` aria-label="${escapeAttr(fallback)}"`;
}

function headingId(id: string): string {
  return `${escapeAttr(id)}-title`;
}

function sectionHtml(section: Record<string, unknown>, editorial = false): string {
  const type = String(section.type ?? "");
  const id = SECTION_IDS[type] ?? type;
  const title = escapeHtml(section.title);
  const subtitle = escapeHtml(section.subtitle);

  if (type === "hero") {
    const primary = link(section.primaryCta);
    const secondary = link(section.secondaryCta);
    const imageUrl = image(section.image);
    const imageAlt = escapeAttr(text(section.imageAlt).trim());
    const titleId = headingId(id);
    if (editorial) {
      const terminal = terminalLines(section.terminal);
      const terminalBlock = terminal
        ? `<div class="site-terminal" role="group" aria-label="Terminal"><div class="terminal-bar" aria-hidden="true"><span></span><span></span><span></span></div><div class="terminal-body">${terminal}</div></div>`
        : "";
      return `<section class="site-hero site-hero-editorial" id="${escapeAttr(id)}" aria-labelledby="${titleId}">
        <div class="site-wrap hero-grid${imageUrl || terminalBlock ? "" : " hero-grid-text"}">
          <div class="hero-copy">
            ${section.eyebrow ? `<p class="site-eyebrow">${escapeHtml(section.eyebrow)}</p>` : ""}
            <h1 id="${titleId}">${editorialTitle(section.title)}</h1>
            ${subtitle ? `<p class="site-lead">${subtitle}</p>` : ""}
            <div class="site-actions">
              ${primary ? `<a class="site-btn site-btn-primary" href="${escapeAttr(primary.href)}">${escapeHtml(primary.label)}</a>` : ""}
              ${secondary ? `<a class="site-btn site-btn-ghost" href="${escapeAttr(secondary.href)}">${escapeHtml(secondary.label)}</a>` : ""}
            </div>
          </div>
          ${terminalBlock}
          ${imageUrl ? `<img class="site-hero-image" src="${escapeAttr(imageUrl)}" alt="${imageAlt}" loading="lazy">` : ""}
        </div>
      </section>`;
    }
    return `<section class="site-hero" id="${escapeAttr(id)}" aria-labelledby="${titleId}">
      <div class="site-wrap hero-grid${imageUrl ? "" : " hero-grid-text"}">
        <div>
          ${section.eyebrow ? `<p class="site-eyebrow">${escapeHtml(section.eyebrow)}</p>` : ""}
          <h1 id="${titleId}">${title}</h1>
          ${subtitle ? `<p class="site-lead">${subtitle}</p>` : ""}
          <div class="site-actions">
            ${primary ? `<a class="site-btn site-btn-primary" href="${escapeAttr(primary.href)}">${escapeHtml(primary.label)}</a>` : ""}
            ${secondary ? `<a class="site-btn site-btn-ghost" href="${escapeAttr(secondary.href)}">${escapeHtml(secondary.label)}</a>` : ""}
          </div>
        </div>
        ${imageUrl ? `<img class="site-hero-image" src="${escapeAttr(imageUrl)}" alt="${imageAlt}" loading="lazy">` : ""}
      </div>
    </section>`;
  }

  if (type === "services" || type === "features") {
    const cards = items(section.items).map((item) => `<article class="site-card">
      <h3>${escapeHtml(item.title)}</h3>
      ${item.description ? `<p>${escapeHtml(item.description).replace(/\n/g, "<br>")}</p>` : ""}
    </article>`).join("");
    return `<section class="site-section" id="${escapeAttr(id)}" aria-labelledby="${headingId(id)}">
      <div class="site-wrap">
        <h2 id="${headingId(id)}">${title}</h2>
        ${subtitle ? `<p class="site-section-lead">${subtitle}</p>` : ""}
        <div class="site-grid">${cards}</div>
      </div>
    </section>`;
  }

  if (type === "about") {
    const imageUrl = image(section.image);
    const imageAlt = escapeAttr(text(section.imageAlt).trim());
    return `<section class="site-section site-alt" id="${escapeAttr(id)}" aria-labelledby="${headingId(id)}">
      <div class="site-wrap about-grid">
        <div><h2 id="${headingId(id)}">${title}</h2>${paragraphs(section.body)}</div>
        ${imageUrl ? `<img class="site-about-image" src="${escapeAttr(imageUrl)}" alt="${imageAlt}" loading="lazy">` : ""}
      </div>
    </section>`;
  }

  if (type === "testimonials") {
    const cards = items(section.items).map((item) => `<figure class="site-quote">
      <blockquote>“${escapeHtml(item.quote)}”</blockquote>
      <figcaption><strong>${escapeHtml(item.author)}</strong>${item.role ? `<span>${escapeHtml(item.role)}</span>` : ""}</figcaption>
    </figure>`).join("");
    return `<section class="site-section" id="${escapeAttr(id)}" aria-labelledby="${headingId(id)}">
      <div class="site-wrap"><h2 id="${headingId(id)}">${title}</h2><div class="site-grid">${cards}</div></div>
    </section>`;
  }

  if (type === "faq") {
    const list = items(section.items).map((item) => `<details class="site-faq">
      <summary>${escapeHtml(item.question)}</summary>
      <p>${escapeHtml(item.answer).replace(/\n/g, "<br>")}</p>
    </details>`).join("");
    return `<section class="site-section site-alt" id="${escapeAttr(id)}" aria-labelledby="${headingId(id)}">
      <div class="site-wrap narrow"><h2 id="${headingId(id)}">${title}</h2>${list}</div>
    </section>`;
  }

  if (type === "cta") {
    const button = link(section.button);
    return `<section class="site-cta" id="${escapeAttr(id)}" aria-labelledby="${headingId(id)}">
      <div class="site-wrap">
        <h2 id="${headingId(id)}">${title}</h2>
        ${section.text ? `<p>${escapeHtml(section.text)}</p>` : ""}
        ${button ? `<a class="site-btn site-btn-primary" href="${escapeAttr(button.href)}">${escapeHtml(button.label)}</a>` : ""}
      </div>
    </section>`;
  }

  if (type === "contact") {
    return `<section class="site-section" id="${escapeAttr(id)}" aria-labelledby="${headingId(id)}">
      <div class="site-wrap narrow">
        <h2 id="${headingId(id)}">${title}</h2>
        ${section.text ? `<p>${escapeHtml(section.text)}</p>` : ""}
        <dl class="site-contact">
          ${section.email ? `<div><dt>E-mail</dt><dd><a href="mailto:${escapeAttr(section.email)}">${escapeHtml(section.email)}</a></dd></div>` : ""}
          ${section.phone ? `<div><dt>Telefone</dt><dd>${escapeHtml(section.phone)}</dd></div>` : ""}
          ${section.address ? `<div><dt>Endereço</dt><dd>${escapeHtml(section.address)}</dd></div>` : ""}
          ${section.hours ? `<div><dt>Horário</dt><dd>${escapeHtml(section.hours)}</dd></div>` : ""}
        </dl>
      </div>
    </section>`;
  }

  if (type === "stats") {
    const cards = items(section.items).map((item) => `<article class="stat-card">
      <p class="stat-value">${escapeHtml(item.value)}</p>
      <p class="stat-label">${escapeHtml(item.label)}</p>
      ${item.note ? `<p class="stat-note">${escapeHtml(item.note).replace(/\n/g, "<br>")}</p>` : ""}
    </article>`).join("");
    const hasTitle = Boolean(text(section.title).trim());
    return `<section class="site-section site-stats" id="${escapeAttr(id)}"${sectionLabelAttr(id, hasTitle, "Indicadores")}>
      <div class="site-wrap">
        ${hasTitle ? `<h2 id="${headingId(id)}">${title}</h2>` : ""}
        ${subtitle ? `<p class="site-section-lead">${subtitle}</p>` : ""}
        <div class="stats-grid">${cards}</div>
      </div>
    </section>`;
  }

  if (type === "stack") {
    const list = items(section.items).map((item) => `<li class="stack-item">${escapeHtml(item.name)}</li>`).join("");
    const hasTitle = Boolean(text(section.title).trim());
    return `<section class="site-section site-stack" id="${escapeAttr(id)}"${sectionLabelAttr(id, hasTitle, "Temas e tecnologias")}>
      <div class="site-wrap">
        ${hasTitle ? `<h2 id="${headingId(id)}">${title}</h2>` : ""}
        <ul class="stack-list">${list}</ul>
      </div>
    </section>`;
  }

  if (type === "index") {
    const rows = items(section.items).map((item) => {
      const href = indexHref(item.href);
      const inner = `${item.num ? `<span class="index-num">${escapeHtml(item.num)}</span>` : ""}
        <span class="index-body">
          <span class="index-title">${escapeHtml(item.title)}</span>
          ${item.description ? `<span class="index-desc">${escapeHtml(item.description).replace(/\n/g, "<br>")}</span>` : ""}
        </span>
        <span class="index-arrow" aria-hidden="true">→</span>`;
      return `<li class="index-item">${href ? `<a class="index-row" href="${escapeAttr(href)}">${inner}</a>` : `<div class="index-row">${inner}</div>`}</li>`;
    }).join("");
    const hasTitle = Boolean(text(section.title).trim());
    return `<section class="site-section site-index" id="${escapeAttr(id)}"${sectionLabelAttr(id, hasTitle, "Índice")}>
      <div class="site-wrap">
        ${hasTitle ? `<h2 id="${headingId(id)}">${title}</h2>` : ""}
        <ol class="index-list">${rows}</ol>
      </div>
    </section>`;
  }

  if (type === "experience") {
    const entries = items(section.items).map((item) => `<li class="timeline-item">
      ${item.period ? `<p class="timeline-period">${escapeHtml(item.period)}</p>` : ""}
      <h3>${escapeHtml(item.role)}</h3>
      ${item.company ? `<p class="timeline-company">${escapeHtml(item.company)}</p>` : ""}
      ${item.description ? `<p class="timeline-desc">${escapeHtml(item.description).replace(/\n/g, "<br>")}</p>` : ""}
    </li>`).join("");
    return `<section class="site-section site-experience" id="${escapeAttr(id)}" aria-labelledby="${headingId(id)}">
      <div class="site-wrap">
        <h2 id="${headingId(id)}">${title}</h2>
        ${subtitle ? `<p class="site-section-lead">${subtitle}</p>` : ""}
        <ol class="timeline">${entries}</ol>
      </div>
    </section>`;
  }

  if (type === "projects") {
    const cards = items(section.items).map((item) => {
      const projectUrl = safeHttpUrl(item.link);
      const projectName = text(item.name).trim();
      const linkLabel = projectName ? `Ver projeto: ${projectName}` : "Ver projeto";
      return `<article class="project-card">
        <div class="project-head">
          ${item.tag ? `<span class="project-tag">${escapeHtml(item.tag)}</span>` : ""}
          <h3>${escapeHtml(item.name)}</h3>
        </div>
        ${item.description ? `<p>${escapeHtml(item.description).replace(/\n/g, "<br>")}</p>` : ""}
        ${projectUrl ? `<a class="project-link" href="${escapeAttr(projectUrl)}" aria-label="${escapeAttr(linkLabel)}" rel="noopener noreferrer">Ver projeto <span aria-hidden="true">↗</span></a>` : ""}
      </article>`;
    }).join("");
    return `<section class="site-section site-projects" id="${escapeAttr(id)}" aria-labelledby="${headingId(id)}">
      <div class="site-wrap">
        <h2 id="${headingId(id)}">${title}</h2>
        ${subtitle ? `<p class="site-section-lead">${subtitle}</p>` : ""}
        <div class="projects-grid">${cards}</div>
      </div>
    </section>`;
  }

  if (type === "now") {
    const action = link(section.link);
    return `<section class="site-section site-now" id="${escapeAttr(id)}" aria-labelledby="${headingId(id)}">
      <div class="site-wrap now-inner">
        <div>
          <h2 id="${headingId(id)}">${title}</h2>
          <p class="now-text">${escapeHtml(section.text).replace(/\n/g, "<br>")}</p>
        </div>
        ${action ? `<a class="site-btn site-btn-ghost now-action" href="${escapeAttr(action.href)}">${escapeHtml(action.label)}</a>` : ""}
      </div>
    </section>`;
  }

  return "";
}

const EDITORIAL_CSS = `
    body.site-editorial { background:var(--site-bg); color:var(--site-ink); }
    .site-editorial h1, .site-editorial h2, .site-editorial .site-footer-wordmark { font-family:"Cormorant Garamond", Georgia, "Times New Roman", serif; font-weight:600; letter-spacing:-0.01em; }
    .site-editorial .site-header { background:color-mix(in srgb, var(--site-bg) 88%, transparent); border-bottom:1px solid color-mix(in srgb, var(--site-ink) 12%, transparent); }
    .site-editorial .site-brand { font-family:"Cormorant Garamond", Georgia, "Times New Roman", serif; font-size:1.35rem; font-weight:600; letter-spacing:0; }
    .site-editorial .site-nav { font-family:"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size:0.72rem; letter-spacing:0.08em; text-transform:uppercase; }
    .site-editorial .site-nav a { color:color-mix(in srgb, var(--site-ink) 72%, transparent); font-weight:500; }
    .site-editorial .site-nav a:hover { color:var(--site-accent); opacity:1; }
    .site-editorial .site-hero { padding:clamp(3.5rem, 9vw, 7rem) 0; background:radial-gradient(circle at 85% 12%, color-mix(in srgb, var(--site-accent) 12%, transparent), transparent 42%), linear-gradient(color-mix(in srgb, var(--site-ink) 4%, transparent) 1px, transparent 1px), linear-gradient(90deg, color-mix(in srgb, var(--site-ink) 4%, transparent) 1px, transparent 1px), var(--site-bg); background-size:auto, 48px 48px, 48px 48px, auto; border-bottom:1px solid color-mix(in srgb, var(--site-ink) 10%, transparent); }
    .site-editorial .hero-grid { gap:clamp(2rem, 5vw, 4rem); align-items:center; }
    .site-editorial .hero-grid > * { min-width:0; }
    .site-editorial .hero-grid-text { max-width:860px; }
    .site-editorial a:focus-visible, .site-editorial button:focus-visible, .site-editorial summary:focus-visible { outline-color:var(--site-accent); }
    .site-editorial .site-eyebrow { color:var(--site-accent); font-family:"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size:0.72rem; font-weight:500; letter-spacing:0.14em; margin-bottom:1rem; }
    .site-editorial .site-hero h1 { font-size:clamp(2.7rem, 6vw, 5rem); line-height:1.02; letter-spacing:-0.02em; margin:0 0 1.3rem; }
    .site-editorial .site-hero h1 .italic { font-style:italic; color:var(--site-accent); }
    .site-editorial .site-lead { font-size:clamp(1rem, 1.6vw, 1.15rem); opacity:0.72; max-width:56ch; margin:0 0 1.8rem; }
    .site-editorial .site-btn { border-radius:2px; font-family:"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size:0.78rem; letter-spacing:0.06em; text-transform:uppercase; padding:0.85rem 1.25rem; }
    .site-editorial .site-btn-primary { background:var(--site-primary); color:var(--site-on-primary); }
    .site-editorial .site-btn-ghost { border-color:color-mix(in srgb, var(--site-ink) 28%, transparent); color:var(--site-ink); }
    .site-editorial .site-btn-ghost:hover { background:color-mix(in srgb, var(--site-ink) 8%, transparent); }
    .site-editorial .site-terminal { background:var(--site-surface); border:1px solid color-mix(in srgb, var(--site-ink) 14%, transparent); border-radius:6px; padding:0.9rem 1.1rem 1.1rem; box-shadow:0 24px 60px rgba(0,0,0,0.35); min-width:0; max-width:100%; }
    .site-editorial .terminal-bar { display:flex; gap:0.35rem; margin-bottom:0.85rem; }
    .site-editorial .terminal-bar span { width:0.55rem; height:0.55rem; border-radius:50%; background:color-mix(in srgb, var(--site-ink) 24%, transparent); }
    .site-editorial .terminal-bar span:first-child { background:var(--site-accent); }
    .site-editorial .terminal-body { font-family:"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size:0.8rem; line-height:1.75; color:color-mix(in srgb, var(--site-ink) 82%, transparent); max-width:100%; overflow-x:auto; }
    .site-editorial .terminal-line { margin:0; white-space:pre; }
    .site-editorial .site-section { padding:clamp(3rem, 7vw, 5.5rem) 0; border-bottom:1px solid color-mix(in srgb, var(--site-ink) 9%, transparent); }
    .site-editorial .site-alt { background:color-mix(in srgb, var(--site-surface) 55%, var(--site-bg)); }
    .site-editorial .site-section h2, .site-editorial .site-cta h2 { font-size:clamp(2rem, 4vw, 3rem); line-height:1.08; margin:0 0 0.8rem; }
    .site-editorial .site-section-lead { opacity:0.66; max-width:62ch; margin:0 0 1.8rem; font-size:0.98rem; }
    .site-editorial .site-card, .site-editorial .site-quote, .site-editorial .site-faq { background:var(--site-surface); border:1px solid color-mix(in srgb, var(--site-ink) 11%, transparent); border-radius:4px; }
    .site-editorial .site-card h3 { font-family:"Cormorant Garamond", Georgia, "Times New Roman", serif; font-size:1.4rem; font-weight:600; margin-bottom:0.5rem; }
    .site-editorial .stats-grid { display:grid; grid-template-columns:repeat(auto-fit, minmax(min(210px, 100%), 1fr)); gap:1.1rem; margin-top:1.5rem; }
    .site-editorial .stat-card { background:var(--site-surface); border:1px solid color-mix(in srgb, var(--site-ink) 11%, transparent); border-radius:4px; padding:1.4rem 1.3rem; min-width:0; }
    .site-editorial .stat-value { font-family:"Cormorant Garamond", Georgia, "Times New Roman", serif; font-size:clamp(2.4rem, 4vw, 3.4rem); line-height:1; margin:0 0 0.5rem; color:var(--site-accent); overflow-wrap:anywhere; }
    .site-editorial .stat-label { margin:0; font-size:0.95rem; font-weight:600; }
    .site-editorial .stat-note { margin:0.45rem 0 0; font-size:0.84rem; opacity:0.62; }
    .site-editorial .stack-list { display:flex; flex-wrap:wrap; gap:0.55rem; list-style:none; padding:0; margin:1.4rem 0 0; }
    .site-editorial .stack-item { font-family:"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size:0.74rem; letter-spacing:0.05em; text-transform:uppercase; padding:0.5rem 0.8rem; border:1px solid color-mix(in srgb, var(--site-ink) 18%, transparent); border-radius:999px; color:color-mix(in srgb, var(--site-ink) 86%, transparent); background:color-mix(in srgb, var(--site-surface) 65%, transparent); max-width:100%; overflow-wrap:anywhere; }
    .site-editorial .index-list { list-style:none; padding:0; margin:1.4rem 0 0; border-top:1px solid color-mix(in srgb, var(--site-ink) 13%, transparent); }
    .site-editorial .index-item { border-bottom:1px solid color-mix(in srgb, var(--site-ink) 13%, transparent); }
    .site-editorial .index-row { display:grid; grid-template-columns:auto minmax(0, 1fr) auto; gap:1rem; align-items:baseline; padding:1.1rem 0.2rem; color:inherit; text-decoration:none; min-width:0; }
    .site-editorial a.index-row:hover .index-title { color:var(--site-accent); }
    .site-editorial .index-num { font-family:"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size:0.74rem; color:var(--site-accent); letter-spacing:0.06em; }
    .site-editorial .index-body { display:flex; flex-direction:column; gap:0.2rem; min-width:0; }
    .site-editorial .index-title { font-family:"Cormorant Garamond", Georgia, "Times New Roman", serif; font-size:1.45rem; font-weight:600; line-height:1.15; overflow-wrap:anywhere; }
    .site-editorial .index-desc { font-size:0.88rem; opacity:0.62; overflow-wrap:anywhere; }
    .site-editorial .index-arrow { opacity:0.55; font-size:1rem; }
    .site-editorial .timeline { list-style:none; padding:0; margin:1.5rem 0 0; border-left:1px solid color-mix(in srgb, var(--site-ink) 16%, transparent); }
    .site-editorial .timeline-item { position:relative; padding:0 0 1.8rem 1.5rem; min-width:0; overflow-wrap:anywhere; }
    .site-editorial .timeline-item:last-child { padding-bottom:0; }
    .site-editorial .timeline-item::before { content:""; position:absolute; left:-0.28rem; top:0.55rem; width:0.5rem; height:0.5rem; border-radius:50%; background:var(--site-accent); }
    .site-editorial .timeline-period { margin:0 0 0.3rem; font-family:"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size:0.72rem; letter-spacing:0.06em; text-transform:uppercase; color:var(--site-accent); }
    .site-editorial .timeline-item h3 { font-family:"Cormorant Garamond", Georgia, "Times New Roman", serif; font-size:1.5rem; font-weight:600; margin:0; line-height:1.2; }
    .site-editorial .timeline-company { margin:0.2rem 0 0; font-size:0.9rem; opacity:0.72; }
    .site-editorial .timeline-desc { margin:0.55rem 0 0; font-size:0.92rem; opacity:0.68; max-width:62ch; }
    .site-editorial .projects-grid { display:grid; grid-template-columns:repeat(auto-fit, minmax(min(250px, 100%), 1fr)); gap:1.1rem; margin-top:1.5rem; }
    .site-editorial .project-card { display:flex; flex-direction:column; gap:0.6rem; background:var(--site-surface); border:1px solid color-mix(in srgb, var(--site-ink) 11%, transparent); border-radius:4px; padding:1.35rem 1.25rem; min-width:0; overflow-wrap:anywhere; }
    .site-editorial .project-head { display:flex; flex-direction:column; gap:0.45rem; }
    .site-editorial .project-tag { align-self:flex-start; max-width:100%; font-family:"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size:0.66rem; letter-spacing:0.08em; text-transform:uppercase; color:var(--site-accent); border:1px solid color-mix(in srgb, var(--site-accent) 35%, transparent); border-radius:999px; padding:0.2rem 0.55rem; }
    .site-editorial .project-card h3 { font-family:"Cormorant Garamond", Georgia, "Times New Roman", serif; font-size:1.4rem; font-weight:600; margin:0; line-height:1.2; }
    .site-editorial .project-card p { margin:0; font-size:0.9rem; opacity:0.68; }
    .site-editorial .project-link { margin-top:auto; font-family:"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size:0.72rem; letter-spacing:0.06em; text-transform:uppercase; text-decoration:none; color:var(--site-accent); }
    .site-editorial .project-link:hover { text-decoration:underline; }
    .site-editorial .site-now { background:var(--site-primary); color:var(--site-on-primary); border-bottom:none; }
    .site-editorial .site-now .now-inner { display:flex; flex-wrap:wrap; align-items:flex-end; justify-content:space-between; gap:1.5rem; }
    .site-editorial .site-now .now-inner > * { min-width:0; }
    .site-editorial .site-now h2 { color:var(--site-on-primary); font-size:clamp(1.1rem, 2vw, 1.4rem); font-family:"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-weight:500; letter-spacing:0.12em; text-transform:uppercase; margin-bottom:0.8rem; }
    .site-editorial .now-text { margin:0; max-width:62ch; font-family:"Cormorant Garamond", Georgia, "Times New Roman", serif; font-size:clamp(1.6rem, 3.4vw, 2.5rem); line-height:1.16; overflow-wrap:anywhere; }
    .site-editorial .site-now .site-btn-ghost { border-color:color-mix(in srgb, var(--site-on-primary) 35%, transparent); color:var(--site-on-primary); }
    .site-editorial .site-now .site-btn-ghost:hover { background:color-mix(in srgb, var(--site-on-primary) 10%, transparent); }
    .site-editorial .site-cta { background:var(--site-primary); color:var(--site-on-primary); }
    .site-editorial .site-cta h2, .site-editorial .site-cta p { color:var(--site-on-primary); }
    .site-editorial .site-cta .site-btn-primary { background:var(--site-on-primary); color:var(--site-primary); }
    .site-editorial .site-contact dt { font-family:"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
    .site-editorial .site-contact dd, .site-editorial .site-contact dd a { overflow-wrap:anywhere; }
    .site-editorial .site-footer { border-top:1px solid color-mix(in srgb, var(--site-ink) 12%, transparent); padding:clamp(2rem, 5vw, 3.5rem) 0; opacity:1; }
    .site-editorial .site-footer-inner { display:flex; flex-wrap:wrap; align-items:flex-end; justify-content:space-between; gap:1rem; }
    .site-editorial .site-footer-inner > * { min-width:0; max-width:100%; }
    .site-editorial .site-footer-wordmark { margin:0; font-size:clamp(2rem, 6vw, 4rem); line-height:1; color:var(--site-ink); overflow-wrap:anywhere; }
    .site-editorial .site-footer-top { font-family:"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size:0.72rem; letter-spacing:0.06em; text-transform:uppercase; text-decoration:none; color:var(--site-accent); }
    .site-editorial .site-footer-top:hover { text-decoration:underline; }
    .site-editorial .about-grid p { opacity:0.72; }
    .site-editorial .site-quote blockquote { font-family:"Cormorant Garamond", Georgia, "Times New Roman", serif; font-size:1.25rem; }
    .site-editorial .site-card p, .site-editorial .site-faq p, .site-editorial .site-quote figcaption { opacity:0.7; }
    @media (max-width: 760px) {
      .site-editorial .site-header-inner { flex-wrap:wrap; gap:0.35rem 1rem; padding:0.6rem 0; }
      .site-editorial .site-nav { display:flex; flex-wrap:wrap; gap:0.35rem 0.7rem; font-size:0.66rem; }
      .site-editorial .hero-grid { grid-template-columns:minmax(0, 1fr); }
      .site-editorial .site-hero h1 { font-size:clamp(2.3rem, 11vw, 3.4rem); }
      .site-editorial .site-terminal { margin-top:0.4rem; }
      .site-editorial .index-row { grid-template-columns:auto minmax(0, 1fr); }
      .site-editorial .index-arrow { display:none; }
    }
`;

function renderSeoHead(
  site: Site,
  options: { preview?: boolean; url?: string },
  background: string,
): { lang: string; tags: string } {
  const seo: SiteSeo = site.seo ?? DEFAULT_SEO;
  const title = seo.title || site.name;
  const description = seo.description || site.name;
  const lang = seo.language || "pt-BR";
  const canonical = options.preview
    ? ""
    : seo.canonical || options.url || (seo.siteUrl ? `${seo.siteUrl.replace(/\/+$/, "")}/` : "");
  const robots = options.preview ? "noindex, nofollow" : (seo.robots || "index, follow");
  const ogImage = seo.ogImage || "";
  const locale = lang.replace("-", "_");
  const lines: string[] = [
    `<title>${escapeHtml(title)}</title>`,
    `<meta name="description" content="${escapeAttr(description)}">`,
    `<meta name="robots" content="${escapeAttr(robots)}">`,
    `<meta name="theme-color" content="${escapeAttr(background)}">`,
  ];
  if (seo.keywords) lines.push(`<meta name="keywords" content="${escapeAttr(seo.keywords)}">`);
  if (seo.author) lines.push(`<meta name="author" content="${escapeAttr(seo.author)}">`);
  if (canonical) lines.push(`<link rel="canonical" href="${escapeAttr(canonical)}">`);
  lines.push(`<meta property="og:type" content="website">`);
  lines.push(`<meta property="og:title" content="${escapeAttr(title)}">`);
  lines.push(`<meta property="og:description" content="${escapeAttr(description)}">`);
  lines.push(`<meta property="og:site_name" content="${escapeAttr(site.name)}">`);
  lines.push(`<meta property="og:locale" content="${escapeAttr(locale)}">`);
  if (canonical) lines.push(`<meta property="og:url" content="${escapeAttr(canonical)}">`);
  if (ogImage) lines.push(`<meta property="og:image" content="${escapeAttr(ogImage)}">`);
  lines.push(`<meta name="twitter:card" content="${ogImage ? "summary_large_image" : "summary"}">`);
  lines.push(`<meta name="twitter:title" content="${escapeAttr(title)}">`);
  lines.push(`<meta name="twitter:description" content="${escapeAttr(description)}">`);
  if (ogImage) lines.push(`<meta name="twitter:image" content="${escapeAttr(ogImage)}">`);
  if (seo.twitterHandle) {
    const handle = seo.twitterHandle.startsWith("@") ? seo.twitterHandle : `@${seo.twitterHandle}`;
    lines.push(`<meta name="twitter:site" content="${escapeAttr(handle)}">`);
  }
  const structured: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "Person",
    name: seo.author || site.name,
    description,
  };
  if (canonical) structured.url = canonical;
  if (ogImage) structured.image = ogImage;
  const jsonLd = JSON.stringify(structured).replace(/</g, "\\u003c");
  lines.push(`<script type="application/ld+json">${jsonLd}</script>`);
  return { lang, tags: lines.join("\n  ") };
}

function renderAgentWidget(site: Site, options: { preview?: boolean }): { html: string; script: string; css: string } {
  const agent = site.agent ?? { ...DEFAULT_AGENT, suggestions: [] };
  if (!agent.enabled) return { html: "", script: "", css: "" };
  const suggestions = JSON.stringify(agent.suggestions ?? []);
  const previewAttrs = options.preview
    ? ` data-agent-site-id="${escapeAttr(site.id)}" data-agent-preview="1"`
    : ` data-agent-slug="${escapeAttr(site.slug)}"`;
  const chips = (agent.suggestions ?? [])
    .map((item) => `<button type="button" class="site-agent-chip" data-agent-suggestion>${escapeHtml(item)}</button>`)
    .join("");
  const html = `
<button type="button" class="site-agent-launcher" data-agent-launcher aria-controls="site-agent-panel" aria-expanded="false">
  <span class="site-agent-dot" aria-hidden="true"></span>Falar com ${escapeHtml(agent.name)}
</button>
<section class="site-agent-panel" id="site-agent-panel" data-agent-root data-agent-name="${escapeAttr(agent.name)}" data-agent-greeting="${escapeAttr(agent.greeting)}" data-agent-refusal="${escapeAttr(agent.refusal)}" data-agent-suggestions="${escapeAttr(suggestions)}"${previewAttrs} hidden aria-label="Agente público ${escapeAttr(agent.name)}">
  <header class="site-agent-head">
    <div>
      <p class="site-agent-kicker">Agente de IA</p>
      <strong class="site-agent-title">${escapeHtml(agent.name)}</strong>
    </div>
    <button type="button" class="site-agent-close" data-agent-close aria-label="Fechar conversa">Fechar</button>
  </header>
  <div class="site-agent-messages" data-agent-messages aria-live="polite"></div>
  ${chips ? `<div class="site-agent-suggestions" data-agent-suggestions-host>${chips}</div>` : ""}
  <form class="site-agent-form" data-agent-form>
    <label class="site-agent-label" for="site-agent-input">Sua pergunta</label>
    <div class="site-agent-input-row">
      <input id="site-agent-input" class="site-agent-input" data-agent-input type="text" maxlength="1200" autocomplete="off" placeholder="Pergunte sobre ${escapeHtml(site.name)}…" required>
      <button type="submit" class="site-agent-send" data-agent-send>Enviar</button>
    </div>
  </form>
  <p class="site-agent-note">Responde apenas com base no conteúdo deste site e segue a política configurada.</p>
</section>`;
  const css = `
.site-agent-launcher { position:fixed; right:1.1rem; bottom:1.1rem; z-index:60; display:inline-flex; align-items:center; gap:0.5rem; border:1px solid color-mix(in srgb, var(--site-ink) 18%, transparent); background:var(--site-primary); color:var(--site-on-primary); border-radius:999px; padding:0.7rem 1.05rem; font:inherit; font-weight:700; font-size:0.9rem; cursor:pointer; box-shadow:0 12px 32px rgba(0,0,0,0.25); }
.site-agent-launcher:hover { filter:brightness(1.06); }
.site-agent-dot { width:0.55rem; height:0.55rem; border-radius:50%; background:#4ade80; box-shadow:0 0 0 3px color-mix(in srgb, #4ade80 30%, transparent); }
.site-agent-panel { position:fixed; right:1.1rem; bottom:4.6rem; z-index:61; width:min(390px, calc(100vw - 2.2rem)); max-height:min(620px, calc(100vh - 6rem)); display:flex; flex-direction:column; background:var(--site-bg); color:var(--site-ink); border:1px solid color-mix(in srgb, var(--site-ink) 20%, transparent); border-radius:16px; box-shadow:0 24px 60px rgba(0,0,0,0.35); overflow:hidden; }
.site-agent-panel[hidden] { display:none !important; }
.site-agent-head { display:flex; align-items:center; justify-content:space-between; gap:0.8rem; padding:0.9rem 1rem; border-bottom:1px solid color-mix(in srgb, var(--site-ink) 14%, transparent); background:var(--site-surface); }
.site-agent-kicker { margin:0; font-size:0.68rem; letter-spacing:0.1em; text-transform:uppercase; font-weight:800; color:var(--site-primary); }
.site-agent-title { font-size:1rem; }
.site-agent-close { border:0; background:transparent; color:var(--site-ink); opacity:0.75; cursor:pointer; font:inherit; font-size:0.82rem; font-weight:600; padding:0.3rem 0.4rem; border-radius:7px; }
.site-agent-close:hover { opacity:1; background:color-mix(in srgb, var(--site-ink) 8%, transparent); }
.site-agent-messages { flex:1 1 auto; overflow-y:auto; padding:0.9rem 1rem; display:flex; flex-direction:column; gap:0.6rem; min-height:150px; }
.site-agent-message { max-width:88%; padding:0.62rem 0.78rem; border-radius:12px; font-size:0.9rem; line-height:1.5; white-space:pre-wrap; overflow-wrap:anywhere; }
.site-agent-message.assistant { align-self:flex-start; background:var(--site-surface); border:1px solid color-mix(in srgb, var(--site-ink) 12%, transparent); }
.site-agent-message.user { align-self:flex-end; background:var(--site-primary); color:var(--site-on-primary); }
.site-agent-message.pending { opacity:0.65; font-style:italic; }
.site-agent-suggestions { display:flex; flex-wrap:wrap; gap:0.4rem; padding:0 1rem 0.7rem; }
.site-agent-chip { border:1px solid color-mix(in srgb, var(--site-ink) 18%, transparent); background:transparent; color:var(--site-ink); border-radius:999px; padding:0.35rem 0.65rem; font:inherit; font-size:0.78rem; cursor:pointer; }
.site-agent-chip:hover { border-color:var(--site-primary); color:var(--site-primary); }
.site-agent-form { display:grid; gap:0.35rem; padding:0.75rem 1rem 0.4rem; border-top:1px solid color-mix(in srgb, var(--site-ink) 12%, transparent); }
.site-agent-label { font-size:0.72rem; font-weight:700; opacity:0.7; }
.site-agent-input-row { display:flex; gap:0.45rem; }
.site-agent-input { flex:1; min-width:0; border:1px solid color-mix(in srgb, var(--site-ink) 22%, transparent); border-radius:9px; padding:0.55rem 0.65rem; font:inherit; font-size:0.9rem; background:var(--site-surface); color:var(--site-ink); }
.site-agent-send { border:0; border-radius:9px; padding:0.55rem 0.85rem; background:var(--site-primary); color:var(--site-on-primary); font:inherit; font-weight:700; font-size:0.86rem; cursor:pointer; }
.site-agent-send:disabled { opacity:0.55; cursor:not-allowed; }
.site-agent-note { margin:0; padding:0 1rem 0.75rem; font-size:0.72rem; opacity:0.62; }
@media (max-width: 520px) { .site-agent-panel { right:0.6rem; bottom:4.3rem; width:calc(100vw - 1.2rem); } .site-agent-launcher { right:0.6rem; bottom:0.7rem; } }
`;
  const script = `<script src="/assets/agent.js" defer></script>`;
  return { html, script, css };
}

export function renderSite(site: Site, options: { preview?: boolean; url?: string } = {}): string {
  const theme = site.theme;
  const primary = color(theme.primary, "#2457d6");
  const surface = color(theme.surface, "#f8fafc");
  const background = color(theme.background, "#ffffff");
  const ink = color(theme.text, "#0f172a");
  const accent = color(theme.accent, "#f59e0b");
  const onPrimary = contrastInk(primary);
  const editorial = site.template === "editorial" || site.template === "consultoria" || site.template === "mateus";
  const seoHead = renderSeoHead(site, options, background);
  const agentWidget = renderAgentWidget(site, options);
  const sections = site.content.sections;
  const nav = sections
    .map((section) => String(section.type ?? ""))
    .filter((type) => SECTION_LABELS[type])
    .filter((type, index, all) => all.indexOf(type) === index)
    .map((type) => `<a href="#${escapeAttr(SECTION_IDS[type] ?? type)}">${escapeHtml(SECTION_LABELS[type])}</a>`)
    .join("");
  const body = sections.map((section) => sectionHtml(section, editorial)).join("");
  const hasHero = sections.some((section) => String(section.type ?? "") === "hero");
  const mainHeading = hasHero ? "" : `<h1 class="visually-hidden">${escapeHtml(site.name)}</h1>`;
  const footer = editorial
    ? `<footer class="site-footer"><div class="site-wrap site-footer-inner"><p class="site-footer-wordmark">${escapeHtml(site.name)}</p><a class="site-footer-top" href="#inicio">Voltar ao topo ↑</a></div></footer>`
    : `<footer class="site-footer"><div class="site-wrap">${escapeHtml(site.name)}</div></footer>`;

  return `<!doctype html>
<html lang="${escapeAttr(seoHead.lang)}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  ${seoHead.tags}
  ${editorial ? `<link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,300;0,400;0,500;1,300;1,400&family=Inter:wght@400;500;600&family=JetBrains+Mono:wght@400;500&display=swap">` : ""}
  <style>
    :root { --site-primary:${primary}; --site-on-primary:${onPrimary}; --site-surface:${surface}; --site-bg:${background}; --site-ink:${ink}; --site-accent:${accent}; }
    * { box-sizing: border-box; }
    html { scroll-behavior: smooth; }
    body { margin:0; background:var(--site-bg); color:var(--site-ink); font-family: Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif; line-height:1.6; }
    a { color:var(--site-primary); }
    .site-wrap { width:min(1080px, calc(100% - 2rem)); margin:0 auto; }
    .site-wrap.narrow { width:min(780px, calc(100% - 2rem)); }
    .site-header { position:sticky; top:0; z-index:10; background:color-mix(in srgb, var(--site-bg) 92%, transparent); border-bottom:1px solid color-mix(in srgb, var(--site-ink) 12%, transparent); backdrop-filter: blur(8px); }
    .site-header-inner { display:flex; align-items:center; justify-content:space-between; gap:1rem; min-height:64px; }
    .site-brand { font-weight:800; text-decoration:none; color:var(--site-ink); letter-spacing:-0.02em; }
    .site-nav { display:flex; flex-wrap:wrap; gap:0.4rem 1rem; font-size:0.9rem; }
    .site-nav a { color:var(--site-ink); text-decoration:none; font-weight:600; opacity:0.8; }
    .site-nav a:hover { opacity:1; color:var(--site-primary); }
    .site-hero { padding:clamp(3rem, 8vw, 6.5rem) 0; background:linear-gradient(135deg, var(--site-surface), var(--site-bg)); }
    .hero-grid { display:grid; grid-template-columns:minmax(0, 1.1fr) minmax(0, 0.9fr); gap:2rem; align-items:center; }
    .hero-grid-text { grid-template-columns:minmax(0, 1fr); max-width:820px; }
    .site-eyebrow { color:var(--site-primary); font-weight:800; letter-spacing:0.1em; text-transform:uppercase; font-size:0.78rem; margin:0 0 0.7rem; }
    .site-hero h1 { font-size:clamp(2.1rem, 5vw, 3.7rem); line-height:1.08; letter-spacing:-0.035em; margin:0 0 1rem; }
    .site-lead { font-size:clamp(1rem, 1.8vw, 1.2rem); opacity:0.8; max-width:65ch; margin:0 0 1.5rem; }
    .site-actions { display:flex; flex-wrap:wrap; gap:0.7rem; }
    .site-btn { display:inline-flex; align-items:center; justify-content:center; border-radius:9px; padding:0.7rem 1.15rem; text-decoration:none; font-weight:700; font-size:0.94rem; border:1px solid transparent; }
    .site-btn-primary { background:var(--site-primary); color:var(--site-on-primary); }
    .site-btn-primary:hover { filter:brightness(0.94); }
    .site-btn-ghost { border-color:color-mix(in srgb, var(--site-ink) 22%, transparent); color:var(--site-ink); }
    .site-btn-ghost:hover { background:var(--site-surface); }
    .site-hero-image, .site-about-image { width:100%; border-radius:16px; box-shadow:0 18px 40px rgba(16,24,40,0.14); }
    .site-section { padding:clamp(2.5rem, 6vw, 4.5rem) 0; }
    .site-alt { background:var(--site-surface); }
    .site-section h2, .site-cta h2 { font-size:clamp(1.55rem, 3vw, 2.2rem); line-height:1.18; letter-spacing:-0.02em; margin:0 0 0.7rem; }
    .site-section-lead { opacity:0.75; margin:0 0 1.4rem; max-width:65ch; }
    .site-grid { display:grid; grid-template-columns:repeat(auto-fit, minmax(230px, 1fr)); gap:1rem; margin-top:1.2rem; }
    .site-card { background:var(--site-bg); border:1px solid color-mix(in srgb, var(--site-ink) 12%, transparent); border-radius:13px; padding:1.15rem; }
    .site-card h3 { margin:0 0 0.4rem; font-size:1.05rem; }
    .site-card p { margin:0; opacity:0.8; font-size:0.94rem; }
    .about-grid { display:grid; grid-template-columns:minmax(0, 1.1fr) minmax(0, 0.9fr); gap:2rem; align-items:center; }
    .about-grid p { opacity:0.85; }
    .site-quote { margin:0; background:var(--site-bg); border:1px solid color-mix(in srgb, var(--site-ink) 12%, transparent); border-radius:13px; padding:1.2rem; }
    .site-quote blockquote { margin:0 0 0.8rem; font-size:1rem; }
    .site-quote figcaption { display:flex; flex-direction:column; gap:0.1rem; font-size:0.86rem; }
    .site-quote figcaption span { opacity:0.65; }
    .site-faq { background:var(--site-bg); border:1px solid color-mix(in srgb, var(--site-ink) 12%, transparent); border-radius:10px; padding:0.8rem 1rem; margin-top:0.65rem; }
    .site-faq summary { cursor:pointer; font-weight:700; }
    .site-faq p { opacity:0.8; margin:0.65rem 0 0; }
    .site-cta { background:var(--site-primary); color:var(--site-on-primary); padding:clamp(2.5rem, 6vw, 4.2rem) 0; }
    .site-cta h2 { color:var(--site-on-primary); }
    .site-cta p { opacity:0.88; max-width:65ch; }
    .site-cta .site-btn-primary { background:var(--site-on-primary); color:var(--site-primary); margin-top:0.6rem; }
    .site-contact { display:grid; grid-template-columns:repeat(auto-fit, minmax(210px, 1fr)); gap:0.9rem; margin:1.2rem 0 0; }
    .site-contact dt { font-size:0.78rem; text-transform:uppercase; letter-spacing:0.08em; opacity:0.6; font-weight:700; }
    .site-contact dd { margin:0.15rem 0 0; }
    .site-footer { border-top:1px solid color-mix(in srgb, var(--site-ink) 12%, transparent); padding:1.4rem 0 2rem; font-size:0.86rem; opacity:0.65; }
    .site-preview { background:#101828; color:#fff; text-align:center; padding:0.5rem 1rem; font-size:0.82rem; }
    .stats-grid { display:grid; grid-template-columns:repeat(auto-fit, minmax(210px, 1fr)); gap:1rem; margin-top:1.2rem; }
    .stat-card { background:var(--site-bg); border:1px solid color-mix(in srgb, var(--site-ink) 12%, transparent); border-radius:13px; padding:1.15rem; }
    .stat-value { margin:0 0 0.4rem; font-size:2rem; font-weight:800; line-height:1; color:var(--site-primary); }
    .stat-label { margin:0; font-weight:700; }
    .stat-note { margin:0.4rem 0 0; opacity:0.75; font-size:0.9rem; }
    .stack-list { display:flex; flex-wrap:wrap; gap:0.5rem; list-style:none; padding:0; margin:1.2rem 0 0; }
    .stack-item { border:1px solid color-mix(in srgb, var(--site-ink) 18%, transparent); border-radius:999px; padding:0.45rem 0.8rem; font-size:0.88rem; }
    .index-list { list-style:none; padding:0; margin:1.2rem 0 0; }
    .index-row { display:grid; grid-template-columns:auto minmax(0, 1fr) auto; gap:1rem; align-items:baseline; padding:0.9rem 0; border-bottom:1px solid color-mix(in srgb, var(--site-ink) 12%, transparent); color:inherit; text-decoration:none; }
    .index-num { font-weight:700; opacity:0.6; }
    .index-body { display:flex; flex-direction:column; gap:0.15rem; }
    .index-title { font-weight:700; }
    .index-desc { opacity:0.75; font-size:0.92rem; }
    .timeline { list-style:none; padding:0; margin:1.2rem 0 0; }
    .timeline-item { border-left:2px solid color-mix(in srgb, var(--site-primary) 50%, transparent); padding:0 0 1.4rem 1.2rem; }
    .timeline-period { margin:0 0 0.2rem; font-size:0.82rem; font-weight:700; opacity:0.7; }
    .timeline-item h3 { margin:0; font-size:1.1rem; }
    .timeline-company { margin:0.15rem 0 0; opacity:0.75; font-size:0.92rem; }
    .timeline-desc { margin:0.5rem 0 0; opacity:0.8; }
    .projects-grid { display:grid; grid-template-columns:repeat(auto-fit, minmax(240px, 1fr)); gap:1rem; margin-top:1.2rem; }
    .project-card { background:var(--site-bg); border:1px solid color-mix(in srgb, var(--site-ink) 12%, transparent); border-radius:13px; padding:1.15rem; }
    .project-head { display:flex; flex-direction:column; gap:0.35rem; }
    .project-tag { align-self:flex-start; font-size:0.75rem; font-weight:700; text-transform:uppercase; letter-spacing:0.06em; opacity:0.75; }
    .project-card h3 { margin:0; font-size:1.1rem; }
    .project-card p { margin:0.5rem 0 0; opacity:0.8; font-size:0.94rem; }
    .project-link { display:inline-block; margin-top:0.8rem; font-weight:700; font-size:0.9rem; }
    .site-now { background:var(--site-primary); color:var(--site-on-primary); }
    .site-now h2 { color:var(--site-on-primary); }
    .site-now .now-inner { display:flex; flex-wrap:wrap; align-items:flex-end; justify-content:space-between; gap:1.2rem; }
    .now-text { margin:0; max-width:65ch; }
    .site-now .site-btn-ghost { border-color:color-mix(in srgb, var(--site-on-primary) 35%, transparent); color:var(--site-on-primary); }
    .site-now .site-btn-ghost:hover { background:color-mix(in srgb, var(--site-on-primary) 12%, transparent); }
    .visually-hidden { position:absolute; width:1px; height:1px; padding:0; margin:-1px; overflow:hidden; clip:rect(0 0 0 0); white-space:nowrap; border:0; }
    a:focus-visible, button:focus-visible, summary:focus-visible { outline:2px solid var(--site-primary); outline-offset:3px; }
    [id] { scroll-margin-top:80px; }
    @media (prefers-reduced-motion: reduce) {
      html { scroll-behavior:auto; }
      *, *::before, *::after { animation-duration:0.01ms !important; animation-iteration-count:1 !important; transition-duration:0.01ms !important; scroll-behavior:auto !important; }
    }
    ${editorial ? EDITORIAL_CSS : ""}
    ${agentWidget.css}
    @media (max-width: 760px) { .hero-grid, .about-grid { grid-template-columns:1fr; } .site-nav { display:none; } }
  </style>
</head>
<body${editorial ? ` class="site-editorial"` : ""} data-one-page="true">
${options.preview ? `<div class="site-preview">Prévia administrativa — este site ${site.status === "published" ? "está publicado" : "ainda não foi publicado"}. Nada aqui é indexado.</div>` : ""}
<header class="site-header">
  <div class="site-wrap site-header-inner">
    <a class="site-brand" href="${options.preview ? "#" : `/${site.isPrimary ? "" : `s/${escapeAttr(site.slug)}`}`}">${escapeHtml(site.name)}</a>
    <nav class="site-nav" aria-label="Seções">${nav}</nav>
  </div>
</header>
<main>${mainHeading}${body}</main>
${footer}
${agentWidget.html}
${agentWidget.script}
</body>
</html>`;
}

export function renderSiteNotFound(): string {
  return `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Site não encontrado</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f4f6fb;color:#101828;font-family:system-ui,sans-serif;padding:1.5rem}main{max-width:460px;background:#fff;border:1px solid #dde3ee;border-radius:16px;padding:2rem;box-shadow:0 10px 30px rgba(16,24,40,.08)}a{color:#2457d6}</style></head>
<body><main><p style="font-size:.8rem;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#2457d6;margin:0 0 .5rem">404</p><h1 style="margin:0 0 .7rem">Site não encontrado</h1><p style="color:#5b6478">Este endereço não existe ou o site ainda não foi publicado.</p><a href="/">Voltar ao início</a></main></body></html>`;
}
