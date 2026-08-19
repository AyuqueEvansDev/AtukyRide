Object.assign(APP, {
  init() {
    this._bindPhotoInput();
    this._startMITPhotoPoller();
    this._startMITLocationPoller();
    this._listenRides();
    this._listenUsers();
    let hash = window.location.hash.replace('#', '') || 'landing';
    const session = this.getSession();
    if (session && (hash === 'landing' || hash === 'login' || hash === 'register')) {
      hash = session.role === 'driver' ? 'driver' : 'passenger';
    }
    this.mostrarVista(hash);
  }
});

APP.restoreSessionFromUrl();
APP.init();