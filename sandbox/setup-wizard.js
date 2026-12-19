(function () {
  "use strict";

  function $(id) {
    return document.getElementById(id);
  }

  function show(node, visible) {
    if (node) node.hidden = !visible;
  }

  function setText(node, value) {
    if (node) node.textContent = value == null ? "" : String(value);
  }

  function selectedValue(name) {
    const checked = document.querySelector('input[name="' + name + '"]:checked');
    return checked ? checked.value : "";
  }

  function setBusy(button, busy) {
    if (!button) return;
    button.disabled = Boolean(busy);
    if (busy) button.setAttribute("aria-busy", "true");
    else button.removeAttribute("aria-busy");
  }

  function stopPolling() {
    if (state.jobTimer) {
      clearTimeout(state.jobTimer);
      state.jobTimer = null;
    }
  }

  // Só aceita http(s) em links exibidos; qualquer outro esquema vira texto.
  function safeUrl(value) {
    if (typeof value !== "string" || !value.trim()) return "";
    try {
      const parsed = new URL(value);
      return parsed.protocol === "https:" || parsed.protocol === "http:" ? value : "";
    } catch (_) {
      return "";
    }
  }

  function setError(screen, message, hint) {
    const box = $("error" + screen);
    if (!box) return;
    if (!message) {
      box.hidden = true;
      box.textContent = "";
      return;
    }
    box.textContent = hint ? message + " " + hint : message;
    box.hidden = false;
  }

  const ENV_TEXT = {
    local: "Modo Local (localhost): roda no seu computador em 127.0.0.1:4321, valida o token da Cloudflare, gera os segredos, publica o Worker e cria o administrador. As credenciais ficam só em memória; nada é gravado em arquivos do repositório.",
    cloudflare: "Modo Cloudflare (Create Application): o Worker já foi publicado pela Cloudflare a partir do repositório conectado (o build roda npm ci, baixa o Redoma e publica). A configuração é feita em /setup no endereço publicado e o restante (Conexões, Chancela, Contatos, IA) no próprio BackOffice; secrets opcionais do Worker podem ser cadastrados no painel da Cloudflare. Este modo não pede token da Cloudflare no navegador.",
  };

  const STEP_ICONS = {
    pending: "•",
    running: "…",
    done: "✓",
    warning: "!",
    error: "✗",
  };

  const COMPONENT_ORDER = ["redoma", "site-factory", "chancela", "task-manager", "finance-manager", "moljud-research"];
  const APP_COMPONENTS = ["task-manager", "finance-manager", "moljud-research"];
  const COMPONENT_STATUS_LABELS = { done: "Concluído", warning: "Atenção", error: "Erro" };

  // Catálogo local de reserva; os dados oficiais vêm de /api/orchestration-options.
  const FALLBACK_ORCHESTRATION = {
    presets: [
      {
        id: "minimal",
        label: "Somente Redoma + Site Factory",
        description: "Publica o Site Factory sozinho, sobre o motor Redoma. Não inclui login pelo Chancela nem os apps da Moljud.",
        components: ["redoma", "site-factory"],
      },
      {
        id: "consultancy",
        label: "Site de consultoria + Chancela",
        description: "Publica o Site Factory e o Chancela, com login Google no Chancela.",
        components: ["redoma", "site-factory", "chancela"],
      },
      {
        id: "full",
        label: "Stack completa da Moljud",
        description: "Publica o Site Factory, o Chancela e todos os apps que usam o SSO do Chancela.",
        components: ["redoma", "site-factory", "chancela", "task-manager", "finance-manager", "moljud-research"],
      },
    ],
    components: [
      {
        id: "redoma",
        kind: "engine",
        label: "Redoma (motor)",
        description: "Motor que executa o Worker: rotas, banco SQLite do Durable Object e arquivos estáticos. É a base de todos os componentes.",
        dependsOn: [],
      },
      {
        id: "site-factory",
        kind: "worker",
        label: "Site Factory",
        description: "Fábrica de sites dinâmicos com backoffice em /admin, agente de IA opcional e analytics sem cookies. Pode ser publicado sozinho.",
        dependsOn: ["redoma"],
      },
      {
        id: "chancela",
        kind: "worker",
        label: "Chancela",
        description: "Central de login (SSO) e cadastro de apps da Moljud. Exige credenciais Google e é a base de autenticação dos demais apps.",
        dependsOn: ["redoma"],
      },
      {
        id: "task-manager",
        kind: "worker",
        label: "Task Manager",
        description: "Gestão de tarefas da Moljud com login pelo SSO do Chancela.",
        dependsOn: ["redoma", "chancela"],
      },
      {
        id: "finance-manager",
        kind: "worker",
        label: "Finance Manager",
        description: "Gestão financeira da Moljud com login pelo SSO do Chancela e e-mails via Resend.",
        dependsOn: ["redoma", "chancela"],
      },
      {
        id: "moljud-research",
        kind: "worker",
        label: "Moljud Research",
        description: "Pesquisa e arquivos da Moljud com login pelo SSO do Chancela e armazenamento no R2.",
        dependsOn: ["redoma", "chancela"],
      },
    ],
  };

  const state = {
    screen: 1,
    validation: null,
    accountId: "",
    target: "production",
    email: "",
    mode: "password",
    addressKind: "workers",
    addressCheck: null,
    addressTestKey: "",
    confirmDomainReplace: false,
    jobId: "",
    jobTimer: null,
    pollFailures: 0,
    retryMode: "summary",
    orchestration: FALLBACK_ORCHESTRATION,
    orchestrationFromServer: false,
    components: ["redoma", "site-factory"],
    presetId: "minimal",
    lastPayload: null,
  };

  function api(path, options) {
    const opts = Object.assign({ credentials: "same-origin", headers: {} }, options || {});
    return fetch(path, opts).catch(function () {
      const err = new Error("Não foi possível conectar ao assistente local. Verifique se ele ainda está aberto no terminal e tente novamente.");
      err.hint = "";
      throw err;
    }).then(function (response) {
      return response.json().catch(function () { return {}; }).then(function (data) {
        if (!response.ok) {
          const err = new Error(data.error || "Não foi possível concluir a operação.");
          err.hint = data.hint || "";
          err.status = response.status;
          throw err;
        }
        return data;
      });
    });
  }

  function postJson(path, body) {
    return api(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  }

  function workerName() {
    if (!state.validation) return "site-factory";
    return state.target === "sandbox" ? state.validation.sandboxName : state.validation.productionName;
  }

  function workersDevUrl(name, subdomain) {
    return "https://" + name + "." + subdomain + ".workers.dev";
  }

  function defaultWorkerUrl() {
    if (!state.validation || !state.validation.subdomain) return "https://site-factory.<seu-subdominio>.workers.dev";
    return workersDevUrl(workerName(), state.validation.subdomain);
  }

  function cleanHostname(raw) {
    return String(raw || "")
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\//, "")
      .replace(/\/.*$/, "")
      .replace(/\.$/, "");
  }

  function hostnameFor(kind) {
    if (kind === "subdomain") return cleanHostname($("subdomainHostname").value);
    if (kind === "apex") return cleanHostname($("apexHostname").value);
    return "";
  }

  function currentAddressUrl() {
    if (state.addressKind === "subdomain" || state.addressKind === "apex") {
      const host = hostnameFor(state.addressKind);
      if (host) return "https://" + host;
    }
    return defaultWorkerUrl();
  }

  function addressPayloadKey() {
    return [state.target, state.addressKind, state.addressKind === "workers" ? "workers" : hostnameFor(state.addressKind)].join("|");
  }

  function updateEnvironment() {
    const env = selectedValue("environment") || "local";
    setText($("envText"), ENV_TEXT[env] || ENV_TEXT.local);
    show($("cloudflareNote"), env === "cloudflare");
  }

  function updateValidateButton() {
    const btn = $("validateBtn");
    if (!btn) return;
    if (state.validation && state.validation.selectedAccount) {
      btn.textContent = "Continuar para o login";
    } else {
      btn.textContent = "Validar token e continuar";
    }
  }

  function updateGoogleRedirect() {
    const node = $("googleRedirect");
    if (!node) return;
    node.textContent = currentAddressUrl().replace(/\/+$/, "") + "/auth/google/callback";
  }

  function updateTargetHint() {
    const hint = $("targetHint");
    if (!hint) return;
    const url = defaultWorkerUrl();
    hint.textContent = state.target === "sandbox"
      ? "Sandbox/homologação publica no Worker separado \"" + workerName() + "\" (" + url + "), com banco, secrets e endereço próprios. A produção não é alterada."
      : "Produção publica no Worker \"" + workerName() + "\" (" + url + ").";
    const workers = $("workersUrl");
    if (workers) workers.textContent = defaultWorkerUrl();
  }

  function updateTarget() {
    state.target = selectedValue("target") || "production";
    updateTargetHint();
    updateGoogleRedirect();
    resetAddressCheck();
  }

  function updateLoginVisibility() {
    const mode = selectedValue("mode") || "google";
    state.mode = mode;
    show($("passwordFields"), mode === "password");
    show($("googleFields"), mode === "google");
    updateGoogleRedirect();
  }

  function updateAddressSelection() {
    state.addressKind = selectedValue("addressKind") || "workers";
    [
      ["cardWorkers", "addressWorkers"],
      ["cardSubdomain", "addressSubdomain"],
      ["cardApex", "addressApex"],
    ].forEach(function (pair) {
      const card = $(pair[0]);
      const radio = $(pair[1]);
      if (card && radio) card.classList.toggle("selected", radio.checked);
    });
  }

  function resetAddressCheck() {
    state.addressCheck = null;
    state.addressTestKey = "";
    state.confirmDomainReplace = false;
    show($("addressResult"), false);
    show($("dnsConflicts"), false);
    show($("confirmReplaceBox"), false);
    const conflicts = $("dnsConflicts");
    if (conflicts) conflicts.replaceChildren();
    const checkbox = $("confirmReplace");
    if (checkbox) checkbox.checked = false;
  }

  function updateAddressUI() {
    updateAddressSelection();
    const workers = $("workersUrl");
    if (workers) workers.textContent = defaultWorkerUrl();
    const zones = state.validation && Array.isArray(state.validation.zones) ? state.validation.zones : [];
    const zoneName = zones.length ? zones[0].name : "";
    $("subdomainHostname").placeholder = zoneName ? "factory." + zoneName : "factory.exemplo.com";
    $("apexHostname").placeholder = zoneName || "exemplo.com";
    const zonesHint = $("zonesHint");
    if (zones.length) {
      zonesHint.textContent = "Zonas detectadas para este token: " + zones.map(function (zone) { return zone.name; }).join(", ") + ".";
    } else if (state.validation && state.validation.zonesWarning) {
      zonesHint.textContent = state.validation.zonesWarning;
    } else {
      zonesHint.textContent = "Nenhuma zona de domínio foi detectada para este token. Você pode usar o endereço workers.dev ou incluir o domínio na Cloudflare e gerar um token com Zone → Zone: Read.";
    }
    updateGoogleRedirect();
  }

  // --- Componentes e integrações -------------------------------------------

  function orchestrationComponent(id) {
    return state.orchestration.components.find(function (item) { return item.id === id; }) || null;
  }

  function componentLabel(id) {
    const component = orchestrationComponent(id);
    return component ? component.label : id;
  }

  function normalizeSelection(ids) {
    const chosen = {};
    (Array.isArray(ids) ? ids : []).forEach(function (id) {
      if (orchestrationComponent(id)) chosen[id] = true;
    });
    const hasApp = APP_COMPONENTS.some(function (id) { return chosen[id]; });
    if (hasApp) chosen.chancela = true;
    // A Redoma é o motor de todos os componentes: sempre entra na seleção.
    chosen.redoma = true;
    return COMPONENT_ORDER.filter(function (id) { return chosen[id] && orchestrationComponent(id); });
  }

  function updatePresetSelect() {
    const select = $("presetSelect");
    if (!select) return;
    const preset = state.orchestration.presets.find(function (item) { return item.id === state.presetId; });
    if (!preset && state.presetId !== "custom") state.presetId = "custom";
    select.value = preset ? preset.id : "custom";
    const description = $("presetDescription");
    if (description) {
      description.textContent = preset
        ? preset.description || ""
        : "Escolha os componentes abaixo. Dependências obrigatórias são marcadas automaticamente.";
    }
  }

  function updateComponentHint() {
    const hint = $("componentHint");
    if (!hint) return;
    if (!state.components.length) {
      hint.textContent = "Selecione ao menos um componente para publicar.";
      return;
    }
    const workers = state.components.filter(function (id) { return id !== "redoma"; }).length;
    const parts = [
      workers === 0
        ? "Somente o motor Redoma será conferido."
        : workers + (workers === 1 ? " Worker será publicado" : " Workers serão publicados") + ", cada um em um endereço próprio.",
    ];
    if (
      state.components.indexOf("chancela") < 0 &&
      state.components.some(function (id) { return APP_COMPONENTS.indexOf(id) >= 0; })
    ) {
      parts.push("Os apps da Moljud precisam do Chancela.");
    }
    hint.textContent = parts.join(" ");
  }

  function updateIntegrationVisibility() {
    const has = function (id) { return state.components.indexOf(id) >= 0; };
    const hasApp = APP_COMPONENTS.some(has);
    const chancela = has("chancela");
    show($("integrationChancela"), chancela);
    show($("integrationGoogle"), chancela);
    show($("integrationKeys"), chancela && hasApp);
    show($("integrationKeyTask"), has("task-manager"));
    show($("integrationKeyFinance"), has("finance-manager"));
    show($("integrationKeyResearch"), has("moljud-research"));
    show($("integrationResend"), has("finance-manager"));
  }

  function syncComponentChecks() {
    document.querySelectorAll("#componentList .component-card").forEach(function (card) {
      const id = card.getAttribute("data-component-id");
      const input = card.querySelector('input[type="checkbox"]');
      const on = state.components.indexOf(id) >= 0;
      if (input) input.checked = on;
      card.classList.toggle("selected", on);
    });
    updatePresetSelect();
    updateComponentHint();
    updateIntegrationVisibility();
  }

  function renderPresets() {
    const select = $("presetSelect");
    if (!select) return;
    select.replaceChildren();
    state.orchestration.presets.forEach(function (preset) {
      const option = document.createElement("option");
      option.value = preset.id;
      option.textContent = preset.label;
      select.appendChild(option);
    });
    const custom = document.createElement("option");
    custom.value = "custom";
    custom.textContent = "Personalizado";
    select.appendChild(custom);
    updatePresetSelect();
  }

  function renderComponents() {
    const list = $("componentList");
    if (!list) return;
    list.replaceChildren();
    state.orchestration.components.forEach(function (component) {
      const card = document.createElement("label");
      card.className = "component-card";
      card.setAttribute("data-component-id", component.id);
      const input = document.createElement("input");
      input.type = "checkbox";
      input.value = component.id;
      const body = document.createElement("span");
      body.className = "component-body";
      const title = document.createElement("span");
      title.className = "component-title";
      title.textContent = component.label || component.id;
      const description = document.createElement("span");
      description.className = "component-desc";
      description.textContent = component.description || "";
      const meta = document.createElement("span");
      meta.className = "component-meta";
      const deps = Array.isArray(component.dependsOn)
        ? component.dependsOn.filter(function (id) { return id !== "redoma" && id !== component.id; })
        : [];
      let metaText = component.kind === "engine" ? "Motor (sem Worker próprio)" : "Worker separado";
      if (deps.length) metaText += " · Depende de " + deps.map(componentLabel).join(", ");
      meta.textContent = metaText;
      body.appendChild(title);
      if (component.description) body.appendChild(description);
      body.appendChild(meta);
      card.appendChild(input);
      card.appendChild(body);
      list.appendChild(card);
    });
    syncComponentChecks();
  }

  function onComponentToggle(id, checked) {
    let selection = state.components.slice();
    if (checked) {
      if (selection.indexOf(id) < 0) selection.push(id);
    } else {
      selection = selection.filter(function (item) { return item !== id; });
      if (id === "chancela") {
        // Apps da Moljud dependem do Chancela: desmarcar o Chancela desmarca os apps.
        selection = selection.filter(function (item) { return APP_COMPONENTS.indexOf(item) < 0; });
      }
    }
    state.components = normalizeSelection(selection);
    state.presetId = "custom";
    syncComponentChecks();
  }

  function onPresetChange() {
    const value = $("presetSelect").value;
    if (value === "custom") {
      state.presetId = "custom";
      updatePresetSelect();
      return;
    }
    const preset = state.orchestration.presets.find(function (item) { return item.id === value; });
    if (!preset) return;
    state.presetId = preset.id;
    state.components = normalizeSelection(preset.components);
    syncComponentChecks();
  }

  function adoptOrchestration(data, keepSelection) {
    if (!data || !Array.isArray(data.presets) || !Array.isArray(data.components) || !data.components.length) return false;
    state.orchestration = { presets: data.presets, components: data.components };
    state.orchestrationFromServer = true;
    if (keepSelection) {
      state.components = normalizeSelection(state.components);
      const known = state.orchestration.presets.some(function (preset) { return preset.id === state.presetId; });
      if (!known) state.presetId = "custom";
    }
    renderPresets();
    renderComponents();
    return true;
  }

  async function loadOrchestrationOptions() {
    try {
      const data = await api("/api/orchestration-options");
      adoptOrchestration(data, true);
    } catch (_) {
      // Mantém o catálogo local de reserva.
    }
    syncComponentChecks();
  }

  function integrationSummaryText() {
    const has = function (id) { return state.components.indexOf(id) >= 0; };
    const parts = [];
    if (has("chancela")) {
      parts.push($("chancelaUrl").value.trim() ? "Chancela existente informado" : "Chancela publicado nesta execução");
      if ($("chancelaGoogleClientId").value.trim() || $("chancelaGoogleClientSecret").value.trim()) {
        parts.push("credenciais Google do Chancela informadas");
      } else {
        parts.push("credenciais Google do Chancela pendentes (passo manual ao final)");
      }
      if ($("chancelaRootEmail").value.trim()) parts.push("e-mail raiz do Chancela informado");
    }
    const keys = [
      ["task-manager", "chancelaKeyTask"],
      ["finance-manager", "chancelaKeyFinance"],
      ["moljud-research", "chancelaKeyResearch"],
    ].filter(function (pair) { return has(pair[0]) && $(pair[1]).value.trim(); });
    if (keys.length) {
      parts.push(
        keys.length === 1 ? "1 credencial chk_… informada" : keys.length + " credenciais chk_… informadas"
      );
    }
    if (has("finance-manager") && $("resendApiKey").value.trim()) parts.push("chave do Resend informada");
    return parts.length
      ? parts.join("; ") + ". Os dados ficam somente na memória deste assistente."
      : "Nenhuma integração informada; os passos manuais aparecerão ao final.";
  }

  function goScreen(screen) {
    state.screen = screen;
    for (let index = 1; index <= 4; index++) {
      show($("screen" + index), index === screen);
    }
    document.querySelectorAll("#wizardSteps li").forEach(function (item) {
      const step = Number(item.getAttribute("data-step"));
      item.classList.toggle("active", step === screen);
      item.classList.toggle("done", step < screen);
    });
    if (screen === 2) {
      updateLoginVisibility();
    } else if (screen === 3) {
      updateAddressUI();
    } else if (screen === 4) {
      show($("summaryPane"), true);
      show($("progressPane"), false);
      show($("retryActions"), false);
      state.retryMode = "summary";
      updateSummary();
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function renderValidation(result) {
    const account = result.selectedAccount;
    const zones = Array.isArray(result.zones) ? result.zones.map(function (zone) { return zone.name; }).filter(Boolean) : [];
    let message = "Token validado.";
    if (account) message += " Conta: " + account.name + " (" + account.id + ").";
    if (result.subdomain) message += " Subdomínio workers.dev: " + result.subdomain + ".";
    if (zones.length) message += " Zonas de domínio: " + zones.join(", ") + ".";
    if (result.zonesWarning) message += " " + result.zonesWarning;
    const box = $("validationSummary");
    box.textContent = message;
    show(box, true);
  }

  async function requestValidation(accountId) {
    const token = $("cfToken").value.trim();
    if (!token) {
      setError(1, "Informe o token de API da Cloudflare.");
      return;
    }
    const btn = $("validateBtn");
    setError(1, "");
    setBusy(btn, true);
    if (btn) btn.textContent = "Validando…";
    try {
      const result = await postJson("/api/validate-cloudflare", { token: token, accountId: accountId || "" });
      state.validation = result;
      if (result.orchestration && !state.orchestrationFromServer) {
        adoptOrchestration(result.orchestration, true);
      }
      resetAddressCheck();
      if (result.needsAccountSelection) {
        state.accountId = "";
        const select = $("accountSelect");
        select.replaceChildren();
        (result.accounts || []).forEach(function (account) {
          const option = document.createElement("option");
          option.value = account.id;
          option.textContent = account.name + " (" + account.id + ")";
          select.appendChild(option);
        });
        show($("accountChoice"), true);
        show($("validationSummary"), false);
        show($("targetBox"), false);
        updateValidateButton();
        return;
      }
      state.accountId = result.selectedAccount ? result.selectedAccount.id : "";
      show($("accountChoice"), false);
      renderValidation(result);
      show($("targetBox"), true);
      updateTargetHint();
      updateAddressUI();
      updateValidateButton();
    } finally {
      setBusy(btn, false);
      updateValidateButton();
    }
  }

  async function validateAndContinue() {
    if (!requireComponentsError(1)) return;
    if (state.validation && state.validation.needsAccountSelection) {
      setError(1, "Escolha uma conta Cloudflare na lista e clique em \"Usar esta conta\".");
      return;
    }
    if (state.validation && state.validation.selectedAccount) {
      setError(1, "");
      goScreen(2);
      return;
    }
    try {
      await requestValidation($("cfAccountId").value.trim());
    } catch (error) {
      state.validation = null;
      show($("targetBox"), false);
      show($("validationSummary"), false);
      setError(1, error.message, error.hint);
    }
  }

  async function useSelectedAccount() {
    const accountId = $("accountSelect").value;
    if (!accountId) {
      setError(1, "Escolha uma conta Cloudflare.");
      return;
    }
    const btn = $("useAccountBtn");
    setBusy(btn, true);
    setError(1, "");
    try {
      $("cfAccountId").value = accountId;
      await requestValidation(accountId);
    } catch (error) {
      setError(1, error.message, error.hint);
    } finally {
      setBusy(btn, false);
    }
  }

  function invalidateValidation() {
    if (!state.validation) return;
    state.validation = null;
    state.accountId = "";
    show($("accountChoice"), false);
    show($("validationSummary"), false);
    show($("targetBox"), false);
    resetAddressCheck();
    updateValidateButton();
  }

  function requireComponentsError(screen) {
    if (state.components.length > 0) return true;
    setError(screen, "Selecione ao menos um componente para publicar. A Redoma é o motor e entra junto com qualquer componente.");
    return false;
  }

  function continueToAddress() {
    setError(2, "");
    if (!requireComponentsError(2)) return;
    const email = $("adminEmail").value.trim();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setError(2, "Informe um e-mail válido para o administrador.");
      return;
    }
    const mode = selectedValue("mode") || "google";
    if (mode === "password") {
      const password = $("adminPassword").value;
      const confirm = $("adminPasswordConfirm").value;
      if (password.length < 8) {
        setError(2, "A senha precisa ter pelo menos 8 caracteres.");
        return;
      }
      if (password !== confirm) {
        setError(2, "A confirmação da senha não confere.");
        return;
      }
    } else {
      if (!$("googleClientId").value.trim() || !$("googleClientSecret").value.trim()) {
        setError(2, "Informe o Client ID e o Client Secret do Google.");
        return;
      }
    }
    state.email = email;
    state.mode = mode;
    goScreen(3);
  }

  function renderAddressCheck(check) {
    const box = $("addressResult");
    const conflicts = Array.isArray(check.conflicts) ? check.conflicts : [];
    const warn = Boolean(check.warning || check.requiresConfirmation || conflicts.length);
    box.className = "alert " + (warn ? "alert-warn" : "alert-ok");
    let message = check.message || check.warning || "Endereço verificado.";
    if (check.warning && check.message) message += " " + check.warning;
    box.textContent = message;
    show(box, true);

    const conflictBox = $("dnsConflicts");
    conflictBox.replaceChildren();
    if (conflicts.length) {
      const title = document.createElement("strong");
      title.textContent = "Registros DNS encontrados para " + check.hostname + ":";
      conflictBox.appendChild(title);
      conflicts.forEach(function (record) {
        const row = document.createElement("div");
        row.textContent = record.type + " " + record.name + " → " + (record.content || "(sem conteúdo)");
        conflictBox.appendChild(row);
      });
      show(conflictBox, true);
    } else {
      show(conflictBox, false);
    }

    const checkbox = $("confirmReplace");
    checkbox.checked = false;
    state.confirmDomainReplace = false;
    show($("confirmReplaceBox"), Boolean(check.requiresConfirmation));
  }

  async function runAddressCheck() {
    const kind = state.addressKind;
    if (kind !== "workers") {
      const hostname = hostnameFor(kind);
      if (!hostname) {
        setError(3, kind === "apex" ? "Informe o domínio principal (ex.: exemplo.com)." : "Informe o subdomínio (ex.: factory.exemplo.com).");
        return false;
      }
    }
    const btn = $("testAddressBtn");
    const previousLabel = btn.textContent;
    setBusy(btn, true);
    btn.textContent = "Testando…";
    setError(3, "");
    try {
      const payload = {
        target: state.target,
        addressKind: kind,
        customHostname: kind === "workers" ? "" : hostnameFor(kind),
      };
      const result = await postJson("/api/check-address", payload);
      state.addressCheck = result.check;
      state.addressTestKey = addressPayloadKey();
      renderAddressCheck(result.check);
      updateGoogleRedirect();
      return true;
    } catch (error) {
      setError(3, error.message, error.hint);
      return false;
    } finally {
      setBusy(btn, false);
      btn.textContent = previousLabel;
    }
  }

  async function continueToSummary() {
    setError(3, "");
    let ok = true;
    if (state.addressTestKey !== addressPayloadKey() || !state.addressCheck) {
      ok = await runAddressCheck();
    }
    if (!ok) return;
    const check = state.addressCheck;
    const confirmed = $("confirmReplace").checked;
    if (check.requiresConfirmation && !confirmed) {
      setError(3, "Confirme abaixo a substituição dos registros DNS conflitantes antes de continuar.");
      return;
    }
    state.confirmDomainReplace = Boolean(check.requiresConfirmation && confirmed);
    goScreen(4);
  }

  function updateSummary() {
    const validation = state.validation;
    const account = validation && validation.selectedAccount;
    setText($("sumEnvironment"), selectedValue("environment") === "cloudflare"
      ? "Cloudflare (Create Application) — apenas instruções; este assistente publica pelo caminho Local"
      : "Local (localhost)");
    setText($("sumAccount"), account ? account.name + " (" + account.id + ")" : (state.accountId || "—"));
    setText($("sumTarget"), state.target === "sandbox"
      ? "Sandbox / homologação — Worker " + workerName() + " (não altera a produção)"
      : "Produção — Worker " + workerName());
    setText($("sumComponents"), state.components.length
      ? state.components.map(componentLabel).join(", ")
      : "— (nenhum componente selecionado)");
    setText($("sumIntegrations"), integrationSummaryText());

    const check = state.addressCheck;
    const labels = {
      workers: "endereço temporário workers.dev",
      subdomain: "subdomínio do meu domínio",
      apex: "domínio principal",
    };
    const url = check ? check.url : currentAddressUrl();
    setText($("sumAddress"), url + " (" + (labels[state.addressKind] || state.addressKind) + ")");

    let adjustment = "Nenhum ajuste de DNS necessário.";
    if (state.addressKind !== "workers") {
      if (check && check.requiresConfirmation) {
        adjustment = "Os registros DNS conflitantes listados serão removidos/substituídos ao publicar.";
      } else if (check && check.warning) {
        adjustment = "O vínculo do domínio será tentado ao publicar; se o token não permitir, será mostrado o passo manual no painel da Cloudflare.";
      } else {
        adjustment = "O assistente tentará vincular o domínio ao Worker ao publicar. Se o token não permitir, será mostrado o passo manual e o endereço workers.dev continuará funcionando.";
      }
    }
    setText($("sumAdjustment"), adjustment);
    setText($("sumAdmin"), state.email || "—");
    setText($("sumLogin"), state.mode === "google" ? "Login com Google (OAuth)" : "E-mail e senha");
  }

  function renderJobSteps(steps) {
    const list = $("jobSteps");
    list.replaceChildren();
    (steps || []).forEach(function (step) {
      const item = document.createElement("li");
      item.className = step.status || "pending";
      const icon = document.createElement("span");
      icon.className = "step-icon";
      icon.textContent = STEP_ICONS[step.status] || "•";
      const content = document.createElement("div");
      const label = document.createElement("span");
      label.className = "step-label";
      label.textContent = step.label || "";
      content.appendChild(label);
      if (step.message) {
        const message = document.createElement("span");
        message.className = "step-message";
        message.textContent = step.message;
        content.appendChild(message);
      }
      item.appendChild(icon);
      item.appendChild(content);
      list.appendChild(item);
    });
  }

  function showJobError(error) {
    stopPolling();
    const box = $("jobError");
    box.textContent = error.message + (error.hint ? " " + error.hint : "");
    show(box, true);
    show($("finalBox"), false);
    show($("closeMessage"), false);
    show($("retryActions"), true);
    show($("resumePublishBtn"), Boolean(state.lastPayload) && Boolean(state.jobId));
    show($("progressHint"), false);
    setText($("progressTitle"), "Publicação interrompida");
    setText($("retryPublishBtn"), "Voltar ao resumo");
    state.retryMode = "summary";
  }

  function renderFinalComponents(components) {
    const list = $("finalComponentList");
    list.replaceChildren();
    const items = Array.isArray(components) ? components : [];
    show($("finalComponents"), items.length > 0);
    items.forEach(function (component) {
      const status = component.status === "warning" || component.status === "error" ? component.status : "done";
      const item = document.createElement("li");
      item.className = "component-result " + status;
      const head = document.createElement("div");
      head.className = "component-result-head";
      const name = document.createElement("strong");
      name.textContent = component.label || component.id || "";
      const badge = document.createElement("span");
      badge.className = "badge " + (status === "done" ? "ok" : status === "warning" ? "warn" : "err");
      badge.textContent = COMPONENT_STATUS_LABELS[status] || status;
      head.appendChild(name);
      head.appendChild(badge);
      item.appendChild(head);
      if (component.workerName) {
        const worker = document.createElement("span");
        worker.className = "component-result-message";
        worker.textContent = "Worker: " + component.workerName;
        item.appendChild(worker);
      }
      const href = safeUrl(component.url);
      if (href) {
        const link = document.createElement("a");
        link.href = href;
        link.target = "_blank";
        link.rel = "noopener";
        link.textContent = href;
        item.appendChild(link);
      }
      if (component.message) {
        const message = document.createElement("span");
        message.className = "component-result-message";
        message.textContent = component.message;
        item.appendChild(message);
      }
      list.appendChild(item);
    });
  }

  function renderManualSteps(steps) {
    const list = $("finalManualList");
    list.replaceChildren();
    const items = Array.isArray(steps) ? steps : [];
    show($("finalManual"), items.length > 0);
    items.forEach(function (text) {
      const item = document.createElement("li");
      item.textContent = text;
      list.appendChild(item);
    });
  }

  function showDone(final) {
    stopPolling();
    setText($("progressTitle"), "Publicação concluída");
    show($("progressHint"), false);
    show($("jobError"), false);
    show($("retryActions"), false);
    show($("resumePublishBtn"), false);
    show($("closeMessage"), false);
    show($("finalBox"), true);
    const components = Array.isArray(final.components) ? final.components : [];
    const hasFactory = components.some(function (component) { return component.id === "site-factory"; });
    let message = "Publicação concluída.";
    if (hasFactory) {
      message = final.target === "sandbox"
        ? "O Worker de sandbox \"" + final.workerName + "\" foi publicado e configurado."
        : "O Worker \"" + final.workerName + "\" foi publicado e configurado.";
    } else if (components.length) {
      message = "Publicação concluída. Veja abaixo o resultado de cada componente.";
    }
    setText($("finalMessage"), message);
    const notice = $("finalNotice");
    if (final.notice) {
      notice.textContent = final.notice;
      show(notice, true);
    } else {
      show(notice, false);
    }
    const adminLink = $("openAdminLink");
    const adminUrl = safeUrl(final.adminUrl);
    if (adminUrl) {
      adminLink.href = adminUrl;
      show(adminLink, true);
    } else {
      adminLink.removeAttribute("href");
      show(adminLink, false);
    }
    const siteLink = $("openSiteLink");
    const siteUrl = safeUrl(final.siteUrl);
    if (siteUrl) {
      siteLink.href = siteUrl;
      show(siteLink, true);
    } else {
      siteLink.removeAttribute("href");
      show(siteLink, false);
    }
    renderFinalComponents(components);
    renderManualSteps(final.manualSteps);
  }

  async function pollJob() {
    stopPolling();
    const jobId = state.jobId;
    if (!jobId) return;
    try {
      const job = await api("/api/job/" + encodeURIComponent(jobId));
      if (state.jobId !== jobId) return;
      state.pollFailures = 0;
      show($("jobError"), false);
      renderJobSteps(job.steps);
      if (job.state === "done" && job.final) {
        showDone(job.final);
        return;
      }
      if (job.state === "error") {
        showJobError(job.error || { message: "Não foi possível concluir a publicação.", hint: "" });
        return;
      }
      state.jobTimer = setTimeout(pollJob, 1200);
    } catch (error) {
      if (state.jobId !== jobId) return;
      state.pollFailures += 1;
      if (state.pollFailures <= 5 && error.status !== 404) {
        state.jobTimer = setTimeout(pollJob, 1800);
        return;
      }
      state.jobTimer = null;
      show($("jobError"), true);
      setText($("jobError"), error.message + (error.hint ? " " + error.hint : ""));
      setText($("retryPublishBtn"), "Tentar consultar novamente");
      show($("retryActions"), true);
      show($("resumePublishBtn"), false);
      show($("progressHint"), false);
      setText($("progressTitle"), "Não foi possível consultar o andamento");
      state.retryMode = "poll";
    }
  }

  function buildPayload() {
    const has = function (id) { return state.components.indexOf(id) >= 0; };
    // Campos de integração só são enviados quando o componente correspondente
    // está na seleção; campos ocultos não devem disparar validação no servidor.
    const payload = {
      confirmed: true,
      environment: "local",
      target: state.target,
      email: state.email,
      mode: state.mode,
      addressKind: state.addressKind,
      customHostname: state.addressKind === "workers" ? "" : hostnameFor(state.addressKind),
      confirmDomainReplace: Boolean(state.confirmDomainReplace),
      components: state.components.slice(),
    };
    const preset = state.orchestration.presets.find(function (item) { return item.id === state.presetId; });
    if (preset) payload.preset = preset.id;
    if (has("chancela")) {
      payload.chancelaUrl = $("chancelaUrl").value.trim();
      payload.chancelaRootEmail = $("chancelaRootEmail").value.trim();
      payload.chancelaGoogleClientId = $("chancelaGoogleClientId").value.trim();
      payload.chancelaGoogleClientSecret = $("chancelaGoogleClientSecret").value.trim();
    }
    if (has("task-manager")) {
      payload.chancelaKeyTask = $("chancelaKeyTask").value.trim();
    }
    if (has("finance-manager")) {
      payload.chancelaKeyFinance = $("chancelaKeyFinance").value.trim();
      payload.resendApiKey = $("resendApiKey").value.trim();
    }
    if (has("moljud-research")) {
      payload.chancelaKeyResearch = $("chancelaKeyResearch").value.trim();
    }
    if (state.mode === "password") {
      payload.password = $("adminPassword").value;
    } else {
      payload.googleClientId = $("googleClientId").value.trim();
      payload.googleClientSecret = $("googleClientSecret").value.trim();
    }
    return payload;
  }

  async function publish(options) {
    const resume = Boolean(options && options.resume);
    stopPolling();
    if (!resume) {
      setError(4, "");
      if (!requireComponentsError(4)) return;
    }
    const btn = resume ? $("resumePublishBtn") : $("publishBtn");
    let payload;
    if (resume && state.lastPayload) {
      payload = Object.assign({}, state.lastPayload);
      if (state.jobId) payload.resumeJobId = state.jobId;
    } else {
      payload = buildPayload();
      if (state.jobId && resume) payload.resumeJobId = state.jobId;
      if (!resume) state.lastPayload = Object.assign({}, payload);
    }
    const originalLabel = btn.textContent;
    setBusy(btn, true);
    btn.textContent = "Publicando…";
    try {
      const result = await postJson("/api/apply", payload);
      state.jobId = result.jobId;
      state.pollFailures = 0;
      state.retryMode = "summary";
      setBusy(btn, false);
      btn.textContent = originalLabel;
      show($("summaryPane"), false);
      show($("progressPane"), true);
      show($("finalBox"), false);
      show($("jobError"), false);
      show($("retryActions"), false);
      show($("resumePublishBtn"), false);
      show($("closeMessage"), false);
      show($("progressHint"), true);
      setText($("progressTitle"), "Publicando…");
      $("jobSteps").replaceChildren();
      pollJob();
    } catch (error) {
      if (resume) {
        show($("jobError"), true);
        setText($("jobError"), error.message + (error.hint ? " " + error.hint : ""));
        show($("retryActions"), true);
        show($("resumePublishBtn"), Boolean(state.lastPayload) && Boolean(state.jobId));
        setText($("retryPublishBtn"), "Voltar ao resumo");
        state.retryMode = "summary";
      } else {
        setError(4, error.message, error.hint);
      }
      setBusy(btn, false);
      btn.textContent = originalLabel;
    }
  }

  async function closeWizard() {
    stopPolling();
    const btn = $("closeWizardBtn");
    setBusy(btn, true);
    try {
      await postJson("/api/close", {});
    } catch (_) {
      // O servidor pode encerrar antes de responder; o aviso abaixo já basta.
    }
    show($("finalBox"), false);
    show($("closeMessage"), true);
    setText($("progressTitle"), "Assistente encerrado");
    setText($("progressHint"), "");
    setBusy(btn, false);
  }

  function copyText(value, button, errorScreen) {
    const finish = function (ok) {
      if (!ok) {
        setError(errorScreen, "Não foi possível copiar automaticamente. Selecione o endereço e copie manualmente.");
        return;
      }
      const previous = button.textContent;
      button.textContent = "Copiado";
      setTimeout(function () { button.textContent = previous; }, 1800);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(value).then(function () { finish(true); }, function () { finish(false); });
    } else {
      finish(false);
    }
  }

  function bindToggle(button) {
    button.addEventListener("click", function () {
      const input = $(button.getAttribute("data-toggle-target"));
      if (!input) return;
      const revealing = input.type === "password";
      input.type = revealing ? "text" : "password";
      button.textContent = revealing ? "Ocultar" : "Mostrar";
    });
  }

  // --- Eventos -------------------------------------------------------------

  document.querySelectorAll('input[name="environment"]').forEach(function (radio) {
    radio.addEventListener("change", updateEnvironment);
  });
  document.querySelectorAll("[data-toggle-target]").forEach(bindToggle);

  $("cfToken").addEventListener("input", invalidateValidation);
  $("cfAccountId").addEventListener("input", invalidateValidation);
  $("validateBtn").addEventListener("click", validateAndContinue);
  $("useAccountBtn").addEventListener("click", useSelectedAccount);

  document.querySelectorAll('input[name="target"]').forEach(function (radio) {
    radio.addEventListener("change", updateTarget);
  });

  document.querySelectorAll('input[name="mode"]').forEach(function (radio) {
    radio.addEventListener("change", updateLoginVisibility);
  });
  $("copyGoogleRedirect").addEventListener("click", function () {
    copyText($("googleRedirect").textContent || "", $("copyGoogleRedirect"), 2);
  });
  $("preferPasswordBtn").addEventListener("click", function () {
    $("modePassword").checked = true;
    updateLoginVisibility();
  });
  $("backTo1").addEventListener("click", function () {
    setError(2, "");
    goScreen(1);
  });
  $("to3Btn").addEventListener("click", continueToAddress);
  $("backTo2").addEventListener("click", function () {
    setError(3, "");
    goScreen(2);
  });

  document.querySelectorAll('input[name="addressKind"]').forEach(function (radio) {
    radio.addEventListener("change", function () {
      updateAddressSelection();
      resetAddressCheck();
      setError(3, "");
      updateGoogleRedirect();
    });
  });
  [
    ["subdomainHostname", "addressSubdomain"],
    ["apexHostname", "addressApex"],
  ].forEach(function (pair) {
    const input = $(pair[0]);
    const radio = $(pair[1]);
    input.addEventListener("focus", function () {
      if (!radio.checked) {
        radio.checked = true;
        radio.dispatchEvent(new Event("change"));
      }
    });
    input.addEventListener("input", function () {
      if (!radio.checked) {
        radio.checked = true;
        updateAddressSelection();
      }
      resetAddressCheck();
      setError(3, "");
      updateGoogleRedirect();
    });
  });
  $("testAddressBtn").addEventListener("click", runAddressCheck);
  $("to4Btn").addEventListener("click", continueToSummary);
  $("backTo3").addEventListener("click", function () {
    setError(4, "");
    goScreen(3);
  });

  $("presetSelect").addEventListener("change", onPresetChange);
  $("componentList").addEventListener("change", function (event) {
    const target = event.target;
    if (!target || target.type !== "checkbox") return;
    onComponentToggle(target.value, target.checked);
  });
  $("publishBtn").addEventListener("click", function () { publish(); });
  $("resumePublishBtn").addEventListener("click", function () { publish({ resume: true }); });
  $("retryPublishBtn").addEventListener("click", function () {
    if (state.retryMode === "poll") {
      show($("retryActions"), false);
      show($("resumePublishBtn"), false);
      show($("jobError"), false);
      show($("progressHint"), true);
      setText($("progressTitle"), "Publicando…");
      state.pollFailures = 0;
      pollJob();
      return;
    }
    show($("progressPane"), false);
    show($("summaryPane"), true);
    show($("retryActions"), false);
    show($("resumePublishBtn"), false);
    const btn = $("publishBtn");
    setBusy(btn, false);
    btn.textContent = "Publicar meu site";
    setError(4, "");
    goScreen(4);
  });
  $("closeWizardBtn").addEventListener("click", closeWizard);

  // --- Inicialização -------------------------------------------------------

  updateEnvironment();
  updateLoginVisibility();
  updateTargetHint();
  updateAddressUI();
  updateValidateButton();
  renderPresets();
  renderComponents();
  goScreen(1);
  loadOrchestrationOptions();
})();
