// Formulário de contato — envia ao Emissário (/api/contact-requests).
// POST JSON { nome, email, whatsapp, servico, mensagem } -> 201 { id }; erros como { error, field }.
(function () {
    var CONTACT_ENDPOINT = "/api/contact-requests";

    var form = document.getElementById("contact-form");
    if (!form) return;

    var status = document.getElementById("form-status");
    var submitButton = form.querySelector('button[type="submit"]');
    var submitLabel = submitButton.textContent;

    var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    // Textos nas duas versões do site; o idioma vem do <html lang>, inglês por padrão.
    var TEXTS = {
        pt: {
            units: { second: ["segundo", "segundos"], minute: ["minuto", "minutos"], hour: ["hora", "horas"] },
            nameRequired: "Informe seu nome.",
            emailRequired: "Informe seu e-mail.",
            emailInvalid: "Informe um e-mail válido.",
            phoneInvalid: "Informe um número válido, com DDD.",
            messageShort: "Escreva uma mensagem com pelo menos 10 caracteres.",
            reviewFields: "Revise os campos destacados.",
            sending: "Enviando…",
            sent: function (name) { return "Obrigado, " + name + ". Sua mensagem foi enviada — respondo em breve."; },
            failed: "Não foi possível enviar agora. Tente novamente ou fale comigo por e-mail ou WhatsApp.",
            rateLimit: function (wait) { return "Muitos envios em pouco tempo. Tente de novo em " + wait + "."; },
            dailyLimit: function (wait) { return "O limite de envios de hoje foi atingido. Volte em " + wait + " ou fale comigo por e-mail ou WhatsApp."; },
            tooLarge: "A mensagem ficou longa demais. Encurte o texto e tente de novo.",
            unavailable: "O formulário está indisponível no momento. Tente mais tarde ou fale comigo por e-mail ou WhatsApp."
        },
        en: {
            units: { second: ["second", "seconds"], minute: ["minute", "minutes"], hour: ["hour", "hours"] },
            nameRequired: "Please enter your name.",
            emailRequired: "Please enter your e-mail.",
            emailInvalid: "Please enter a valid e-mail.",
            phoneInvalid: "Please enter a valid number, with area code.",
            messageShort: "Write a message with at least 10 characters.",
            reviewFields: "Please review the highlighted fields.",
            sending: "Sending…",
            sent: function (name) { return "Thank you, " + name + ". Your message was sent — I'll reply soon."; },
            failed: "Couldn't send it right now. Try again or reach me by e-mail or WhatsApp.",
            rateLimit: function (wait) { return "Too many submissions in a short time. Try again in " + wait + "."; },
            dailyLimit: function (wait) { return "Today's submission limit has been reached. Come back in " + wait + " or reach me by e-mail or WhatsApp."; },
            tooLarge: "The message is too long. Shorten it and try again.",
            unavailable: "The form is unavailable right now. Try again later or reach me by e-mail or WhatsApp."
        }
    };
    var T = TEXTS[/^pt/i.test(document.documentElement.lang) ? "pt" : "en"];

    // Cada regra devolve true (válido) ou a mensagem de erro.
    var rules = {
        nome: function (v) {
            return v.length >= 2 || T.nameRequired;
        },
        email: function (v) {
            if (!v) return T.emailRequired;
            return EMAIL_RE.test(v) || T.emailInvalid;
        },
        whatsapp: function (v) {
            if (!v) return true;
            var digits = v.replace(/\D/g, "");
            return (digits.length >= 10 && digits.length <= 13) || T.phoneInvalid;
        },
        mensagem: function (v) {
            return v.length >= 10 || T.messageShort;
        }
    };

    function ContactError(status, code, retryAfter) {
        this.status = status;
        this.code = code;
        this.retryAfter = retryAfter;
    }

    function submitContact(data) {
        return fetch(CONTACT_ENDPOINT, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(data)
        }).then(function (response) {
            return response.json().catch(function () { return null; }).then(function (body) {
                if (!response.ok) {
                    var retry = parseInt(response.headers.get("Retry-After"), 10);
                    throw new ContactError(response.status, body && body.error, isNaN(retry) ? 0 : retry);
                }
                return body;
            });
        });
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
        if (!(error instanceof ContactError)) return T.failed;
        if (error.code === "rate-limit") return T.rateLimit(formatWait(error.retryAfter || 60));
        if (error.code === "ip-daily-limit") return T.dailyLimit(formatWait(error.retryAfter || 86400));
        if (error.status === 413) return T.tooLarge;
        if (error.status === 503) return T.unavailable;
        return T.failed;
    }

    function validateField(name) {
        var field = form.elements[name];
        var result = rules[name](field.value.trim());
        var message = result === true ? "" : result;

        document.getElementById("erro-" + name).textContent = message;
        if (message) field.setAttribute("aria-invalid", "true");
        else field.removeAttribute("aria-invalid");
        return !message;
    }

    function setStatus(message, type) {
        status.textContent = message;
        status.className = "form-status" + (type ? " form-status--" + type : "");
    }

    // Pré-seleciona o serviço vindo de servicos.html (?servico=chatbot|backoffice|saas).
    var servico = new URLSearchParams(window.location.search).get("servico");
    var select = form.elements.servico;
    if (servico && Array.prototype.some.call(select.options, function (o) { return o.value === servico; })) {
        select.value = servico;
    }

    Object.keys(rules).forEach(function (name) {
        var field = form.elements[name];
        field.addEventListener("blur", function () {
            if (field.value.trim() || field.hasAttribute("aria-invalid")) validateField(name);
        });
        field.addEventListener("input", function () {
            if (field.hasAttribute("aria-invalid")) validateField(name);
        });
    });

    form.addEventListener("submit", function (event) {
        event.preventDefault();

        var names = Object.keys(rules);
        var invalid = names.filter(function (name) { return !validateField(name); });
        if (invalid.length) {
            setStatus(T.reviewFields, "error");
            form.elements[invalid[0]].focus();
            return;
        }

        var data = {};
        new FormData(form).forEach(function (value, key) {
            data[key] = String(value).trim();
        });

        submitButton.disabled = true;
        submitButton.textContent = T.sending;
        setStatus("", null);

        submitContact(data)
            .then(function () {
                var firstName = data.nome.split(/\s+/)[0];
                setStatus(T.sent(firstName), "success");
                form.reset();
            })
            .catch(function (error) {
                setStatus(errorText(error), "error");
            })
            .then(function () {
                submitButton.disabled = false;
                submitButton.textContent = submitLabel;
            });
    });
})();
