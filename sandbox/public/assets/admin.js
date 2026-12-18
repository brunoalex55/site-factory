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
  };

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

  function money(cents) {
    const value = (Number(cents) || 0) / 100;
    try {
      return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value);
    } catch (_) {
      return "R$ " + value.toFixed(2).replace(".", ",");
    }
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
      statCard("Vendas pagas", money(c.paidSalesCents), c.paidOrders + " pedido(s) pago(s)"),
      statCard("Pedidos", String(c.orders), "Todos os status"),
    );

    const checklist = el("ul", { class: "checklist" },
      checkItem(true, "Criar o primeiro administrador"),
      checkItem(Boolean(overview.checklist.aiConfigured), "Conectar uma IA (opcional)"),
      checkItem(Boolean(settings.googleEnabled), "Configurar login com Google (opcional)"),
      checkItem(Boolean(overview.checklist.hasSite), "Criar o primeiro site"),
      checkItem(Boolean(overview.checklist.hasPublishedSite), "Publicar um site"),
    );

    const warning = !settings.masterKeySet
      ? el("div", { class: "alert alert-warn", text: "A chave mestra (FACTORY_MASTER_KEY) não está cadastrada neste Worker. Ela é necessária para guardar com segurança a chave de IA, o segredo do Google e as credenciais de pagamento." })
      : null;

    mount(el("div", {},
      el("div", { class: "page-head" },
        el("div", {},
          el("h1", { text: "Início" }),
          el("p", { text: "Visão geral do seu painel " + (overview.siteName || "Site Factory") + "." })
        )
      ),
      warning,
      cards,
      el("section", { class: "section" },
        el("h2", { text: "Primeiros passos" }),
        el("p", { class: "muted", text: "Os itens ficam marcados conforme você conclui cada etapa." }),
        checklist
      ),
      el("section", { class: "section" },
        el("h2", { text: "Próximas fases" }),
        el("p", { class: "muted", text: "A base já está pronta: banco de dados, configuração inicial, login de administradores (senha e Google), múltiplos administradores, cifragem de segredos e configurações. A gestão de sites, loja, pagamentos, clientes, analytics e agente de IA entram nas fases seguintes." })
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
      site.isPrimary ? el("span", { class: "badge ok", text: "Principal" }) : null,
      site.storeEnabled ? el("span", { class: "badge", text: "Loja" }) : null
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
      if (!window.confirm("Excluir o site “" + site.name + "”? Os dados de loja, pedidos e clientes dele também serão removidos.")) return;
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

  async function renderSiteEditor(id) {
    loading();
    const results = await Promise.all([
      api("/api/admin/sites/" + encodeURIComponent(id)),
      api("/api/admin/meta"),
    ]);
    const site = results[0].site;
    const meta = results[1];
    state.meta = meta;

    const editor = { site: site, sections: JSON.parse(JSON.stringify(site.content.sections || [])) };

    const backBtn = el("button", { class: "btn btn-small", type: "button", text: "← Voltar para sites" });
    backBtn.addEventListener("click", function () { renderSites(); });

    const nameInput = el("input", { type: "text", value: site.name, maxLength: 120, required: true });
    const slugInput = el("input", { type: "text", value: site.slug, maxLength: 60, required: true });
    const briefingInput = el("textarea", { rows: 3, maxLength: 4000, value: site.briefing || "" });
    const themeInputs = {};
    const themeGrid = el("div", { class: "grid-2" });
    Object.keys(meta.theme).forEach(function (key) {
      const input = el("input", { type: "color", value: site.theme[key] || meta.theme[key] });
      themeInputs[key] = input;
      themeGrid.append(el("label", { class: "field" }, el("span", { text: THEME_LABELS[key] || key }), input));
    });

    const storeEnabled = el("input", { type: "checkbox", checked: Boolean(site.storeEnabled) });
    const storeMode = el("select", {}, meta.storeModes.map(function (mode) {
      return el("option", { value: mode.value, text: mode.label, selected: site.storeMode === mode.value });
    }));
    const customerMode = el("select", {}, meta.customerModes.map(function (mode) {
      return el("option", { value: mode.value, text: mode.label, selected: site.customerMode === mode.value });
    }));
    const customerGoogle = el("input", { type: "checkbox", checked: Boolean(site.customerGoogleEnabled) });
    const currency = el("select", {}, meta.currencies.map(function (code) {
      return el("option", { value: code, text: code, selected: site.storeCurrency === code });
    }));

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
            const label = el("label", { class: "field" }, el("span", { text: itemField.label }));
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

    function editorPayload() {
      const theme = {};
      Object.keys(themeInputs).forEach(function (key) { theme[key] = themeInputs[key].value; });
      return {
        name: nameInput.value.trim(),
        slug: slugInput.value.trim(),
        briefing: briefingInput.value,
        theme: theme,
        content: { sections: editor.sections },
        storeEnabled: storeEnabled.checked,
        storeMode: storeMode.value,
        customerMode: customerMode.value,
        customerGoogleEnabled: customerGoogle.checked,
        storeCurrency: currency.value,
      };
    }

    async function saveSite(silent) {
      const res = await api("/api/admin/sites/" + encodeURIComponent(id), { method: "PUT", body: editorPayload() });
      editor.site = res.site;
      if (!silent) {
        setAlert(alert, "Alterações salvas.", "ok");
        showToast("Site salvo.");
      }
      return res.site;
    }

    async function saveThenAction(action, successMessage) {
      await saveSite(true);
      await action();
      showToast(successMessage);
      await renderSiteEditor(id);
    }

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

    mount(el("div", {},
      el("div", { class: "page-head" },
        el("div", {},
          backBtn,
          el("h1", { text: site.name }),
          el("p", { text: (site.isPrimary ? "/" : "/s/" + site.slug) + " · " + (site.status === "published" ? "publicado" : "rascunho") })
        ),
        siteBadges(site)
      ),
      el("section", { class: "section" },
        el("h2", { text: "Identidade do site" }),
        el("div", { class: "grid-2" },
          el("label", { class: "field" }, el("span", { text: "Nome" }), nameInput),
          el("label", { class: "field" }, el("span", { text: "Endereço (slug)" }), slugInput)
        ),
        el("label", { class: "field" }, el("span", { text: "Briefing para o agente (opcional)" }), briefingInput),
        themeGrid
      ),
      el("section", { class: "section" },
        el("h2", { text: "Loja e clientes" }),
        el("p", { class: "muted", text: "Estas opções preparam o site para vender. O catálogo, checkout e pagamentos serão configurados nas próximas fases." }),
        el("label", { class: "inline-actions" }, storeEnabled, el("span", { text: "Habilitar loja neste site", style: "font-size:0.92rem;font-weight:600" })),
        el("div", { class: "grid-2" },
          el("label", { class: "field" }, el("span", { text: "Modo de venda" }), storeMode),
          el("label", { class: "field" }, el("span", { text: "Quem pode comprar" }), customerMode),
          el("label", { class: "field" }, el("span", { text: "Moeda" }), currency)
        ),
        el("label", { class: "inline-actions" }, customerGoogle, el("span", { text: "Permitir login com Google para clientes", style: "font-size:0.92rem;font-weight:600" }))
      ),
      el("section", { class: "section" },
        el("h2", { text: "Conteúdo do site" }),
        el("p", { class: "muted", text: "Adicione, remova e reordene as seções. Cada tipo pode aparecer uma vez." }),
        sectionsHost,
        el("div", { class: "inline-actions" }, addSelect, addBtn)
      ),
      el("section", { class: "section" },
        el("div", { class: "inline-actions" }, saveBtn, generateBtn, previewBtn, publishBtn, primaryBtn, deleteBtn),
        alert
      )
    ));
  }

  // --- Administrators -----------------------------------------------------

  async function renderAdmins() {
    loading();
    const data = await api("/api/admin/admins");
    state.admins = data.admins;
    const currentId = data.currentAdminId;

    const addAlert = makeAlert();
    const addEmail = el("input", { type: "email", placeholder: "pessoa@exemplo.com", required: true, autocomplete: "off" });
    const addName = el("input", { type: "text", placeholder: "Nome (opcional)", maxLength: 120 });
    const addPassword = el("input", { type: "password", placeholder: "Senha inicial (opcional)", autocomplete: "new-password" });
    const addBtn = el("button", { class: "btn btn-primary", type: "submit", text: "Adicionar administrador" });

    const addForm = el("form", {
      class: "form",
      onSubmit: async function (event) {
        event.preventDefault();
        setAlert(addAlert, "");
        await withBusy(addBtn, async function () {
          try {
            await api("/api/admin/admins", {
              method: "POST",
              body: {
                email: addEmail.value.trim(),
                name: addName.value.trim(),
                password: addPassword.value,
              },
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
      el("p", { class: "muted", text: "Informe uma senha inicial ou deixe em branco para um acesso somente com Google (a pessoa vincula a conta no primeiro login)." }),
      el("div", { class: "grid-2" },
        el("label", { class: "field" }, el("span", { text: "E-mail" }), addEmail),
        el("label", { class: "field" }, el("span", { text: "Nome" }), addName)
      ),
      el("label", { class: "field" }, el("span", { text: "Senha inicial" }), addPassword),
      addAlert,
      el("div", { class: "form-actions" }, addBtn)
    );

    const list = el("div", {},
      el("h2", { text: "Administradores cadastrados" }),
      el("p", { class: "muted", text: "Você não pode remover a si mesmo nem o último administrador. Todo administrador pode entrar por senha e, quando configurado, por Google." })
    );

    state.admins.forEach(function (admin) {
      list.append(adminCard(admin, admin.id === currentId));
    });

    mount(el("div", {},
      el("div", { class: "page-head" },
        el("div", {},
          el("h1", { text: "Administradores" }),
          el("p", { text: "Quem pode entrar no painel e administrar os sites." })
        )
      ),
      el("section", { class: "section" }, addForm),
      el("section", { class: "section" }, list)
    ));
  }

  function adminCard(admin, isSelf) {
    const alert = makeAlert();
    const nameInput = el("input", { type: "text", value: admin.name || "", maxLength: 120, placeholder: "Nome" });
    const roleInput = el("input", { type: "text", value: admin.role || "admin", maxLength: 30, placeholder: "Papel" });
    const saveBtn = el("button", { class: "btn btn-primary btn-small", type: "submit", text: "Salvar dados" });

    const profileForm = el("form", {
      class: "inline-actions",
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
      el("label", { class: "field", style: "flex:1 1 180px" }, el("span", { text: "Nome" }), nameInput),
      el("label", { class: "field", style: "flex:0 1 140px" }, el("span", { text: "Papel" }), roleInput),
      el("div", { class: "form-actions", style: "align-self:end" }, saveBtn)
    );

    const passwordInput = el("input", { type: "password", placeholder: "Nova senha (mín. 8)", autocomplete: "new-password" });
    const passwordBtn = el("button", { class: "btn btn-small", type: "button", text: "Definir senha" });
    passwordBtn.addEventListener("click", async function () {
      if (!passwordInput.value) { setAlert(alert, "Digite a nova senha."); return; }
      setAlert(alert, "");
      await withBusy(passwordBtn, async function () {
        try {
          await api("/api/admin/admins/" + encodeURIComponent(admin.id), {
            method: "PUT",
            body: { password: passwordInput.value },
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
          el("span", { class: "badge " + (admin.hasPassword ? "ok" : "warn"), text: admin.hasPassword ? "Senha definida" : "Somente Google" }),
          el("span", { class: "badge " + (admin.googleLinked ? "ok" : ""), text: admin.googleLinked ? "Google vinculado" : "Google não vinculado" })
        )
      ),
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
            showToast("Nome do painel salvo.");
          } catch (err) {
            setAlert(panelAlert, err.message);
          }
        });
      },
    },
      el("label", { class: "field" }, el("span", { text: "Nome exibido no painel" }), siteNameInput),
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
    const googleEnabled = el("input", { type: "checkbox", checked: Boolean(settings.googleEnabled) });
    const saveGoogleBtn = el("button", { class: "btn btn-primary", type: "submit", text: "Salvar Google" });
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
          googleEnabled: googleEnabled.checked,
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
      el("p", { class: "muted", text: "O mesmo Client ID e Client Secret servem para o login de administradores e, no futuro, para o login de clientes nos sites quando habilitado." }),
      el("div", { class: "copy-row" },
        el("code", { text: redirectUri }),
        copyBtn
      ),
      el("div", { class: "grid-2" },
        el("label", { class: "field" }, el("span", { text: "Client ID" }), googleClientId),
        el("label", { class: "field" }, el("span", { text: "Client Secret" }), googleSecret)
      ),
      el("label", { class: "inline-actions" },
        googleEnabled,
        el("span", { text: "Ativar login com Google", style: "font-size:0.92rem;font-weight:600" })
      ),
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
      !settings.masterKeySet
        ? el("div", { class: "alert alert-warn", text: "A chave mestra (FACTORY_MASTER_KEY) não está cadastrada neste Worker; sem ela não é possível salvar o segredo do Google nem chaves de IA." })
        : null,
      el("section", { class: "section" }, el("h2", { text: "Nome do painel" }), nameForm),
      el("section", { class: "section" }, el("h2", { text: "Minha senha" }), passForm),
      el("section", { class: "section" }, el("h2", { text: "Login com Google" }), googleForm)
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
    const res = await api("/api/admin/settings");
    const settings = res.settings;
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
      !settings.masterKeySet
        ? el("div", { class: "alert alert-warn", text: "Cadastre o secret FACTORY_MASTER_KEY no Worker antes de salvar a chave de IA." })
        : null,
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

    mount(el("div", {},
      el("div", { class: "page-head" },
        el("div", {},
          el("h1", { text: "IA e contexto" }),
          el("p", { text: "Conexão com o provedor de IA e limites do agente construtor." })
        )
      ),
      el("section", { class: "section" }, form)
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
      else if (tab === "admins") await renderAdmins();
      else if (tab === "account") await renderAccount();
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
