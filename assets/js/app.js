Object.assign(APP, {
  init() {
    this._bindPhotoInput();
    this._startMITPhotoPoller();
    this._startMITLocationPoller();
    this._listenRides();
    this._listenUsers();
    this._setupRealtimeAuth();
    let hash = window.location.hash.replace('#', '') || 'landing';
    const session = this.getSession();
    if (session && (hash === 'landing' || hash === 'login' || hash === 'register')) {
      hash = session.role === 'driver' ? 'driver' : 'passenger';
    }
    this.mostrarVista(hash);
  },

  /* Re-conecta las escuchas en tiempo real de Firestore en cuanto Firebase
     Auth queda disponible. Esto es clave para la sincronización entre
     dispositivos: si la escucha se intentó antes de autenticarse (y las
     reglas de Firestore exigen auth), el primer intento falla y queda
     liberado para reintentarse aquí, sin recargar la página. */
  _setupRealtimeAuth() {
    if (!this.fbReady() || !firebase.auth || typeof firebase.auth().onAuthStateChanged !== 'function') return;
    let hadUser = false;
    firebase.auth().onAuthStateChanged(user => {
      if (user && !hadUser) {
        this._listenRides();
        this._listenUsers();
      }
      hadUser = !!user;
    });
  },

  /* Fuerza la (re)conexión de las escuchas en tiempo real. Se invoca tras un
     inicio o registro exitoso para garantizar que el usuario reciba y envíe
     actualizaciones de viajes al instante, incluso en dispositivos nuevos. */
  ensureRealtime() {
    this._listenRides();
    this._listenUsers();
  }
});

APP.restoreSessionFromUrl();
APP.init();