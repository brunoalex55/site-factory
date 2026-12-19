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
    cloudflare: "Modo Cloudflare (Create Application): o Worker já foi publicado pela Cloudflare a partir do repositório conectado (o build roda npm ci, baixa o Redoma e publica). A configuração é feita em /setup no endereço publicado e os segredos do Worker são cadastrados no painel da Cloudflare. Este modo não pede token da Cloudflare no navegador.",
  };

  const STEP_ICONS = {
    pending: "•",
    running: "…",
    done: "✓",
    warning: "!",
    error: "✗",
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
    const mode = selectedValue("mode") || "password";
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

  function continueToAddress() {
    setError(2, "");
    const email = $("adminEmail").value.trim();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setError(2, "Informe um e-mail válido para o administrador.");
      return;
    }
    const mode = selectedValue("mode") || "password";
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
    const box = $("jobError");
    box.textContent = error.message + (error.hint ? " " + error.hint : "");
    show(box, true);
    show($("finalBox"), false);
    show($("retryActions"), true);
    show($("progressHint"), false);
    setText($("progressTitle"), "Publicação interrompida");
    setText($("retryPublishBtn"), "Voltar ao resumo");
    state.retryMode = "summary";
  }

  function showDone(final) {
    setText($("progressTitle"), "Publicação concluída");
    show($("progressHint"), false);
    show($("jobError"), false);
    show($("retryActions"), false);
    show($("finalBox"), true);
    setText(
      $("finalMessage"),
      final.target === "sandbox"
        ? "O Worker de sandbox \"" + final.workerName + "\" foi publicado e configurado."
        : "O Worker \"" + final.workerName + "\" foi publicado e configurado."
    );
    const notice = $("finalNotice");
    if (final.notice) {
      notice.textContent = final.notice;
      show(notice, true);
    } else {
      show(notice, false);
    }
    $("openAdminLink").href = final.adminUrl;
    $("openSiteLink").href = final.siteUrl;
  }

  async function pollJob() {
    if (!state.jobId) return;
    try {
      const job = await api("/api/job/" + encodeURIComponent(state.jobId));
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
      state.pollFailures += 1;
      if (state.pollFailures <= 5 && error.status !== 404) {
        state.jobTimer = setTimeout(pollJob, 1800);
        return;
      }
      show($("jobError"), true);
      setText($("jobError"), error.message + (error.hint ? " " + error.hint : ""));
      setText($("retryPublishBtn"), "Tentar consultar novamente");
      show($("retryActions"), true);
      show($("progressHint"), false);
      setText($("progressTitle"), "Não foi possível consultar o andamento");
      state.retryMode = "poll";
    }
  }

  async function publish() {
    setError(4, "");
    const btn = $("publishBtn");
    const payload = {
      confirmed: true,
      environment: "local",
      target: state.target,
      email: state.email,
      mode: state.mode,
      addressKind: state.addressKind,
      customHostname: state.addressKind === "workers" ? "" : hostnameFor(state.addressKind),
      confirmDomainReplace: Boolean(state.confirmDomainReplace),
    };
    if (state.mode === "password") {
      payload.password = $("adminPassword").value;
    } else {
      payload.googleClientId = $("googleClientId").value.trim();
      payload.googleClientSecret = $("googleClientSecret").value.trim();
    }
    setBusy(btn, true);
    btn.textContent = "Publicando…";
    try {
      const result = await postJson("/api/apply", payload);
      state.jobId = result.jobId;
      state.pollFailures = 0;
      state.retryMode = "summary";
      show($("summaryPane"), false);
      show($("progressPane"), true);
      show($("finalBox"), false);
      show($("jobError"), false);
      show($("retryActions"), false);
      show($("closeMessage"), false);
      show($("progressHint"), true);
      setText($("progressTitle"), "Publicando…");
      $("jobSteps").replaceChildren();
      pollJob();
    } catch (error) {
      setError(4, error.message, error.hint);
      setBusy(btn, false);
      btn.textContent = "Publicar meu site";
    }
  }

  async function closeWizard() {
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

  $("publishBtn").addEventListener("click", publish);
  $("retryPublishBtn").addEventListener("click", function () {
    if (state.retryMode === "poll") {
      show($("retryActions"), false);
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
  goScreen(1);
})();
