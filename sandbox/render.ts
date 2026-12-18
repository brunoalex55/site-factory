import type { Site } from "./site-store.ts";
import { escapeAttr, escapeHtml, safeHref, safeHttpUrl } from "./utils.ts";

const SECTION_IDS: Record<string, string> = {
  hero: "inicio",
  services: "servicos",
  features: "diferenciais",
  about: "sobre",
  testimonials: "depoimentos",
  faq: "faq",
  cta: "contato",
  contact: "contato",
  store: "loja",
};

const SECTION_LABELS: Record<string, string> = {
  services: "Serviços",
  features: "Diferenciais",
  about: "Sobre",
  testimonials: "Depoimentos",
  faq: "Perguntas",
  cta: "Contato",
  contact: "Contato",
  store: "Loja",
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

function sectionHtml(section: Record<string, unknown>): string {
  const type = String(section.type ?? "");
  const id = SECTION_IDS[type] ?? type;
  const title = escapeHtml(section.title);
  const subtitle = escapeHtml(section.subtitle);

  if (type === "hero") {
    const primary = link(section.primaryCta);
    const secondary = link(section.secondaryCta);
    const imageUrl = image(section.image);
    return `<section class="site-hero" id="${escapeAttr(id)}">
      <div class="site-wrap hero-grid${imageUrl ? "" : " hero-grid-text"}">
        <div>
          ${section.eyebrow ? `<p class="site-eyebrow">${escapeHtml(section.eyebrow)}</p>` : ""}
          <h1>${title}</h1>
          ${subtitle ? `<p class="site-lead">${subtitle}</p>` : ""}
          <div class="site-actions">
            ${primary ? `<a class="site-btn site-btn-primary" href="${escapeAttr(primary.href)}">${escapeHtml(primary.label)}</a>` : ""}
            ${secondary ? `<a class="site-btn site-btn-ghost" href="${escapeAttr(secondary.href)}">${escapeHtml(secondary.label)}</a>` : ""}
          </div>
        </div>
        ${imageUrl ? `<img class="site-hero-image" src="${escapeAttr(imageUrl)}" alt="" loading="lazy">` : ""}
      </div>
    </section>`;
  }

  if (type === "services" || type === "features") {
    const cards = items(section.items).map((item) => `<article class="site-card">
      <h3>${escapeHtml(item.title)}</h3>
      ${item.description ? `<p>${escapeHtml(item.description).replace(/\n/g, "<br>")}</p>` : ""}
    </article>`).join("");
    return `<section class="site-section" id="${escapeAttr(id)}">
      <div class="site-wrap">
        <h2>${title}</h2>
        ${subtitle ? `<p class="site-section-lead">${subtitle}</p>` : ""}
        <div class="site-grid">${cards}</div>
      </div>
    </section>`;
  }

  if (type === "about") {
    const imageUrl = image(section.image);
    return `<section class="site-section site-alt" id="${escapeAttr(id)}">
      <div class="site-wrap about-grid">
        <div><h2>${title}</h2>${paragraphs(section.body)}</div>
        ${imageUrl ? `<img class="site-about-image" src="${escapeAttr(imageUrl)}" alt="" loading="lazy">` : ""}
      </div>
    </section>`;
  }

  if (type === "testimonials") {
    const cards = items(section.items).map((item) => `<figure class="site-quote">
      <blockquote>“${escapeHtml(item.quote)}”</blockquote>
      <figcaption><strong>${escapeHtml(item.author)}</strong>${item.role ? `<span>${escapeHtml(item.role)}</span>` : ""}</figcaption>
    </figure>`).join("");
    return `<section class="site-section" id="${escapeAttr(id)}">
      <div class="site-wrap"><h2>${title}</h2><div class="site-grid">${cards}</div></div>
    </section>`;
  }

  if (type === "faq") {
    const list = items(section.items).map((item) => `<details class="site-faq">
      <summary>${escapeHtml(item.question)}</summary>
      <p>${escapeHtml(item.answer).replace(/\n/g, "<br>")}</p>
    </details>`).join("");
    return `<section class="site-section site-alt" id="${escapeAttr(id)}">
      <div class="site-wrap narrow"><h2>${title}</h2>${list}</div>
    </section>`;
  }

  if (type === "cta") {
    const button = link(section.button);
    return `<section class="site-cta" id="${escapeAttr(id)}">
      <div class="site-wrap">
        <h2>${title}</h2>
        ${section.text ? `<p>${escapeHtml(section.text)}</p>` : ""}
        ${button ? `<a class="site-btn site-btn-primary" href="${escapeAttr(button.href)}">${escapeHtml(button.label)}</a>` : ""}
      </div>
    </section>`;
  }

  if (type === "contact") {
    return `<section class="site-section" id="${escapeAttr(id)}">
      <div class="site-wrap narrow">
        <h2>${title}</h2>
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

  if (type === "store") {
    return `<section class="site-section site-alt" id="${escapeAttr(id)}">
      <div class="site-wrap narrow">
        <h2>${title}</h2>
        ${subtitle ? `<p class="site-section-lead">${subtitle}</p>` : ""}
        ${section.note ? `<p class="site-note">${escapeHtml(section.note)}</p>` : ""}
        <div class="site-store-placeholder">A loja deste site está sendo preparada. Volte em breve para conhecer os produtos.</div>
      </div>
    </section>`;
  }

  return "";
}

export function renderSite(site: Site, options: { preview?: boolean } = {}): string {
  const theme = site.theme;
  const primary = color(theme.primary, "#2457d6");
  const surface = color(theme.surface, "#f8fafc");
  const background = color(theme.background, "#ffffff");
  const ink = color(theme.text, "#0f172a");
  const accent = color(theme.accent, "#f59e0b");
  const onPrimary = contrastInk(primary);
  const sections = site.content.sections;
  const nav = sections
    .map((section) => String(section.type ?? ""))
    .filter((type) => SECTION_LABELS[type])
    .filter((type, index, all) => all.indexOf(type) === index)
    .map((type) => `<a href="#${escapeAttr(SECTION_IDS[type] ?? type)}">${escapeHtml(SECTION_LABELS[type])}</a>`)
    .join("");
  const body = sections.map(sectionHtml).join("");

  return `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="description" content="${escapeAttr(site.name)}">
  <title>${escapeHtml(site.name)}</title>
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
    .site-note { background:var(--site-bg); border-left:4px solid var(--site-accent); padding:0.7rem 0.9rem; border-radius:0 8px 8px 0; }
    .site-store-placeholder { border:1px dashed color-mix(in srgb, var(--site-ink) 25%, transparent); border-radius:10px; padding:1.1rem; margin-top:1rem; opacity:0.75; }
    .site-footer { border-top:1px solid color-mix(in srgb, var(--site-ink) 12%, transparent); padding:1.4rem 0 2rem; font-size:0.86rem; opacity:0.65; }
    .site-preview { background:#101828; color:#fff; text-align:center; padding:0.5rem 1rem; font-size:0.82rem; }
    @media (max-width: 760px) { .hero-grid, .about-grid { grid-template-columns:1fr; } .site-nav { display:none; } }
  </style>
</head>
<body>
${options.preview ? `<div class="site-preview">Prévia administrativa — este site ${site.status === "published" ? "está publicado" : "ainda não foi publicado"}. Nada aqui é indexado.</div>` : ""}
<header class="site-header">
  <div class="site-wrap site-header-inner">
    <a class="site-brand" href="${options.preview ? "#" : `/${site.isPrimary ? "" : `s/${escapeAttr(site.slug)}`}`}">${escapeHtml(site.name)}</a>
    <nav class="site-nav" aria-label="Seções">${nav}</nav>
  </div>
</header>
<main>${body}</main>
<footer class="site-footer"><div class="site-wrap">${escapeHtml(site.name)}</div></footer>
</body>
</html>`;
}

export function renderSiteNotFound(): string {
  return `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Site não encontrado</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f4f6fb;color:#101828;font-family:system-ui,sans-serif;padding:1.5rem}main{max-width:460px;background:#fff;border:1px solid #dde3ee;border-radius:16px;padding:2rem;box-shadow:0 10px 30px rgba(16,24,40,.08)}a{color:#2457d6}</style></head>
<body><main><p style="font-size:.8rem;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#2457d6;margin:0 0 .5rem">404</p><h1 style="margin:0 0 .7rem">Site não encontrado</h1><p style="color:#5b6478">Este endereço não existe ou o site ainda não foi publicado.</p><a href="/">Voltar ao início</a></main></body></html>`;
}
