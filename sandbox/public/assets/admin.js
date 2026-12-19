(function () {
  "use strict";

  const app = document.getElementById("app");
  const who = document.getElementById("adminWho");
  const toast = document.getElementById("toast");
  const tabs = Array.from(document.querySelectorAll(".tab"));

  const state = {
    me: null,
    settings: null,
    tab: "overview",
    analyticsDays: 30,
    analyticsSiteId: "",
  };

  function formatNumber(value) {
    return Number(value || 0).toLocaleString("pt-BR");
  }

  function formatDay(day) {
    if (!day) return "";
    const parts = String(day).split("-");
    return parts.length === 3 ? parts[2] + "/" + parts[1] : day;
  }

  function el(tag, props) {
    const node = document.createElement(tag);
    const p = props || {};
    Object.keys(p).forEach(function (key) {
      const value = p[key];
      if (value === undefined || value === null) return;
      if (key === "class") { node.className = value; return; }
      if (key === "text") { node.textContent = String(value); return; }
      if (key === "style") { node.setAttribute("style", String(value)); return; }
      if (key.indexOf("on") === 0 && typeof value === "function") {
        node.addEventListener(key.slice(2).toLowerCase(), value);
        return;
      }
      if (key in node) {
        if (typeof node[key] === "boolean") { node[key] = Boolean(value); return; }
        if (value !== false) node[key] = value;
        return;
      }
      if (value === false) return;
      node.setAttribute(key, String(value));
    });
    for (let i = 2; i < arguments.length; i++) {
      const child = arguments[i];
      if (child === undefined || child === null || child === false) continue;
      if (Array.isArray(child)) {
        child.forEach(function (item) { if (item !== undefined && item !== null && item !== false) node.append(item instanceof Node ? item : document.createTextNode(String(item))); });
      } else {
        node.append(child instanceof Node ? child : document.createTextNode(String(child)));
      }
    }
    return node;
  }

  function showToast(message) {
    if (!toast) return;
    toast.textContent = message;
    toast.hidden = false;
    clearTimeout(showToast.timer);
    showToast.timer = setTimeout(function () { toast.hidden = true; }, 2600);
  }

  function makeAlert() {
    return el("div", { class: "alert alert-error", hidden: true, role: "alert" });
  }

  function setAlert(node, message, kind) {
    if (!message) { node.hidden = true; node.textContent = ""; return; }
    node.className = "alert " + (kind === "ok" ? "alert-ok" : kind === "warn" ? "alert-warn" : "alert-error");
    node.textContent = message;
    node.hidden = false;
  }

  async function api(path, options) {
    const opts = Object.assign({ credentials: "same-origin", headers: {} }, options || {});
    opts.headers = Object.assign({}, opts.headers || {});
    if (opts.body !== undefined && typeof opts.body !== "string") {
      opts.headers["Content-Type"] = "application/json";
      opts.body = JSON.stringify(opts.body);
    }
    if (opts.method && opts.method !== "GET" && opts.method !== "HEAD") {
      opts.headers["X-Factory-CSRF"] = "1";
    }
    const res = await fetch(path, opts);
    let data = {};
    try { data = await res.json(); } catch (_) {}
    if (res.status === 401) {
      window.location.assign("/admin/login");
      throw new Error(data.error || "Sessão expirada.");
    }
    if (!res.ok) throw new Error(data.error || "Não foi possível concluir a operação.");
    return data;
  }

  async function withBusy(button, run) {
    if (button) button.disabled = true;
    try {
      await run();
    } finally {
      if (button) button.disabled = false;
    }
  }

  function mount(node) {
    app.replaceChildren(node);
  }

  function loading() {
    mount(el("div", { class: "card" }, el("p", { class: "muted", text: "Carregando…" })));
  }

  function errorView(err) {
    mount(el("div", { class: "card" }, el("div", { class: "alert alert-error", text: err && err.message ? err.message : "Erro inesperado." })));
  }

  // --- Overview -----------------------------------------------------------

  async function renderOverview() {
    loading();
    const results = await Promise.all([api("/api/admin/overview"), api("/api/admin/settings")]);
    const overview = results[0];
    const settings = results[1].settings;
    state.settings = settings;
    const c = overview.counts;

    const cards = el("div", { class: "grid-cards" },
      statCard("Sites", String(c.sites), c.publishedSites + " publicado(s)"),
      statCard("Visitas (30 dias)", String(c.visits30d), "Hoje: " + c.visitsToday),
    );

    const checklist = el("ul", { class: "checklist" },
      checkItem(true, "Criar o primeiro administrador"),
      checkItem(Boolean(overview.checklist.aiConfigured), "Conectar uma IA (opcional)"),
      checkItem(Boolean(settings.googleEnabled), "Configurar login com Google (opcional)"),
      checkItem(Boolean(overview.checklist.hasSite), "Criar o primeiro site"),
      checkItem(Boolean(overview.checklist.hasPublishedSite), "Publicar um site"),
    );

    mount(el("div", {},
      el("div", { class: "page-head" },
        el("div", {},
          el("h1", { text: "Início" }),
          el("p", { text: "Visão geral do seu BackOffice " + (overview.siteName || "Site Factory") + "." })
        )
      ),
      cards,
      el("section", { class: "section" },
        el("h2", { text: "Primeiros passos" }),
        el("p", { class: "muted", text: "Os itens ficam marcados conforme você conclui cada etapa." }),
        checklist
      ),
      el("section", { class: "section" },
        el("h2", { text: "Recursos" }),
        el("p", { class: "muted", text: "Gerencie sites, conteúdo, administradores, login com Google, agente de IA e analytics sem sair do BackOffice." })
      )
    ));
  }

  function statCard(label, value, detail) {
    return el("div", { class: "stat" },
      el("div", { class: "label", text: label }),
      el("div", { class: "value", text: value }),
      detail ? el("div", { class: "hint", text: detail }) : null
    );
  }

  function checkItem(done, label) {
    return el("li", {},
      el("span", { class: "check" + (done ? " done" : ""), "aria-hidden": "true", text: done ? "✓" : "" }),
      el("span", { text: label })
    );
  }

  // --- Sites --------------------------------------------------------------

  function siteBadges(site) {
    return el("div", { class: "badges" },
      el("span", { class: "badge " + (site.status === "published" ? "ok" : "warn"), text: site.status === "published" ? "Publicado" : "Rascunho" }),
      site.isPrimary ? el("span", { class: "badge ok", text: "Principal" }) : null
    );
  }

  async function renderSites() {
    loading();
    const results = await Promise.all([api("/api/admin/sites"), api("/api/admin/meta")]);
    const sites = results[0].sites;
    const meta = results[1];
    state.meta = meta;

    const alert = makeAlert();
    const nameInput = el("input", { type: "text", maxLength: 120, required: true, placeholder: "Ex.: Consultoria Aurora" });
    const slugInput = el("input", { type: "text", maxLength: 60, placeholder: "gerado a partir do nome" });
    const templateSelect = el("select", {}, meta.templates.map(function (template) {
      return el("option", { value: template.id, text: template.label });
    }));
    if (meta.templates.some(function (template) { return template.id === "editorial"; })) {
      templateSelect.value = "editorial";
    } else if (meta.templates[0]) {
      templateSelect.value = meta.templates[0].id;
    }
    const briefingInput = el("textarea", { rows: 3, maxLength: 4000, placeholder: "Opcional: descreva o negócio, os serviços e o tom desejado." });
    const createBtn = el("button", { class: "btn btn-primary", type: "submit", text: "Criar site" });

    const createForm = el("form", {
      class: "form",
      onSubmit: async function (event) {
        event.preventDefault();
        setAlert(alert, "");
        await withBusy(createBtn, async function () {
          try {
            const res = await api("/api/admin/sites", {
              method: "POST",
              body: {
                name: nameInput.value.trim(),
                slug: slugInput.value.trim(),
                template: templateSelect.value,
                briefing: briefingInput.value.trim(),
              },
            });
            showToast("Site criado.");
            await renderSiteEditor(res.site.id);
          } catch (err) {
            setAlert(alert, err.message);
          }
        });
      },
    },
      el("h2", { text: "Novo site" }),
      el("p", { class: "muted", text: "Escolha um modelo para começar. O site nasce como rascunho; você edita e publica quando estiver pronto." }),
      el("div", { class: "grid-2" },
        el("label", { class: "field" }, el("span", { text: "Nome do site" }), nameInput),
        el("label", { class: "field" }, el("span", { text: "Endereço (slug)" }), slugInput)
      ),
      el("label", { class: "field" }, el("span", { text: "Modelo inicial" }), templateSelect),
      el("label", { class: "field" }, el("span", { text: "Briefing (opcional)" }), briefingInput),
      alert,
      el("div", { class: "form-actions" }, createBtn)
    );

    const list = el("div", {});
    if (sites.length === 0) {
      list.append(el("div", { class: "placeholder-box", text: "Nenhum site criado ainda. Use o formulário acima para começar." }));
    } else {
      sites.forEach(function (site) { list.append(siteListCard(site)); });
    }

    mount(el("div", {},
      el("div", { class: "page-head" },
        el("div", {},
          el("h1", { text: "Sites" }),
          el("p", { text: "Crie, edite, pré-visualize e publique os sites desta instalação." })
        )
      ),
      el("section", { class: "section" }, createForm),
      el("section", { class: "section" }, el("h2", { text: "Seus sites" }), list)
    ));
  }

  function siteListCard(site) {
    const actions = el("div", { class: "inline-actions" });
    const editBtn = el("button", { class: "btn btn-small btn-primary", type: "button", text: "Editar" });
    editBtn.addEventListener("click", function () { renderSiteEditor(site.id); });
    actions.append(editBtn);

    const previewBtn = el("button", { class: "btn btn-small", type: "button", text: "Prévia" });
    previewBtn.addEventListener("click", function () {
      window.open("/api/admin/sites/" + encodeURIComponent(site.id) + "/preview", "_blank", "noopener");
    });
    actions.append(previewBtn);

    const toggleBtn = el("button", {
      class: "btn btn-small",
      type: "button",
      text: site.status === "published" ? "Despublicar" : "Publicar",
    });
    toggleBtn.addEventListener("click", async function () {
      await withBusy(toggleBtn, async function () {
        try {
          await api("/api/admin/sites/" + encodeURIComponent(site.id) + (site.status === "published" ? "/unpublish" : "/publish"), { method: "POST", body: {} });
          showToast(site.status === "published" ? "Site despublicado." : "Site publicado.");
          await renderSites();
        } catch (err) {
          showToast(err.message);
        }
      });
    });
    actions.append(toggleBtn);

    if (site.status === "published" && !site.isPrimary) {
      const primaryBtn = el("button", { class: "btn btn-small", type: "button", text: "Tornar principal" });
      primaryBtn.addEventListener("click", async function () {
        await withBusy(primaryBtn, async function () {
          try {
            await api("/api/admin/sites/" + encodeURIComponent(site.id) + "/primary", { method: "POST", body: {} });
            showToast("Este site agora aparece na página inicial.");
            await renderSites();
          } catch (err) {
            showToast(err.message);
          }
        });
      });
      actions.append(primaryBtn);
    }

    if (site.status === "published") {
      const openLink = el("a", {
        class: "btn btn-small btn-ghost",
        href: site.isPrimary ? "/" : "/s/" + encodeURIComponent(site.slug),
        target: "_blank",
        rel: "noopener",
        text: "Abrir site",
      });
      actions.append(openLink);
    }

    const removeBtn = el("button", { class: "btn btn-small btn-danger", type: "button", text: "Excluir" });
    removeBtn.addEventListener("click", async function () {
      if (!window.confirm("Excluir o site “" + site.name + "”? Esta ação também remove as visualizações registradas dele e não pode ser desfeita.")) return;
      await withBusy(removeBtn, async function () {
        try {
          await api("/api/admin/sites/" + encodeURIComponent(site.id), { method: "DELETE" });
          showToast("Site excluído.");
          await renderSites();
        } catch (err) {
          showToast(err.message);
        }
      });
    });
    actions.append(removeBtn);

    return el("div", { class: "row-card" },
      el("div", { class: "row-title" },
        el("strong", { text: site.name }),
        siteBadges(site)
      ),
      el("div", { class: "hint", text: (site.isPrimary ? "/" : "/s/" + site.slug) + " · " + site.viewCount + " visualização(ões)" }),
      actions
    );
  }

  const THEME_LABELS = {
    primary: "Cor primária",
    surface: "Cor de superfície",
    background: "Cor de fundo",
    text: "Cor do texto",
    accent: "Cor de destaque",
  };

  const SEO_FIELDS = [
    { key: "title", label: "Título SEO (<title>)" },
    { key: "description", label: "Descrição SEO (meta description)", multiline: true },
    { key: "keywords", label: "Palavras-chave" },
    { key: "author", label: "Autor" },
    { key: "language", label: "Idioma (ex.: pt-BR ou en)" },
    { key: "robots", label: "Robots (ex.: index, follow)" },
    { key: "canonical", label: "URL canônica" },
    { key: "ogImage", label: "Imagem OG (URL https)" },
    { key: "siteUrl", label: "URL do site" },
    { key: "twitterHandle", label: "Twitter/X (@conta)" },
  ];

  async function renderSiteEditor(id) {
    loading();
    const results = await Promise.all([
      api("/api/admin/sites/" + encodeURIComponent(id)),
      api("/api/admin/meta"),
    ]);
    const site = results[0].site;
    const meta = results[1];
    state.meta = meta;

    const editor = { site: site, sections: JSON.parse(JSON.stringify(site.content.sections || [])), aiLog: [] };

    const backBtn = el("button", { class: "btn btn-small", type: "button", text: "← Voltar para sites" });
    backBtn.addEventListener("click", function () { renderSites(); });

    const nameInput = el("input", { type: "text", value: site.name, maxLength: 120, required: true });
    const slugInput = el("input", { type: "text", value: site.slug, maxLength: 60, required: true });
    const briefingInput = el("textarea", { rows: 3, maxLength: 4000, value: site.briefing || "" });
    const templateLabel = (meta.templates.find(function (template) { return template.id === site.template; }) || {}).label || site.template;
    const themeInputs = {};
    const themeGrid = el("div", { class: "grid-2" });
    Object.keys(meta.theme).forEach(function (key) {
      const input = el("input", { type: "color", value: site.theme[key] || meta.theme[key] });
      themeInputs[key] = input;
      themeGrid.append(el("label", { class: "field" }, el("span", { text: THEME_LABELS[key] || key }), input));
    });

    const seoInputs = {};
    const seoGrid = el("div", { class: "grid-2" });
    SEO_FIELDS.forEach(function (field) {
      const value = (site.seo && site.seo[field.key]) || "";
      const input = field.multiline
        ? el("textarea", { rows: 2, value: value, maxLength: field.key === "description" ? 320 : 500 })
        : el("input", { type: "text", value: value, maxLength: field.key === "keywords" ? 300 : 500 });
      seoInputs[field.key] = input;
      seoGrid.append(el("label", { class: "field" }, el("span", { text: field.label }), input));
    });

    const agentConfig = site.agent || {};
    const agentEnabled = el("input", { type: "checkbox", checked: Boolean(agentConfig.enabled) });
    const agentName = el("input", { type: "text", value: agentConfig.name || "", maxLength: 60, placeholder: "Ex.: Iris" });
    const agentGreeting = el("textarea", { rows: 3, maxLength: 500, value: agentConfig.greeting || "", placeholder: "Saudação exibida ao abrir a conversa." });
    const agentAllowed = el("textarea", { rows: 2, maxLength: 500, value: agentConfig.allowedTopics || "", placeholder: "Assuntos que o agente pode responder." });
    const agentBlocked = el("textarea", { rows: 3, maxLength: 500, value: agentConfig.blockedTopics || "", placeholder: "Assuntos que o agente não pode responder." });
    const agentRefusal = el("textarea", { rows: 7, maxLength: 1800, value: agentConfig.refusal || "", placeholder: "Mensagem exata de recusa para perguntas fora do escopo ou proibidas." });
    const agentSuggestions = el("textarea", { rows: 3, value: (agentConfig.suggestions || []).join("\n"), placeholder: "Uma sugestão de pergunta por linha (até 6)." });

    const alert = makeAlert();
    const sectionsHost = el("div", { class: "sections-host" });
    const addSelect = el("select", {});
    const addBtn = el("button", { class: "btn btn-small", type: "button", text: "Adicionar seção" });

    function availableSections() {
      const used = new Set(editor.sections.map(function (section) { return section.type; }));
      return meta.sections.filter(function (section) { return !used.has(section.type); });
    }

    function refreshAddOptions() {
      const available = availableSections();
      addSelect.replaceChildren();
      if (available.length === 0) {
        addSelect.append(el("option", { value: "", text: "Todas as seções já estão em uso" }));
        addBtn.disabled = true;
        return;
      }
      addBtn.disabled = false;
      available.forEach(function (section) {
        addSelect.append(el("option", { value: section.type, text: section.label }));
      });
    }

    function defaultSection(schema) {
      const section = { type: schema.type };
      schema.fields.forEach(function (field) {
        if (field.type === "list") section[field.name] = [];
        else if (field.type === "link") section[field.name] = { label: "", href: "" };
        else section[field.name] = "";
      });
      return section;
    }

    function rerenderSections() {
      sectionsHost.replaceChildren();
      editor.sections.forEach(function (section, index) {
        sectionsHost.append(sectionCard(section, index));
      });
      refreshAddOptions();
    }

    function sectionCard(section, index) {
      const schema = meta.sections.find(function (item) { return item.type === section.type; });
      if (!schema) return el("div", { class: "row-card", text: "Seção desconhecida: " + section.type });
      const card = el("div", { class: "row-card section-editor" });
      const up = el("button", { class: "btn btn-small", type: "button", text: "↑", "aria-label": "Mover para cima" });
      const down = el("button", { class: "btn btn-small", type: "button", text: "↓", "aria-label": "Mover para baixo" });
      const remove = el("button", { class: "btn btn-small btn-danger", type: "button", text: "Remover" });
      up.disabled = index === 0;
      down.disabled = index === editor.sections.length - 1;
      up.addEventListener("click", function () {
        if (index === 0) return;
        const moved = editor.sections.splice(index, 1)[0];
        editor.sections.splice(index - 1, 0, moved);
        rerenderSections();
      });
      down.addEventListener("click", function () {
        if (index >= editor.sections.length - 1) return;
        const moved = editor.sections.splice(index, 1)[0];
        editor.sections.splice(index + 1, 0, moved);
        rerenderSections();
      });
      remove.addEventListener("click", function () {
        editor.sections.splice(index, 1);
        rerenderSections();
      });
      card.append(el("div", { class: "row-title" },
        el("strong", { text: schema.label }),
        el("div", { class: "inline-actions" }, up, down, remove)
      ));
      schema.fields.forEach(function (field) {
        card.append(fieldEditor(section, field));
      });
      return card;
    }

    function fieldEditor(section, field) {
      if (field.type === "list") {
        const wrap = el("div", { class: "list-editor" });
        wrap.append(el("strong", { text: field.label }));
        const list = Array.isArray(section[field.name]) ? section[field.name] : [];
        section[field.name] = list;
        list.forEach(function (item, itemIndex) {
          const itemCard = el("div", { class: "row-card" });
          const itemHeader = el("div", { class: "row-title" },
            el("span", { class: "hint", text: (field.itemLabel || "item") + " " + (itemIndex + 1) })
          );
          const removeItem = el("button", { class: "btn btn-small btn-danger", type: "button", text: "Remover" });
          removeItem.addEventListener("click", function () {
            list.splice(itemIndex, 1);
            rerenderSections();
          });
          itemHeader.append(removeItem);
          itemCard.append(itemHeader);
          (field.itemFields || []).forEach(function (itemField) {
            const label = el("label", { class: "field" }, el("span", { text: itemField.label + (itemField.required ? " *" : "") }));
            const input = inputFor(itemField, item[itemField.name] || "");
            input.addEventListener("input", function () { item[itemField.name] = input.value; });
            label.append(input);
            itemCard.append(label);
          });
          wrap.append(itemCard);
        });
        const addItem = el("button", { class: "btn btn-small", type: "button", text: "Adicionar " + (field.itemLabel || "item") });
        addItem.addEventListener("click", function () {
          const item = {};
          (field.itemFields || []).forEach(function (itemField) { item[itemField.name] = ""; });
          list.push(item);
          rerenderSections();
        });
        wrap.append(addItem);
        return wrap;
      }

      if (field.type === "link") {
        const current = section[field.name] && typeof section[field.name] === "object" ? section[field.name] : { label: "", href: "" };
        section[field.name] = current;
        const label = el("label", { class: "field" }, el("span", { text: field.label + " — rótulo" }));
        const labelInput = el("input", { type: "text", value: current.label || "", maxLength: 80 });
        labelInput.addEventListener("input", function () { current.label = labelInput.value; });
        label.append(labelInput);
        const hrefLabel = el("label", { class: "field" }, el("span", { text: field.label + " — link" }));
        const hrefInput = el("input", { type: "text", value: current.href || "", maxLength: 500, placeholder: "#contato, /pagina ou https://…" });
        hrefInput.addEventListener("input", function () { current.href = hrefInput.value; });
        hrefLabel.append(hrefInput);
        return el("div", { class: "grid-2" }, label, hrefLabel);
      }

      const wrap = el("label", { class: "field" }, el("span", { text: field.label + (field.required ? " *" : "") }));
      const input = inputFor(field, section[field.name] || "");
      input.addEventListener("input", function () { section[field.name] = input.value; });
      wrap.append(input);
      return wrap;
    }

    function inputFor(field, value) {
      const tag = field.type === "textarea" ? "textarea" : "input";
      const props = { value: value, maxLength: field.max || undefined };
      if (tag === "textarea") props.rows = 3;
      else props.type = field.type === "url" ? "url" : field.type === "email" ? "email" : "text";
      return el(tag, props);
    }

    addBtn.addEventListener("click", function () {
      const schema = meta.sections.find(function (item) { return item.type === addSelect.value; });
      if (!schema) return;
      editor.sections.push(defaultSection(schema));
      rerenderSections();
    });

    const previewFrame = el("iframe", {
      class: "site-preview-frame",
      title: "Pré-visualização do site",
      src: "/api/admin/sites/" + encodeURIComponent(id) + "/preview",
    });
    function refreshPreview() {
      previewFrame.src = "/api/admin/sites/" + encodeURIComponent(id) + "/preview?t=" + Date.now();
    }
    const refreshPreviewBtn = el("button", { class: "btn btn-small", type: "button", text: "Atualizar prévia" });
    refreshPreviewBtn.addEventListener("click", refreshPreview);

    function syncInputs(nextSite) {
      nameInput.value = nextSite.name || "";
      slugInput.value = nextSite.slug || "";
      briefingInput.value = nextSite.briefing || "";
      Object.keys(themeInputs).forEach(function (key) {
        if (nextSite.theme && nextSite.theme[key]) themeInputs[key].value = nextSite.theme[key];
      });
      Object.keys(seoInputs).forEach(function (key) {
        seoInputs[key].value = (nextSite.seo && nextSite.seo[key]) || "";
      });
      const a = nextSite.agent || {};
      agentEnabled.checked = Boolean(a.enabled);
      agentName.value = a.name || "";
      agentGreeting.value = a.greeting || "";
      agentAllowed.value = a.allowedTopics || "";
      agentBlocked.value = a.blockedTopics || "";
      agentRefusal.value = a.refusal || "";
      agentSuggestions.value = (a.suggestions || []).join("\n");
      editor.sections = JSON.parse(JSON.stringify((nextSite.content && nextSite.content.sections) || []));
      rerenderSections();
    }

    function editorPayload() {
      const theme = {};
      Object.keys(themeInputs).forEach(function (key) { theme[key] = themeInputs[key].value; });
      const seo = {};
      Object.keys(seoInputs).forEach(function (key) { seo[key] = seoInputs[key].value; });
      const agent = {
        enabled: agentEnabled.checked,
        name: agentName.value.trim(),
        greeting: agentGreeting.value.trim(),
        allowedTopics: agentAllowed.value.trim(),
        blockedTopics: agentBlocked.value.trim(),
        refusal: agentRefusal.value.trim(),
        suggestions: agentSuggestions.value.split(/\r?\n/).map(function (item) { return item.trim(); }).filter(Boolean).slice(0, 6),
      };
      return {
        name: nameInput.value.trim(),
        slug: slugInput.value.trim(),
        briefing: briefingInput.value,
        theme: theme,
        seo: seo,
        agent: agent,
        content: { sections: editor.sections },
      };
    }

    async function saveSite(silent) {
      const res = await api("/api/admin/sites/" + encodeURIComponent(id), { method: "PUT", body: editorPayload() });
      editor.site = res.site;
      if (!silent) {
        setAlert(alert, "Alterações salvas.", "ok");
        showToast("Site salvo.");
        refreshPreview();
      }
      return res.site;
    }

    async function saveThenAction(action, successMessage) {
      await saveSite(true);
      await action();
      showToast(successMessage);
      await renderSiteEditor(id);
    }

    const aiAlert = makeAlert();
    const aiInstruction = el("textarea", {
      rows: 4,
      maxLength: 4000,
      placeholder: "Ex.: crie um visual escuro em preto e laranja, com abertura em destaque, serviços, projetos e contato; ajuste os textos para uma consultoria de tecnologia.",
    });
    const aiSubmitBtn = el("button", { class: "btn btn-primary", type: "submit", text: "Enviar para a IA" });
    const aiLog = el("div", { class: "ai-log", "aria-live": "polite" });
    function appendAiLog(role, message) {
      editor.aiLog.push({ role: role, message: message });
      aiLog.replaceChildren();
      editor.aiLog.forEach(function (entry) {
        aiLog.append(el("div", { class: "ai-log-entry " + (entry.role === "user" ? "user" : "assistant") },
          el("strong", { text: entry.role === "user" ? "Você" : "IA" }),
          el("p", { text: entry.message })
        ));
      });
      aiLog.scrollTop = aiLog.scrollHeight;
    }
    const aiForm = el("form", {
      class: "form",
      onSubmit: async function (event) {
        event.preventDefault();
        setAlert(aiAlert, "");
        const instruction = aiInstruction.value.trim();
        if (!instruction) {
          setAlert(aiAlert, "Descreva o que a IA deve criar ou ajustar no site.");
          return;
        }
        await withBusy(aiSubmitBtn, async function () {
          try {
            setAlert(aiAlert, "A IA está criando o template (tema, SEO e seções one-page)…", "warn");
            await saveSite(true);
            const res = await api("/api/admin/sites/" + encodeURIComponent(id) + "/ai-design", {
              method: "POST",
              body: { instruction: instruction },
            });
            editor.site = res.site;
            syncInputs(res.site);
            refreshPreview();
            aiInstruction.value = "";
            appendAiLog("user", instruction);
            appendAiLog("assistant", "Template atualizado pela IA. A pré-visualização ao lado já mostra o resultado.");
            setAlert(aiAlert, "");
            showToast("Template atualizado pela IA.");
          } catch (err) {
            setAlert(aiAlert, err.message);
          }
        });
      },
    },
      el("p", { class: "muted", text: "A IA cria ou altera o tema visual, o SEO e as seções de uma página única. O resultado aparece imediatamente no pré-visualizador ao lado; depois você pode publicar ou refinar o pedido." }),
      el("label", { class: "field" }, el("span", { text: "O que a IA deve criar ou mudar?" }), aiInstruction),
      aiAlert,
      el("div", { class: "form-actions" }, aiSubmitBtn),
      aiLog
    );

    const manualPanel = el("div", { class: "editor-mode-panel" });
    const aiPanel = el("div", { class: "editor-mode-panel", hidden: true });
    const manualModeBtn = el("button", { class: "btn btn-small mode-btn active", type: "button", text: "Editar mesmo" });
    const aiModeBtn = el("button", { class: "btn btn-small mode-btn", type: "button", text: "Criar com IA" });
    function setEditorMode(mode) {
      const isAi = mode === "ai";
      manualPanel.hidden = isAi;
      aiPanel.hidden = !isAi;
      manualModeBtn.classList.toggle("active", !isAi);
      aiModeBtn.classList.toggle("active", isAi);
    }
    manualModeBtn.addEventListener("click", function () { setEditorMode("manual"); });
    aiModeBtn.addEventListener("click", function () { setEditorMode("ai"); });
    aiPanel.append(aiForm);

    const generateBtn = el("button", { class: "btn btn-small", type: "button", text: "Gerar conteúdo com IA" });
    generateBtn.addEventListener("click", async function () {
      setAlert(alert, "");
      await withBusy(generateBtn, async function () {
        try {
          await saveSite(true);
          await api("/api/admin/sites/" + encodeURIComponent(id) + "/generate", {
            method: "POST",
            body: { briefing: briefingInput.value },
          });
          showToast("Conteúdo gerado pela IA.");
          await renderSiteEditor(id);
        } catch (err) {
          setAlert(alert, err.message);
        }
      });
    });

    const saveBtn = el("button", { class: "btn btn-primary", type: "button", text: "Salvar rascunho" });
    saveBtn.addEventListener("click", async function () {
      setAlert(alert, "");
      await withBusy(saveBtn, async function () {
        try { await saveSite(false); } catch (err) { setAlert(alert, err.message); }
      });
    });

    const previewBtn = el("button", { class: "btn", type: "button", text: "Prévia" });
    previewBtn.addEventListener("click", async function () {
      setAlert(alert, "");
      await withBusy(previewBtn, async function () {
        try {
          await saveSite(true);
          window.open("/api/admin/sites/" + encodeURIComponent(id) + "/preview", "_blank", "noopener");
        } catch (err) {
          setAlert(alert, err.message);
        }
      });
    });

    const publishBtn = el("button", { class: "btn", type: "button", text: site.status === "published" ? "Despublicar" : "Publicar" });
    publishBtn.addEventListener("click", async function () {
      setAlert(alert, "");
      await withBusy(publishBtn, async function () {
        try {
          if (site.status === "published") {
            await saveThenAction(async function () {
              await api("/api/admin/sites/" + encodeURIComponent(id) + "/unpublish", { method: "POST", body: {} });
            }, "Site despublicado.");
          } else {
            await saveThenAction(async function () {
              await api("/api/admin/sites/" + encodeURIComponent(id) + "/publish", { method: "POST", body: {} });
            }, "Site publicado.");
          }
        } catch (err) {
          setAlert(alert, err.message);
        }
      });
    });

    const primaryBtn = site.status === "published" && !site.isPrimary
      ? el("button", { class: "btn", type: "button", text: "Tornar principal" })
      : null;
    if (primaryBtn) {
      primaryBtn.addEventListener("click", async function () {
        setAlert(alert, "");
        await withBusy(primaryBtn, async function () {
          try {
            await saveThenAction(async function () {
              await api("/api/admin/sites/" + encodeURIComponent(id) + "/primary", { method: "POST", body: {} });
            }, "Este site agora aparece na página inicial.");
          } catch (err) {
            setAlert(alert, err.message);
          }
        });
      });
    }

    const deleteBtn = el("button", { class: "btn btn-danger", type: "button", text: "Excluir site" });
    deleteBtn.addEventListener("click", async function () {
      if (!window.confirm("Excluir o site “" + site.name + "”? Esta ação não pode ser desfeita.")) return;
      await withBusy(deleteBtn, async function () {
        try {
          await api("/api/admin/sites/" + encodeURIComponent(id), { method: "DELETE" });
          showToast("Site excluído.");
          await renderSites();
        } catch (err) {
          setAlert(alert, err.message);
        }
      });
    });

    rerenderSections();

    manualPanel.append(
      el("section", { class: "section" },
        el("h2", { text: "Tema visual" }),
        el("p", { class: "muted", text: "Cores do template. O modelo é sempre one-page (página única)." }),
        el("p", { class: "hint", text: "Modelo: " + templateLabel + " (define o visual do site)." }),
        themeGrid
      ),
      el("section", { class: "section" },
        el("h2", { text: "SEO e idioma" }),
        el("p", { class: "muted", text: "Tags de título, descrição, robots, redes sociais e dados estruturados das páginas públicas." }),
        seoGrid
      ),
      el("section", { class: "section" },
        el("h2", { text: "Conteúdo do site (one-page)" }),
        el("p", { class: "muted", text: "Adicione, remova e reordene as seções. Cada tipo pode aparecer uma vez." }),
        sectionsHost,
        el("div", { class: "inline-actions" }, addSelect, addBtn)
      ),
      el("section", { class: "section" },
        el("h2", { text: "Agente público (IA do site)" }),
        el("p", { class: "muted", text: "Um chat público opcional no site, nos moldes da Iris do Mateus: responde só com base no conteúdo do site, dentro dos temas permitidos, e usa a mensagem de recusa abaixo quando a pergunta foge do escopo ou cai em algo proibido." }),
        el("label", { class: "inline-actions" },
          agentEnabled,
          el("span", { text: "Ativar o agente público neste site", style: "font-weight:600" })
        ),
        el("div", { class: "grid-2" },
          el("label", { class: "field" }, el("span", { text: "Nome do agente" }), agentName),
          el("label", { class: "field" }, el("span", { text: "Sugestões de pergunta (uma por linha)" }), agentSuggestions)
        ),
        el("label", { class: "field" }, el("span", { text: "Saudação inicial" }), agentGreeting),
        el("div", { class: "grid-2" },
          el("label", { class: "field" }, el("span", { text: "O que a IA pode responder" }), agentAllowed),
          el("label", { class: "field" }, el("span", { text: "O que a IA não pode responder" }), agentBlocked)
        ),
        el("label", { class: "field" }, el("span", { text: "Mensagem exata de recusa" }), agentRefusal),
        el("p", { class: "hint", text: "A mensagem de recusa é usada literalmente quando o assunto é proibido, fora do escopo ou não está no conteúdo do site. O agente usa a mesma chave de IA configurada em IA e contexto." })
      )
    );

    const leftPane = el("div", { class: "editor-pane" },
      el("section", { class: "section" },
        el("h2", { text: "Identidade do site" }),
        el("div", { class: "grid-2" },
          el("label", { class: "field" }, el("span", { text: "Nome" }), nameInput),
          el("label", { class: "field" }, el("span", { text: "Endereço (slug)" }), slugInput)
        ),
        el("label", { class: "field" }, el("span", { text: "Briefing para o agente (opcional)" }), briefingInput)
      ),
      el("div", { class: "mode-switch", role: "group", "aria-label": "Modo de edição" },
        el("span", { class: "hint", text: "Como você quer montar o site?" }),
        el("div", { class: "inline-actions" }, manualModeBtn, aiModeBtn)
      ),
      manualPanel,
      aiPanel,
      el("section", { class: "section" },
        el("div", { class: "inline-actions" }, saveBtn, generateBtn, previewBtn, publishBtn, primaryBtn, deleteBtn),
        alert
      )
    );

    const previewPane = el("aside", { class: "preview-pane" },
      el("div", { class: "preview-head" },
        el("strong", { text: "Pré-visualização do site" }),
        el("div", { class: "inline-actions" }, refreshPreviewBtn)
      ),
      previewFrame,
      el("p", { class: "hint", text: "Prévia renderizada do site, sem blocos. Salvar ou usar a IA atualiza este quadro." })
    );

    mount(el("div", {},
      el("div", { class: "page-head" },
        el("div", {},
          backBtn,
          el("h1", { text: site.name }),
          el("p", { text: (site.isPrimary ? "/" : "/s/" + site.slug) + " · " + (site.status === "published" ? "publicado" : "rascunho") + " · one-page" })
        ),
        siteBadges(site)
      ),
      el("div", { class: "editor-layout" }, leftPane, previewPane)
    ));
  }

  // --- Administrators -----------------------------------------------------

  async function renderAdmins() {
    loading();
    const data = await api("/api/admin/admins");
    state.admins = data.admins;
    const currentId = data.currentAdminId;

    const addAlert = makeAlert();
    const addEmail = el("input", { type: "email", placeholder: "gmail@gmail.com", required: true, autocomplete: "off" });
    const addName = el("input", { type: "text", placeholder: "Nome (opcional)", maxLength: 120 });
    const addAuthMethod = el("select", { "aria-label": "Método de login do administrador" },
      el("option", { value: "google", text: "Google (recomendado — sem senha)" }),
      el("option", { value: "both", text: "Google e senha" }),
      el("option", { value: "password", text: "Senha (e-mail e senha)" })
    );
    addAuthMethod.value = "google";
    const addPassword = el("input", { type: "password", placeholder: "Senha inicial (mín. 8)", autocomplete: "new-password" });
    const addPasswordField = el("label", { class: "field" }, el("span", { text: "Senha inicial" }), addPassword);
    function syncAddMethod() {
      const needsPassword = addAuthMethod.value !== "google";
      addPasswordField.hidden = !needsPassword;
      addPassword.required = needsPassword;
      if (!needsPassword) addPassword.value = "";
    }
    addAuthMethod.addEventListener("change", syncAddMethod);
    syncAddMethod();
    const addBtn = el("button", { class: "btn btn-primary", type: "submit", text: "Adicionar administrador" });

    const addForm = el("form", {
      class: "form",
      onSubmit: async function (event) {
        event.preventDefault();
        setAlert(addAlert, "");
        const method = addAuthMethod.value;
        if (method !== "google" && addPassword.value.length < 8) {
          setAlert(addAlert, "A senha inicial precisa ter pelo menos 8 caracteres.");
          return;
        }
        await withBusy(addBtn, async function () {
          try {
            const payload = {
              email: addEmail.value.trim(),
              name: addName.value.trim(),
              authMethod: method,
            };
            if (method !== "google") payload.password = addPassword.value;
            await api("/api/admin/admins", {
              method: "POST",
              body: payload,
            });
            showToast("Administrador adicionado.");
            await renderAdmins();
          } catch (err) {
            setAlert(addAlert, err.message);
          }
        });
      },
    },
      el("h2", { text: "Adicionar administrador" }),
      el("p", { class: "muted", text: "Para liberar alguém pelo Google, basta adicionar o Gmail. A pessoa entra com a própria conta Google e o vínculo é feito no primeiro login. O acesso padrão é pelo Google, sem senha." }),
      data.googleEnabled ? null : el("div", { class: "alert alert-warn", text: "O login com Google ainda não está ativo. Configure o Client ID e o Client Secret em Conta e login para que os administradores consigam entrar pelo Google." }),
      el("div", { class: "grid-2" },
        el("label", { class: "field" }, el("span", { text: "E-mail (Gmail)" }), addEmail),
        el("label", { class: "field" }, el("span", { text: "Nome" }), addName)
      ),
      el("label", { class: "field" }, el("span", { text: "Método de login" }), addAuthMethod),
      addPasswordField,
      addAlert,
      el("div", { class: "form-actions" }, addBtn)
    );

    const list = el("div", {},
      el("h2", { text: "Administradores cadastrados" }),
      el("p", { class: "muted", text: "Você não pode remover a si mesmo nem o último administrador. O método de login de cada administrador controla se ele entra por senha, por Google ou pelos dois." })
    );

    state.admins.forEach(function (admin) {
      list.append(adminCard(admin, admin.id === currentId));
    });

    mount(el("div", {},
      el("div", { class: "page-head" },
        el("div", {},
          el("h1", { text: "Administradores" }),
          el("p", { text: "Quem pode entrar no BackOffice e administrar os sites." })
        )
      ),
      el("section", { class: "section" }, addForm),
      el("section", { class: "section" }, list)
    ));
  }

  function adminAuthLabel(method) {
    if (method === "google") return "Somente Google";
    if (method === "both") return "Google e senha";
    return "Somente senha";
  }

  function adminCard(admin, isSelf) {
    const alert = makeAlert();
    const nameInput = el("input", { type: "text", value: admin.name || "", maxLength: 120, placeholder: "Nome" });
    const roleInput = el("input", { type: "text", value: admin.role || "admin", maxLength: 30, placeholder: "Papel" });
    const methodSelect = el("select", { "aria-label": "Método de login" },
      el("option", { value: "password", text: "Senha (e-mail e senha)" }),
      el("option", { value: "google", text: "Somente Google" }),
      el("option", { value: "both", text: "Google e senha" })
    );
    methodSelect.value = admin.authMethod || (admin.hasPassword ? "password" : "google");
    const saveBtn = el("button", { class: "btn btn-primary btn-small", type: "submit", text: "Salvar dados" });
    const saveMethodBtn = el("button", { class: "btn btn-small", type: "button", text: "Salvar método" });

    saveMethodBtn.addEventListener("click", async function () {
      setAlert(alert, "");
      await withBusy(saveMethodBtn, async function () {
        try {
          await api("/api/admin/admins/" + encodeURIComponent(admin.id), {
            method: "PUT",
            body: { authMethod: methodSelect.value },
          });
          showToast("Método de login atualizado.");
          await renderAdmins();
        } catch (err) {
          setAlert(alert, err.message);
        }
      });
    });

    const profileForm = el("form", {
      class: "form",
      onSubmit: async function (event) {
        event.preventDefault();
        setAlert(alert, "");
        await withBusy(saveBtn, async function () {
          try {
            await api("/api/admin/admins/" + encodeURIComponent(admin.id), {
              method: "PUT",
              body: { name: nameInput.value.trim(), role: roleInput.value.trim() },
            });
            showToast("Dados atualizados.");
            await renderAdmins();
          } catch (err) {
            setAlert(alert, err.message);
          }
        });
      },
    },
      el("div", { class: "grid-2" },
        el("label", { class: "field" }, el("span", { text: "Nome" }), nameInput),
        el("label", { class: "field" }, el("span", { text: "Papel" }), roleInput)
      ),
      el("div", { class: "form-actions" }, saveBtn)
    );

    const methodForm = el("div", { class: "inline-actions" },
      el("label", { class: "field", style: "flex:1 1 220px" }, el("span", { text: "Método de login" }), methodSelect),
      saveMethodBtn
    );

    const passwordInput = el("input", { type: "password", placeholder: "Nova senha (mín. 8)", autocomplete: "new-password" });
    const passwordBtn = el("button", { class: "btn btn-small", type: "button", text: "Definir senha" });
    passwordBtn.addEventListener("click", async function () {
      if (passwordInput.value.length < 8) { setAlert(alert, "A nova senha precisa ter pelo menos 8 caracteres."); return; }
      setAlert(alert, "");
      await withBusy(passwordBtn, async function () {
        try {
          await api("/api/admin/admins/" + encodeURIComponent(admin.id), {
            method: "PUT",
            body: { password: passwordInput.value, ...(isSelf ? { currentPassword: passwordInput.value } : {}) },
          });
          passwordInput.value = "";
          showToast("Senha definida.");
          await renderAdmins();
        } catch (err) {
          setAlert(alert, err.message);
        }
      });
    });

    const actions = el("div", { class: "inline-actions" },
      isSelf
        ? el("span", { class: "hint", text: "Para alterar sua própria senha, use a aba Conta e login." })
        : el("div", { class: "inline-actions" }, passwordInput, passwordBtn)
    );

    const removeBtn = isSelf ? null : el("button", { class: "btn btn-danger btn-small", type: "button", text: "Remover" });
    if (removeBtn) {
      removeBtn.addEventListener("click", async function () {
        if (!window.confirm("Remover o administrador " + admin.email + "? Esta ação não pode ser desfeita.")) return;
        setAlert(alert, "");
        await withBusy(removeBtn, async function () {
          try {
            await api("/api/admin/admins/" + encodeURIComponent(admin.id), { method: "DELETE" });
            showToast("Administrador removido.");
            await renderAdmins();
          } catch (err) {
            setAlert(alert, err.message);
          }
        });
      });
    }

    return el("div", { class: "row-card" },
      el("div", { class: "row-title" },
        el("strong", { text: admin.email }),
        el("div", { class: "badges" },
          isSelf ? el("span", { class: "badge ok", text: "Você" }) : null,
          el("span", { class: "badge " + (admin.authMethod === "password" ? "ok" : admin.authMethod === "both" ? "ok" : ""), text: adminAuthLabel(admin.authMethod) }),
          el("span", { class: "badge " + (admin.hasPassword ? "ok" : ""), text: admin.hasPassword ? "Senha definida" : "Sem senha" }),
          el("span", { class: "badge " + (admin.googleLinked ? "ok" : ""), text: admin.googleLinked ? "Google vinculado" : "Google não vinculado" })
        )
      ),
      methodForm,
      profileForm,
      actions,
      alert,
      removeBtn ? el("div", { class: "inline-actions" }, removeBtn) : null
    );
  }

  // --- Account and login --------------------------------------------------

  async function renderAccount() {
    loading();
    const results = await Promise.all([api("/api/admin/settings"), api("/api/auth/me")]);
    const settings = results[0].settings;
    const me = results[1].admin;
    state.settings = settings;
    state.me = me;

    const panelAlert = makeAlert();
    const siteNameInput = el("input", { type: "text", value: settings.siteName || "", maxLength: 80 });
    const saveNameBtn = el("button", { class: "btn btn-primary", type: "submit", text: "Salvar nome" });
    const nameForm = el("form", {
      class: "form",
      onSubmit: async function (event) {
        event.preventDefault();
        setAlert(panelAlert, "");
        await withBusy(saveNameBtn, async function () {
          try {
            const res = await api("/api/admin/settings", { method: "PUT", body: { siteName: siteNameInput.value.trim() } });
            state.settings = res.settings;
            showToast("Nome do BackOffice salvo.");
          } catch (err) {
            setAlert(panelAlert, err.message);
          }
        });
      },
    },
      el("label", { class: "field" }, el("span", { text: "Nome exibido no BackOffice" }), siteNameInput),
      panelAlert,
      el("div", { class: "form-actions" }, saveNameBtn)
    );

    const passwordAlert = makeAlert();
    const currentPassword = el("input", { type: "password", autocomplete: "current-password" });
    const newPassword = el("input", { type: "password", autocomplete: "new-password", placeholder: "Pelo menos 8 caracteres" });
    const confirmPassword = el("input", { type: "password", autocomplete: "new-password" });
    const passBtn = el("button", { class: "btn btn-primary", type: "submit", text: "Alterar senha" });
    const passForm = el("form", {
      class: "form",
      onSubmit: async function (event) {
        event.preventDefault();
        setAlert(passwordAlert, "");
        if (newPassword.value.length < 8) { setAlert(passwordAlert, "A nova senha precisa ter pelo menos 8 caracteres."); return; }
        if (newPassword.value !== confirmPassword.value) { setAlert(passwordAlert, "A confirmação da nova senha não confere."); return; }
        await withBusy(passBtn, async function () {
          try {
            await api("/api/auth/change-password", {
              method: "POST",
              body: { currentPassword: currentPassword.value, newPassword: newPassword.value },
            });
            currentPassword.value = "";
            newPassword.value = "";
            confirmPassword.value = "";
            setAlert(passwordAlert, "Senha alterada.", "ok");
            showToast("Senha alterada.");
          } catch (err) {
            setAlert(passwordAlert, err.message);
          }
        });
      },
    },
      me.hasPassword
        ? el("label", { class: "field" }, el("span", { text: "Senha atual" }), currentPassword)
        : el("p", { class: "hint", text: "Sua conta ainda não tem senha. Defina uma para manter o acesso de emergência por e-mail e senha." }),
      el("div", { class: "grid-2" },
        el("label", { class: "field" }, el("span", { text: "Nova senha" }), newPassword),
        el("label", { class: "field" }, el("span", { text: "Confirmar nova senha" }), confirmPassword)
      ),
      passwordAlert,
      el("div", { class: "form-actions" }, passBtn)
    );

    const googleAlert = makeAlert();
    const googleClientId = el("input", { type: "text", value: settings.googleClientId || "", autocomplete: "off", placeholder: "Client ID do OAuth" });
    const googleSecret = el("input", {
      type: "password",
      autocomplete: "off",
      placeholder: settings.googleSecretSet ? "Segredo salvo — deixe em branco para manter" : "Client Secret do OAuth",
    });
    const authMode = el("select", { "aria-label": "Método de login do BackOffice" },
      el("option", { value: "google", text: "Google (preferencial)" }),
      el("option", { value: "both", text: "Google e senha" }),
      el("option", { value: "password", text: "Somente e-mail e senha" })
    );
    authMode.value = settings.authMode || "google";
    const saveGoogleBtn = el("button", { class: "btn btn-primary", type: "submit", text: "Salvar login" });
    const clearGoogleBtn = el("button", { class: "btn btn-danger", type: "button", text: "Remover segredo do Google" });
    clearGoogleBtn.hidden = !settings.googleSecretSet;
    const redirectUri = window.location.origin + "/auth/google/callback";
    const copyBtn = el("button", { class: "btn btn-small", type: "button", text: "Copiar" });
    copyBtn.addEventListener("click", async function () {
      try {
        await navigator.clipboard.writeText(redirectUri);
        copyBtn.textContent = "Copiado";
        setTimeout(function () { copyBtn.textContent = "Copiar"; }, 1800);
      } catch (_) {
        setAlert(googleAlert, "Não foi possível copiar. Selecione o endereço manualmente.");
      }
    });

    const googleForm = el("form", {
      class: "form",
      onSubmit: async function (event) {
        event.preventDefault();
        setAlert(googleAlert, "");
        const body = {
          googleClientId: googleClientId.value.trim(),
          authMode: authMode.value,
        };
        if (googleSecret.value.trim()) body.googleClientSecret = googleSecret.value.trim();
        await withBusy(saveGoogleBtn, async function () {
          try {
            const res = await api("/api/admin/settings", { method: "PUT", body: body });
            state.settings = res.settings;
            googleSecret.value = "";
            showToast("Configuração do Google salva.");
            await renderAccount();
          } catch (err) {
            setAlert(googleAlert, err.message);
          }
        });
      },
    },
      el("p", { class: "muted", text: "Escolha como os administradores entram no BackOffice. O Client ID e o Client Secret são usados quando o login com Google está ativo." }),
      el("div", { class: "copy-row" },
        el("code", { text: redirectUri }),
        copyBtn
      ),
      el("label", { class: "field" }, el("span", { text: "Método de login do BackOffice" }), authMode),
      el("div", { class: "grid-2" },
        el("label", { class: "field" }, el("span", { text: "Client ID" }), googleClientId),
        el("label", { class: "field" }, el("span", { text: "Client Secret" }), googleSecret)
      ),
      el("p", { class: "hint", text: "No Google Cloud, cadastre o endereço de retorno acima. Se o app OAuth estiver em modo de teste, adicione cada Gmail autorizado como usuário de teste (ou publique o app) para novos usuários conseguirem entrar." }),
      googleAlert,
      el("div", { class: "form-actions" }, saveGoogleBtn, clearGoogleBtn)
    );

    clearGoogleBtn.addEventListener("click", async function () {
      if (!window.confirm("Remover o segredo do Google? O login com Google será desativado.")) return;
      setAlert(googleAlert, "");
      await withBusy(clearGoogleBtn, async function () {
        try {
          const res = await api("/api/admin/settings", { method: "PUT", body: { clearGoogleSecret: true } });
          state.settings = res.settings;
          showToast("Segredo do Google removido.");
          await renderAccount();
        } catch (err) {
          setAlert(googleAlert, err.message);
        }
      });
    });

    mount(el("div", {},
      el("div", { class: "page-head" },
        el("div", {},
          el("h1", { text: "Conta e login" }),
          el("p", { text: "Seus dados de acesso: " + me.email + (me.googleLinked ? " · Google vinculado" : "") })
        )
      ),
      el("section", { class: "section" }, el("h2", { text: "Nome do BackOffice" }), nameForm),
      el("section", { class: "section" }, el("h2", { text: "Minha senha" }), passForm),
      el("section", { class: "section" }, el("h2", { text: "Login com Google" }), googleForm)
    ));
  }

  // --- Domains ------------------------------------------------------------

  async function renderDomains() {
    loading();
    const results = await Promise.all([api("/api/admin/sites"), api("/api/admin/settings")]);
    const sites = results[0].sites;
    const origin = window.location.origin;
    const callback = origin + "/auth/google/callback";

    const copyBtn = el("button", { class: "btn btn-small", type: "button", text: "Copiar" });
    copyBtn.addEventListener("click", async function () {
      try {
        await navigator.clipboard.writeText(callback);
        copyBtn.textContent = "Copiado";
        setTimeout(function () { copyBtn.textContent = "Copiar"; }, 1800);
      } catch (_) {
        showToast("Selecione o endereço e copie manualmente.");
      }
    });

    const siteRows = el("div", { class: "data-list" });
    if (sites.length === 0) {
      siteRows.append(el("p", { class: "muted", text: "Nenhum site criado ainda." }));
    } else {
      sites.forEach(function (site) {
        const path = site.isPrimary && site.status === "published" ? "/" : "/s/" + site.slug;
        const url = origin + path;
        if (site.status === "published") {
          siteRows.append(el("div", { class: "data-row" },
            el("a", { href: path, target: "_blank", rel: "noopener", text: site.name }),
            el("span", { class: "hint", text: path })
          ));
        } else {
          siteRows.append(el("div", { class: "data-row" },
            el("span", { class: "data-label", text: site.name + " (rascunho)" }),
            el("span", { class: "hint", text: "Publique para ficar disponível" })
          ));
        }
      });
    }

    mount(el("div", {},
      el("div", { class: "page-head" },
        el("div", {},
          el("h1", { text: "Domínios" }),
          el("p", { text: "Endereços do BackOffice, dos sites e como vincular um domínio próprio pela Cloudflare." })
        )
      ),
      el("section", { class: "section" },
        el("h2", { text: "Endereço atual" }),
        el("div", { class: "copy-row" },
          el("code", { text: origin }),
          el("a", { class: "btn btn-small btn-ghost", href: "/healthz", target: "_blank", rel: "noopener", text: "Testar endereço" })
        ),
        el("p", { class: "muted", text: "O mesmo endereço atende o BackOffice (/admin), os sites (/s/<slug>) e o site principal (/). No futuro, cada site poderá ter um domínio exclusivo associado no banco." })
      ),
      el("section", { class: "section" },
        el("h2", { text: "Vincular um domínio próprio" }),
        el("p", { class: "muted", text: "O domínio precisa estar na mesma conta Cloudflare do Worker. Sem domínio próprio, o endereço workers.dev já funciona com HTTPS." }),
        el("ol", { class: "domain-step" },
          el("li", { text: "Abra o painel da Cloudflare em Workers & Pages e escolha o Worker do Factory." }),
          el("li", { text: "Entre em Settings → Domains & Routes → Add → Custom Domain e informe o subdomínio (ex.: factory.exemplo.com) ou o domínio principal (exemplo.com)." }),
          el("li", { text: "A Cloudflare cria o registro DNS e o certificado HTTPS automaticamente." }),
          el("li", { text: "Se for usar o domínio principal e já existir um site antigo, remova ou substitua os registros A, AAAA ou CNAME conflitantes antes de vincular." }),
          el("li", { text: "Se o domínio não estiver na Cloudflare, adicione-o à conta e troque os nameservers no registrador; até propagar, use o endereço workers.dev." })
        ),
        el("p", { class: "hint", text: "Trocar o domínio não exige novo deploy nem alteração de código." })
      ),
      el("section", { class: "section" },
        el("h2", { text: "Login com Google e endereço de retorno" }),
        el("p", { class: "muted", text: "Ao usar um domínio próprio, cadastre também este endereço no Google Cloud (Authorized redirect URIs):" }),
        el("div", { class: "copy-row" },
          el("code", { text: callback }),
          copyBtn
        )
      ),
      el("section", { class: "section" },
        el("h2", { text: "Endereços dos sites" }),
        siteRows
      )
    ));
  }

  // --- Analytics ----------------------------------------------------------

  function dataBlock(title, rows, emptyText) {
    const list = el("div", { class: "data-list" });
    if (!rows.length) {
      list.append(el("p", { class: "muted", text: emptyText || "Sem dados no período." }));
    } else {
      rows.forEach(function (row) {
        list.append(el("div", { class: "data-row" },
          el("span", { class: "data-label", text: row.label }),
          el("strong", { text: formatNumber(row.value) })
        ));
      });
    }
    return el("div", { class: "data-block" }, el("h3", { text: title }), list);
  }

  async function renderAnalytics(options) {
    const opts = options || {};
    const days = [7, 30, 90].indexOf(Number(opts.days)) >= 0 ? Number(opts.days) : state.analyticsDays;
    const siteId = opts.siteId !== undefined ? String(opts.siteId || "") : state.analyticsSiteId;
    state.analyticsDays = days;
    state.analyticsSiteId = siteId;
    if (!opts.silent) loading();

    const query = "/api/admin/analytics?days=" + days + (siteId ? "&siteId=" + encodeURIComponent(siteId) : "");
    const results = await Promise.all([api(query), api("/api/admin/sites")]);
    const data = results[0].analytics;
    const sites = results[1].sites;
    const periodSelect = el("select", { "aria-label": "Período" },
      el("option", { value: "7", text: "Últimos 7 dias" }),
      el("option", { value: "30", text: "Últimos 30 dias" }),
      el("option", { value: "90", text: "Últimos 90 dias" })
    );
    periodSelect.value = String(days);
    periodSelect.addEventListener("change", function () {
      renderAnalytics({ days: Number(periodSelect.value), siteId: siteId });
    });

    const siteSelect = el("select", { "aria-label": "Site" }, el("option", { value: "", text: "Todos os sites" }));
    sites.forEach(function (site) {
      siteSelect.append(el("option", { value: site.id, text: site.name }));
    });
    siteSelect.value = sites.some(function (site) { return site.id === siteId; }) ? siteId : "";
    siteSelect.addEventListener("change", function () {
      renderAnalytics({ days: days, siteId: siteSelect.value });
    });

    const filters = el("div", { class: "filters" },
      el("label", { class: "field" }, el("span", { text: "Período" }), periodSelect),
      el("label", { class: "field" }, el("span", { text: "Site" }), siteSelect)
    );

    const cards = el("div", { class: "grid-cards" },
      statCard("Visitas no período", formatNumber(data.totals.viewsPeriod), "Últimos " + days + " dias"),
      statCard("Visitas hoje", formatNumber(data.totals.viewsToday), "Dia atual (UTC)"),
      statCard("Sites com visitas", formatNumber(data.totals.sitesWithViews), "No período selecionado")
    );

    const explanation = el("p", { class: "hint", text: "Sem cookies: contamos cada abertura de página no próprio servidor. IP não é guardado. Robôs comuns são ignorados e os dados ficam guardados por 365 dias." });

    const sections = [];
    if (data.totals.viewsPeriod === 0) {
      sections.push(el("div", { class: "section" },
        el("h2", { text: "Visitas" }),
        el("div", { class: "placeholder-box", text: "Ainda não há visitas no período. Publique o site e abra o endereço para ver as visitas aparecerem aqui." }),
        explanation
      ));
    } else {
      const max = Math.max.apply(null, data.series.map(function (point) { return point.views; }).concat([1]));
      const bars = el("div", { class: "chart-bars", role: "img", "aria-label": "Visualizações por dia nos últimos " + days + " dias" });
      data.series.forEach(function (point) {
        const pct = point.views > 0 ? Math.max(4, Math.round((point.views / max) * 100)) : 0;
        bars.append(el("div", {
          class: "bar-col",
          title: point.day + ": " + formatNumber(point.views) + " visualização(ões)",
        }, el("div", { class: "bar", style: "height:" + pct + "%" })));
      });
      const firstDay = data.series.length ? data.series[0].day : "";
      const lastDay = data.series.length ? data.series[data.series.length - 1].day : "";
      const chart = el("div", { class: "chart" },
        bars,
        el("div", { class: "chart-axis" },
          el("span", { text: formatDay(firstDay) }),
          el("span", { text: formatDay(lastDay) })
        )
      );

      const DEVICE_LABELS = { desktop: "Computador", mobile: "Celular", tablet: "Tablet", unknown: "Desconhecido" };
      const siteRows = data.sites.filter(function (site) { return site.views > 0; }).map(function (site) {
        return { label: site.name + " (/" + site.slug + ")", value: site.views };
      });
      const lists = el("div", { class: "grid-2 analytics-lists" },
        dataBlock("Páginas mais vistas", data.topPages.map(function (row) { return { label: row.path, value: row.views }; })),
        dataBlock("Países", data.countries.map(function (row) { return { label: row.country || "Não informado", value: row.views }; })),
        dataBlock("Dispositivos", data.devices.map(function (row) { return { label: DEVICE_LABELS[row.device] || row.device || "Desconhecido", value: row.views }; })),
        dataBlock("Visitas por site", siteRows)
      );

      sections.push(el("div", { class: "section" },
        el("h2", { text: "Visitas por dia" }),
        chart,
        explanation
      ));
      sections.push(el("div", { class: "section" },
        el("h2", { text: "Detalhes" }),
        lists
      ));
    }

    mount(el("div", {},
      el("div", { class: "page-head" },
        el("div", {},
          el("h1", { text: "Analytics" }),
          el("p", { text: "Visualizações dos sites publicados, sem cookies e sem scripts de terceiros." })
        )
      ),
      filters,
      cards,
      sections
    ));
  }

  // --- AI and context -----------------------------------------------------

  const AI_PRESETS = {
    balanced: { temperature: 0.7, maxOutput: 1800, contextWindow: 8192, label: "Equilibrado" },
    short: { temperature: 0.5, maxOutput: 900, contextWindow: 4096, label: "Respostas curtas e baratas" },
    long: { temperature: 0.8, maxOutput: 3500, contextWindow: 16384, label: "Respostas longas e detalhadas" },
  };

  function budgetChars(contextWindow, maxOutput) {
    const win = Math.max(256, Number(contextWindow) || 8192);
    const out = Math.max(64, Number(maxOutput) || 1800);
    const inputTokens = Math.max(256, win - out - 512);
    return inputTokens * 4;
  }

  async function renderAi() {
    loading();
    const results = await Promise.all([api("/api/admin/settings"), api("/api/admin/ai/usage")]);
    const settings = results[0].settings;
    const usage = results[1].usage;
    state.settings = settings;

    const alert = makeAlert();
    const baseUrl = el("input", { type: "url", value: settings.aiBaseUrl || "", placeholder: "https://api.openai.com/v1" });
    const model = el("input", { type: "text", value: settings.aiModel || "", placeholder: "gpt-4o-mini" });
    const apiKey = el("input", {
      type: "password",
      autocomplete: "off",
      placeholder: settings.aiKeySet ? "Chave salva — deixe em branco para manter" : "Cole a chave de API do provedor",
    });
    const clearKeyBtn = el("button", { class: "btn btn-danger btn-small", type: "button", text: "Remover chave de IA" });
    clearKeyBtn.hidden = !settings.aiKeySet;

    const preset = el("select", {},
      el("option", { value: "balanced", text: "Equilibrado (0,7 · 8.192 · 1.800)" }),
      el("option", { value: "short", text: "Respostas curtas e baratas (0,5 · 4.096 · 900)" }),
      el("option", { value: "long", text: "Respostas longas e detalhadas (0,8 · 16.384 · 3.500)" }),
      el("option", { value: "custom", text: "Personalizado" })
    );
    const temperature = el("input", { type: "number", min: 0, max: 1, step: 0.1, value: String(settings.agentTemperature) });
    const maxOutput = el("input", { type: "number", min: 64, max: 32768, step: 1, value: String(settings.agentMaxOutputTokens) });
    const contextWindow = el("input", { type: "number", min: 512, max: 1000000, step: 1, value: String(settings.agentContextWindow) });
    const systemPrompt = el("textarea", { rows: 5, value: settings.agentSystemPrompt || "" });
    const budget = el("p", { class: "hint" });

    function refreshBudget() {
      budget.textContent = "O briefing poderá ocupar até aproximadamente " + budgetChars(contextWindow.value, maxOutput.value).toLocaleString("pt-BR") + " caracteres.";
    }
    refreshBudget();

    contextWindow.addEventListener("input", refreshBudget);
    maxOutput.addEventListener("input", refreshBudget);
    temperature.addEventListener("input", function () { preset.value = "custom"; });
    maxOutput.addEventListener("input", function () { preset.value = "custom"; refreshBudget(); });
    contextWindow.addEventListener("input", function () { preset.value = "custom"; refreshBudget(); });
    preset.addEventListener("change", function () {
      const chosen = AI_PRESETS[preset.value];
      if (!chosen) return;
      temperature.value = String(chosen.temperature);
      maxOutput.value = String(chosen.maxOutput);
      contextWindow.value = String(chosen.contextWindow);
      refreshBudget();
    });
    if (Number(settings.agentTemperature) === 0.7 && Number(settings.agentMaxOutputTokens) === 1800 && Number(settings.agentContextWindow) === 8192) preset.value = "balanced";
    else if (Number(settings.agentTemperature) === 0.5 && Number(settings.agentMaxOutputTokens) === 900 && Number(settings.agentContextWindow) === 4096) preset.value = "short";
    else if (Number(settings.agentTemperature) === 0.8 && Number(settings.agentMaxOutputTokens) === 3500 && Number(settings.agentContextWindow) === 16384) preset.value = "long";
    else preset.value = "custom";

    const saveBtn = el("button", { class: "btn btn-primary", type: "submit", text: "Salvar configurações de IA" });
    const testBtn = el("button", { class: "btn", type: "button", text: "Testar conexão" });

    function buildBody() {
      const body = {
        aiBaseUrl: baseUrl.value.trim(),
        aiModel: model.value.trim(),
        agentTemperature: Number(temperature.value),
        agentMaxOutputTokens: Number(maxOutput.value),
        agentContextWindow: Number(contextWindow.value),
        agentSystemPrompt: systemPrompt.value,
      };
      if (apiKey.value.trim()) body.aiApiKey = apiKey.value.trim();
      return body;
    }

    const form = el("form", {
      class: "form",
      onSubmit: async function (event) {
        event.preventDefault();
        setAlert(alert, "");
        await withBusy(saveBtn, async function () {
          try {
            const saved = await api("/api/admin/settings", { method: "PUT", body: buildBody() });
            state.settings = saved.settings;
            apiKey.value = "";
            setAlert(alert, "Configurações de IA salvas.", "ok");
            showToast("Configurações salvas.");
            await renderAi();
          } catch (err) {
            setAlert(alert, err.message);
          }
        });
      },
    },
      el("h2", { text: "Conexão com IA" }),
      el("p", { class: "muted", text: "A chave é cifrada com AES-GCM antes de ir para o banco e nunca volta para esta tela." }),
      el("label", { class: "field" },
        el("span", { text: "Provedor (preenche a URL base)" }),
        (function () {
          const sel = el("select", {},
            el("option", { value: "", text: "Escolha um preset…" }),
            el("option", { value: "https://api.openai.com/v1", text: "OpenAI" }),
            el("option", { value: "https://openrouter.ai/api/v1", text: "OpenRouter" }),
            el("option", { value: "https://api.groq.com/openai/v1", text: "Groq" }),
            el("option", { value: "custom", text: "Outro / personalizado" })
          );
          sel.addEventListener("change", function () {
            if (sel.value && sel.value !== "custom") baseUrl.value = sel.value;
          });
          return sel;
        })()
      ),
      el("div", { class: "grid-2" },
        el("label", { class: "field" }, el("span", { text: "URL base (sem /chat/completions)" }), baseUrl),
        el("label", { class: "field" }, el("span", { text: "Modelo" }), model)
      ),
      el("label", { class: "field" },
        el("span", { text: "Chave de API" }),
        apiKey,
        el("small", { text: settings.aiKeySet ? "Existe uma chave salva neste Worker." : "Nenhuma chave salva ainda." })
      ),
      el("div", { class: "form-actions" },
        el("button", { class: "btn btn-primary", type: "submit", text: "Salvar configurações de IA" }),
        testBtn,
        clearKeyBtn
      ),
      alert,
      el("h2", { text: "Agente e contexto" }),
      el("label", { class: "field" }, el("span", { text: "Preset de contexto" }), preset),
      el("div", { class: "grid-2" },
        el("label", { class: "field" }, el("span", { text: "Temperatura (0 a 1)" }), temperature),
        el("label", { class: "field" }, el("span", { text: "Limite de resposta (tokens)" }), maxOutput),
        el("label", { class: "field" }, el("span", { text: "Janela de contexto (tokens)" }), contextWindow)
      ),
      budget,
      el("label", { class: "field" }, el("span", { text: "Prompt do sistema" }), systemPrompt)
    );

    testBtn.addEventListener("click", async function () {
      setAlert(alert, "");
      await withBusy(testBtn, async function () {
        try {
          const result = await api("/api/admin/settings/test-ai", { method: "POST", body: {} });
          setAlert(alert, "Conexão com o provedor de IA funcionando" + (result.models ? " (" + result.models + " modelo(s) visível(is))." : "."), "ok");
        } catch (err) {
          setAlert(alert, err.message);
        }
      });
    });

    clearKeyBtn.addEventListener("click", async function () {
      if (!window.confirm("Remover a chave de IA salva? O agente deixará de funcionar até salvar outra.")) return;
      setAlert(alert, "");
      await withBusy(clearKeyBtn, async function () {
        try {
          const saved = await api("/api/admin/settings", { method: "PUT", body: { clearAiKey: true } });
          state.settings = saved.settings;
          showToast("Chave de IA removida.");
          await renderAi();
        } catch (err) {
          setAlert(alert, err.message);
        }
      });
    });

    const usageModels = el("div", { class: "data-list" });
    usage.models.forEach(function (item) {
      usageModels.append(el("div", { class: "data-row" },
        el("span", { class: "data-label", text: (item.model || "modelo não informado") + (item.provider ? " · " + item.provider : "") }),
        el("strong", { text: formatNumber(item.requests) + " req. · " + formatNumber(item.tokens) + " tokens" })
      ));
    });
    const usageSection = el("section", { class: "section" },
      el("h2", { text: "Uso (últimos 30 dias)" }),
      el("p", {
        class: "muted",
        text: usage.requests === 0
          ? "Nenhuma geração com IA foi registrada nos últimos 30 dias."
          : "Você usou " + formatNumber(usage.totalTokens) + " tokens no total em " + formatNumber(usage.requests) + " requisição(ões).",
      }),
      el("div", { class: "grid-cards" },
        statCard("Requisições", formatNumber(usage.requests), usage.failed > 0 ? formatNumber(usage.failed) + " com erro" : "Sem erros no período"),
        statCard("Tokens de entrada", formatNumber(usage.promptTokens), "Briefing, prompt e guia do esquema"),
        statCard("Tokens de resposta", formatNumber(usage.completionTokens), "Conteúdo gerado pelo modelo"),
        statCard("Total de tokens", formatNumber(usage.totalTokens), "Soma dos últimos 30 dias")
      ),
      usage.models.length > 0 ? usageModels : null,
      el("p", { class: "hint", text: "Os números vêm do registro de uso do agente; tentativas com erro também são contadas." })
    );

    mount(el("div", {},
      el("div", { class: "page-head" },
        el("div", {},
          el("h1", { text: "IA e contexto" }),
          el("p", { text: "Conexão com o provedor de IA e limites do agente construtor." })
        )
      ),
      el("section", { class: "section" }, form),
      usageSection
    ));
  }

  // --- Connections (Moljud Workers) --------------------------------------

  function connectionKindLabel(kinds, kind) {
    const found = (kinds || []).find(function (item) { return item.kind === kind; });
    return found ? found.label : "Outro Worker";
  }

  function connectionBadge(status) {
    if (status === "online") return el("span", { class: "badge ok", text: "Online" });
    if (status === "offline") return el("span", { class: "badge err", text: "Offline" });
    return el("span", { class: "badge", text: "Não testado" });
  }

  async function renderConnections() {
    loading();
    const data = await api("/api/admin/connections");
    state.connections = data.connections;
    state.connectionPresets = data.presets;
    const kinds = data.presets.kinds || [];
    const chancela = data.presets.chancela || {};

    const addAlert = makeAlert();
    const nameInput = el("input", { type: "text", maxLength: 80, required: true, placeholder: "Ex.: Task Manager" });
    const kindSelect = el("select", { "aria-label": "Tipo de ambiente" },
      kinds.map(function (item) { return el("option", { value: item.kind, text: item.label }); })
    );
    if (kinds.some(function (item) { return item.kind === "task-manager"; })) kindSelect.value = "task-manager";
    const urlInput = el("input", { type: "url", required: true, placeholder: "https://meu-worker.workers.dev" });
    const keyInput = el("input", { type: "password", autocomplete: "off", placeholder: "Opcional: chave de serviço (fica cifrada)" });
    const addBtn = el("button", { class: "btn btn-primary", type: "submit", text: "Adicionar ambiente" });

    const addForm = el("form", {
      class: "form",
      onSubmit: async function (event) {
        event.preventDefault();
        setAlert(addAlert, "");
        await withBusy(addBtn, async function () {
          try {
            await api("/api/admin/connections", {
              method: "POST",
              body: {
                name: nameInput.value.trim(),
                kind: kindSelect.value,
                url: urlInput.value.trim(),
                apiKey: keyInput.value.trim(),
              },
            });
            showToast("Ambiente adicionado.");
            await renderConnections();
          } catch (err) {
            setAlert(addAlert, err.message);
          }
        });
      },
    },
      el("h2", { text: "Adicionar ambiente Moljud" }),
      el("p", { class: "muted", text: "Cada ambiente continua sendo um Worker separado. Aqui você guarda o endereço e, se precisar, a chave de serviço para testar o /healthz. Nenhuma chave volta para o navegador." }),
      el("div", { class: "grid-2" },
        el("label", { class: "field" }, el("span", { text: "Nome" }), nameInput),
        el("label", { class: "field" }, el("span", { text: "Tipo" }), kindSelect)
      ),
      el("div", { class: "grid-2" },
        el("label", { class: "field" }, el("span", { text: "URL do Worker" }), urlInput),
        el("label", { class: "field" }, el("span", { text: "Chave de serviço (opcional)" }), keyInput)
      ),
      addAlert,
      el("div", { class: "form-actions" }, addBtn)
    );

    const chancelaSection = el("section", { class: "section" },
      el("h2", { text: "Chancela (login central)" }),
      el("p", { class: "muted", text: "Integração opcional com o Chancela, o diretório de apps da Moljud. Quando configurada, aparece um botão extra de entrada na tela de login; o login próprio pelo Google continua funcionando." }),
      el("div", { class: "badges" },
        el("span", { class: "badge " + (chancela.configured ? "ok" : ""), text: chancela.configured ? "Chancela configurado" : "Chancela não configurado" }),
        chancela.apiKeySet ? el("span", { class: "badge ok", text: "CHANCELA_API_KEY salva" }) : null
      ),
      chancela.configured ? el("div", { class: "copy-row" },
        el("code", { text: chancela.url || "" }),
        el("a", { class: "btn btn-small btn-ghost", href: "/auth/chancela", target: "_blank", rel: "noopener", text: "Testar entrada" })
      ) : el("p", { class: "hint", text: "Para ativar, cadastre os secrets CHANCELA_URL e CHANCELA_API_KEY no Worker e cadastre o endereço deste Worker como site do app no Chancela." })
    );

    const list = el("div", { class: "data-list" });
    if (!state.connections.length) {
      list.append(el("p", { class: "muted", text: "Nenhum ambiente vinculado ainda. Adicione o Task Manager, Finance Manager, Research ou outro Worker Moljud." }));
    }
    state.connections.forEach(function (conn) {
      list.append(connectionCard(conn, kinds));
    });

    mount(el("div", {},
      el("div", { class: "page-head" },
        el("div", {},
          el("h1", { text: "Conexões" }),
          el("p", { text: "Ambientes Moljud vinculados a este BackOffice, com teste de saúde e acesso rápido." })
        )
      ),
      chancelaSection,
      el("section", { class: "section" }, addForm),
      el("section", { class: "section" },
        el("h2", { text: "Ambientes vinculados" }),
        list
      )
    ));
  }

  function connectionCard(conn, kinds) {
    const alert = makeAlert();
    const editBox = el("div", { class: "edit-box", hidden: true });
    const editName = el("input", { type: "text", maxLength: 80, value: conn.name || "" });
    const editKind = el("select", {},
      kinds.map(function (item) { return el("option", { value: item.kind, text: item.label }); })
    );
    editKind.value = kinds.some(function (item) { return item.kind === conn.kind; }) ? conn.kind : "custom";
    const editUrl = el("input", { type: "url", value: conn.url || "" });
    const editKey = el("input", { type: "password", autocomplete: "off", placeholder: conn.apiKeySet ? "Chave salva — deixe em branco para manter" : "Chave de serviço (opcional)" });
    const clearKey = el("input", { type: "checkbox" });
    const enabled = el("input", { type: "checkbox" });
    enabled.checked = Boolean(conn.enabled);
    const saveBtn = el("button", { class: "btn btn-primary btn-small", type: "button", text: "Salvar alterações" });

    saveBtn.addEventListener("click", async function () {
      setAlert(alert, "");
      await withBusy(saveBtn, async function () {
        try {
          const body = {
            name: editName.value.trim(),
            kind: editKind.value,
            url: editUrl.value.trim(),
            enabled: enabled.checked,
            clearApiKey: clearKey.checked,
          };
          if (editKey.value.trim()) body.apiKey = editKey.value.trim();
          await api("/api/admin/connections/" + encodeURIComponent(conn.id), { method: "PUT", body: body });
          showToast("Ambiente atualizado.");
          await renderConnections();
        } catch (err) {
          setAlert(alert, err.message);
        }
      });
    });

    editBox.append(
      el("div", { class: "grid-2" },
        el("label", { class: "field" }, el("span", { text: "Nome" }), editName),
        el("label", { class: "field" }, el("span", { text: "Tipo" }), editKind)
      ),
      el("div", { class: "grid-2" },
        el("label", { class: "field" }, el("span", { text: "URL do Worker" }), editUrl),
        el("label", { class: "field" }, el("span", { text: "Nova chave de serviço" }), editKey)
      ),
      el("div", { class: "check-row" },
        el("label", { class: "check-opt" }, enabled, el("span", { text: "Ambiente ativo" })),
        conn.apiKeySet ? el("label", { class: "check-opt" }, clearKey, el("span", { text: "Remover chave salva" })) : null
      ),
      el("div", { class: "form-actions" }, saveBtn)
    );

    const testBtn = el("button", { class: "btn btn-small", type: "button", text: "Testar /healthz" });
    const editBtn = el("button", { class: "btn btn-small", type: "button", text: "Editar" });
    const removeBtn = el("button", { class: "btn btn-danger btn-small", type: "button", text: "Remover" });
    editBtn.addEventListener("click", function () { editBox.hidden = !editBox.hidden; });

    testBtn.addEventListener("click", async function () {
      setAlert(alert, "");
      await withBusy(testBtn, async function () {
        try {
          const res = await api("/api/admin/connections/" + encodeURIComponent(conn.id) + "/test", { method: "POST", body: {} });
          if (res.ok) {
            setAlert(alert, "Online em " + res.latencyMs + " ms.", "ok");
            showToast("Ambiente online.");
          } else {
            setAlert(alert, res.detail || "O ambiente não respondeu.");
          }
          await renderConnections();
        } catch (err) {
          setAlert(alert, err.message);
        }
      });
    });

    removeBtn.addEventListener("click", async function () {
      if (!window.confirm("Remover o ambiente \"" + conn.name + "\" deste BackOffice? Nada muda no Worker de destino.")) return;
      setAlert(alert, "");
      await withBusy(removeBtn, async function () {
        try {
          await api("/api/admin/connections/" + encodeURIComponent(conn.id), { method: "DELETE" });
          showToast("Ambiente removido.");
          await renderConnections();
        } catch (err) {
          setAlert(alert, err.message);
        }
      });
    });

    const lastChecked = conn.lastCheckedAt ? new Date(conn.lastCheckedAt).toLocaleString("pt-BR") : "nunca testado";
    return el("div", { class: "row-card" },
      el("div", { class: "row-head" },
        el("div", {},
          el("strong", { text: conn.name }),
          el("p", { class: "hint", text: connectionKindLabel(kinds, conn.kind) + " · " + conn.url })
        ),
        el("div", { class: "badges" },
          connectionBadge(conn.lastStatus),
          el("span", { class: "badge " + (conn.enabled ? "ok" : ""), text: conn.enabled ? "Ativo" : "Desativado" }),
          el("span", { class: "badge " + (conn.apiKeySet ? "ok" : ""), text: conn.apiKeySet ? "Chave salva" : "Sem chave" })
        )
      ),
      el("p", { class: "hint", text: "Último teste: " + lastChecked + (conn.lastLatencyMs ? " · " + conn.lastLatencyMs + " ms" : "") + (conn.lastDetail ? " · " + conn.lastDetail : "") }),
      el("div", { class: "inline-actions" },
        testBtn,
        editBtn,
        el("a", { class: "btn btn-small btn-ghost", href: conn.url, target: "_blank", rel: "noopener", text: "Abrir ambiente" }),
        removeBtn
      ),
      editBox,
      alert
    );
  }

  // --- Contacts ------------------------------------------------------------

  async function renderContacts() {
    loading();
    const data = await api("/api/admin/contact-requests");
    const contacts = data.contacts || [];
    const newCount = contacts.filter(function (item) { return item.status === "new"; }).length;

    const list = el("div", { class: "data-list" });
    if (!contacts.length) {
      list.append(el("p", { class: "muted", text: "Nenhum contato recebido ainda. As mensagens enviadas pelo formulário do site aparecem aqui." }));
    }
    contacts.forEach(function (item) {
      const alert = makeAlert();
      const statusSelect = el("select", { "aria-label": "Status do contato" },
        el("option", { value: "new", text: "Novo" }),
        el("option", { value: "read", text: "Lido" }),
        el("option", { value: "archived", text: "Arquivado" })
      );
      statusSelect.value = item.status || "new";
      statusSelect.addEventListener("change", async function () {
        setAlert(alert, "");
        try {
          await api("/api/admin/contact-requests/" + encodeURIComponent(item.id), {
            method: "PATCH",
            body: { status: statusSelect.value },
          });
          showToast("Status atualizado.");
          await renderContacts();
        } catch (err) {
          setAlert(alert, err.message);
        }
      });
      const removeBtn = el("button", { class: "btn btn-danger btn-small", type: "button", text: "Remover" });
      removeBtn.addEventListener("click", async function () {
        if (!window.confirm("Remover esta mensagem de contato?")) return;
        await withBusy(removeBtn, async function () {
          try {
            await api("/api/admin/contact-requests/" + encodeURIComponent(item.id), { method: "DELETE" });
            showToast("Contato removido.");
            await renderContacts();
          } catch (err) {
            setAlert(alert, err.message);
          }
        });
      });
      const digits = String(item.whatsapp || "").replace(/\D/g, "");
      list.append(el("div", { class: "row-card" },
        el("div", { class: "row-head" },
          el("div", {},
            el("strong", { text: item.nome || "Sem nome" }),
            el("p", { class: "hint", text: new Date(item.createdAt).toLocaleString("pt-BR") + (item.servico ? " · " + item.servico : "") })
          ),
          el("div", { class: "badges" },
            el("span", { class: "badge " + (item.status === "new" ? "warn" : item.status === "read" ? "ok" : ""), text: item.status === "new" ? "Novo" : item.status === "read" ? "Lido" : "Arquivado" })
          )
        ),
        el("div", { class: "badges" },
          el("a", { class: "badge", href: "mailto:" + item.email, text: item.email }),
          digits ? el("a", { class: "badge", href: "https://wa.me/" + (digits.length <= 11 ? "55" + digits : digits), target: "_blank", rel: "noopener", text: "WhatsApp: " + item.whatsapp }) : null
        ),
        el("p", { class: "contact-message", text: item.mensagem }),
        el("div", { class: "inline-actions" },
          el("label", { class: "inline-field" }, el("span", { text: "Status" }), statusSelect),
          removeBtn
        ),
        alert
      ));
    });

    mount(el("div", {},
      el("div", { class: "page-head" },
        el("div", {},
          el("h1", { text: "Contatos" }),
          el("p", { text: "Mensagens recebidas pelo formulário do site, com e-mail, WhatsApp e status de atendimento." })
        )
      ),
      el("div", { class: "grid-cards" },
        statCard("Total de contatos", formatNumber(contacts.length), "Últimas 300 mensagens"),
        statCard("Novos", formatNumber(newCount), "Ainda não lidos")
      ),
      el("section", { class: "section" },
        el("h2", { text: "Mensagens" }),
        list
      )
    ));
  }

  // --- Navigation ---------------------------------------------------------

  async function renderTab(tab) {
    state.tab = tab;
    tabs.forEach(function (button) {
      const active = button.dataset.tab === tab;
      button.classList.toggle("active", active);
      button.setAttribute("aria-current", active ? "page" : "false");
    });
    try {
      if (tab === "overview") await renderOverview();
      else if (tab === "sites") await renderSites();
      else if (tab === "connections") await renderConnections();
      else if (tab === "contacts") await renderContacts();
      else if (tab === "analytics") await renderAnalytics();
      else if (tab === "admins") await renderAdmins();
      else if (tab === "account") await renderAccount();
      else if (tab === "domains") await renderDomains();
      else if (tab === "ai") await renderAi();
    } catch (err) {
      errorView(err);
    }
  }

  tabs.forEach(function (button) {
    button.addEventListener("click", function () { renderTab(button.dataset.tab); });
  });

  const logoutBtn = document.getElementById("logoutBtn");
  if (logoutBtn) {
    logoutBtn.addEventListener("click", async function () {
      await withBusy(logoutBtn, async function () {
        try {
          await api("/api/auth/logout", { method: "POST", body: {} });
        } catch (_) {}
        window.location.assign("/admin/login");
      });
    });
  }

  async function init() {
    try {
      const data = await api("/api/auth/me");
      state.me = data.admin;
      if (who) who.textContent = (data.admin.name ? data.admin.name + " · " : "") + data.admin.email;
      await renderTab("overview");
    } catch (err) {
      if (err && err.message !== "Sessão expirada.") errorView(err);
    }
  }

  init();
})();
