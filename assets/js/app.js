Object.assign(APP, {
  init() {
    this._bindPhotoInput();
    this._startMITPhotoPoller();
    this._startMITLocationPoller();
    this._listenRides();
    this._listenUsers();
    this._setupRealtimeAuth();
    this._setupLocalSync();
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
    let settled = false;
    const session = this.getSession();
    if (session) {
      /* Si hay sesión local pero Firebase Auth no se restaura (desincronía
         típica: sesión en localStorage sin sesión real de Firebase), las
         reglas deniegan todo porque request.auth es null. Forzamos volver al
         login para garantizar una sesión de Firebase Auth válida. */
      setTimeout(() => {
        if (!settled && !firebase.auth().currentUser) {
          this._toast('Tu sesión no está validada en el servidor. Inicia sesión de nuevo.');
          this.logout();
        }
      }, 2500);
    }
    firebase.auth().onAuthStateChanged(user => {
      settled = true;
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
  },

  /* Respaldo de sincronización LOCAL entre pestañas del mismo navegador/dispositivo.
     No reemplaza Firestore (que es lo que sincroniza dispositivos diferentes),
     pero permite verificar la lógica de estados abriendo usuario y conductor en
     dos pestañas del mismo equipo cuando Firestore aún no está configurado. */
  _setupLocalSync() {
    if (this._localSyncAttached) return;
    this._localSyncAttached = true;
    window.addEventListener('storage', e => {
      if (e.key === APP.RIDES_KEY) {
        APP._ridesCache = APP._get(APP.RIDES_KEY, []);
        APP._onRidesChanged();
      } else if (e.key === APP.STORAGE_KEY) {
        APP._usersCache = APP._get(APP.STORAGE_KEY, []);
        APP._onUsersChanged();
      }
    });
  }
});

APP.restoreSessionFromUrl();
APP.init();