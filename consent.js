/* =========================================================
   OCEAN PINK — CONSENTIMENTO DE COOKIES (RGPD)

   - Mostra o banner na primeira visita (Aceitar / Rejeitar / Personalizar).
   - Guarda a escolha no próprio navegador durante 6 meses.
   - Só carrega ferramentas de análise (PostHog) e conteúdos externos
     (Google Maps) depois de o visitante dar consentimento.
   - Qualquer elemento com [data-cookie-settings] reabre as preferências.
========================================================= */

(function () {
    "use strict";

    var STORAGE_KEY = "oceanpink_consent";
    var CONSENT_VERSION = 1;
    var MAX_AGE_MS = 1000 * 60 * 60 * 24 * 182; // ~6 meses

    /* PostHog (servidor da UE). A chave "phc_" é pública por natureza. */
    var POSTHOG_KEY = "phc_mfxNLdpLRyUpTytUauZobC7ZbfyLVqq25T7dWtoPWeUA";
    var POSTHOG_HOST = "https://eu.i.posthog.com";

    var CATEGORIES = [
        {
            id: "necessary",
            title: "Necessários",
            text: "Essenciais para o site funcionar, por exemplo para guardar esta escolha e permitir o agendamento online. Não podem ser desativados.",
            locked: true
        },
        {
            id: "analytics",
            title: "Análise",
            text: "Ajudam-nos a perceber como o site é usado (páginas visitadas, de onde vêm as visitas) para o melhorarmos. Usamos o PostHog, com servidores na União Europeia e IP anonimizado."
        },
        {
            id: "external",
            title: "Conteúdos externos",
            text: "Permitem mostrar conteúdos de outros serviços, como o mapa do Google Maps. Esses serviços podem colocar os seus próprios cookies."
        }
    ];

    var listeners = [];
    var posthogLoaded = false;
    var lastFocused = null;

    /* -----------------------------------------
       Guardar e ler a escolha
    ----------------------------------------- */

    function readConsent() {
        try {
            var raw = window.localStorage.getItem(STORAGE_KEY);
            if (!raw) return null;
            var data = JSON.parse(raw);
            if (!data || data.version !== CONSENT_VERSION) return null;
            if (Date.now() - new Date(data.date).getTime() > MAX_AGE_MS) return null;
            return data;
        } catch (error) {
            return null;
        }
    }

    function saveConsent(choices) {
        var data = {
            version: CONSENT_VERSION,
            date: new Date().toISOString(),
            necessary: true,
            analytics: !!choices.analytics,
            external: !!choices.external
        };

        try {
            window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
        } catch (error) {
            /* Navegação privada sem armazenamento: aplica só nesta página. */
        }

        applyConsent(data);
        return data;
    }

    function hasConsent(category) {
        var data = readConsent();
        return !!(data && data[category]);
    }

    /* -----------------------------------------
       Aplicar a escolha
    ----------------------------------------- */

    function applyConsent(data) {
        if (data.analytics) {
            loadPosthog();
        } else {
            stopPosthog();
        }

        if (data.external) {
            activateEmbeds();
        } else {
            deactivateEmbeds();
        }

        listeners.forEach(function (callback) {
            try { callback(data); } catch (error) { /* ignora */ }
        });
    }

    /* PostHog: só é carregado depois de o visitante aceitar "Análise". */
    function loadPosthog() {
        if (posthogLoaded) {
            if (window.posthog && window.posthog.opt_in_capturing && !isLocalhost()) {
                window.posthog.opt_in_capturing();
            }
            return;
        }

        posthogLoaded = true;

        /* Snippet oficial do PostHog (cria a fila e carrega a biblioteca). */
        !function (t, e) {
            var o, n, p, r;
            if (e.__SV) return;
            window.posthog = e;
            e._i = [];
            e.init = function (i, s, a) {
                function g(t, e) {
                    var o = e.split(".");
                    if (o.length === 2) { t = t[o[0]]; e = o[1]; }
                    t[e] = function () { t.push([e].concat(Array.prototype.slice.call(arguments, 0))); };
                }
                p = t.createElement("script");
                p.type = "text/javascript";
                p.crossOrigin = "anonymous";
                p.async = true;
                p.src = s.api_host.replace(".i.posthog.com", "-assets.i.posthog.com") + "/static/array.js";
                r = t.getElementsByTagName("script")[0];
                r.parentNode.insertBefore(p, r);
                var u = e;
                if (a !== undefined) { u = e[a] = []; } else { a = "posthog"; }
                u.people = u.people || [];
                u.toString = function (t) { var e = "posthog"; if (a !== "posthog") e += "." + a; if (!t) e += " (stub)"; return e; };
                u.people.toString = function () { return u.toString(1) + ".people (stub)"; };
                o = "init capture register register_once register_for_session unregister unregister_for_session getFeatureFlag getFeatureFlagPayload isFeatureEnabled reloadFeatureFlags onFeatureFlags onSessionId identify setPersonProperties group resetGroups reset get_distinct_id getGroups get_session_id alias set_config startSessionRecording stopSessionRecording captureException get_property getSessionProperty createPersonProfile opt_in_capturing opt_out_capturing has_opted_in_capturing has_opted_out_capturing clear_opt_in_out_capturing debug".split(" ");
                for (n = 0; n < o.length; n++) g(u, o[n]);
                e._i.push([i, s, a]);
            };
            e.__SV = 1;
        }(document, window.posthog || []);

        window.posthog.init(POSTHOG_KEY, {
            api_host: POSTHOG_HOST,
            ui_host: "https://eu.posthog.com",
            person_profiles: "identified_only",
            capture_pageview: true,
            capture_pageleave: true,
            disable_session_recording: true,
            /* Em testes locais carrega mas não envia dados. */
            opt_out_capturing_by_default: isLocalhost()
        });
    }

    function stopPosthog() {
        if (window.posthog && typeof window.posthog.opt_out_capturing === "function") {
            window.posthog.opt_out_capturing();
        }
        removeAnalyticsStorage();
    }

    function removeAnalyticsStorage() {
        document.cookie.split(";").forEach(function (cookie) {
            var name = cookie.split("=")[0].trim();
            if (name.indexOf("ph_") === 0) {
                var host = window.location.hostname;
                var domains = ["", host, "." + host.replace(/^www\./, "")];
                domains.forEach(function (domain) {
                    document.cookie = name + "=; Max-Age=0; path=/" + (domain ? "; domain=" + domain : "");
                });
            }
        });

        try {
            Object.keys(window.localStorage).forEach(function (key) {
                if (key.indexOf("ph_") === 0 || key.indexOf("__ph") === 0) {
                    window.localStorage.removeItem(key);
                }
            });
        } catch (error) { /* ignora */ }
    }

    function isLocalhost() {
        return /^(localhost|127\.0\.0\.1|\[::1\])$/.test(window.location.hostname) || /\.localhost$/.test(window.location.hostname);
    }

    /* -----------------------------------------
       Conteúdos externos (ex.: Google Maps)
       <div class="consent-embed" data-embed-src="..." data-embed-title="...">
    ----------------------------------------- */

    function activateEmbeds() {
        document.querySelectorAll(".consent-embed[data-embed-src]").forEach(function (box) {
            if (box.querySelector("iframe")) return;
            var iframe = document.createElement("iframe");
            iframe.src = box.getAttribute("data-embed-src");
            iframe.title = box.getAttribute("data-embed-title") || "Conteúdo externo";
            iframe.loading = "lazy";
            iframe.referrerPolicy = "no-referrer-when-downgrade";
            iframe.allowFullscreen = true;
            box.classList.add("is-active");
            box.appendChild(iframe);
        });
    }

    function deactivateEmbeds() {
        document.querySelectorAll(".consent-embed.is-active").forEach(function (box) {
            var iframe = box.querySelector("iframe");
            if (iframe) iframe.remove();
            box.classList.remove("is-active");
        });
    }

    /* -----------------------------------------
       Banner
    ----------------------------------------- */

    var banner;
    var modal;

    function buildBanner() {
        banner = document.createElement("div");
        banner.className = "cookie-banner";
        banner.setAttribute("role", "region");
        banner.setAttribute("aria-label", "Consentimento de cookies");
        banner.innerHTML =
            '<div class="cookie-banner-text">' +
                '<p class="cookie-banner-title">A sua privacidade é importante para nós</p>' +
                '<p>Usamos cookies necessários para o site funcionar. Com a sua autorização, usamos também cookies de análise e conteúdos externos (como o Google Maps). Pode aceitar, rejeitar ou escolher. Saiba mais na nossa <a href="politica-cookies.html">Política de Cookies</a>.</p>' +
            '</div>' +
            '<div class="cookie-banner-actions">' +
                '<button type="button" class="cookie-button" data-consent-action="reject">Rejeitar</button>' +
                '<button type="button" class="cookie-button cookie-button-outline" data-consent-action="customize">Personalizar</button>' +
                '<button type="button" class="cookie-button" data-consent-action="accept">Aceitar</button>' +
            '</div>';

        document.body.appendChild(banner);
    }

    function showBanner() {
        if (!banner) buildBanner();
        banner.hidden = false;
        document.body.classList.add("has-cookie-banner");
    }

    function hideBanner() {
        if (banner) banner.hidden = true;
        document.body.classList.remove("has-cookie-banner");
    }

    /* -----------------------------------------
       Janela "Personalizar"
    ----------------------------------------- */

    function buildModal() {
        modal = document.createElement("div");
        modal.className = "cookie-modal";
        modal.hidden = true;

        var categoriesHtml = CATEGORIES.map(function (category) {
            var inputId = "cookie-cat-" + category.id;
            return (
                '<div class="cookie-category">' +
                    '<div class="cookie-category-header">' +
                        '<label for="' + inputId + '">' + category.title + '</label>' +
                        '<span class="cookie-switch">' +
                            '<input type="checkbox" role="switch" id="' + inputId + '" data-category="' + category.id + '"' +
                                (category.locked ? ' checked disabled' : '') + '>' +
                            '<span aria-hidden="true"></span>' +
                        '</span>' +
                    '</div>' +
                    '<p>' + category.text + (category.locked ? ' <strong>Sempre ativos.</strong>' : '') + '</p>' +
                '</div>'
            );
        }).join("");

        modal.innerHTML =
            '<div class="cookie-modal-overlay" data-consent-action="close"></div>' +
            '<div class="cookie-modal-panel" role="dialog" aria-modal="true" aria-labelledby="cookie-modal-title">' +
                '<button type="button" class="cookie-modal-close" data-consent-action="close" aria-label="Fechar">&times;</button>' +
                '<p class="eyebrow">Preferências</p>' +
                '<h2 id="cookie-modal-title">Definições de cookies</h2>' +
                '<p class="cookie-modal-intro">Escolha que categorias autoriza. Pode alterar a sua escolha a qualquer momento através da ligação “Definições de cookies” no rodapé. Mais informação na <a href="politica-cookies.html">Política de Cookies</a> e na <a href="politica-privacidade.html">Política de Privacidade</a>.</p>' +
                categoriesHtml +
                '<div class="cookie-modal-actions">' +
                    '<button type="button" class="cookie-button" data-consent-action="reject">Rejeitar todos</button>' +
                    '<button type="button" class="cookie-button cookie-button-outline" data-consent-action="save">Guardar preferências</button>' +
                    '<button type="button" class="cookie-button" data-consent-action="accept">Aceitar todos</button>' +
                '</div>' +
            '</div>';

        document.body.appendChild(modal);
        modal.addEventListener("keydown", trapFocus);
    }

    function openModal() {
        if (!modal) buildModal();

        var current = readConsent() || { analytics: false, external: false };
        modal.querySelectorAll("input[data-category]").forEach(function (input) {
            var category = input.getAttribute("data-category");
            if (category !== "necessary") input.checked = !!current[category];
        });

        lastFocused = document.activeElement;
        modal.hidden = false;
        document.body.classList.add("cookie-modal-open");
        var first = modal.querySelector("input:not([disabled])");
        if (first) first.focus();
    }

    function closeModal() {
        if (!modal || modal.hidden) return;
        modal.hidden = true;
        document.body.classList.remove("cookie-modal-open");
        if (lastFocused && typeof lastFocused.focus === "function") lastFocused.focus();
    }

    function trapFocus(event) {
        if (event.key === "Escape") {
            closeModal();
            return;
        }
        if (event.key !== "Tab") return;

        var focusable = modal.querySelectorAll("button, a[href], input:not([disabled])");
        var first = focusable[0];
        var last = focusable[focusable.length - 1];

        if (event.shiftKey && document.activeElement === first) {
            event.preventDefault();
            last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first.focus();
        }
    }

    function modalChoices() {
        var choices = {};
        modal.querySelectorAll("input[data-category]").forEach(function (input) {
            choices[input.getAttribute("data-category")] = input.checked;
        });
        return choices;
    }

    /* -----------------------------------------
       Cliques
    ----------------------------------------- */

    document.addEventListener("click", function (event) {
        var settingsLink = event.target.closest("[data-cookie-settings]");
        if (settingsLink) {
            event.preventDefault();
            openModal();
            return;
        }

        var embedButton = event.target.closest("[data-consent-enable='external']");
        if (embedButton) {
            var current = readConsent() || { analytics: false };
            saveConsent({ analytics: current.analytics, external: true });
            hideBanner();
            return;
        }

        var actionButton = event.target.closest("[data-consent-action]");
        if (!actionButton) return;

        var action = actionButton.getAttribute("data-consent-action");

        if (action === "accept") {
            saveConsent({ analytics: true, external: true });
            hideBanner();
            closeModal();
        } else if (action === "reject") {
            saveConsent({ analytics: false, external: false });
            hideBanner();
            closeModal();
        } else if (action === "customize") {
            openModal();
        } else if (action === "save") {
            saveConsent(modalChoices());
            hideBanner();
            closeModal();
        } else if (action === "close") {
            closeModal();
        }
    });

    /* -----------------------------------------
       Arranque
    ----------------------------------------- */

    function start() {
        var data = readConsent();
        if (data) {
            applyConsent(data);
        } else {
            removeAnalyticsStorage();
            showBanner();
        }
    }

    window.OceanPinkConsent = {
        has: hasConsent,
        get: readConsent,
        open: openModal,
        onChange: function (callback) { listeners.push(callback); }
    };

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", start);
    } else {
        start();
    }
})();
