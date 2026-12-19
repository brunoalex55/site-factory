(function () {
  "use strict";

  var root = document.querySelector("[data-agent-root]");
  var launcher = document.querySelector("[data-agent-launcher]");
  if (!root || !launcher) return;

  var name = root.getAttribute("data-agent-name") || "Agente";
  var greeting = root.getAttribute("data-agent-greeting") || "";
  var refusal = root.getAttribute("data-agent-refusal") || "";
  var slug = root.getAttribute("data-agent-slug") || "";
  var siteId = root.getAttribute("data-agent-site-id") || "";
  var isPreview = root.getAttribute("data-agent-preview") === "1";
  var rawSuggestions = root.getAttribute("data-agent-suggestions") || "[]";
  var suggestions = [];
  try {
    var parsed = JSON.parse(rawSuggestions);
    if (Array.isArray(parsed)) suggestions = parsed.filter(function (item) { return typeof item === "string" && item; });
  } catch (_) {}

  var messagesHost = root.querySelector("[data-agent-messages]");
  var suggestionsHost = root.querySelector("[data-agent-suggestions-host]");
  var form = root.querySelector("[data-agent-form]");
  var input = root.querySelector("[data-agent-input]");
  var sendBtn = root.querySelector("[data-agent-send]");
  var closeBtn = root.querySelector("[data-agent-close]");

  var history = [];
  if (greeting) history.push({ role: "assistant", content: greeting });
  var pending = false;

  function renderMessages() {
    if (!messagesHost) return;
    messagesHost.replaceChildren();
    history.forEach(function (message) {
      var bubble = document.createElement("div");
      bubble.className = "site-agent-message " + (message.role === "user" ? "user" : "assistant");
      bubble.textContent = message.content;
      messagesHost.append(bubble);
    });
    if (pending) {
      var waiting = document.createElement("div");
      waiting.className = "site-agent-message assistant pending";
      waiting.textContent = name + " está pensando…";
      messagesHost.append(waiting);
    }
    messagesHost.scrollTop = messagesHost.scrollHeight;
  }

  function setOpen(open) {
    root.hidden = !open;
    launcher.setAttribute("aria-expanded", open ? "true" : "false");
    if (open) {
      renderMessages();
      if (input) setTimeout(function () { input.focus(); }, 0);
    }
  }

  function send(question) {
    var clean = String(question || "").trim();
    if (!clean || pending) return;
    history.push({ role: "user", content: clean.slice(0, 1200) });
    if (input) input.value = "";
    pending = true;
    if (sendBtn) sendBtn.disabled = true;
    renderMessages();

    var body = { messages: history.slice(-16) };
    if (isPreview && siteId) body.siteId = siteId;
    else body.slug = slug;

    fetch("/api/agent/messages", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    })
      .then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (data) {
          return { ok: res.ok, data: data };
        });
      })
      .then(function (result) {
        if (!result.ok) {
          var errorText = result.data && result.data.error ? String(result.data.error) : "Não consegui responder agora. Tente novamente.";
          history.push({ role: "assistant", content: errorText });
        } else if (result.data && typeof result.data.reply === "string" && result.data.reply.trim()) {
          history.push({ role: "assistant", content: result.data.reply.trim() });
        } else {
          history.push({ role: "assistant", content: refusal || "Não tenho essa informação e não vou inventar." });
        }
      })
      .catch(function () {
        history.push({ role: "assistant", content: "Não consegui falar com " + name + ". Verifique sua conexão e tente de novo." });
      })
      .then(function () {
        pending = false;
        if (sendBtn) sendBtn.disabled = false;
        renderMessages();
        if (input) input.focus();
      });
  }

  launcher.addEventListener("click", function () { setOpen(root.hidden); });
  if (closeBtn) closeBtn.addEventListener("click", function () { setOpen(false); launcher.focus(); });
  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape" && !root.hidden) { setOpen(false); launcher.focus(); }
  });

  if (form) {
    form.addEventListener("submit", function (event) {
      event.preventDefault();
      if (input) send(input.value);
    });
  }

  if (suggestionsHost && suggestions.length > 0) {
    suggestionsHost.replaceChildren();
    suggestions.forEach(function (question) {
      var chip = document.createElement("button");
      chip.type = "button";
      chip.className = "site-agent-chip";
      chip.setAttribute("data-agent-suggestion", "");
      chip.textContent = question;
      chip.addEventListener("click", function () {
        if (input) input.value = question;
        send(question);
      });
      suggestionsHost.append(chip);
    });
  }

  renderMessages();
})();
