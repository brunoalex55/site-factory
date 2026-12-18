(function () {
  "use strict";

  const form = document.getElementById("loginForm");
  if (!form) return;

  const errorBox = document.getElementById("formError");
  const submitBtn = document.getElementById("submitBtn");

  function showError(message) {
    errorBox.textContent = message;
    errorBox.hidden = !message;
  }

  form.addEventListener("submit", async function (event) {
    event.preventDefault();
    showError("");
    const email = document.getElementById("email").value.trim();
    const password = document.getElementById("password").value;
    if (!email || !password) {
      showError("Informe e-mail e senha.");
      return;
    }
    submitBtn.disabled = true;
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", "X-Factory-CSRF": "1" },
        body: JSON.stringify({ email: email, password: password }),
      });
      let data = {};
      try { data = await res.json(); } catch (_) {}
      if (!res.ok) {
        showError(data.error || "E-mail ou senha inválidos.");
        return;
      }
      window.location.assign("/admin");
    } catch (_) {
      showError("Falha de conexão com o Worker. Verifique sua internet e tente novamente.");
    } finally {
      submitBtn.disabled = false;
    }
  });
})();
