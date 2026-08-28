Object.assign(APP, {
  fbReady() {
    return typeof firebase !== 'undefined'
      && typeof firebaseConfig !== 'undefined'
      && firebaseConfig.apiKey
      && firebaseConfig.apiKey !== 'TU_API_KEY';
  },

  /* Firestore requiere un usuario autenticado (request.auth) para aplicar las
     reglas de seguridad. Este helper garantiza que no se consulten ni escriban
     datos en Firestore hasta que Firebase Auth haya restaurado la sesión,
     evitando el error "Missing or insufficient permissions" que se producía al
     disparar onSnapshot/sets antes de tener request.auth poblado. */
  fsUserReady() {
    return this.fbReady()
      && typeof firebase.auth === 'function'
      && !!firebase.auth().currentUser;
  },

  _normalizePhone(phone) {
    let n = String(phone || '').trim().replace(/[\s\-().]/g, '');
    if (n.startsWith('+51')) n = n.slice(3);
    else if (/^51\d{7,9}$/.test(n)) n = n.slice(2);
    if (/^\d{7,9}$/.test(n)) return '+51 ' + n;
    return null;
  },

  _fbErrorMessage(err) {
    const map = {
      'auth/email-already-in-use': 'Este correo ya está registrado.',
      'auth/invalid-email': 'El correo electrónico no es válido.',
      'auth/weak-password': 'La contraseña debe tener al menos 6 caracteres.',
      'auth/user-not-found': 'Correo o contraseña incorrectos.',
      'auth/wrong-password': 'Correo o contraseña incorrectos.',
      'auth/too-many-requests': 'Demasiados intentos. Inténtalo más tarde.',
      'auth/network-request-failed': 'Error de conexión. Revisa tu internet.'
    };
    return map[err && err.code] || (err && err.message ? err.message : 'Ocurrió un error inesperado.');
  },

  getSession() {
    return this._get(this.SESSION_KEY, null);
  },

  saveSession(email, role, uid) {
    this._set(this.SESSION_KEY, {
      email, role, uid: uid || null, timestamp: Date.now()
    });
    this.enviarMIT('SESSION|' + email + '|' + role + '|' + (uid || ''));
  },

  clearSession() {
    this._remove(this.SESSION_KEY);
    this.enviarMIT('SESSION_CLEARED');
  },

  restoreSessionFromUrl() {
    const email = this.getUrlParam('session');
    const role = this.getUrlParam('role');
    const uid = this.getUrlParam('uid') || '';
    if (email && role && !this.getSession()) {
      this.saveSession(email, role, uid);
      try {
        const url = new URL(window.location);
        url.searchParams.delete('session');
        url.searchParams.delete('role');
        url.searchParams.delete('uid');
        window.history.replaceState({}, '', url);
      } catch (e) { /* limpieza de URL no crítica */ }
    }
  },

  async register(name, email, phone, password, role, car) {
    try {
      const cred = await firebase.auth().createUserWithEmailAndPassword(email, password);
      const uid = cred.user.uid;
      const user = {
        uid, name, email, phone, role,
        created: Date.now()
      };
      if (role === 'driver') {
        user.available = true;
        user.car = (car && (car.model || car.color || car.plate))
          ? { model: car.model || '', color: car.color || '', plate: car.plate || '' }
          : { model: '', color: '', plate: '' };
        user.rating = 5.0;
        user.rides = 0;
        user.location = null;
      }
      this._upsertUser(user);
      this.saveSession(email, role, uid);
      this.enviarMIT('REGISTER_OK');
      this.ensureRealtime();
      return { success: true, user };
    } catch (e) {
      this.enviarMIT('REGISTER_ERROR');
      return { success: false, error: this._fbErrorMessage(e) };
    }
  },

  async login(email, password) {
    try {
      const cred = await firebase.auth().signInWithEmailAndPassword(email, password);
      const uid = cred.user.uid;
      let user = this.getUsers().find(u => u.uid === uid);
      if (!user && this.fsUserReady()) {
        try {
          const snap = await this._usersDb().doc(uid).get();
          if (snap.exists) user = snap.data();
        } catch (e) { /* lectura Firestore como respaldo */ }
      }
      if (!user) {
        user = {
          uid, name: cred.user.displayName || email.split('@')[0],
          email, phone: '', role: 'user', created: Date.now()
        };
        this._upsertUser(user);
      } else if (user.uid !== uid) {
        user.uid = uid;
        this._upsertUser(user);
      }
      this.saveSession(email, user.role, uid);
      const roleLabel = user.role === 'driver' ? 'driver' : 'passenger';
      this.enviarMIT('LOGIN_OK|' + roleLabel);
      this.ensureRealtime();
      return { success: true, user };
    } catch (e) {
      this.enviarMIT('LOGIN_ERROR');
      return { success: false, error: this._fbErrorMessage(e) };
    }
  },

  logout() {
    const session = this.getSession();
    if (session && session.role === 'driver') {
      this.setDriverAvailable(session.email, false);
    }
    const viewEl = document.getElementById('view-' + (this._currentView || ''));
    if (viewEl) viewEl.classList.add('view-fade-out');
    setTimeout(() => this._doLogout(), 300);
  },

  _doLogout() {
    this.clearSession();
    if (typeof firebase !== 'undefined' && firebase.auth && typeof firebase.auth().signOut === 'function') {
      firebase.auth().signOut().catch(() => {});
    }
    this._clearSessionData();
    this.navegar('login.html', 'LOGOUT');
  },

  _clearSessionData() {
    this._remove(this.ACTIVE_RIDE_KEY);
    if (this._passengerResetUI) this._passengerResetUI();
    if (this._drv) {
      this._drv.activeRideId = null;
      this._drv.available = true;
    }
  },

  getCurrentUser() {
    const session = this.getSession();
    if (!session) return null;
    const users = this.getUsers();
    let user = users.find(u => u.email === session.email);
    if (!user && typeof firebase !== 'undefined' && firebase.auth && firebase.auth().currentUser) {
      const cu = firebase.auth().currentUser;
      if (cu.email === session.email) {
        user = {
          uid: cu.uid, name: cu.displayName || session.email.split('@')[0],
          email: cu.email, phone: '', role: session.role || 'user', created: Date.now()
        };
        this._upsertUser(user);
      }
    }
    /* Respaldo anti-bloqueo: si hay sesión válida pero el perfil todavía
       no está disponible (Firebase restaurando la sesión de forma asíncrona,
       Firestore sincronizando o almacenamiento no persistente), se reconstruye
       un usuario mínimo desde la sesión para que la navegación continúe
       en lugar de rebotar infinitamente a la pantalla de login. */
    if (!user) {
      user = {
        uid: session.uid || null,
        name: String(session.email || '').split('@')[0] || 'Usuario',
        email: session.email,
        phone: '',
        role: session.role || 'user',
        created: session.timestamp || Date.now()
      };
      this._upsertUser(user);
    }
    return user;
  },

  requireAuth() {
    const user = this.getCurrentUser();
    if (!user) {
      this.navegar('login.html', 'SESSION_EXPIRED');
      return null;
    }
    return user;
  },

  requireRole(role) {
    const user = this.requireAuth();
    if (!user) return null;
    if (user.role !== role) {
      /* Redirección por rol usando vistas de la SPA (no URLs): evita el
         early-return silencioso cuando la vista destino ya está activa. */
      const view = user.role === 'driver' ? 'driver' : 'passenger';
      if (this._currentView !== view) this.mostrarVista(view);
      return null;
    }
    return user;
  }
});
