Object.assign(APP, {
  isMIT() {
    return typeof window.AppInventor !== 'undefined';
  },

  enviarMIT(mensaje) {
    try {
      if (window.AppInventor) {
        window.AppInventor.setWebViewString(mensaje);
      }
    } catch (e) { /* MIT no disponible */ }
  }
});
