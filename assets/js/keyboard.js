/* ═══════════════════════════════════════════════════════════════
   KEYBOARD: ajuste automático ante el teclado virtual.
   Diseñado para funcionar en navegador Y dentro del WebViewer de
   MIT App Inventor (APK real), donde el WebView puede NO
   redimensionarse al aparecer el teclado y donde scrollIntoView
   suele fallar.

   Estrategia en 3 capas:
     1. VisualViewport API (si el WebView la reporta): cálculo exacto
        de la zona cubierta por el teclado.
     2. Estimación (~40% de la pantalla) cuando estamos dentro de
        App Inventor y no hay forma de medir el teclado.
     3. Desplazamiento manual: primero scroll de los contenedores y
        de la ventana; si el campo sigue tapado (layouts fijos),
        se aplica un translateY al contenedor de la vista activa,
        que se revierte al cerrar el teclado.

   Además notifica a MIT App Inventor vía WebViewString:
     KEYBOARD_SHOW / KEYBOARD_HIDE
   para que los bloques puedan reaccionar si se desea.
   ═══════════════════════════════════════════════════════════════ */
(function () {
  "use strict";

  var activeEl = null;
  var restoreScrollY = 0;
  var translateTarget = null;
  var appliedTranslate = 0;
  var kbWasVisible = false;
  var timers = [];

  function clearTimers() {
    for (var i = 0; i < timers.length; i++) clearTimeout(timers[i]);
    timers = [];
  }

  function later(fn, ms) {
    timers.push(setTimeout(fn, ms));
  }

  function isFormField(el) {
    return !!(el && el.matches && el.matches("input, textarea, select, [contenteditable='true']"));
  }

  /* ── Medición del teclado ─────────────────────────────────────── */

  function keyboardOverlap() {
    if (window.visualViewport) {
      var vv = window.visualViewport;
      var overlap = Math.round(window.innerHeight - vv.height - vv.offsetTop);
      return Math.max(0, overlap);
    }
    /* Sin VisualViewport (algunas versiones del WebView de App Inventor):
       estimar el teclado como ~40% de la altura mientras haya un campo
       enfocado. Solo dentro de MIT; en escritorio no molesta porque
       ahí sí existe visualViewport o no hay teclado. */
    if (typeof APP !== "undefined" && APP.isMIT && APP.isMIT()) {
      return Math.round(window.innerHeight * 0.4);
    }
    return 0;
  }

  function notifyMIT(visible) {
    if (visible === kbWasVisible) return;
    kbWasVisible = visible;
    try {
      if (typeof APP !== "undefined" && APP.enviarMIT) {
        APP.enviarMIT(visible ? "KEYBOARD_SHOW" : "KEYBOARD_HIDE");
      }
    } catch (e) { /* MIT no disponible */ }
  }

  /* ── Capa 3a: desplazar contenedores con scroll ───────────────── */

  function scrollParentsBy(el, delta) {
    var node = el.parentElement;
    while (node && node !== document.body) {
      var oy = window.getComputedStyle(node).overflowY;
      if (oy === "auto" || oy === "scroll" || oy === "overlay") {
        node.scrollTop += delta;
      }
      node = node.parentElement;
    }
    window.scrollBy(0, delta);
  }

  /* ── Capa 3b: trasladar la vista activa (layouts fijos) ───────── */

  /* Contenedor a trasladar: si el campo está dentro de un panel anclado
     al fondo (tarjeta "¿A dónde vamos?", panel del conductor), se mueve
     el panel completo para que quede íntegramente sobre el teclado.
     En cualquier otro caso, se traslada la vista activa. */
  function pickTranslateTarget() {
    var el = activeEl;
    if (el && el.closest) {
      var panel = el.closest(".map-ui, .driver-panel");
      if (panel) return panel;
      var view = el.closest(".view");
      if (view) return view;
    }
    return document.body;
  }

  function translateView(totalDelta) {
    var target = pickTranslateTarget();
    if (translateTarget && translateTarget !== target) resetTranslate();
    translateTarget = target;
    appliedTranslate = Math.max(0, Math.round(totalDelta));
    target.style.transition = "transform 0.2s ease-out";
    target.style.transform = "translateY(-" + appliedTranslate + "px)";
  }

  function resetTranslate() {
    if (translateTarget) {
      translateTarget.style.transform = "";
      translateTarget = null;
    }
    appliedTranslate = 0;
  }

  /* ── Núcleo: garantizar visibilidad del campo activo ──────────── */

  function ensureVisible() {
    if (!activeEl || !activeEl.isConnected) return;

    notifyMIT(keyboardOverlap() > 60);

    var margin = 16;
    var topLimit = 8;

    /* Pasada 1: scroll nativo de contenedores / ventana. */
    var rect = activeEl.getBoundingClientRect();
    var limit = window.innerHeight - keyboardOverlap() - margin;
    if (rect.bottom > limit) {
      scrollParentsBy(activeEl, rect.bottom - limit);
    } else if (rect.top < topLimit) {
      scrollParentsBy(activeEl, -(topLimit - rect.top));
    }

    /* Pasada 2 (reintento tras el scroll): si sigue tapado —típico en
       contenedores position:fixed del WebViewer— aplicar traslación. */
    later(function () {
      if (!activeEl || !activeEl.isConnected) return;
      var r = activeEl.getBoundingClientRect();
      var lim = window.innerHeight - keyboardOverlap() - margin;

      if (r.bottom > lim) {
        translateView(appliedTranslate + (r.bottom - lim));
      } else if (r.top < topLimit && appliedTranslate > 0) {
        translateView(appliedTranslate - (topLimit - r.top));
      } else if (appliedTranslate > 0) {
        /* Sobra traslación: reducirla gradualmente. */
        var excess = Math.min(appliedTranslate, lim - r.bottom);
        if (excess > 2) translateView(appliedTranslate - excess);
      }
    }, 120);
  }

  function scheduleChecks() {
    clearTimers();
    /* El teclado tarda en aparecer y animar: varios reintentos. */
    later(ensureVisible, 150);
    later(ensureVisible, 300);
    later(ensureVisible, 500);
    later(ensureVisible, 750);
  }

  function restorePosition() {
    resetTranslate();
    later(function () {
      if (activeEl) return; /* saltó directamente a otro campo */
      window.scrollTo(0, restoreScrollY);
      later(function () {
        if (!activeEl) window.scrollTo(0, restoreScrollY);
      }, 200);
    }, 120);
  }

  /* ── Eventos ──────────────────────────────────────────────────── */

  document.addEventListener("focusin", function (e) {
    if (!isFormField(e.target)) return;
    activeEl = e.target;
    restoreScrollY = window.scrollY || window.pageYOffset || 0;
    scheduleChecks();
  });

  document.addEventListener("focusout", function (e) {
    if (activeEl !== e.target) return;
    activeEl = null;
    clearTimers();
    notifyMIT(false);
    restorePosition();
  });

  if (window.visualViewport) {
    var onVVChange = function () {
      var overlap = keyboardOverlap();
      notifyMIT(overlap > 60);
      if (activeEl) {
        if (overlap <= 5) {
          /* Teclado cerrado. */
          resetTranslate();
          scheduleChecks();
        } else {
          scheduleChecks();
        }
      } else if (overlap <= 5) {
        /* Teclado cerrado sin blur registrado (botón "atrás" del sistema). */
        later(function () {
          if (!activeEl && !isFormField(document.activeElement)) {
            resetTranslate();
            window.scrollTo(0, restoreScrollY);
          }
        }, 100);
      }
    };
    window.visualViewport.addEventListener("resize", onVVChange);
    window.visualViewport.addEventListener("scroll", onVVChange);
  }

  /* Respaldo: algunos WebViews enfocan sin disparar focusin en el orden
     esperado, o hacen scroll "fantasma" (iOS empuja la página). */
  document.addEventListener("scroll", function () {
    if (!activeEl && document.activeElement && isFormField(document.activeElement)) {
      activeEl = document.activeElement;
      scheduleChecks();
    }
  }, true);

  window.addEventListener("resize", function () {
    if (activeEl) scheduleChecks();
  });
})();
