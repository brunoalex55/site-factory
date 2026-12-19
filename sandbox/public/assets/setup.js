(function () {
  "use strict";

  const form = document.getElementById("setupForm");
  if (!form) return;

  const errorBox = document.getElementById("formError");
  const submitBtn = document.getElementById("submitBtn");
  const passwordFields = document.getElementById("passwordFields");
  const googleFields = document.getElementById("googleFields");
  const envText = document.getElementById("envText");
  const passwordInput = document.getElementById("password");
  const confirmInput = document.getElementById("confirmPassword");
  const googleClientId = document.getElementById("googleClientId");
  const googleClientSecret = document.getElementById("googleClientSecret");

  const ENV_TEXT = {
    local: "Modo Local (localhost): o assistente roda no seu computador com node sandbox/setup.ts (http://127.0.0.1:4321), valida o token da Cloudflare, publica o Worker e grava os secrets em memória, sem tocar em arquivos do repositório. Use /setup aqui apenas no modo Cloudflare (Create Application).",
    cloudflare: "O Worker já foi publicado pela Cloudflare a partir do repositório conectado. A configuração é feita aqui em /setup e o restante (Conexões, Chancela, Contatos, IA) no próprio BackOffice; secrets opcionais do Worker podem ser cadastrados no painel da Cloudflare. Este modo não pede token da Cloudflare no navegador.",
  };

  function selected(name) {
    const input = form.querySelector('input[name="' + name + '"]:checked');
    return input ? input.value : "";
  }

  function updateVisibility() {
    const env = selected("environment") || "cloudflare";
    envText.textContent = ENV_TEXT[env] || ENV_TEXT.cloudflare;
    const mode = selected("mode") || "google";
    const needPassword = mode === "password" || mode === "both";
    const needGoogle = mode === "google" || mode === "both";
    passwordFields.hidden = !needPassword;
    googleFields.hidden = !needGoogle;
    passwordInput.required = needPassword;
    confirmInput.required = needPassword;
    googleClientId.required = needGoogle;
    googleClientSecret.required = needGoogle;
  }

  function showError(message) {
    errorBox.textContent = message;
    errorBox.hidden = !message;
  }

  form.querySelectorAll('input[type="radio"]').forEach(function (radio) {
    radio.addEventListener("change", updateVisibility);
  });
  updateVisibility();

  const copyBtn = document.getElementById("copyRedirect");
  if (copyBtn) {
    copyBtn.addEventListener("click", async function () {
      const text = document.getElementById("googleRedirect").textContent || "";
      try {
        await navigator.clipboard.writeText(text);
        copyBtn.textContent = "Copiado";
        setTimeout(function () { copyBtn.textContent = "Copiar"; }, 1800);
      } catch (_) {
        showError("Não foi possível copiar automaticamente. Selecione o endereço e copie manualmente.");
      }
    });
  }

  form.addEventListener("submit", async function (event) {
    event.preventDefault();
    showError("");
    const mode = selected("mode") || "google";
    const email = document.getElementById("email").value.trim();
    const name = document.getElementById("name").value.trim();
    const tokenInput = document.getElementById("setupToken");
    const setupToken = tokenInput ? tokenInput.value : "";

    if (!email) return showError("Informe o e-mail do administrador.");
    if (mode === "password" || mode === "both") {
      if (passwordInput.value.length < 8) return showError("A senha precisa ter pelo menos 8 caracteres.");
      if (passwordInput.value !== confirmInput.value) return showError("A confirmação da senha não confere.");
    }
    if (mode === "google" || mode === "both") {
      if (!googleClientId.value.trim() || !googleClientSecret.value.trim()) {
        return showError("Informe o Client ID e o Client Secret do Google.");
      }
    }

    const payload = { mode: mode, email: email, name: name };
    if (mode === "password" || mode === "both") payload.password = passwordInput.value;
    if (mode === "google" || mode === "both") {
      payload.google = { clientId: googleClientId.value.trim(), clientSecret: googleClientSecret.value.trim() };
    }

    const headers = { "Content-Type": "application/json" };
    if (setupToken) headers["X-Setup-Token"] = setupToken;

    submitBtn.disabled = true;
    try {
      const res = await fetch("/api/setup", {
        method: "POST",
        credentials: "same-origin",
        headers: headers,
        body: JSON.stringify(payload),
      });
      let data = {};
      try { data = await res.json(); } catch (_) {}
      if (!res.ok) {
        showError(data.error || "Não foi possível concluir a configuração.");
        return;
      }
      window.location.assign(data.next || "/admin/login");
    } catch (_) {
      showError("Falha de conexão com o Worker. Verifique sua internet e tente novamente.");
    } finally {
      submitBtn.disabled = false;
    }
  });
})();
