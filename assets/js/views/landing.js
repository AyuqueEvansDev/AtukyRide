Object.assign(APP, {
  _activateLandingView() {
    const session = this.getSession();
    const target = session && (session.role === 'driver' ? 'driver' : 'passenger');
    const html = target
      ? `Ya has iniciado sesión. <a href="#" data-view="${target}" class="underline font-semibold">Ir a la app</a> o <a href="#" data-view="login" class="underline font-semibold">cambiar de cuenta</a>.`
      : '';
    this._updateSessionBanner('landing', 'landing-banner', html);
  }
});