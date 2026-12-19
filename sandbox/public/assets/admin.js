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
    meta: null,
    admins: [],
    connections: [],
    connectionPresets: null,
  };

  const ICONS = {
    plus: '<path d="M12 5v14M5 12h14"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
    chevron: '<path d="M6 9l6 6 6-6"/>',
    copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h8"/>',
    edit: '<path d="M4 20h4l10-10-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>',
    trash: '<path d="M4 7h16M9 7V4h6v3M7 7l1 13h8l1-13"/>',
    refresh: '<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/>',
    external: '<path d="M14 4h6v6M20 4l-9 9"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
    play: '<path d="M8 5l11 7-11 7z"/>',
    link: '<path d="M10 13a5 5 0 0 0 7.07 0l2-2a5 5 0 0 0-7.07-7.07l-1.1 1.1"/><path d="M14 11a5 5 0 0 0-7.07 0l-2 2a5 5 0 1 0 7.07 7.07l1.1-1.1"/>',
    sliders: '<path d="M4 6h10M18 6h2M4 12h2M10 12h10M4 18h7M15 18h5"/><circle cx="16" cy="6" r="2"/><circle cx="8" cy="12" r="2"/><circle cx="13" cy="18" r="2"/>',
    mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3.5 7l8.5 6 8.5-6"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    alert: '<path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17h.01"/>',
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a15 15 0 0 1 0 18M12 3a15 15 0 0 0 0 18"/>',
    key: '<circle cx="8" cy="15" r="4"/><path d="M11 12l8-8M16 7l3 3M14 9l2 2"/>',
    sparkles: '<path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/>',
    arrowUp: '<path d="M12 19V5M5 12l7-7 7 7"/>',
    arrowDown: '<path d="M12 5v14M5 12l7 7 7-7"/>',
  };

  function uiIcon(name, size) {
    const span = document.createElement("span");
    span.className = "ui-ico";
    span.setAttribute("aria-hidden", "true");
    span.innerHTML = '<svg viewBox="0 0 24 24" width="' + (size || 16) + '" height="' + (size || 16) + '" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + (ICONS[name] || "") + "</svg>";
    return span;
  }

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
      if (key === "form") { node.setAttribute("form", String(value)); return; }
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
        child.forEach(function (item) {
          if (item !== undefined && item !== null && item !== false) node.append(item instanceof Node ? item : document.createTextNode(String(item)));
        });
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
    showToast.timer = setTimeout(function () { toast.hidden = true; }, 2800);
  }

  function makeAlert() {
    return el("div", { class: "alert alert-error", hidden: true, role: "alert" });
  }

  function setAlert(node, message, kind) {
    if (!node) return;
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

  async function copyText(text, button) {
    try {
      if (navigator.clipboard && window.isSecureContext) await navigator.clipboard.writeText(text);
      else throw new Error("indisponível");
      if (button) {
        if (!button.dataset.label) button.dataset.label = button.textContent;
        button.textContent = "Copiado";
        setTimeout(function () { button.textContent = button.dataset.label; }, 1800);
      }
      showToast("Copiado.");
    } catch (_) {
      showToast("Não foi possível copiar. Selecione o texto e copie manualmente.");
    }
  }

  function copyButton(textOrGetter, label) {
    const btn = el("button", { class: "btn btn-small btn-ghost", type: "button" }, uiIcon("copy", 14), el("span", { text: label || "Copiar" }));
    btn.addEventListener("click", function () {
      const value = typeof textOrGetter === "function" ? textOrGetter() : textOrGetter;
      copyText(value, btn);
    });
    return btn;
  }

  function iconButton(iconName, label, className) {
    const btn = el("button", { class: "btn btn-small " + (className || ""), type: "button" }, uiIcon(iconName, 14), el("span", { text: label }));
    return btn;
  }

  // --- Modais -------------------------------------------------------------

  let modalRoot = null;
  const modalStack = [];

  function ensureModalRoot() {
    if (modalRoot && document.body.contains(modalRoot)) return modalRoot;
    modalRoot = document.getElementById("modalRoot");
    if (!modalRoot) {
      modalRoot = document.createElement("div");
      modalRoot.id = "modalRoot";
      document.body.append(modalRoot);
    }
    return modalRoot;
  }

  function openModal(options) {
    const opts = options || {};
    const root = ensureModalRoot();
    const previousFocus = document.activeElement;
    const titleId = "modalTitle" + Date.now() + "-" + Math.floor(Math.random() * 1000);
    const overlay = el("div", { class: "modal-overlay" });
    const dialog = el("div", { class: "modal modal-" + (opts.size || "md"), role: "dialog", "aria-modal": "true", "aria-labelledby": titleId });
    const closeBtn = el("button", { class: "icon-btn modal-close", type: "button", "aria-label": "Fechar" }, uiIcon("close"));
    const head = el("div", { class: "modal-head" },
      el("div", { class: "modal-heading" },
        el("h2", { id: titleId, text: opts.title || "" }),
        opts.description ? el("p", { class: "modal-desc", text: opts.description }) : null
      ),
      closeBtn
    );
    const body = el("div", { class: "modal-body" });
    if (opts.content) body.append(opts.content);
    let foot = null;
    if (opts.footer) {
      foot = el("div", { class: "modal-foot" });
      if (Array.isArray(opts.footer)) opts.footer.forEach(function (node) { if (node) foot.append(node); });
      else foot.append(opts.footer);
    }
    dialog.append(head, body);
    if (foot) dialog.append(foot);
    overlay.append(dialog);

    let closed = false;
    function focusables() {
      return Array.from(dialog.querySelectorAll('button:not([disabled]), [href], input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'))
        .filter(function (node) { return node.offsetParent !== null; });
    }
    function onKeydown(event) {
      if (closed) return;
      if (event.key === "Escape") {
        event.preventDefault();
        close();
        return;
      }
      if (event.key === "Tab") {
        const items = focusables();
        if (!items.length) { event.preventDefault(); dialog.focus(); return; }
        const first = items[0];
        const last = items[items.length - 1];
        if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog)) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    }
    function close(result) {
      if (closed) return;
      closed = true;
      document.removeEventListener("keydown", onKeydown, true);
      const idx = modalStack.indexOf(controller);
      if (idx >= 0) modalStack.splice(idx, 1);
      overlay.remove();
      if (!modalStack.length) document.body.classList.remove("modal-open");
      if (previousFocus && typeof previousFocus.focus === "function") {
        try { previousFocus.focus(); } catch (_) {}
      }
      if (typeof opts.onClose === "function") opts.onClose(result);
    }
    closeBtn.addEventListener("click", function () { close(); });
    overlay.addEventListener("mousedown", function (event) { if (event.target === overlay) close(); });
    const controller = { overlay: overlay, dialog: dialog, body: body, foot: foot, close: close };
    modalStack.push(controller);
    document.addEventListener("keydown", onKeydown, true);
    document.body.classList.add("modal-open");
    root.append(overlay);
    requestAnimationFrame(function () {
      const autofocus = dialog.querySelector("[data-autofocus]") || dialog.querySelector('input:not([type="hidden"]):not([disabled]), textarea:not([disabled]), select:not([disabled])');
      if (autofocus && typeof autofocus.focus === "function") autofocus.focus();
      else { dialog.tabIndex = -1; dialog.focus(); }
    });
    return controller;
  }

  function confirmAction(options) {
    return new Promise(function (resolve) {
      let decided = false;
      let controller = null;
      function finish(value) {
        if (decided) return;
        decided = true;
        resolve(value);
      }
      const cancelBtn = el("button", { class: "btn btn-ghost", type: "button", text: options.cancelLabel || "Cancelar" });
      const okBtn = el("button", { class: "btn " + (options.danger ? "btn-danger" : "btn-primary"), type: "button", text: options.confirmLabel || "Confirmar" });
      cancelBtn.addEventListener("click", function () { finish(false); if (controller) controller.close(); });
      okBtn.addEventListener("click", function () { finish(true); if (controller) controller.close(); });
      controller = openModal({
        title: options.title || "Confirmar ação",
        description: options.message || "",
        size: "sm",
        footer: [cancelBtn, okBtn],
        onClose: function () { finish(false); },
      });
    });
  }

  function pageHead(title, subtitle, actions) {
    const head = el("div", { class: "page-head" },
      el("div", { class: "page-title" },
        el("h1", { text: title }),
        subtitle ? el("p", { text: subtitle }) : null
      )
    );
    if (actions) {
      const group = el("div", { class: "page-actions" });
      if (Array.isArray(actions)) actions.forEach(function (node) { if (node) group.append(node); });
      else group.append(actions);
      head.append(group);
    }
    return head;
  }

  function field(label, control, hint) {
    return el("label", { class: "field" },
      el("span", { text: label }),
      control,
      hint ? el("small", { text: hint }) : null
    );
  }

  function checkOption(input, label) {
    return el("label", { class: "check-opt" }, input, el("span", { text: label }));
  }

  // --- Overview -----------------------------------------------------------

  function statCard(label, value, detail) {
    return el("div", { class: "stat" },
      el("div", { class: "label", text: label }),
      el("div", { class: "value", text: value }),
      detail ? el("div", { class: "hint", text: detail }) : null
    );
  }

  function checkItem(done, label) {
    return el("li", {},
      el("span", { class: "check" + (done ? " done" : ""), "aria-hidden": "true" }, done ? uiIcon("check", 12) : null),
      el("span", { text: label })
    );
  }

  function quickCard(title, description, tab, iconName) {
    const btn = el("button", { class: "quick-card", type: "button" },
      el("span", { class: "quick-ico" }, uiIcon(iconName || "sliders", 18)),
      el("span", { class: "quick-text" }, el("strong", { text: title }), el("span", { text: description })),
      uiIcon("chevron", 16)
    );
    btn.addEventListener("click", function () { switchTab(tab); });
    return btn;
  }

  async function renderOverview() {
    loading();
    const results = await Promise.all([api("/api/admin/overview"), api("/api/admin/settings")]);
    const overview = results[0];
    const settings = results[1].settings;
    state.settings = settings;
    const c = overview.counts || {};
    const check = overview.checklist || {};

    const cards = el("div", { class: "grid-cards" },
      statCard("Sites", String(c.sites || 0), (c.publishedSites || 0) + " publicado(s)"),
      statCard("Visitas (30 dias)", formatNumber(c.visits30d), "Hoje: " + formatNumber(c.visitsToday)),
      statCard("Sites publicados", String(c.publishedSites || 0), "No ar agora")
    );

    const checklist = el("ul", { class: "checklist" },
      checkItem(Boolean(check.hasAdmin), "Criar o primeiro administrador"),
      checkItem(Boolean(check.aiConfigured), "Conectar uma IA (opcional)"),
      checkItem(Boolean(check.googleConfigured || settings.googleEnabled), "Configurar login com Google (opcional)"),
      checkItem(Boolean(check.hasSite), "Criar o primeiro site"),
      checkItem(Boolean(check.hasPublishedSite), "Publicar um site")
    );

    mount(el("div", {},
      pageHead("Início", "Visão geral do seu BackOffice " + (overview.siteName || "Site Factory") + "."),
      cards,
      el("section", { class: "panel" },
        el("div", { class: "panel-head" },
          el("div", {}, el("h2", { text: "Acessos rápidos" }), el("p", { class: "muted", text: "As tarefas do dia a dia abrem em um clique." }))
        ),
        el("div", { class: "quick-grid" },
          quickCard("Sites", "Criar, editar, pré-visualizar e publicar", "sites", "sliders"),
          quickCard("Conexões", "Vincular ambientes Moljud e configurar o Chancela", "connections", "link"),
          quickCard("Contatos", "Mensagens recebidas pelo formulário do site", "contacts", "mail"),
          quickCard("Administradores", "Liberar Gmails e gerenciar acessos", "admins", "key")
        )
      ),
      el("section", { class: "panel" },
        el("h2", { text: "Primeiros passos" }),
        el("p", { class: "muted", text: "Os itens ficam marcados conforme você conclui cada etapa." }),
        checklist
      )
    ));
  }

  // --- Componentes auxiliares ---------------------------------------------

  function btnWithIcon(label, iconName, className, onClick) {
    const btn = el("button", { class: "btn btn-small " + (className || ""), type: "button" }, uiIcon(iconName, 14), el("span", { text: label }));
    btn.addEventListener("click", onClick);
    return btn;
  }

  function iconOnlyButton(iconName, label, onClick, options) {
    const opts = options || {};
    const btn = el("button", {
      class: "btn btn-small btn-icon " + (opts.className || ""),
      type: "button",
      "aria-label": label,
      title: label,
      disabled: Boolean(opts.disabled),
    }, uiIcon(iconName, 14));
    btn.addEventListener("click", onClick);
    return btn;
  }

  function emptyState(iconName, title, description, action) {
    return el("div", { class: "empty-state" },
      el("span", { class: "empty-ico" }, uiIcon(iconName, 22)),
      el("strong", { text: title }),
      description ? el("p", { class: "muted", text: description }) : null,
      action || null
    );
  }

  function accordionPanel(openSet, key, title, subtitle, contentNodes, defaultOpen) {
    if (defaultOpen) openSet.add(key);
    const wrap = el("section", { class: "acc" });
    const body = el("div", { class: "acc-body" });
    const btn = el("button", { class: "acc-head", type: "button", "aria-expanded": "false" },
      el("span", { class: "acc-title" },
        el("strong", { text: title }),
        subtitle ? el("span", { class: "acc-sub", text: subtitle }) : null
      ),
      el("span", { class: "acc-chevron" }, uiIcon("chevron", 16))
    );
    function setOpen(open) {
      body.hidden = !open;
      wrap.classList.toggle("open", open);
      btn.setAttribute("aria-expanded", String(open));
      if (open) openSet.add(key);
      else openSet.delete(key);
    }
    btn.addEventListener("click", function () { setOpen(body.hidden); });
    const nodes = Array.isArray(contentNodes) ? contentNodes : [contentNodes];
    nodes.forEach(function (node) { if (node) body.append(node); });
    wrap.append(btn, body);
    setOpen(openSet.has(key));
    return wrap;
  }

  // --- Sites --------------------------------------------------------------

  function siteBadges(site) {
    return el("div", { class: "badges" },
      el("span", { class: "badge " + (site.status === "published" ? "ok" : "warn"), text: site.status === "published" ? "Publicado" : "Rascunho" }),
      site.isPrimary ? el("span", { class: "badge accent", text: "Principal" }) : null
    );
  }

  function sitePublicPath(site) {
    return site.isPrimary && site.status === "published" ? "/" : "/s/" + encodeURIComponent(site.slug);
  }

  async function renderSites() {
    loading();
    const results = await Promise.all([api("/api/admin/sites"), api("/api/admin/meta")]);
    const sites = results[0].sites;
    const meta = results[1];
    state.meta = meta;

    const newBtn = el("button", { class: "btn btn-primary", type: "button" }, uiIcon("plus", 15), el("span", { text: "Novo site" }));
    newBtn.addEventListener("click", function () { openSiteCreateModal(meta); });

    const list = el("div", { class: "item-grid" });
    if (sites.length === 0) {
      const emptyBtn = el("button", { class: "btn btn-primary", type: "button" }, uiIcon("plus", 15), el("span", { text: "Criar primeiro site" }));
      emptyBtn.addEventListener("click", function () { openSiteCreateModal(meta); });
      list.append(emptyState("sliders", "Nenhum site criado ainda", "Escolha um modelo, defina um nome e comece pelo rascunho. Você pré-visualiza e publica quando estiver pronto.", emptyBtn));
    } else {
      sites.forEach(function (site) { list.append(siteListCard(site)); });
    }

    mount(el("div", {},
      pageHead("Sites", "Crie, edite, pré-visualize e publique os sites desta instalação.", newBtn),
      el("section", { class: "panel" },
        el("div", { class: "panel-head" },
          el("div", {},
            el("h2", { text: "Seus sites" }),
            el("p", { class: "muted", text: "Cada site fica em um endereço próprio e pode ser publicado ou despublicado sem novo deploy." })
          ),
          el("span", { class: "badge", text: sites.length + " site(s)" })
        ),
        list
      )
    ));
  }

  function openSiteCreateModal(meta) {
    const alert = makeAlert();
    const formId = "siteCreateForm" + Date.now();
    const nameInput = el("input", { type: "text", maxLength: 120, required: true, placeholder: "Ex.: Consultoria Aurora", autocomplete: "off" });
    const slugInput = el("input", { type: "text", maxLength: 60, placeholder: "gerado a partir do nome", autocomplete: "off" });
    const templateSelect = el("select", {}, meta.templates.map(function (template) {
      return el("option", { value: template.id, text: template.label });
    }));
    if (meta.templates.some(function (template) { return template.id === "editorial"; })) templateSelect.value = "editorial";
    else if (meta.templates[0]) templateSelect.value = meta.templates[0].id;
    const briefingInput = el("textarea", { rows: 3, maxLength: 4000, placeholder: "Opcional: descreva o negócio, os serviços e o tom desejado." });
    const createBtn = el("button", { class: "btn btn-primary", type: "submit", form: formId, text: "Criar site" });
    let modal = null;
    const form = el("form", {
      id: formId,
      class: "form",
      onSubmit: async function (event) {
        event.preventDefault();
        setAlert(alert, "");
        if (!nameInput.value.trim()) {
          setAlert(alert, "Informe o nome do site.");
          nameInput.focus();
          return;
        }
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
            if (modal) modal.close();
            showToast("Site criado como rascunho.");
            await renderSiteEditor(res.site.id);
          } catch (err) {
            setAlert(alert, err.message);
          }
        });
      },
    },
      field("Nome do site", nameInput),
      field("Endereço (slug)", slugInput, "Opcional. Sem espaços; se ficar em branco, é gerado a partir do nome."),
      field("Modelo inicial", templateSelect, "O modelo define o visual base; você pode ajustar tema, textos e seções depois."),
      field("Briefing (opcional)", briefingInput, "Pode ser usado para gerar conteúdo com IA ou apenas como referência."),
      alert
    );
    const cancelBtn = el("button", { class: "btn btn-ghost", type: "button", text: "Cancelar" });
    const footer = el("div", { class: "modal-foot-split" },
      el("span"),
      el("div", { class: "form-actions" }, cancelBtn, createBtn)
    );
    modal = openModal({
      title: "Novo site",
      description: "O site nasce como rascunho. Depois você edita com prévia ao vivo e publica.",
      size: "md",
      content: form,
      footer: footer,
    });
    cancelBtn.addEventListener("click", function () { modal.close(); });
  }

  function siteListCard(site) {
    const actions = el("div", { class: "card-actions" });

    const editBtn = btnWithIcon("Editar", "edit", "btn-primary", function () { renderSiteEditor(site.id); });
    actions.append(editBtn);

    actions.append(btnWithIcon("Prévia", "external", "", function () {
      window.open("/api/admin/sites/" + encodeURIComponent(site.id) + "/preview", "_blank", "noopener");
    }));

    const toggleBtn = btnWithIcon(site.status === "published" ? "Despublicar" : "Publicar", site.status === "published" ? "alert" : "globe", "", async function () {
      setBusy(toggleBtn, true);
      try {
        await api("/api/admin/sites/" + encodeURIComponent(site.id) + (site.status === "published" ? "/unpublish" : "/publish"), { method: "POST", body: {} });
        showToast(site.status === "published" ? "Site despublicado." : "Site publicado.");
        await renderSites();
      } catch (err) {
        showToast(err.message);
      } finally {
        setBusy(toggleBtn, false);
      }
    });
    actions.append(toggleBtn);

    if (site.status === "published" && !site.isPrimary) {
      const primaryBtn = btnWithIcon("Tornar principal", "check", "", async function () {
        setBusy(primaryBtn, true);
        try {
          await api("/api/admin/sites/" + encodeURIComponent(site.id) + "/primary", { method: "POST", body: {} });
          showToast("Este site agora aparece na página inicial.");
          await renderSites();
        } catch (err) {
          showToast(err.message);
        } finally {
          setBusy(primaryBtn, false);
        }
      });
      actions.append(primaryBtn);
    }

    if (site.status === "published") {
      actions.append(el("a", {
        class: "btn btn-small btn-ghost",
        href: sitePublicPath(site),
        target: "_blank",
        rel: "noopener",
      }, uiIcon("external", 14), el("span", { text: "Abrir site" })));
    }

    const removeBtn = btnWithIcon("Excluir", "trash", "btn-danger", async function () {
      const ok = await confirmAction({
        title: "Excluir site",
        message: "Excluir o site “" + site.name + "”? Esta ação também remove as visualizações registradas dele e não pode ser desfeita.",
        confirmLabel: "Excluir site",
        danger: true,
      });
      if (!ok) return;
      setBusy(removeBtn, true);
      try {
        await api("/api/admin/sites/" + encodeURIComponent(site.id), { method: "DELETE" });
        showToast("Site excluído.");
        await renderSites();
      } catch (err) {
        showToast(err.message);
      } finally {
        setBusy(removeBtn, false);
      }
    });
    actions.append(removeBtn);

    return el("article", { class: "item-card" },
      el("div", { class: "item-card-head" },
        el("div", { class: "item-title" },
          el("strong", { text: site.name }),
          siteBadges(site)
        ),
        el("span", { class: "hint mono", text: sitePublicPath(site) })
      ),
      el("div", { class: "item-meta" },
        el("span", { class: "hint", text: "Modelo: " + site.template + " · one-page" }),
        el("span", { class: "hint", text: formatNumber(site.viewCount) + " visualização(ões)" })
      ),
      actions
    );
  }

  function setBusy(button, busy) {
    if (!button) return;
    button.disabled = Boolean(busy);
    button.classList.toggle("is-busy", Boolean(busy));
  }

  // --- Editor de site -----------------------------------------------------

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

  function inputFor(fieldDef, value) {
    const tag = fieldDef.type === "textarea" ? "textarea" : "input";
    const props = { value: value, maxLength: fieldDef.max || undefined };
    if (tag === "textarea") props.rows = 3;
    else props.type = fieldDef.type === "url" ? "url" : fieldDef.type === "email" ? "email" : "text";
    return el(tag, props);
  }

  async function renderSiteEditor(id) {
    loading();
    const results = await Promise.all([
      api("/api/admin/sites/" + encodeURIComponent(id)),
      api("/api/admin/meta"),
    ]);
    const site = results[0].site;
    const meta = results[1];
    state.meta = meta;

    const editor = {
      site: site,
      sections: JSON.parse(JSON.stringify(site.content.sections || [])),
      aiLog: [],
      open: new Set(["content"]),
      openSections: new Set(),
    };
    if (editor.sections[0]) editor.openSections.add(editor.sections[0].type);

    const backBtn = btnWithIcon("Voltar para sites", "chevron", "", function () { renderSites(); });
    // Gira o ícone para a esquerda apenas visualmente.
    backBtn.firstChild.classList.add("flip-x");

    const nameInput = el("input", { type: "text", value: site.name, maxLength: 120, required: true });
    const slugInput = el("input", { type: "text", value: site.slug, maxLength: 60, required: true });
    const briefingInput = el("textarea", { rows: 3, maxLength: 4000, value: site.briefing || "" });
    const templateLabel = (meta.templates.find(function (template) { return template.id === site.template; }) || {}).label || site.template;

    const themeInputs = {};
    const themeGrid = el("div", { class: "grid-2" });
    Object.keys(meta.theme).forEach(function (key) {
      const input = el("input", { type: "color", value: site.theme[key] || meta.theme[key] });
      themeInputs[key] = input;
      themeGrid.append(field(THEME_LABELS[key] || key, input));
    });

    const seoInputs = {};
    const seoGrid = el("div", { class: "grid-2" });
    SEO_FIELDS.forEach(function (seoField) {
      const value = (site.seo && site.seo[seoField.key]) || "";
      const input = seoField.multiline
        ? el("textarea", { rows: 2, value: value, maxLength: seoField.key === "description" ? 320 : 500 })
        : el("input", { type: "text", value: value, maxLength: seoField.key === "keywords" ? 300 : 500 });
      seoInputs[seoField.key] = input;
      seoGrid.append(field(seoField.label, input));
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
    const addSelect = el("select", { "aria-label": "Tipo de seção" });
    const addBtn = el("button", { class: "btn btn-small btn-primary", type: "button" }, uiIcon("plus", 14), el("span", { text: "Adicionar seção" }));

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
      schema.fields.forEach(function (sectionField) {
        if (sectionField.type === "list") section[sectionField.name] = [];
        else if (sectionField.type === "link") section[sectionField.name] = { label: "", href: "" };
        else section[sectionField.name] = "";
      });
      return section;
    }

    function rerenderSections() {
      sectionsHost.replaceChildren();
      if (!editor.sections.length) {
        sectionsHost.append(el("div", { class: "placeholder-box", text: "Nenhuma seção adicionada. Escolha um tipo acima e clique em “Adicionar seção”." }));
      }
      editor.sections.forEach(function (section, index) {
        sectionsHost.append(sectionCard(section, index));
      });
      refreshAddOptions();
    }

    function sectionCard(section, index) {
      const schema = meta.sections.find(function (item) { return item.type === section.type; });
      if (!schema) return el("div", { class: "row-card", text: "Seção desconhecida: " + section.type });
      const body = el("div", { class: "acc-body" });
      const wrap = el("div", { class: "acc acc-nested" });
      const head = el("button", { class: "acc-head acc-head-sm", type: "button", "aria-expanded": "false" },
        el("span", { class: "acc-title" },
          el("strong", { text: schema.label }),
          el("span", { class: "acc-sub", text: "Seção " + (index + 1) + " de " + editor.sections.length + (schema.description ? " · " + schema.description : "") })
        ),
        el("span", { class: "acc-chevron" }, uiIcon("chevron", 16))
      );
      function setOpen(open) {
        body.hidden = !open;
        wrap.classList.toggle("open", open);
        head.setAttribute("aria-expanded", String(open));
        if (open) editor.openSections.add(section.type);
        else editor.openSections.delete(section.type);
      }
      head.addEventListener("click", function () { setOpen(body.hidden); });

      const up = iconOnlyButton("arrowUp", "Mover para cima", function () {
        if (index === 0) return;
        const moved = editor.sections.splice(index, 1)[0];
        editor.sections.splice(index - 1, 0, moved);
        rerenderSections();
      }, { disabled: index === 0 });
      const down = iconOnlyButton("arrowDown", "Mover para baixo", function () {
        if (index >= editor.sections.length - 1) return;
        const moved = editor.sections.splice(index, 1)[0];
        editor.sections.splice(index + 1, 0, moved);
        rerenderSections();
      }, { disabled: index >= editor.sections.length - 1 });
      const remove = btnWithIcon("Remover", "trash", "btn-danger btn-small", function () {
        editor.sections.splice(index, 1);
        editor.openSections.delete(section.type);
        rerenderSections();
      });
      body.append(el("div", { class: "section-tools" },
        el("span", { class: "hint", text: schema.description || "" }),
        el("div", { class: "card-actions" }, up, down, remove)
      ));
      schema.fields.forEach(function (sectionField) {
        body.append(fieldEditor(section, sectionField));
      });
      wrap.append(head, body);
      setOpen(editor.openSections.has(section.type));
      return wrap;
    }

    function fieldEditor(section, sectionField) {
      if (sectionField.type === "list") {
        const wrap = el("div", { class: "list-editor" });
        wrap.append(el("strong", { text: sectionField.label }));
        const list = Array.isArray(section[sectionField.name]) ? section[sectionField.name] : [];
        section[sectionField.name] = list;
        list.forEach(function (item, itemIndex) {
          const itemCard = el("div", { class: "row-card item-subcard" });
          const removeItem = btnWithIcon("Remover", "trash", "btn-danger btn-small", function () {
            list.splice(itemIndex, 1);
            rerenderSections();
          });
          itemCard.append(el("div", { class: "row-title" },
            el("span", { class: "hint", text: (sectionField.itemLabel || "item") + " " + (itemIndex + 1) }),
            removeItem
          ));
          (sectionField.itemFields || []).forEach(function (itemField) {
            const input = inputFor(itemField, item[itemField.name] || "");
            input.addEventListener("input", function () { item[itemField.name] = input.value; });
            itemCard.append(field(itemField.label + (itemField.required ? " *" : ""), input));
          });
          wrap.append(itemCard);
        });
        const addItem = btnWithIcon("Adicionar " + (sectionField.itemLabel || "item"), "plus", "", function () {
          const item = {};
          (sectionField.itemFields || []).forEach(function (itemField) { item[itemField.name] = ""; });
          list.push(item);
          rerenderSections();
        });
        wrap.append(addItem);
        return wrap;
      }

      if (sectionField.type === "link") {
        const current = section[sectionField.name] && typeof section[sectionField.name] === "object" ? section[sectionField.name] : { label: "", href: "" };
        section[sectionField.name] = current;
        const labelInput = el("input", { type: "text", value: current.label || "", maxLength: 80 });
        labelInput.addEventListener("input", function () { current.label = labelInput.value; });
        const hrefInput = el("input", { type: "text", value: current.href || "", maxLength: 500, placeholder: "#contato, /pagina ou https://…" });
        hrefInput.addEventListener("input", function () { current.href = hrefInput.value; });
        return el("div", { class: "grid-2" },
          field(sectionField.label + " — rótulo", labelInput),
          field(sectionField.label + " — link", hrefInput)
        );
      }

      const input = inputFor(sectionField, section[sectionField.name] || "");
      input.addEventListener("input", function () { section[sectionField.name] = input.value; });
      return field(sectionField.label + (sectionField.required ? " *" : ""), input);
    }

    addBtn.addEventListener("click", function () {
      const schema = meta.sections.find(function (item) { return item.type === addSelect.value; });
      if (!schema) return;
      editor.sections.push(defaultSection(schema));
      editor.openSections.add(schema.type);
      rerenderSections();
    });

    addSelect.addEventListener("change", function () {
      if (addSelect.value) addBtn.focus();
    });

    const previewSrc = "/api/admin/sites/" + encodeURIComponent(id) + "/preview";
    const previewFrame = el("iframe", {
      class: "site-preview-frame",
      title: "Pré-visualização do site",
      src: previewSrc,
    });
    function refreshPreview() {
      previewFrame.src = previewSrc + "?t=" + Date.now();
    }
    const refreshPreviewBtn = btnWithIcon("Atualizar", "refresh", "", refreshPreview);
    const openPreviewLink = el("a", { class: "btn btn-small btn-ghost", href: previewSrc, target: "_blank", rel: "noopener" }, uiIcon("external", 14), el("span", { text: "Abrir" }));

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
      const types = new Set(editor.sections.map(function (section) { return section.type; }));
      editor.openSections = new Set(Array.from(editor.openSections).filter(function (type) { return types.has(type); }));
      if (editor.sections[0]) editor.openSections.add(editor.sections[0].type);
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
    const aiSubmitBtn = el("button", { class: "btn btn-primary", type: "submit" }, uiIcon("sparkles", 15), el("span", { text: "Enviar para a IA" }));
    const aiLog = el("div", { class: "ai-log", "aria-live": "polite" });
    function renderAiLog() {
      aiLog.replaceChildren();
      editor.aiLog.forEach(function (entry) {
        aiLog.append(el("div", { class: "ai-log-entry " + (entry.role === "user" ? "user" : "assistant") },
          el("strong", { text: entry.role === "user" ? "Você" : "IA" }),
          el("p", { text: entry.message })
        ));
      });
      aiLog.scrollTop = aiLog.scrollHeight;
    }
    function appendAiLog(role, message) {
      editor.aiLog.push({ role: role, message: message });
      renderAiLog();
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
      field("O que a IA deve criar ou mudar?", aiInstruction),
      aiAlert,
      el("div", { class: "form-actions" }, aiSubmitBtn),
      aiLog
    );

    const generateBtn = btnWithIcon("Gerar conteúdo com IA pelo briefing", "sparkles", "", async function () {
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

    const saveBtn = btnWithIcon("Salvar rascunho", "check", "btn-primary", async function () {
      setAlert(alert, "");
      await withBusy(saveBtn, async function () {
        try { await saveSite(false); } catch (err) { setAlert(alert, err.message); }
      });
    });

    const previewBtn = btnWithIcon("Prévia em nova aba", "external", "", async function () {
      setAlert(alert, "");
      await withBusy(previewBtn, async function () {
        try {
          await saveSite(true);
          window.open(previewSrc, "_blank", "noopener");
        } catch (err) {
          setAlert(alert, err.message);
        }
      });
    });

    const publishBtn = btnWithIcon(site.status === "published" ? "Despublicar" : "Publicar", site.status === "published" ? "alert" : "globe", "", async function () {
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

    let primaryBtn = null;
    if (site.status === "published" && !site.isPrimary) {
      primaryBtn = btnWithIcon("Tornar principal", "check", "", async function () {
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

    const deleteBtn = btnWithIcon("Excluir site", "trash", "btn-danger", async function () {
      const ok = await confirmAction({
        title: "Excluir site",
        message: "Excluir o site “" + site.name + "”? Esta ação não pode ser desfeita.",
        confirmLabel: "Excluir site",
        danger: true,
      });
      if (!ok) return;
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
    renderAiLog();

    const contentPanel = accordionPanel(editor.open, "content", "Conteúdo do site (one-page)", "Adicione, remova, reordene e edite cada seção", [
      el("p", { class: "muted", text: "Clique no nome de uma seção para abrir e ajustar os campos. Cada tipo de seção pode aparecer uma vez." }),
      sectionsHost,
      el("div", { class: "add-section-row" },
        el("span", { class: "hint", text: "Adicionar nova seção:" }),
        addSelect,
        addBtn
      )
    ], true);

    const aiPanel = accordionPanel(editor.open, "ai", "Criar ou ajustar com IA (opcional)", "Descreva o visual ou o ajuste desejado", [
      aiForm,
      el("div", { class: "ai-generate-row" }, generateBtn)
    ]);

    const identityPanel = accordionPanel(editor.open, "identity", "Identidade do site", "Nome, endereço e briefing", [
      el("div", { class: "grid-2" },
        field("Nome", nameInput),
        field("Endereço (slug)", slugInput)
      ),
      field("Briefing para o agente (opcional)", briefingInput)
    ]);

    const themePanel = accordionPanel(editor.open, "theme", "Tema visual", "Cores do template one-page", [
      el("p", { class: "hint", text: "Modelo: " + templateLabel + " (define o visual do site)." }),
      themeGrid
    ]);

    const seoPanel = accordionPanel(editor.open, "seo", "SEO e idioma", "Título, descrição, robots e dados sociais", [
      seoGrid
    ]);

    const agentPanel = accordionPanel(editor.open, "agent", "Agente público (IA do site)", "Chat opcional exibido no site", [
      el("p", { class: "muted", text: "Um chat público opcional no site: responde só com base no conteúdo do site, dentro dos temas permitidos, e usa a mensagem de recusa abaixo quando a pergunta foge do escopo ou cai em algo proibido." }),
      el("label", { class: "check-opt" }, agentEnabled, el("span", { text: "Ativar o agente público neste site" })),
      el("div", { class: "grid-2" },
        field("Nome do agente", agentName),
        field("Sugestões de pergunta (uma por linha)", agentSuggestions)
      ),
      field("Saudação inicial", agentGreeting),
      el("div", { class: "grid-2" },
        field("O que a IA pode responder", agentAllowed),
        field("O que a IA não pode responder", agentBlocked)
      ),
      field("Mensagem exata de recusa", agentRefusal),
      el("p", { class: "hint", text: "A mensagem de recusa é usada literalmente quando o assunto é proibido, fora do escopo ou não está no conteúdo do site. O agente usa a mesma chave de IA configurada em IA e contexto." })
    ]);

    const leftPane = el("div", { class: "editor-pane" },
      el("section", { class: "panel toolbar-panel" },
        el("div", { class: "toolbar-row" },
          el("div", { class: "card-actions" }, saveBtn, previewBtn, publishBtn, primaryBtn, deleteBtn)
        ),
        alert
      ),
      el("div", { class: "acc-stack" },
        contentPanel,
        aiPanel,
        identityPanel,
        themePanel,
        seoPanel,
        agentPanel
      )
    );

    const previewPane = el("aside", { class: "preview-pane" },
      el("div", { class: "preview-head" },
        el("div", {}, el("strong", { text: "Pré-visualização" }), el("p", { class: "hint", text: "Renderizada ao vivo, sem blocos." })),
        el("div", { class: "card-actions" }, refreshPreviewBtn, openPreviewLink)
      ),
      el("div", { class: "preview-frame-wrap" }, previewFrame)
    );

    mount(el("div", {},
      pageHead(site.name, (site.status === "published" ? "Publicado" : "Rascunho") + " · " + sitePublicPath(site) + " · one-page", [siteBadges(site), backBtn]),
      el("div", { class: "editor-layout" }, leftPane, previewPane)
    ));
  }

  // --- Administradores ----------------------------------------------------

  function adminAuthLabel(method) {
    if (method === "google") return "Somente Google";
    if (method === "both") return "Google e senha";
    return "Somente senha";
  }

  async function renderAdmins() {
    loading();
    const data = await api("/api/admin/admins");
    state.admins = data.admins;
    const currentId = data.currentAdminId;

    const addBtn = el("button", { class: "btn btn-primary", type: "button" }, uiIcon("plus", 15), el("span", { text: "Adicionar administrador" }));
    addBtn.addEventListener("click", function () { openAdminCreateModal(Boolean(data.googleEnabled)); });

    const tbody = el("tbody");
    state.admins.forEach(function (admin) {
      tbody.append(adminRow(admin, admin.id === currentId));
    });

    const table = el("div", { class: "table-wrap" },
      el("table", { class: "data-table" },
        el("thead", {},
          el("tr", {},
            el("th", { text: "Administrador" }),
            el("th", { text: "Método de login" }),
            el("th", { text: "Situação" }),
            el("th", { class: "th-actions", text: "Ações" })
          )
        ),
        tbody
      )
    );

    mount(el("div", {},
      pageHead("Administradores", "Quem pode entrar no BackOffice e administrar os sites. Todos têm acesso de administrador.", addBtn),
      data.googleEnabled ? null : el("div", { class: "alert alert-warn", text: "O login com Google ainda não está ativo. Configure o Client ID e o Client Secret em “Conta e login” para que os administradores entrem pelo Google." }),
      el("section", { class: "panel" },
        el("div", { class: "panel-head" },
          el("div", {},
            el("h2", { text: "Administradores cadastrados" }),
            el("p", { class: "muted", text: "Para liberar alguém, adicione o Gmail. O vínculo com o Google é feito no primeiro login. Você não pode remover a si mesmo nem o último administrador." })
          ),
          el("span", { class: "badge", text: state.admins.length + " administrador(es)" })
        ),
        table
      )
    ));
  }

  function adminRow(admin, isSelf) {
    const actions = el("div", { class: "card-actions" });
    const editBtn = btnWithIcon("Editar", "edit", "btn-primary", function () {
      openAdminEditModal(admin, isSelf);
    });
    actions.append(editBtn);

    if (!isSelf) {
      const removeBtn = btnWithIcon("Remover", "trash", "btn-danger", async function () {
        const ok = await confirmAction({
          title: "Remover administrador",
          message: "Remover o administrador " + admin.email + "? Esta ação não pode ser desfeita.",
          confirmLabel: "Remover",
          danger: true,
        });
        if (!ok) return;
        setBusy(removeBtn, true);
        try {
          await api("/api/admin/admins/" + encodeURIComponent(admin.id), { method: "DELETE" });
          showToast("Administrador removido.");
          await renderAdmins();
        } catch (err) {
          showToast(err.message);
          setBusy(removeBtn, false);
        }
      });
      actions.append(removeBtn);
    }

    return el("tr", {},
      el("td", {},
        el("div", { class: "cell-main" },
          el("strong", { text: admin.email }),
          isSelf ? el("span", { class: "badge accent", text: "Você" }) : null
        ),
        el("span", { class: "hint", text: admin.name || "Sem nome cadastrado" })
      ),
      el("td", {}, el("span", { class: "badge " + (admin.authMethod === "google" ? "ok" : admin.authMethod === "both" ? "ok" : ""), text: adminAuthLabel(admin.authMethod) })),
      el("td", {},
        el("div", { class: "badges" },
          el("span", { class: "badge " + (admin.hasPassword ? "ok" : ""), text: admin.hasPassword ? "Senha definida" : "Sem senha" }),
          el("span", { class: "badge " + (admin.googleLinked ? "ok" : ""), text: admin.googleLinked ? "Google vinculado" : "Google não vinculado" })
        )
      ),
      el("td", { class: "td-actions" }, actions)
    );
  }

  function openAdminCreateModal(googleEnabled) {
    const alert = makeAlert();
    const formId = "adminCreateForm" + Date.now();
    const emailInput = el("input", { type: "email", placeholder: "gmail@gmail.com", required: true, autocomplete: "off" });
    const nameInput = el("input", { type: "text", placeholder: "Nome (opcional)", maxLength: 120, autocomplete: "off" });
    const methodSelect = el("select", { "aria-label": "Método de login do administrador" },
      el("option", { value: "google", text: "Google (recomendado — sem senha)" }),
      el("option", { value: "both", text: "Google e senha" }),
      el("option", { value: "password", text: "Senha (e-mail e senha)" })
    );
    methodSelect.value = "google";
    const passwordInput = el("input", { type: "password", placeholder: "Senha inicial (mín. 8)", autocomplete: "new-password" });
    const passwordField = field("Senha inicial", passwordInput, "Obrigatória para login por senha. O administrador poderá trocá-la depois.");
    function syncMethod() {
      const needsPassword = methodSelect.value !== "google";
      passwordField.hidden = !needsPassword;
      passwordInput.required = needsPassword;
      if (!needsPassword) passwordInput.value = "";
    }
    methodSelect.addEventListener("change", syncMethod);
    syncMethod();

    let modal = null;
    const createBtn = el("button", { class: "btn btn-primary", type: "submit", form: formId, text: "Adicionar administrador" });
    const cancelBtn = el("button", { class: "btn btn-ghost", type: "button", text: "Cancelar" });
    const form = el("form", {
      id: formId,
      class: "form",
      onSubmit: async function (event) {
        event.preventDefault();
        setAlert(alert, "");
        const method = methodSelect.value;
        if (method !== "google" && passwordInput.value.length < 8) {
          setAlert(alert, "A senha inicial precisa ter pelo menos 8 caracteres.");
          passwordInput.focus();
          return;
        }
        await withBusy(createBtn, async function () {
          try {
            const payload = {
              email: emailInput.value.trim(),
              name: nameInput.value.trim(),
              authMethod: method,
            };
            if (method !== "google") payload.password = passwordInput.value;
            await api("/api/admin/admins", { method: "POST", body: payload });
            if (modal) modal.close();
            showToast("Administrador adicionado.");
            await renderAdmins();
          } catch (err) {
            setAlert(alert, err.message);
          }
        });
      },
    },
      googleEnabled ? null : el("div", { class: "alert alert-warn", text: "O login com Google ainda não está ativo em Conta e login. Você pode cadastrar o administrador agora e ativar o Google depois." }),
      el("p", { class: "muted", text: "Para liberar alguém pelo Google, basta adicionar o Gmail. A pessoa entra com a própria conta Google e o vínculo é feito no primeiro login." }),
      el("div", { class: "grid-2" },
        field("E-mail (Gmail)", emailInput),
        field("Nome (opcional)", nameInput)
      ),
      field("Método de login", methodSelect),
      passwordField,
      alert
    );
    modal = openModal({
      title: "Adicionar administrador",
      description: "O acesso padrão é pelo Google, sem senha.",
      size: "md",
      content: form,
      footer: el("div", { class: "modal-foot-split" },
        el("span"),
        el("div", { class: "form-actions" }, cancelBtn, createBtn)
      ),
    });
    cancelBtn.addEventListener("click", function () { modal.close(); });
  }

  function openAdminEditModal(admin, isSelf) {
    const alert = makeAlert();
    const formId = "adminEditForm" + Date.now();
    let modal = null;
    const nameInput = el("input", { type: "text", value: admin.name || "", maxLength: 120, placeholder: "Nome" });
    const methodSelect = el("select", { "aria-label": "Método de login" },
      el("option", { value: "password", text: "Senha (e-mail e senha)" }),
      el("option", { value: "google", text: "Somente Google" }),
      el("option", { value: "both", text: "Google e senha" })
    );
    methodSelect.value = admin.authMethod || (admin.hasPassword ? "password" : "google");
    const passwordInput = el("input", {
      type: "password",
      placeholder: admin.hasPassword ? "Nova senha (opcional — em branco mantém)" : "Nova senha (mín. 8)",
      autocomplete: "new-password",
    });
    const passwordField = field("Nova senha", passwordInput, admin.hasPassword ? "Deixe em branco para manter a senha atual." : "Este administrador ainda não tem senha definida.");
    function syncMethod() {
      const hide = methodSelect.value === "google" || isSelf;
      passwordField.hidden = hide;
      passwordInput.required = false;
      if (hide) passwordInput.value = "";
      if (methodSelect.value === "google" && passwordInput.value) passwordInput.value = "";
    }
    methodSelect.addEventListener("change", syncMethod);
    syncMethod();

    const saveBtn = el("button", { class: "btn btn-primary", type: "submit", form: formId, text: "Salvar alterações" });
    const cancelBtn = el("button", { class: "btn btn-ghost", type: "button", text: "Cancelar" });
    const removeBtn = isSelf ? null : btnWithIcon("Remover administrador", "trash", "btn-danger", async function () {
      const ok = await confirmAction({
        title: "Remover administrador",
        message: "Remover o administrador " + admin.email + "? Esta ação não pode ser desfeita.",
        confirmLabel: "Remover",
        danger: true,
      });
      if (!ok) return;
      await withBusy(removeBtn, async function () {
        try {
          await api("/api/admin/admins/" + encodeURIComponent(admin.id), { method: "DELETE" });
          if (modal) modal.close();
          showToast("Administrador removido.");
          await renderAdmins();
        } catch (err) {
          setAlert(alert, err.message);
        }
      });
    });

    const form = el("form", {
      id: formId,
      class: "form",
      onSubmit: async function (event) {
        event.preventDefault();
        setAlert(alert, "");
        const method = methodSelect.value;
        if (!isSelf && method !== "google" && !admin.hasPassword && passwordInput.value.length < 8) {
          setAlert(alert, "Defina uma senha com pelo menos 8 caracteres para liberar o acesso por senha.");
          passwordInput.focus();
          return;
        }
        if (!isSelf && method !== "google" && passwordInput.value && passwordInput.value.length < 8) {
          setAlert(alert, "A nova senha precisa ter pelo menos 8 caracteres.");
          passwordInput.focus();
          return;
        }
        await withBusy(saveBtn, async function () {
          try {
            const payload = { name: nameInput.value.trim(), authMethod: method };
            if (!isSelf && method !== "google" && passwordInput.value) payload.password = passwordInput.value;
            await api("/api/admin/admins/" + encodeURIComponent(admin.id), { method: "PUT", body: payload });
            if (modal) modal.close();
            showToast("Administrador atualizado.");
            await renderAdmins();
          } catch (err) {
            setAlert(alert, err.message);
          }
        });
      },
    },
      el("div", { class: "profile-snippet" },
        el("strong", { text: admin.email }),
        isSelf ? el("span", { class: "badge accent", text: "Você" }) : null
      ),
      field("Nome", nameInput),
      field("Método de login", methodSelect),
      isSelf ? el("p", { class: "hint", text: "Para alterar sua própria senha, use “Conta e login”. Se sua conta ainda não tem senha, defina uma por lá antes de ativar o acesso por senha." }) : null,
      passwordField,
      alert
    );

    modal = openModal({
      title: "Editar administrador",
      description: "Ajuste os dados e o método de login deste administrador.",
      size: "md",
      content: form,
      footer: el("div", { class: "modal-foot-split" },
        removeBtn || el("span"),
        el("div", { class: "form-actions" }, cancelBtn, saveBtn)
      ),
    });
    cancelBtn.addEventListener("click", function () { modal.close(); });
  }

  // --- Conexões (ambientes Moljud) ---------------------------------------

  function connectionKindLabel(kinds, kind) {
    const found = (kinds || []).find(function (item) { return item.kind === kind; });
    return found ? found.label : "Outro Worker";
  }

  function connectionKindHint(kinds, kind) {
    const found = (kinds || []).find(function (item) { return item.kind === kind; });
    return found ? found.hint || "" : "";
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

    const addBtn = el("button", { class: "btn btn-primary", type: "button" }, uiIcon("plus", 15), el("span", { text: "Adicionar ambiente" }));
    addBtn.addEventListener("click", function () { openConnectionCreateModal(kinds, chancela); });
    const chancelaBtn = btnWithIcon("Configurar Chancela", "key", "", function () { openChancelaModal(chancela); });

    const list = el("div", { class: "item-grid" });
    if (!state.connections.length) {
      const emptyBtn = el("button", { class: "btn btn-primary", type: "button" }, uiIcon("plus", 15), el("span", { text: "Adicionar ambiente Moljud" }));
      emptyBtn.addEventListener("click", function () { openConnectionCreateModal(kinds, chancela); });
      list.append(emptyState("link", "Nenhum ambiente vinculado ainda", "Vincule Task Manager, Finance Manager, Research ou outro Worker para guardar o endereço, testar o /healthz e abrir o ambiente rapidamente.", emptyBtn));
    } else {
      state.connections.forEach(function (conn) { list.append(connectionCard(conn, kinds)); });
    }

    const configuredUrl = chancela.configured ? chancela.url : "";
    const origin = window.location.origin;
    const chancelaPanel = el("section", { class: "panel chancela-panel" },
      el("div", { class: "panel-head" },
        el("div", {},
          el("h2", { text: "Chancela (login central)" }),
          el("p", { class: "muted", text: "Integração opcional com o Chancela, o diretório de apps da Moljud. Quando configurada, aparece o botão “Entrar com Chancela” na tela de login; o login próprio pelo Google continua funcionando." })
        ),
        el("div", { class: "badges" },
          el("span", { class: "badge " + (chancela.configured ? "ok" : "warn"), text: chancela.configured ? "Chancela configurado" : "Não configurado" }),
          chancela.source ? el("span", { class: "badge", text: chancela.source === "panel" ? "Configurado pelo painel" : "Secrets do Worker" }) : null,
          chancela.apiKeySet ? el("span", { class: "badge ok", text: "Chancela_API_KEY salva" }) : null
        )
      ),
      configuredUrl ? el("div", { class: "copy-row" },
        el("code", { text: configuredUrl }),
        el("a", { class: "btn btn-small btn-ghost", href: "/auth/chancela", target: "_blank", rel: "noopener" }, uiIcon("external", 14), el("span", { text: "Testar entrada" }))
      ) : null,
      el("div", { class: "callout" },
        el("strong", { text: "Vincular este Worker ao Chancela" }),
        el("ol", { class: "steps" },
          el("li", { text: "No Chancela, cadastre este Worker como site do app usando o endereço abaixo." }),
          el("li", { text: "Gere ou copie a chave do app (chk_…) no Chancela." }),
          el("li", { text: "Clique em “Configurar Chancela”, cole a URL e a chave e salve. Não é preciso entrar na Cloudflare para cadastrar secrets." })
        ),
        el("div", { class: "copy-row" },
          el("code", { text: origin }),
          copyButton(origin, "Copiar URL deste Worker")
        )
      ),
      el("div", { class: "form-actions" }, chancelaBtn)
    );

    mount(el("div", {},
      pageHead("Conexões", "Ambientes Moljud vinculados a este BackOffice, com teste de saúde e acesso rápido.", [chancelaBtn, addBtn]),
      chancelaPanel,
      el("section", { class: "panel" },
        el("div", { class: "panel-head" },
          el("div", {},
            el("h2", { text: "Ambientes vinculados" }),
            el("p", { class: "muted", text: "Cada ambiente continua sendo um Worker separado. Aqui ficam o endereço, a chave de serviço cifrada (opcional) e o último teste do /healthz." })
          ),
          el("span", { class: "badge", text: state.connections.length + " ambiente(s)" })
        ),
        list
      )
    ));
  }

  function connectionCard(conn, kinds) {
    const actions = el("div", { class: "card-actions" });

    const testBtn = btnWithIcon("Testar /healthz", "refresh", "", async function () {
      setBusy(testBtn, true);
      try {
        const res = await api("/api/admin/connections/" + encodeURIComponent(conn.id) + "/test", { method: "POST", body: {} });
        showToast(res.ok ? "Online em " + res.latencyMs + " ms." : (res.detail || "O ambiente não respondeu."));
        await renderConnections();
      } catch (err) {
        showToast(err.message);
        setBusy(testBtn, false);
      }
    });
    actions.append(testBtn);

    actions.append(btnWithIcon("Editar", "edit", "", function () {
      openConnectionEditModal(conn, kinds);
    }));

    actions.append(el("a", {
      class: "btn btn-small btn-ghost",
      href: conn.url,
      target: "_blank",
      rel: "noopener",
    }, uiIcon("external", 14), el("span", { text: "Abrir" })));

    const removeBtn = btnWithIcon("Remover", "trash", "btn-danger", async function () {
      const ok = await confirmAction({
        title: "Remover ambiente",
        message: "Remover o ambiente “" + conn.name + "” deste BackOffice? Nada muda no Worker de destino.",
        confirmLabel: "Remover",
        danger: true,
      });
      if (!ok) return;
      setBusy(removeBtn, true);
      try {
        await api("/api/admin/connections/" + encodeURIComponent(conn.id), { method: "DELETE" });
        showToast("Ambiente removido.");
        await renderConnections();
      } catch (err) {
        showToast(err.message);
        setBusy(removeBtn, false);
      }
    });
    actions.append(removeBtn);

    const lastChecked = conn.lastCheckedAt ? new Date(conn.lastCheckedAt).toLocaleString("pt-BR") : "nunca testado";
    return el("article", { class: "item-card" },
      el("div", { class: "item-card-head" },
        el("div", { class: "item-title" },
          el("strong", { text: conn.name }),
          connectionBadge(conn.lastStatus),
          el("span", { class: "badge " + (conn.enabled ? "ok" : ""), text: conn.enabled ? "Ativo" : "Desativado" }),
          el("span", { class: "badge " + (conn.apiKeySet ? "ok" : ""), text: conn.apiKeySet ? "Chave salva" : "Sem chave" })
        ),
        el("span", { class: "hint", text: connectionKindLabel(kinds, conn.kind) })
      ),
      el("p", { class: "hint mono", text: conn.url }),
      el("p", { class: "hint", text: "Último teste: " + lastChecked + (conn.lastLatencyMs ? " · " + conn.lastLatencyMs + " ms" : "") + (conn.lastDetail ? " · " + conn.lastDetail : "") }),
      actions
    );
  }

  function kindTiles(kinds, options) {
    const opts = options || {};
    const grid = el("div", { class: "preset-grid" });
    const buttons = [];
    function sync(kind) {
      buttons.forEach(function (item) {
        const active = item.dataset.kind === kind;
        item.classList.toggle("active", active);
        item.setAttribute("aria-pressed", String(active));
      });
    }
    (kinds || []).forEach(function (item) {
      if (item.kind === "chancela") return;
      const btn = el("button", {
        class: "preset-tile",
        type: "button",
        "aria-pressed": "false",
        "data-kind": item.kind,
      },
        el("strong", { text: item.label }),
        el("span", { text: item.hint || "Worker com /healthz" })
      );
      btn.addEventListener("click", function () {
        if (typeof opts.onPick === "function") opts.onPick(item.kind);
        sync(item.kind);
      });
      buttons.push(btn);
      grid.append(btn);
    });
    if (opts.chancela) {
      const chancelaTile = el("button", { class: "preset-tile preset-tile-special", type: "button", "aria-pressed": "false" },
        el("strong", { text: "Chancela" }),
        el("span", { text: "Login central — configure na seção Chancela desta página" })
      );
      chancelaTile.addEventListener("click", function () {
        if (typeof opts.onPickChancela === "function") opts.onPickChancela();
      });
      grid.append(chancelaTile);
    }
    return { grid: grid, sync: sync };
  }

  function openConnectionCreateModal(kinds, chancela) {
    const alert = makeAlert();
    const formId = "connectionCreateForm" + Date.now();
    let modal = null;
    const choices = (kinds || []).filter(function (item) { return item.kind !== "chancela"; });
    const defaultKind = choices.some(function (item) { return item.kind === "task-manager"; }) ? "task-manager" : (choices[0] ? choices[0].kind : "custom");

    const kindSelect = el("select", { "aria-label": "Tipo de ambiente" },
      choices.map(function (item) { return el("option", { value: item.kind, text: item.label }); })
    );
    if (choices.some(function (item) { return item.kind === defaultKind; })) kindSelect.value = defaultKind;

    const nameInput = el("input", { type: "text", maxLength: 80, required: true, placeholder: "Ex.: Task Manager" });
    const urlInput = el("input", { type: "url", required: true, placeholder: "https://meu-worker.workers.dev" });
    const keyInput = el("input", { type: "password", autocomplete: "off", placeholder: "Opcional: chave de serviço (fica cifrada)" });

    let lastAutoName = "";
    function labelFor(kind) {
      const found = choices.find(function (item) { return item.kind === kind; });
      return found ? found.label : "Outro Worker";
    }
    function applyKind(kind, autoName) {
      if (choices.some(function (item) { return item.kind === kind; })) kindSelect.value = kind;
      tiles.sync(kind);
      if (autoName) {
        const label = labelFor(kind);
        if (!nameInput.value.trim() || nameInput.value === lastAutoName) {
          nameInput.value = label;
          lastAutoName = label;
        }
      }
    }
    const tiles = kindTiles(kinds, {
      onPick: function (kind) { applyKind(kind, true); },
      chancela: true,
      onPickChancela: function () {
        if (modal) modal.close();
        openChancelaModal(chancela || {});
      },
    });
    applyKind(defaultKind, true);
    kindSelect.addEventListener("change", function () { applyKind(kindSelect.value, true); });

    const createBtn = el("button", { class: "btn btn-primary", type: "submit", form: formId, text: "Adicionar ambiente" });
    const cancelBtn = el("button", { class: "btn btn-ghost", type: "button", text: "Cancelar" });
    const form = el("form", {
      id: formId,
      class: "form",
      onSubmit: async function (event) {
        event.preventDefault();
        setAlert(alert, "");
        try { new URL(urlInput.value.trim()); } catch (_) {
          setAlert(alert, "Informe a URL pública do Worker, começando com https://.");
          urlInput.focus();
          return;
        }
        await withBusy(createBtn, async function () {
          try {
            const name = nameInput.value.trim();
            const res = await api("/api/admin/connections", {
              method: "POST",
              body: {
                name: name,
                kind: kindSelect.value,
                url: urlInput.value.trim(),
                apiKey: keyInput.value.trim(),
              },
            });
            let online = false;
            try {
              const tested = await api("/api/admin/connections/" + encodeURIComponent(res.connection.id) + "/test", { method: "POST", body: {} });
              online = Boolean(tested.ok);
            } catch (_) {}
            if (modal) modal.close();
            showToast(online ? "Ambiente adicionado e online." : "Ambiente adicionado.");
            await renderConnections();
          } catch (err) {
            setAlert(alert, err.message);
          }
        });
      },
    },
      el("p", { class: "muted", text: "Escolha o tipo de ambiente ou use “Outro Worker”. Cada ambiente continua sendo um Worker separado." }),
      el("div", { class: "field" }, el("span", { text: "Tipo de ambiente" }), tiles.grid),
      field("Tipo selecionado", kindSelect, connectionKindHint(kinds, defaultKind) || "Você pode trocar o tipo acima pelos atalhos."),
      field("Nome", nameInput),
      field("URL do Worker", urlInput, "Endereço público do ambiente, por exemplo https://task-manager.alguma-coisa.workers.dev."),
      field("Chave de serviço (opcional)", keyInput, "Usada somente para testar o /healthz quando o Worker exige autenticação. Fica cifrada no banco e nunca volta para o navegador."),
      alert
    );
    modal = openModal({
      title: "Vincular ambiente Moljud",
      description: "Adicione o endereço de um Worker para testar a saúde e acessar rapidamente pelo BackOffice.",
      size: "lg",
      content: form,
      footer: el("div", { class: "modal-foot-split" },
        el("span"),
        el("div", { class: "form-actions" }, cancelBtn, createBtn)
      ),
    });
    cancelBtn.addEventListener("click", function () { modal.close(); });
  }

  function openConnectionEditModal(conn, kinds) {
    const alert = makeAlert();
    const formId = "connectionEditForm" + Date.now();
    let modal = null;
    const nameInput = el("input", { type: "text", maxLength: 80, value: conn.name || "", required: true });
    const kindSelect = el("select", { "aria-label": "Tipo de ambiente" },
      (kinds || []).map(function (item) { return el("option", { value: item.kind, text: item.label }); })
    );
    if ((kinds || []).some(function (item) { return item.kind === conn.kind; })) kindSelect.value = conn.kind;
    const urlInput = el("input", { type: "url", value: conn.url || "", required: true });
    const keyInput = el("input", {
      type: "password",
      autocomplete: "off",
      placeholder: conn.apiKeySet ? "Chave salva — deixe em branco para manter" : "Chave de serviço (opcional)",
    });
    const enabled = el("input", { type: "checkbox", checked: Boolean(conn.enabled) });
    const clearKey = el("input", { type: "checkbox" });
    const saveBtn = el("button", { class: "btn btn-primary", type: "submit", form: formId, text: "Salvar alterações" });
    const cancelBtn = el("button", { class: "btn btn-ghost", type: "button", text: "Cancelar" });
    const form = el("form", {
      id: formId,
      class: "form",
      onSubmit: async function (event) {
        event.preventDefault();
        setAlert(alert, "");
        await withBusy(saveBtn, async function () {
          try {
            const body = {
              name: nameInput.value.trim(),
              kind: kindSelect.value,
              url: urlInput.value.trim(),
              enabled: enabled.checked,
              clearApiKey: clearKey.checked,
            };
            if (keyInput.value.trim()) body.apiKey = keyInput.value.trim();
            await api("/api/admin/connections/" + encodeURIComponent(conn.id), { method: "PUT", body: body });
            if (modal) modal.close();
            showToast("Ambiente atualizado.");
            await renderConnections();
          } catch (err) {
            setAlert(alert, err.message);
          }
        });
      },
    },
      el("div", { class: "grid-2" },
        field("Nome", nameInput),
        field("Tipo", kindSelect)
      ),
      field("URL do Worker", urlInput),
      field("Nova chave de serviço", keyInput, "Deixe em branco para manter a chave atual."),
      el("div", { class: "check-row" },
        checkOption(enabled, "Ambiente ativo"),
        conn.apiKeySet ? checkOption(clearKey, "Remover chave salva") : null
      ),
      alert
    );
    modal = openModal({
      title: "Editar ambiente",
      description: conn.name + " · " + connectionKindLabel(kinds, conn.kind),
      size: "md",
      content: form,
      footer: el("div", { class: "modal-foot-split" },
        el("span"),
        el("div", { class: "form-actions" }, cancelBtn, saveBtn)
      ),
    });
    cancelBtn.addEventListener("click", function () { modal.close(); });
  }

  function openChancelaModal(chancela) {
    const alert = makeAlert();
    const formId = "chancelaForm" + Date.now();
    let modal = null;
    const status = chancela || {};
    const origin = window.location.origin;

    const urlInput = el("input", {
      type: "url",
      value: status.panelUrl || status.url || "",
      placeholder: "https://chancela.workers.dev",
      autocomplete: "off",
    });
    const keyInput = el("input", {
      type: "password",
      autocomplete: "off",
      placeholder: status.apiKeySet || status.secretConfigured ? "Chave salva — deixe em branco para manter" : "chk_… (chave do app no Chancela)",
    });
    const clearKey = el("input", { type: "checkbox" });
    const saveBtn = el("button", { class: "btn btn-primary", type: "submit", form: formId, text: "Salvar Chancela" });
    const cancelBtn = el("button", { class: "btn btn-ghost", type: "button", text: "Cancelar" });
    const form = el("form", {
      id: formId,
      class: "form",
      onSubmit: async function (event) {
        event.preventDefault();
        setAlert(alert, "");
        const key = keyInput.value.trim();
        if (key && !/^chk_[A-Za-z0-9_-]{10,200}$/.test(key)) {
          setAlert(alert, "A chave do Chancela deve começar com chk_ e ter entre 10 e 200 caracteres.");
          keyInput.focus();
          return;
        }
        await withBusy(saveBtn, async function () {
          try {
            const body = { chancelaUrl: urlInput.value.trim() };
            if (key) body.chancelaApiKey = key;
            else if (clearKey.checked) body.clearChancelaApiKey = true;
            await api("/api/admin/settings", { method: "PUT", body: body });
            if (modal) modal.close();
            showToast("Configuração do Chancela salva.");
            await renderConnections();
          } catch (err) {
            setAlert(alert, err.message);
          }
        });
      },
    },
      el("div", { class: "callout compact" },
        el("strong", { text: "Cadastre este Worker como site do app no Chancela" }),
        el("p", { class: "hint", text: "Use o endereço abaixo no cadastro do app no Chancela e copie a chave chk_… gerada para ela." }),
        el("div", { class: "copy-row" },
          el("code", { text: origin }),
          copyButton(origin, "Copiar URL")
        )
      ),
      el("p", { class: "hint", text: status.secretConfigured ? "Há secrets antigos configurados no Worker; os valores salvos por este painel têm prioridade." : "Os valores ficam cifrados no banco do Worker. Também é possível usar os secrets CHANCELA_URL e CHANCELA_API_KEY da Cloudflare, se preferir." }),
      field("CHANCELA_URL (endereço do Chancela)", urlInput, "Ex.: https://chancela.workers.dev — sem barra no final."),
      field("CHANCELA_API_KEY (chave do app)", keyInput, "Formato chk_…. A chave fica cifrada e nunca volta para esta tela."),
      status.panelApiKeySet ? el("div", { class: "check-row" }, checkOption(clearKey, "Remover chave salva no painel")) : null,
      alert
    );
    modal = openModal({
      title: "Configurar Chancela",
      description: status.configured ? "O login pelo Chancela está ativo na tela de login." : "Ative o login pelo Chancela sem sair do BackOffice.",
      size: "lg",
      content: form,
      footer: el("div", { class: "modal-foot-split" },
        el("span"),
        el("div", { class: "form-actions" }, cancelBtn, saveBtn)
      ),
    });
    cancelBtn.addEventListener("click", function () { modal.close(); });
  }

  // --- Contatos -----------------------------------------------------------

  function contactStatusLabel(status) {
    if (status === "read") return "Lido";
    if (status === "archived") return "Arquivado";
    return "Novo";
  }

  function contactStatusBadge(status) {
    return el("span", { class: "badge " + (status === "new" ? "warn" : status === "read" ? "ok" : ""), text: contactStatusLabel(status) });
  }

  function whatsappHref(value) {
    const digits = String(value || "").replace(/\D/g, "");
    if (!digits) return "";
    return "https://wa.me/" + (digits.length <= 11 ? "55" + digits : digits);
  }

  async function renderContacts() {
    loading();
    const data = await api("/api/admin/contact-requests");
    const contacts = data.contacts || [];
    const newCount = contacts.filter(function (item) { return item.status === "new"; }).length;

    const list = el("div", { class: "item-grid" });
    if (!contacts.length) {
      list.append(emptyState("mail", "Nenhum contato recebido ainda", "As mensagens enviadas pelo formulário do site aparecem aqui, com e-mail, WhatsApp e status de atendimento."));
    }
    contacts.forEach(function (item) {
      const actions = el("div", { class: "card-actions" });
      const viewBtn = btnWithIcon("Ver mensagem", "mail", "btn-primary", function () { openContactModal(item); });
      actions.append(viewBtn);
      const wa = whatsappHref(item.whatsapp);
      if (wa) actions.append(el("a", { class: "btn btn-small btn-ghost", href: wa, target: "_blank", rel: "noopener" }, uiIcon("external", 14), el("span", { text: "WhatsApp" })));
      if (item.email) actions.append(el("a", { class: "btn btn-small btn-ghost", href: "mailto:" + item.email }, uiIcon("mail", 14), el("span", { text: "E-mail" })));

      list.append(el("article", { class: "item-card" },
        el("div", { class: "item-card-head" },
          el("div", { class: "item-title" },
            el("strong", { text: item.nome || "Sem nome" }),
            contactStatusBadge(item.status)
          ),
          el("span", { class: "hint", text: new Date(item.createdAt).toLocaleString("pt-BR") + (item.servico ? " · " + item.servico : "") })
        ),
        el("p", { class: "contact-message clamp", text: item.mensagem }),
        actions
      ));
    });

    mount(el("div", {},
      pageHead("Contatos", "Mensagens recebidas pelo formulário do site, com e-mail, WhatsApp e status de atendimento."),
      el("div", { class: "grid-cards" },
        statCard("Total de contatos", formatNumber(contacts.length), "Últimas 300 mensagens"),
        statCard("Novos", formatNumber(newCount), "Ainda não lidos"),
        statCard("Arquivados", formatNumber(contacts.filter(function (item) { return item.status === "archived"; }).length), "Fora da lista ativa")
      ),
      el("section", { class: "panel" },
        el("div", { class: "panel-head" },
          el("div", {}, el("h2", { text: "Mensagens" }), el("p", { class: "muted", text: "Clique em “Ver mensagem” para abrir os detalhes e alterar o status." }))
        ),
        list
      )
    ));
  }

  function openContactModal(item) {
    const alert = makeAlert();
    const formId = "contactStatusForm" + Date.now();
    let modal = null;
    const statusSelect = el("select", { "aria-label": "Status do contato" },
      el("option", { value: "new", text: "Novo" }),
      el("option", { value: "read", text: "Lido" }),
      el("option", { value: "archived", text: "Arquivado" })
    );
    statusSelect.value = item.status || "new";
    const saveBtn = el("button", { class: "btn btn-primary", type: "submit", form: formId, text: "Salvar status" });
    const closeBtn = el("button", { class: "btn btn-ghost", type: "button", text: "Fechar" });
    const removeBtn = btnWithIcon("Excluir contato", "trash", "btn-danger", async function () {
      const ok = await confirmAction({
        title: "Excluir contato",
        message: "Remover esta mensagem de contato? Esta ação não pode ser desfeita.",
        confirmLabel: "Excluir",
        danger: true,
      });
      if (!ok) return;
      await withBusy(removeBtn, async function () {
        try {
          await api("/api/admin/contact-requests/" + encodeURIComponent(item.id), { method: "DELETE" });
          if (modal) modal.close();
          showToast("Contato removido.");
          await renderContacts();
        } catch (err) {
          setAlert(alert, err.message);
        }
      });
    });

    const wa = whatsappHref(item.whatsapp);
    const links = el("div", { class: "badges" });
    if (item.email) links.append(el("a", { class: "badge", href: "mailto:" + item.email, text: item.email }));
    if (item.whatsapp) {
      links.append(wa
        ? el("a", { class: "badge", href: wa, target: "_blank", rel: "noopener", text: "WhatsApp: " + item.whatsapp })
        : el("span", { class: "badge", text: "WhatsApp: " + item.whatsapp }));
    }
    const form = el("form", {
      id: formId,
      class: "form",
      onSubmit: async function (event) {
        event.preventDefault();
        setAlert(alert, "");
        await withBusy(saveBtn, async function () {
          try {
            await api("/api/admin/contact-requests/" + encodeURIComponent(item.id), {
              method: "PATCH",
              body: { status: statusSelect.value },
            });
            if (modal) modal.close();
            showToast("Status atualizado.");
            await renderContacts();
          } catch (err) {
            setAlert(alert, err.message);
          }
        });
      },
    },
      el("div", { class: "profile-snippet" },
        el("div", {}, el("strong", { text: item.nome || "Sem nome" }), el("span", { class: "hint", text: new Date(item.createdAt).toLocaleString("pt-BR") + (item.servico ? " · " + item.servico : "") })),
        contactStatusBadge(item.status)
      ),
      links,
      el("p", { class: "contact-message", text: item.mensagem }),
      field("Status do atendimento", statusSelect),
      alert
    );
    modal = openModal({
      title: "Mensagem de contato",
      size: "md",
      content: form,
      footer: el("div", { class: "modal-foot-split" },
        removeBtn,
        el("div", { class: "form-actions" }, closeBtn, saveBtn)
      ),
    });
    closeBtn.addEventListener("click", function () { modal.close(); });
  }

  // --- Conta e login ------------------------------------------------------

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
      field("Nome exibido no BackOffice", siteNameInput),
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
        ? field("Senha atual", currentPassword)
        : el("p", { class: "hint", text: "Sua conta ainda não tem senha. Defina uma para manter o acesso de emergência por e-mail e senha." }),
      el("div", { class: "grid-2" },
        field("Nova senha", newPassword),
        field("Confirmar nova senha", confirmPassword)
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
    const clearGoogleBtn = el("button", { class: "btn btn-danger", type: "button" }, uiIcon("trash", 14), el("span", { text: "Remover segredo do Google" }));
    clearGoogleBtn.hidden = !settings.googleSecretSet;
    const redirectUri = window.location.origin + "/auth/google/callback";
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
        copyButton(redirectUri, "Copiar")
      ),
      field("Método de login do BackOffice", authMode),
      el("div", { class: "grid-2" },
        field("Client ID", googleClientId),
        field("Client Secret", googleSecret)
      ),
      el("p", { class: "hint", text: "No Google Cloud, cadastre o endereço de retorno acima. Se o app OAuth estiver em modo de teste, adicione cada Gmail autorizado como usuário de teste (ou publique o app) para novos usuários conseguirem entrar." }),
      googleAlert,
      el("div", { class: "form-actions" }, saveGoogleBtn, clearGoogleBtn)
    );

    clearGoogleBtn.addEventListener("click", async function () {
      const ok = await confirmAction({
        title: "Remover segredo do Google",
        message: "Remover o segredo do Google? O login com Google será desativado.",
        confirmLabel: "Remover segredo",
        danger: true,
      });
      if (!ok) return;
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
      pageHead("Conta e login", "Seus dados de acesso: " + me.email + (me.googleLinked ? " · Google vinculado" : "")),
      el("div", { class: "settings-grid" },
        el("section", { class: "panel" },
          el("h2", { text: "Nome do BackOffice" }),
          el("p", { class: "muted", text: "Aparece no topo do painel e nas telas de login." }),
          nameForm
        ),
        el("section", { class: "panel" },
          el("h2", { text: "Minha senha" }),
          el("p", { class: "muted", text: "Senha de emergência da sua própria conta." }),
          passForm
        )
      ),
      el("section", { class: "panel" },
        el("h2", { text: "Login com Google" }),
        googleForm
      )
    ));
  }

  // --- Domínios -----------------------------------------------------------

  async function renderDomains() {
    loading();
    const results = await Promise.all([api("/api/admin/sites"), api("/api/admin/settings")]);
    const sites = results[0].sites;
    const origin = window.location.origin;
    const callback = origin + "/auth/google/callback";

    const siteRows = el("div", { class: "data-list" });
    if (sites.length === 0) {
      siteRows.append(el("p", { class: "muted", text: "Nenhum site criado ainda." }));
    } else {
      sites.forEach(function (site) {
        const path = site.isPrimary && site.status === "published" ? "/" : "/s/" + site.slug;
        if (site.status === "published") {
          siteRows.append(el("div", { class: "data-row" },
            el("a", { href: path, target: "_blank", rel: "noopener", text: site.name }),
            el("span", { class: "hint mono", text: path })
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
      pageHead("Domínios", "Endereços do BackOffice, dos sites e como vincular um domínio próprio pela Cloudflare."),
      el("div", { class: "settings-grid" },
        el("section", { class: "panel" },
          el("h2", { text: "Endereço atual" }),
          el("div", { class: "copy-row" },
            el("code", { text: origin }),
            copyButton(origin, "Copiar")
          ),
          el("div", { class: "form-actions" },
            el("a", { class: "btn btn-small btn-ghost", href: "/healthz", target: "_blank", rel: "noopener" }, uiIcon("external", 14), el("span", { text: "Testar endereço" }))
          ),
          el("p", { class: "muted", text: "O mesmo endereço atende o BackOffice (/admin), os sites (/s/<slug>) e o site principal (/)." })
        ),
        el("section", { class: "panel" },
          el("h2", { text: "Login com Google e endereço de retorno" }),
          el("p", { class: "muted", text: "Ao usar um domínio próprio, cadastre também este endereço no Google Cloud (Authorized redirect URIs):" }),
          el("div", { class: "copy-row" },
            el("code", { text: callback }),
            copyButton(callback, "Copiar")
          )
        )
      ),
      el("section", { class: "panel" },
        el("h2", { text: "Vincular um domínio próprio" }),
        el("p", { class: "muted", text: "O domínio precisa estar na mesma conta Cloudflare do Worker. Sem domínio próprio, o endereço workers.dev já funciona com HTTPS." }),
        el("ol", { class: "steps" },
          el("li", { text: "Abra o painel da Cloudflare em Workers & Pages e escolha o Worker do Factory." }),
          el("li", { text: "Entre em Settings → Domains & Routes → Add → Custom Domain e informe o subdomínio (ex.: factory.exemplo.com) ou o domínio principal (exemplo.com)." }),
          el("li", { text: "A Cloudflare cria o registro DNS e o certificado HTTPS automaticamente." }),
          el("li", { text: "Se for usar o domínio principal e já existir um site antigo, remova ou substitua os registros A, AAAA ou CNAME conflitantes antes de vincular." }),
          el("li", { text: "Se o domínio não estiver na Cloudflare, adicione-o à conta e troque os nameservers no registrador; até propagar, use o endereço workers.dev." })
        ),
        el("p", { class: "hint", text: "Trocar o domínio não exige novo deploy nem alteração de código." })
      ),
      el("section", { class: "panel" },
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
      field("Período", periodSelect),
      field("Site", siteSelect)
    );

    const cards = el("div", { class: "grid-cards" },
      statCard("Visitas no período", formatNumber(data.totals.viewsPeriod), "Últimos " + days + " dias"),
      statCard("Visitas hoje", formatNumber(data.totals.viewsToday), "Dia atual (UTC)"),
      statCard("Sites com visitas", formatNumber(data.totals.sitesWithViews), "No período selecionado")
    );

    const explanation = el("p", { class: "hint", text: "Sem cookies: contamos cada abertura de página no próprio servidor. IP não é guardado. Robôs comuns são ignorados e os dados ficam guardados por 365 dias." });

    const sections = [];
    if (data.totals.viewsPeriod === 0) {
      sections.push(el("div", { class: "panel" },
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

      sections.push(el("div", { class: "panel" },
        el("h2", { text: "Visitas por dia" }),
        chart,
        explanation
      ));
      sections.push(el("div", { class: "panel" },
        el("h2", { text: "Detalhes" }),
        lists
      ));
    }

    mount(el("div", {},
      pageHead("Analytics", "Visualizações dos sites publicados, sem cookies e sem scripts de terceiros."),
      filters,
      cards,
      sections
    ));
  }

  // --- IA e contexto ------------------------------------------------------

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
    const clearKeyBtn = el("button", { class: "btn btn-danger", type: "button" }, uiIcon("trash", 14), el("span", { text: "Remover chave de IA" }));
    clearKeyBtn.hidden = !settings.aiKeySet;

    const providerSelect = el("select", {},
      el("option", { value: "", text: "Escolha um preset…" }),
      el("option", { value: "https://api.openai.com/v1", text: "OpenAI" }),
      el("option", { value: "https://openrouter.ai/api/v1", text: "OpenRouter" }),
      el("option", { value: "https://api.groq.com/openai/v1", text: "Groq" }),
      el("option", { value: "custom", text: "Outro / personalizado" })
    );
    providerSelect.addEventListener("change", function () {
      if (providerSelect.value && providerSelect.value !== "custom") baseUrl.value = providerSelect.value;
    });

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
    const testBtn = el("button", { class: "btn", type: "button" }, uiIcon("refresh", 14), el("span", { text: "Testar conexão" }));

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
      field("Provedor (preenche a URL base)", providerSelect),
      el("div", { class: "grid-2" },
        field("URL base (sem /chat/completions)", baseUrl),
        field("Modelo", model)
      ),
      field("Chave de API", apiKey, settings.aiKeySet ? "Existe uma chave salva neste Worker." : "Nenhuma chave salva ainda."),
      el("div", { class: "form-actions" }, saveBtn, testBtn, clearKeyBtn),
      alert,
      el("h2", { text: "Agente e contexto" }),
      field("Preset de contexto", preset),
      el("div", { class: "grid-2" },
        field("Temperatura (0 a 1)", temperature),
        field("Limite de resposta (tokens)", maxOutput),
        field("Janela de contexto (tokens)", contextWindow)
      ),
      budget,
      field("Prompt do sistema", systemPrompt)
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
      const ok = await confirmAction({
        title: "Remover chave de IA",
        message: "Remover a chave de IA salva? O agente deixará de funcionar até salvar outra.",
        confirmLabel: "Remover chave",
        danger: true,
      });
      if (!ok) return;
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
    const usageSection = el("section", { class: "panel" },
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
      pageHead("IA e contexto", "Conexão com o provedor de IA e limites do agente construtor."),
      el("section", { class: "panel" }, form),
      usageSection
    ));
  }

  // --- Navegação ----------------------------------------------------------

  function highlightTab(tab) {
    tabs.forEach(function (button) {
      const active = button.dataset.tab === tab;
      button.classList.toggle("active", active);
      button.setAttribute("aria-current", active ? "page" : "false");
    });
  }

  async function renderTab(tab) {
    state.tab = tab;
    highlightTab(tab);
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

  function switchTab(tab) {
    renderTab(tab);
  }

  tabs.forEach(function (button) {
    button.addEventListener("click", function () { switchTab(button.dataset.tab); });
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
