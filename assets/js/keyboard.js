/* ═══════════════════════════════════════════════════════════════
   KEYBOARD: ajuste automático de pantalla ante el teclado virtual.
   Se aplica globalmente a TODOS los inputs/textarea/select y a
   TODAS las vistas del proyecto. Cuando el teclado aparece, el
   campo activo se desplaza a una zona visible; al cerrarse, la
   página vuelve a su posición original.
   ═══════════════════════════════════════════════════════════════ */
(function () {
  "use strict";

  var activeEl = null;
  var restoreScrollY = 0;
  var timers = [];

  function clearTimers() {
    for (var i = 0; i < timers.length; i++) clearTimeout(timers[i]);
    timers = [];
  }

  function later(fn, ms) {
    timers.push(setTimeout(fn, ms));
  }

  /* Borde inferior realmente visible (por encima del teclado). */
  function visibleBottom() {
    if (window.visualViewport) {
      return window.visualViewport.height + window.visualViewport.offsetTop;
    }
    return window.innerHeight;
  }

  /* Asegura que el campo activo quede dentro del área visible,
     con margen para que su etiqueta también se vea. */
  function ensureVisible() {
    if (!activeEl || !activeEl.isConnected) return;
    var rect = activeEl.getBoundingClientRect();
    var bottomLimit = visibleBottom() - 16;
    var topLimit = 8;

    if (rect.bottom > bottomLimit || rect.top < topLimit) {
      try {
        activeEl.scrollIntoView({
          block: "center",
          behavior: "smooth"
        });
      } catch (err) {
        activeEl.scrollIntoView(true);
      }
      /* Reintento: el scrollIntoView puede quedar corto si el
         contenedor tiene scroll propio o el teclado sigue animando. */
      later(function () {
        if (!activeEl || !activeEl.isConnected) return;
        var r2 = activeEl.getBoundingClientRect();
        var limit = visibleBottom() - 16;
        if (r2.bottom > limit || r2.top < topLimit) {
          var delta = r2.bottom > limit ? (r2.bottom - limit) : (topLimit - r2.top);
          window.scrollBy(0, delta);
          var scroller = getScrollParent(activeEl);
          if (scroller && scroller !== document.body && scroller !== document.documentElement) {
            scroller.scrollTop += delta;
          }
        }
      }, 120);
    }
  }

  function getScrollParent(el) {
    var node = el.parentElement;
    while (node && node !== document.body) {
      var style = window.getComputedStyle(node);
      var oy = style.overflowY;
      if ((oy === "auto" || oy === "scroll" || oy === "overlay") && node.scrollHeight > node.clientHeight) {
        return node;
      }
      node = node.parentElement;
    }
    return null;
  }

  function isFormField(el) {
    return !!(el && el.matches && el.matches("input, textarea, select, [contenteditable='true']"));
  }

  document.addEventListener("focusin", function (e) {
    var t = e.target;
    if (!isFormField(t)) return;
    clearTimers();
    activeEl = t;
    restoreScrollY = window.scrollY || window.pageYOffset || 0;
    /* El teclado tarda en aparecer y animar el layout: reintentos. */
    later(ensureVisible, 250);
    later(ensureVisible, 450);
    later(ensureVisible, 700);
  });

  document.addEventListener("focusout", function (e) {
    if (activeEl === e.target) {
      activeEl = null;
      clearTimers();
      /* Al cerrar el teclado, devolver la página a su posición. */
      later(function () {
        if (activeEl) return; /* saltó a otro campo */
        window.scrollTo(0, restoreScrollY);
        if (window.visualViewport) {
          later(function () { if (!activeEl) window.scrollTo(0, restoreScrollY); }, 200);
        }
      }, 150);
    }
  });

  if (window.visualViewport) {
    window.visualViewport.addEventListener("resize", function () {
      if (activeEl) {
        clearTimers();
        later(ensureVisible, 60);
        later(ensureVisible, 220);
      } else {
        /* Teclado cerrado sin blur registrado (p. ej. botón del sistema). */
        later(function () {
          if (!activeEl && !isFormField(document.activeElement)) {
            window.scrollTo(0, restoreScrollY);
          }
        }, 100);
      }
    });
  }

  /* Evita que el navegador haga scroll "fantasma" al enfocar campos
     dentro de overlays fijos (iOS empuja la página hacia arriba). */
  document.addEventListener("scroll", function () {
    if (!activeEl && document.activeElement && isFormField(document.activeElement)) {
      activeEl = document.activeElement;
      later(ensureVisible, 60);
    }
  }, true);
})();
