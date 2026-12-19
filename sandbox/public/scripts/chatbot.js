// Chatbot — conversa com o agente público do Emissário (/api/agent/messages).
// O histórico vive aqui no navegador e é assinado pelo servidor: cada pedido manda a conversa inteira
// e a assinatura da última resposta. Ao finalizar a conversa ou sair da página, o visitante decide
// se um resumo anônimo dela pode ser guardado (/api/agent/summaries).
(function () {
    var MESSAGES_ENDPOINT = "/api/agent/messages";
    var SUMMARIES_ENDPOINT = "/api/agent/summaries";
    var MAX_MESSAGES = 50;
    var MAX_CHARS = 4000;

    // Textos nas duas versões do site; o idioma vem do <html lang>, inglês por padrão.
    var TEXTS = {
        pt: {
            units: { second: ["segundo", "segundos"], minute: ["minuto", "minutos"], hour: ["hora", "horas"] },
            noConnection: "Não consegui falar com a Iris. Verifique sua conexão e tente de novo.",
            rateLimit: function (wait) { return "Muitas mensagens em pouco tempo. Tente de novo em " + wait + "."; },
            dailyLimit: "O limite de conversas de hoje foi atingido.",
            comeBackIn: function (wait) { return " Volte em " + wait + "."; },
            comeBackTomorrow: " Volte amanhã.",
            deadline: "A Iris demorou demais para responder. Tente de novo.",
            providerFailed: "A Iris teve um problema para responder agora. Tente de novo em instantes.",
            unavailable: "A Iris está indisponível no momento. Tente mais tarde.",
            maintenance: "A Iris está em manutenção. Tente de novo em instantes.",
            tooLong: "A conversa ficou longa demais. Finalize-a para começar outra.",
            genericError: "Não consegui responder agora. Tente enviar de novo em instantes.",
            you: "Você",
            typing: "Iris digitando…",
            messageLimit: "Esta conversa chegou ao limite de mensagens. Finalize-a para começar outra.",
            historyExpired: "O histórico anterior expirou no servidor — recomeçando a conversa a partir da sua última mensagem.",
            askLeave: "Antes de sair: posso guardar um resumo anônimo desta conversa?",
            askFinish: "Antes de finalizar: posso guardar um resumo anônimo desta conversa?",
            accept: "Sim, pode resumir",
            decline: "Não, obrigado",
            sendingSummary: "Enviando o resumo…",
            summaryFailed: "Não consegui enviar o resumo. ",
            summaryExpired: "O histórico expirou no servidor.",
            summaryRetryHint: "Tente de novo ou continue sem ele.",
            retry: "Tentar de novo",
            continueWithout: "Continuar sem resumo",
            finishedWithSummary: "Conversa finalizada. Resumo enviado — obrigado!",
            finished: "Conversa finalizada."
        },
        en: {
            units: { second: ["second", "seconds"], minute: ["minute", "minutes"], hour: ["hour", "hours"] },
            noConnection: "I couldn't reach Iris. Check your connection and try again.",
            rateLimit: function (wait) { return "Too many messages in a short time. Try again in " + wait + "."; },
            dailyLimit: "Today's conversation limit has been reached.",
            comeBackIn: function (wait) { return " Come back in " + wait + "."; },
            comeBackTomorrow: " Come back tomorrow.",
            deadline: "Iris took too long to answer. Try again.",
            providerFailed: "Iris had a problem answering just now. Try again in a moment.",
            unavailable: "Iris is unavailable right now. Try again later.",
            maintenance: "Iris is under maintenance. Try again in a moment.",
            tooLong: "This conversation got too long. End it to start a new one.",
            genericError: "I couldn't answer just now. Try sending again in a moment.",
            you: "You",
            typing: "Iris is typing…",
            messageLimit: "This conversation has reached its message limit. End it to start a new one.",
            historyExpired: "The previous history expired on the server — restarting the conversation from your last message.",
            askLeave: "Before you go: may I keep an anonymous summary of this conversation?",
            askFinish: "Before ending: may I keep an anonymous summary of this conversation?",
            accept: "Yes, summarize it",
            decline: "No, thanks",
            sendingSummary: "Sending the summary…",
            summaryFailed: "I couldn't send the summary. ",
            summaryExpired: "The history expired on the server.",
            summaryRetryHint: "Try again or continue without it.",
            retry: "Try again",
            continueWithout: "Continue without a summary",
            finishedWithSummary: "Conversation ended. Summary sent — thank you!",
            finished: "Conversation ended."
        }
    };
    var T = TEXTS[/^pt/i.test(document.documentElement.lang) ? "pt" : "en"];

    var log =document.getElementById("chat-log");
    var form = document.getElementById("chat-form");
    var input = document.getElementById("chat-input");
    var sendButton = form.querySelector('button[type="submit"]');
    var suggestions = document.getElementById("chat-suggestions");
    var finishButton = document.getElementById("chat-finish");

    var dialog = document.getElementById("summary-dialog");
    var dialogText = document.getElementById("summary-dialog-text");
    var dialogStatus = document.getElementById("summary-dialog-status");
    var declineButton = document.getElementById("summary-decline");
    var acceptButton = document.getElementById("summary-accept");

    // Só mensagens já respondidas e assinadas: sempre termina com o agente (ou vazio).
    var history = [];
    var signature = "";
    var busy = false;
    // O visitante já decidiu sobre o resumo desta conversa (ao sair, não pergunta de novo).
    var decided = false;
    // Navegação liberada depois da decisão: o aviso de saída não aparece mais.
    var leaving = false;

    // ---------- Agente ----------

    function AgentError(status, code, retryAfter) {
        this.status = status;
        this.code = code;
        this.retryAfter = retryAfter;
    }

    function post(url, body) {
        return fetch(url, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body)
        }).then(function (response) {
            return response.json().catch(function () { return null; }).then(function (data) {
                if (!response.ok) {
                    var retry = parseInt(response.headers.get("Retry-After"), 10);
                    throw new AgentError(response.status, data && data.error, isNaN(retry) ? 0 : retry);
                }
                return data;
            });
        });
    }

    function askAgent(messages) {
        return post(MESSAGES_ENDPOINT, { messages: messages, signature: signature }).then(function (data) {
            if (!data || !data.message || typeof data.message.content !== "string" || typeof data.signature !== "string") {
                throw new AgentError(0, "invalid-answer", 0);
            }
            return data;
        });
    }

    function sendSummary() {
        return post(SUMMARIES_ENDPOINT, { messages: history, signature: signature });
    }

    function formatWait(seconds) {
        var amount = seconds;
        var unit = "second";
        if (seconds >= 60) {
            amount = Math.ceil(seconds / 60);
            unit = "minute";
            if (amount >= 60) {
                amount = Math.ceil(amount / 60);
                unit = "hour";
            }
        }
        return amount + " " + T.units[unit][amount === 1 ? 0 : 1];
    }

    function errorText(error) {
        if (!(error instanceof AgentError)) return T.noConnection;
        switch (error.code) {
            case "rate-limit":
                return T.rateLimit(formatWait(error.retryAfter || 60));
            case "ip-daily-limit":
            case "daily-limit":
                return T.dailyLimit + (error.retryAfter ? T.comeBackIn(formatWait(error.retryAfter)) : T.comeBackTomorrow);
            case "deadline":
                return T.deadline;
            case "provider-failed":
                return T.providerFailed;
            case "disabled":
            case "not-configured":
            case "no-instructions":
            case "not-running":
                return T.unavailable;
        }
        if (error.status === 503) return T.maintenance;
        if (error.status === 413) return T.tooLong;
        return T.genericError;
    }

    // ---------- Renderização (Markdown simples, sempre montado com nós de texto) ----------

    var INLINE = /(`+)([^`]+?)\1|\*\*([^*]+?)\*\*|__([^_]+?)__|\*([^*\s][^*]*?)\*|\b_([^_\s][^_]*?)_\b|\[([^\]]+)\]\(([^)\s]+)\)|(https?:\/\/[^\s<>()]+[^\s<>().,;:!?'"])/g;

    function safeHref(url) {
        return /^(https?:|mailto:)/i.test(url) ? url : null;
    }

    function link(href, text) {
        var a = document.createElement("a");
        a.href = href;
        a.textContent = text;
        if (!/^mailto:/i.test(href)) {
            a.target = "_blank";
            a.rel = "noopener noreferrer";
        }
        return a;
    }

    function wrap(tag, text) {
        var el = document.createElement(tag);
        appendInline(el, text);
        return el;
    }

    function appendInline(parent, text) {
        // Um regex por chamada: negrito e itálico chamam esta função de novo para o texto de dentro.
        var pattern = new RegExp(INLINE.source, "g");
        var last = 0;
        var match;
        while ((match = pattern.exec(text))) {
            if (match.index > last) parent.appendChild(document.createTextNode(text.slice(last, match.index)));
            if (match[2] !== undefined) {
                var code = document.createElement("code");
                code.textContent = match[2];
                parent.appendChild(code);
            } else if (match[3] !== undefined || match[4] !== undefined) {
                parent.appendChild(wrap("strong", match[3] !== undefined ? match[3] : match[4]));
            } else if (match[5] !== undefined || match[6] !== undefined) {
                parent.appendChild(wrap("em", match[5] !== undefined ? match[5] : match[6]));
            } else if (match[7] !== undefined) {
                var href = safeHref(match[8]);
                parent.appendChild(href ? link(href, match[7]) : document.createTextNode(match[0]));
            } else {
                parent.appendChild(link(match[9], match[9]));
            }
            last = pattern.lastIndex;
        }
        if (last < text.length) parent.appendChild(document.createTextNode(text.slice(last)));
    }

    function appendLines(parent, lines) {
        lines.forEach(function (line, i) {
            if (i > 0) parent.appendChild(document.createElement("br"));
            appendInline(parent, line);
        });
    }

    var FENCE = /^\s*```/;
    var HEADING = /^\s{0,3}#{1,6}\s+(.*)$/;
    var BULLET = /^\s*[-*•]\s+(.*)$/;
    var ORDERED = /^\s*(\d+)[.)]\s+(.*)$/;
    var QUOTE = /^\s*>\s?(.*)$/;
    var RULE = /^\s*([-*_])(\s*\1){2,}\s*$/;

    function renderMarkdown(text) {
        var root = document.createDocumentFragment();
        var lines = text.replace(/\r\n?/g, "\n").split("\n");
        var i = 0;

        while (i < lines.length) {
            var line = lines[i];

            if (!line.trim()) {
                i++;
            } else if (FENCE.test(line)) {
                var code = [];
                i++;
                while (i < lines.length && !FENCE.test(lines[i])) code.push(lines[i++]);
                i++;
                var pre = document.createElement("pre");
                var codeEl = document.createElement("code");
                codeEl.textContent = code.join("\n");
                pre.appendChild(codeEl);
                root.appendChild(pre);
            } else if (HEADING.test(line)) {
                root.appendChild(wrap("h3", line.match(HEADING)[1]));
                i++;
            } else if (RULE.test(line)) {
                root.appendChild(document.createElement("hr"));
                i++;
            } else if (BULLET.test(line) || ORDERED.test(line)) {
                var ordered = !BULLET.test(line);
                var pattern = ordered ? ORDERED : BULLET;
                var list = document.createElement(ordered ? "ol" : "ul");
                if (ordered && line.match(ORDERED)[1] !== "1") list.start = parseInt(line.match(ORDERED)[1], 10);
                while (i < lines.length && pattern.test(lines[i])) {
                    var m = lines[i].match(pattern);
                    list.appendChild(wrap("li", ordered ? m[2] : m[1]));
                    i++;
                }
                root.appendChild(list);
            } else if (QUOTE.test(line)) {
                var quoted = [];
                while (i < lines.length && QUOTE.test(lines[i])) quoted.push(lines[i++].match(QUOTE)[1]);
                var blockquote = document.createElement("blockquote");
                appendLines(blockquote, quoted);
                root.appendChild(blockquote);
            } else {
                var paragraph = [];
                while (i < lines.length && lines[i].trim() && !FENCE.test(lines[i]) && !HEADING.test(lines[i]) &&
                    !BULLET.test(lines[i]) && !ORDERED.test(lines[i]) && !QUOTE.test(lines[i]) && !RULE.test(lines[i])) {
                    paragraph.push(lines[i++]);
                }
                var p = document.createElement("p");
                appendLines(p, paragraph);
                root.appendChild(p);
            }
        }

        return root;
    }

    // ---------- Log ----------

    function scrollToEnd() {
        log.scrollTop = log.scrollHeight;
    }

    function addMessage(role, text, isError) {
        var el = document.createElement("div");
        el.className = "msg " + (role === "user" ? "msg--user" : "msg--agent") + (isError ? " msg--error" : "");

        var label = document.createElement("span");
        label.className = "msg__label";
        label.textContent = role === "user" ? T.you : "Iris";

        var body;
        if (role === "assistant" && !isError) {
            body = document.createElement("div");
            body.className = "msg__text msg__text--rich";
            body.appendChild(renderMarkdown(text));
        } else {
            body = document.createElement("p");
            body.className = "msg__text";
            body.textContent = text;
        }

        el.appendChild(label);
        el.appendChild(body);
        log.appendChild(el);
        scrollToEnd();
        return el;
    }

    function addNote(text) {
        var el = document.createElement("p");
        el.className = "chat__note";
        el.textContent = text;
        log.appendChild(el);
        scrollToEnd();
        return el;
    }

    function showTyping() {
        var el = document.createElement("div");
        el.className = "msg msg--agent";
        el.innerHTML =
            '<span class="msg__label">Iris</span>' +
            '<span class="typing" aria-hidden="true"><span></span><span></span><span></span></span>' +
            '<span class="sr-only"></span>';
        el.querySelector(".sr-only").textContent = T.typing;
        log.appendChild(el);
        scrollToEnd();
        return el;
    }

    function clearLog() {
        log.querySelectorAll(":scope > :not(.msg--welcome)").forEach(function (el) { el.remove(); });
    }

    // ---------- Conversa ----------

    function hasConversation() {
        return history.length >= 2 && signature !== "";
    }

    function syncFinishButton() {
        finishButton.hidden = history.length === 0;
    }

    function autosize() {
        input.style.height = "auto";
        input.style.height = Math.min(input.scrollHeight, 180) + "px";
    }

    function setBusy(value) {
        busy = value;
        sendButton.disabled = value;
        log.setAttribute("aria-busy", String(value));
    }

    function restoreInput(content) {
        input.value = content;
        autosize();
    }

    function startOver() {
        history = [];
        signature = "";
        decided = false;
        clearLog();
        suggestions.hidden = false;
        syncFinishButton();
    }

    function send(text) {
        var content = text.trim();
        if (!content || busy) return;

        if (history.length + 1 > MAX_MESSAGES) {
            addMessage("assistant", T.messageLimit, true);
            return;
        }

        var messages = history.concat({ role: "user", content: content });

        setBusy(true);
        suggestions.hidden = true;
        var userMessage = addMessage("user", content);
        input.value = "";
        autosize();

        var typing = showTyping();

        askAgent(messages)
            .then(function (data) {
                history = messages.concat({ role: "assistant", content: data.message.content });
                signature = data.signature;
                decided = false;
                typing.remove();
                addMessage("assistant", data.message.content);
                syncFinishButton();
            })
            .catch(function (error) {
                console.error("[chatbot]", error);
                typing.remove();

                // O servidor não reconhece mais a assinatura (o segredo do backoffice mudou num restart):
                // recomeça a conversa a partir desta mensagem.
                if (error instanceof AgentError && error.code === "invalid-signature" && history.length > 0) {
                    history = [];
                    signature = "";
                    decided = false;
                    userMessage.remove();
                    addNote(T.historyExpired);
                    return content;
                }

                addMessage("assistant", errorText(error), true);
                restoreInput(content);
            })
            .then(function (resend) {
                setBusy(false);
                if (resend) send(resend);
                else input.focus();
            });
    }

    // ---------- Permissão para o resumo ----------

    var pending = null;

    function setDialogBusy(value) {
        acceptButton.disabled = value;
        declineButton.disabled = value;
        dialog.setAttribute("aria-busy", String(value));
    }

    // Pergunta se o resumo pode ser guardado e chama done() depois da decisão (e do envio, se aceito).
    // Fechar o diálogo (Esc) cancela: o visitante continua na conversa e done() não é chamado.
    function askSummary(reason, done) {
        if (!hasConversation() || decided) {
            done(null);
            return;
        }

        pending = done;
        dialogText.textContent = reason === "leave" ? T.askLeave : T.askFinish;
        dialogStatus.textContent = "";
        dialogStatus.classList.remove("is-error");
        acceptButton.textContent = T.accept;
        declineButton.textContent = T.decline;
        setDialogBusy(false);
        dialog.showModal();
        acceptButton.focus();
    }

    function finishDecision(summarized) {
        var done = pending;
        pending = null;
        decided = true;
        dialog.close();
        if (done) done(summarized);
    }

    acceptButton.addEventListener("click", function () {
        setDialogBusy(true);
        dialogStatus.classList.remove("is-error");
        dialogStatus.textContent = T.sendingSummary;

        sendSummary()
            .then(function () {
                finishDecision(true);
            })
            .catch(function (error) {
                console.error("[chatbot] resumo", error);
                setDialogBusy(false);
                dialogStatus.classList.add("is-error");
                dialogStatus.textContent = T.summaryFailed +
                    (error instanceof AgentError && error.code === "invalid-signature"
                        ? T.summaryExpired
                        : T.summaryRetryHint);
                acceptButton.textContent = T.retry;
                declineButton.textContent = T.continueWithout;
            });
    });

    declineButton.addEventListener("click", function () {
        finishDecision(false);
    });

    // Esc / fechar sem decidir: volta para a conversa.
    dialog.addEventListener("cancel", function (event) {
        if (dialog.getAttribute("aria-busy") === "true") {
            event.preventDefault();
            return;
        }
        pending = null;
    });

    dialog.addEventListener("click", function (event) {
        // Clique no fundo (fora da caixa) também cancela.
        if (event.target === dialog && dialog.getAttribute("aria-busy") !== "true") {
            pending = null;
            dialog.close();
        }
    });

    // ---------- Finalizar e sair ----------

    finishButton.addEventListener("click", function () {
        if (busy) return;
        askSummary("finish", function (summarized) {
            startOver();
            addNote(summarized ? T.finishedWithSummary : T.finished);
            input.value = "";
            autosize();
            input.focus();
        });
    });

    // Links que levam para fora desta página: pergunta antes de sair.
    document.addEventListener("click", function (event) {
        if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        var anchor = event.target.closest && event.target.closest("a[href]");
        if (!anchor || anchor.target === "_blank" || anchor.hasAttribute("download") || dialog.contains(anchor)) return;
        if (anchor.closest(".msg")) return; // links nas respostas abrem em outra aba

        var url = new URL(anchor.href, location.href);
        var samePage = url.origin === location.origin && url.pathname === location.pathname && url.search === location.search;
        if (samePage && url.hash) return;
        if (!hasConversation() || decided) return;

        event.preventDefault();
        askSummary("leave", function () {
            leaving = true;
            location.href = url.href;
        });
    });

    // Fechar a aba ou recarregar: o navegador não deixa mostrar o diálogo próprio, então pede a
    // confirmação nativa enquanto houver uma conversa sem decisão — quem ficar pode usar "Finalizar".
    window.addEventListener("beforeunload", function (event) {
        if (leaving || decided || !hasConversation()) return;
        event.preventDefault();
        event.returnValue = "";
    });

    // Voltando pelo histórico do navegador (bfcache), a página continua viva: volta a avisar.
    window.addEventListener("pageshow", function (event) {
        if (event.persisted) leaving = false;
    });

    // ---------- Composer ----------

    input.maxLength = MAX_CHARS;

    form.addEventListener("submit", function (event) {
        event.preventDefault();
        send(input.value);
    });

    input.addEventListener("keydown", function (event) {
        if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
            event.preventDefault();
            send(input.value);
        }
    });

    input.addEventListener("input", autosize);

    suggestions.addEventListener("click", function (event) {
        var chip = event.target.closest("[data-prompt]");
        if (chip) send(chip.getAttribute("data-prompt"));
    });

    syncFinishButton();
})();
