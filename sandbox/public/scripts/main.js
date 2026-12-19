// Script compartilhado por todas as páginas: tema, menu mobile, animação de entrada,
// efeitos de interface (spotlight, decodificação de rótulos, terminal) e ano do rodapé.
// Carregado no <head> (sem defer) para aplicar o tema e a classe "js" antes da primeira pintura.
(function () {
    var root = document.documentElement;
    root.classList.add("js");

    // O site tem duas versões (versions/pt e versions/en); o idioma vem do <html lang>, inglês por padrão.
    var PT = /^pt/i.test(root.lang);

    var THEME_KEY = "mm-theme";
    var THEME_COLORS = { dark: "#0a0a0b", light: "#f4f2ee" };
    var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    function readTheme() {
        try {
            return localStorage.getItem(THEME_KEY);
        } catch (e) {
            return null;
        }
    }

    function applyTheme(theme) {
        root.setAttribute("data-theme", theme);
        var meta = document.querySelector('meta[name="theme-color"]');
        if (meta) meta.setAttribute("content", THEME_COLORS[theme]);
    }

    // O escuro é o padrão; o claro (creme) só quando o visitante escolhe.
    applyTheme(readTheme() === "light" ? "light" : "dark");

    function setupThemeToggle() {
        var toggle = document.querySelector(".theme-toggle");
        if (!toggle) return;

        function sync() {
            toggle.setAttribute("aria-pressed", String(root.getAttribute("data-theme") === "light"));
        }

        toggle.addEventListener("click", function () {
            var next = root.getAttribute("data-theme") === "light" ? "dark" : "light";
            var swap = function () {
                applyTheme(next);
                sync();
            };
            // Transição suave entre os temas onde o navegador suporta.
            if (document.startViewTransition && !reduceMotion) document.startViewTransition(swap);
            else swap();
            try {
                localStorage.setItem(THEME_KEY, next);
            } catch (e) {
                // Sem armazenamento (aba privada etc.): o tema vale só para esta página.
            }
        });

        sync();
    }

    function setupMenu() {
        var toggle = document.querySelector(".menu-toggle");
        var nav = document.getElementById("site-nav");
        if (!toggle || !nav) return;

        function setOpen(open) {
            document.body.classList.toggle("menu-open", open);
            toggle.setAttribute("aria-expanded", String(open));
            toggle.textContent = open ? (PT ? "Fechar" : "Close") : "Menu";
        }

        toggle.addEventListener("click", function () {
            setOpen(toggle.getAttribute("aria-expanded") !== "true");
        });

        nav.addEventListener("click", function (event) {
            if (event.target.closest("a")) setOpen(false);
        });

        document.addEventListener("keydown", function (event) {
            if (event.key === "Escape" && document.body.classList.contains("menu-open")) {
                setOpen(false);
                toggle.focus();
            }
        });

        // Ao voltar para o layout desktop, o menu mobile não pode ficar "aberto".
        var desktop = window.matchMedia("(min-width: 1081px)");
        var onChange = function (event) {
            if (event.matches) setOpen(false);
        };
        if (desktop.addEventListener) desktop.addEventListener("change", onChange);
        else desktop.addListener(onChange);
    }

    // Rótulos com [data-scramble] "decodificam" de caracteres aleatórios até o texto final.
    var GLYPHS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789/<>_#*+";

    function scramble(el) {
        if (reduceMotion || el.hasAttribute("data-scrambled")) return;
        el.setAttribute("data-scrambled", "");

        var text = el.textContent;
        var duration = 700;
        var start = null;

        function frame(now) {
            if (start === null) start = now;
            var progress = Math.min((now - start) / duration, 1);
            var fixed = Math.floor(progress * text.length);
            var out = "";
            for (var i = 0; i < text.length; i++) {
                var ch = text[i];
                out += i < fixed || /[\s—·&]/.test(ch) ? ch : GLYPHS[Math.floor(Math.random() * GLYPHS.length)];
            }
            el.textContent = out;
            if (progress < 1) requestAnimationFrame(frame);
        }

        requestAnimationFrame(frame);
    }

    function setupReveal() {
        var items = document.querySelectorAll(".reveal");
        if (!("IntersectionObserver" in window)) {
            items.forEach(function (el) { el.classList.add("is-visible"); });
            return;
        }

        var observer = new IntersectionObserver(function (entries) {
            entries.forEach(function (entry) {
                if (!entry.isIntersecting) return;
                var el = entry.target;
                el.classList.add("is-visible");
                if (el.hasAttribute("data-scramble")) scramble(el);
                el.querySelectorAll("[data-scramble]").forEach(scramble);
                observer.unobserve(el);
            });
        }, { rootMargin: "0px 0px -6% 0px", threshold: 0.05 });

        items.forEach(function (el) { observer.observe(el); });
    }

    function setupSpotlight() {
        if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;

        document.addEventListener("pointermove", function (event) {
            var el = event.target.closest && event.target.closest(".spotlight, [data-spot]");
            if (!el) return;
            var rect = el.getBoundingClientRect();
            el.style.setProperty("--mx", event.clientX - rect.left + "px");
            el.style.setProperty("--my", event.clientY - rect.top + "px");
        }, { passive: true });
    }

    function setupProgress() {
        var header = document.querySelector(".site-header");
        if (!header) return;

        var pending = false;
        function update() {
            pending = false;
            var max = root.scrollHeight - window.innerHeight;
            var value = max > 0 ? Math.min(window.scrollY / max, 1) : 0;
            header.style.setProperty("--progress", value.toFixed(4));
        }

        window.addEventListener("scroll", function () {
            if (pending) return;
            pending = true;
            requestAnimationFrame(update);
        }, { passive: true });
        window.addEventListener("resize", update);
        update();
    }

    // Terminal da home: o HTML já traz o conteúdo final (funciona sem JS);
    // aqui as linhas são escondidas e "digitadas" quando o terminal aparece na tela.
    function setupTerminal() {
        var term = document.querySelector("[data-terminal]");
        if (!term || reduceMotion || !("IntersectionObserver" in window)) return;

        var cursor = term.querySelector(".t-cursor") || document.createElement("span");
        cursor.className = "t-cursor";

        var steps = Array.prototype.map.call(term.children, function (line) {
            var cmd = line.querySelector(".t-cmd");
            var text = cmd ? cmd.textContent : null;
            if (cmd) cmd.textContent = "";
            // visibility: hidden mantém a altura — nada pula enquanto digita.
            line.classList.add("is-pending");
            return { line: line, cmd: cmd, text: text };
        });

        function run(index) {
            var step = steps[index];
            if (!step) return;
            step.line.classList.remove("is-pending");

            if (!step.cmd) {
                setTimeout(function () { run(index + 1); }, 140);
                return;
            }

            step.line.appendChild(cursor);
            var typed = 0;
            (function type() {
                if (typed < step.text.length) {
                    typed++;
                    step.cmd.textContent = step.text.slice(0, typed);
                    setTimeout(type, 35 + Math.random() * 55);
                } else {
                    setTimeout(function () { run(index + 1); }, 420);
                }
            })();
        }

        var observer = new IntersectionObserver(function (entries) {
            if (!entries[0].isIntersecting) return;
            observer.disconnect();
            setTimeout(function () { run(0); }, 500);
        }, { threshold: 0.3 });

        observer.observe(term);
    }

    function setupYear() {
        var year = String(new Date().getFullYear());
        document.querySelectorAll("[data-year]").forEach(function (el) {
            el.textContent = year;
        });
    }

    document.addEventListener("DOMContentLoaded", function () {
        setupThemeToggle();
        setupMenu();
        setupReveal();
        setupSpotlight();
        setupProgress();
        setupTerminal();
        setupYear();
    });
})();
