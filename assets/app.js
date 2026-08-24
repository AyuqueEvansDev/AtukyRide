const APP = {
  STORAGE_KEY: 'chasquimoto_users',
  SESSION_KEY: 'chasquimoto_session',
  RIDES_KEY: 'chasquimoto_rides',

  /* ─── MIT App Inventor communication ─── */

  isMIT() {
    return typeof window.AppInventor !== 'undefined';
  },

  enviarMIT(mensaje) {
    try {
      if (window.AppInventor) {
        window.AppInventor.setWebViewString(mensaje);
      }
    } catch (e) { /* MIT not available */ }
  },

  navegar(url, mensajeMIT) {
    if (this.isMIT()) {
      if (mensajeMIT) this.enviarMIT(mensajeMIT);
      this.mostrarVista(this._urlToView(url));
    } else {
      this.mostrarVista(this._urlToView(url));
    }
  },

  _urlToView(url) {
    const page = url.split('?')[0].split('/').pop().split('.')[0];
    const map = { index: 'landing', login: 'login', registro: 'register', principal: 'passenger', conductor: 'driver' };
    return map[page] || 'landing';
  },

  /* ─── SPA View system ─── */

  _viewReady: {},
  _currentView: null,

  mostrarVista(nombre) {
    if (this._currentView === nombre) return;
    const prev = this._currentView;
    this._currentView = nombre;

    document.querySelectorAll('.view').forEach(v => v.classList.add('hidden'));
    const el = document.getElementById('view-' + nombre);
    if (el) el.classList.remove('hidden');

    if (!this._viewReady[nombre]) {
      this._viewReady[nombre] = true;
      const fn = this['_setup' + nombre.charAt(0).toUpperCase() + nombre.slice(1) + 'View'];
      if (fn) fn.call(this);
    }

    const fnAct = this['_activate' + nombre.charAt(0).toUpperCase() + nombre.slice(1) + 'View'];
    if (fnAct) fnAct.call(this);

    this.enviarMIT('VIEW|' + nombre.toUpperCase());
    window.location.hash = nombre;
  },

  /* ─── Cross-navigation storage (localStorage + window.name fallback) ─── */

  _localStorage() {
    try {
      if (typeof localStorage === 'object' && localStorage !== null) return localStorage;
    } catch (e) { /* localStorage blocked (MIT WebViewer) */ }
    return null;
  },

  _memStore: {},

  _get(key, defaultVal) {
    const store = this._localStorage();
    if (store) {
      try {
        const val = store.getItem(key);
        if (val !== null) return JSON.parse(val);
      } catch (e) { /* malformed JSON */ }
    }
    const name = this._readName();
    if (name && key in name) return name[key];
    if (key in this._memStore) return this._memStore[key];
    return defaultVal;
  },

  _set(key, value) {
    const store = this._localStorage();
    if (store) {
      try { store.setItem(key, JSON.stringify(value)); } catch (e) { /* quota/blocked */ }
    }
    this._memStore[key] = value;
    this._writeName(key, value);
  },

  _remove(key) {
    const store = this._localStorage();
    if (store) {
      try { store.removeItem(key); } catch (e) { /* blocked */ }
    }
    delete this._memStore[key];
    this._deleteName(key);
  },

  _readName() {
    try {
      const all = JSON.parse(window.name || '{}');
      return (all && typeof all === 'object') ? all : null;
    } catch (e) { return null; }
  },

  _writeName(key, value) {
    try {
      let all = JSON.parse(window.name || '{}');
      if (!all || typeof all !== 'object') all = {};
      all[key] = value;
      window.name = JSON.stringify(all);
    } catch (e) { /* window.name not available */ }
  },

  _deleteName(key) {
    try {
      const all = JSON.parse(window.name || '{}');
      if (all && typeof all === 'object') {
        delete all[key];
        window.name = JSON.stringify(all);
      }
    } catch (e) { /* window.name not available */ }
  },

  getUrlParam(name) {
    return new URLSearchParams(window.location.search).get(name);
  },

  /* ─── Auth ─── */

  _usersCache: null,
  _usersListenerAttached: false,

  fsReady() {
    return this.fbReady() && typeof firebase.firestore === 'function';
  },

  _usersDb() {
    return firebase.firestore().collection('users');
  },

  getUsers() {
    if (this._usersCache) return this._usersCache;
    this._usersCache = this._get(this.STORAGE_KEY, []);
    return this._usersCache;
  },

  saveUsers(users) {
    this._usersCache = users;
    this._set(this.STORAGE_KEY, users);
    if (this.fsReady()) {
      const current = firebase.auth().currentUser;
      const me = current && users.find(u => u.uid === current.uid);
      if (me) this._usersDb().doc(me.uid).set(me).catch(() => {});
    }
  },

  _listenUsers() {
    if (!this.fsReady() || this._usersListenerAttached) return;
    this._usersListenerAttached = true;
    this._usersDb().onSnapshot(
      snap => {
        const remote = [];
        snap.forEach(doc => {
          let d = doc.data();
          const prev = (this._usersCache || []).find(u => u.uid === d.uid || (u.email && u.email === d.email));
          if (prev) {
            d = Object.assign({}, d);
            if (!d.phone && prev.phone) d.phone = prev.phone;
            if (prev.photo && !d.photo) d.photo = prev.photo;
            if (prev.car) {
              const rc = d.car || {};
              d.car = {
                model: rc.model || prev.car.model || '',
                color: rc.color || prev.car.color || '',
                plate: rc.plate || prev.car.plate || ''
              };
            }
          }
          remote.push(d);
        });
        this._usersCache = remote;
        this._set(this.STORAGE_KEY, remote);
        this._onUsersChanged();
      },
      err => {
        if (err && err.code === 'permission-denied') {
          console.warn('Firestore: revisa las reglas de seguridad (se requiere auth).');
        }
      }
    );
  },

  _onUsersChanged() {
    const view = this._currentView;
    const user = this.getCurrentUser();
    if (!user) return;
    if (view === 'driver' || view === 'passenger') {
      const avatar = document.getElementById(view === 'driver' ? 'drv-avatar-btn' : 'pass-avatar-btn');
      const dropName = document.getElementById(view === 'driver' ? 'drv-drop-name' : 'pass-drop-name');
      const dropEmail = document.getElementById(view === 'driver' ? 'drv-drop-email' : 'pass-drop-email');
      if (avatar) avatar.textContent = user.name.split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2);
      if (dropName) dropName.textContent = user.name;
      if (dropEmail) dropEmail.textContent = user.email;
    }
    if (view === 'driver') {
      const d = APP._drv;
      if (d && !d.activeRideId && d.available) this._driverLoadRequests();
      if (d && !d.map) this._driverInitMap();
    }
    if (view === 'passenger') {
      const p = APP._pass;
      if (p && !p.map) this._passengerGetLocation();
    }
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
      } catch (e) { /* URL cleanup not critical */ }
    }
  },

  /* ─── Firebase Auth helpers ─── */

  fbReady() {
    return typeof firebase !== 'undefined'
      && typeof firebaseConfig !== 'undefined'
      && firebaseConfig.apiKey
      && firebaseConfig.apiKey !== 'TU_API_KEY';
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
      return { success: true, user };
    } catch (e) {
      this.enviarMIT('REGISTER_ERROR');
      return { success: false, error: this._fbErrorMessage(e) };
    }
  },

  _upsertUser(user) {
    const users = this.getUsers();
    const i = users.findIndex(u => u.uid === user.uid || (u.email && u.email === user.email));
    if (i >= 0) users[i] = user;
    else users.push(user);
    this.saveUsers(users);
  },

  async login(email, password) {
    try {
      const cred = await firebase.auth().signInWithEmailAndPassword(email, password);
      const uid = cred.user.uid;
      let user = this.getUsers().find(u => u.uid === uid);
      if (!user && this.fsReady()) {
        try {
          const snap = await this._usersDb().doc(uid).get();
          if (snap.exists) user = snap.data();
        } catch (e) { /* Firestore read fallback */ }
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
    this.clearSession();
    firebase.auth().signOut().catch(() => {});
    this.navegar('login.html', 'LOGOUT');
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
    return user || null;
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
      const target = user.role === 'driver' ? 'conductor.html' : 'principal.html';
      if (!window.location.pathname.endsWith(target)) {
        this.navegar(target, null);
      }
      return null;
    }
    return user;
  },

  /* ─── Drivers ─── */

  setDriverAvailable(email, available) {
    const users = this.getUsers();
    const driver = users.find(u => u.email === email);
    if (driver) {
      driver.available = available;
      this.saveUsers(users);
    }
  },

  updateDriverLocation(email, lat, lng) {
    const users = this.getUsers();
    const driver = users.find(u => u.email === email);
    if (driver) {
      driver.location = { lat, lng };
      this.saveUsers(users);
    }
  },

  getDriverByEmail(email) {
    return this.getUsers().find(u => u.email === email && u.role === 'driver');
  },

  /* ─── Rides ─── */

  _ridesCache: null,
  _ridesListenerAttached: false,

  dbReady() {
    return this.fbReady() && typeof firebase.database === 'function';
  },

  _ridesDb() {
    return firebase.database().ref('rides');
  },

  getRides() {
    if (this._ridesCache) return this._ridesCache;
    this._ridesCache = this._get(this.RIDES_KEY, []);
    return this._ridesCache;
  },

  saveRides(rides) {
    this._ridesCache = rides;
    this._set(this.RIDES_KEY, rides);
    if (this.dbReady()) {
      rides.forEach(r => {
        if (r && r.id) {
          this._ridesDb().child(r.id).set(r).catch(() => {});
        }
      });
    }
  },

  _listenRides() {
    if (!this.dbReady() || this._ridesListenerAttached) return;
    this._ridesListenerAttached = true;
    this._ridesDb().on('value', snap => {
      const data = snap.val();
      const remote = [];
      if (data) {
        Object.keys(data).forEach(k => { if (data[k]) remote.push(data[k]); });
      }
      this._ridesCache = remote;
      this._set(this.RIDES_KEY, remote);
      this._onRidesChanged();
    });
  },

  _onRidesChanged() {
    const view = this._currentView;
    const user = this.getCurrentUser();
    if (view === 'driver') {
      const d = APP._drv;
      if (!d) return;
      const prevId = d.activeRideId;
      if (user) {
        const active = this.getActiveRideForDriver(user.email);
        d.activeRideId = active ? active.id : null;
      }
      const ride = d.activeRideId
        ? this.getRides().find(r => r.id === d.activeRideId)
        : (prevId ? this.getRides().find(r => r.id === prevId) : null);
      if (ride) {
        this._driverCheckActiveRide(ride.id);
      } else if (d.available) {
        this._driverLoadRequests();
      }
    } else if (view === 'passenger') {
      const p = APP._pass;
      if (!p) return;
      const prevId = p.rideId;
      if (user) {
        const active = this.getActiveRideForUser(user.email);
        p.rideId = active ? active.id : null;
      }
      const ride = p.rideId
        ? this.getRides().find(r => r.id === p.rideId)
        : (prevId ? this.getRides().find(r => r.id === prevId) : null);
      if (ride) {
        this._passengerCheckRideStatus(ride);
      } else if (prevId) {
        this._passengerResetUI();
      }
    }
  },

  getActiveRideForUser(email) {
    if (!email) return null;
    const rides = this.getRides().filter(r =>
      r && r.userEmail === email &&
      ['searching', 'accepted', 'arrived', 'in_progress'].includes(r.status)
    ).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    return rides[0] || null;
  },

  getActiveRideForDriver(email) {
    if (!email) return null;
    const rides = this.getRides().filter(r =>
      r && r.driverEmail === email &&
      ['accepted', 'arrived', 'in_progress'].includes(r.status)
    ).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    return rides[0] || null;
  },

  _driverCheckActiveRide(rideId) {
    const d = APP._drv;
    const ride = this.getRides().find(r => r.id === rideId);
    if (!ride) return;
    if (ride.status === 'accepted') {
      this._driverShowActiveRide(ride);
    } else if (ride.status === 'arrived') {
      const userName = ride.userName || 'Usuario';
      const initials = userName.split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2);
      this._driverShowArrivedView(ride, userName, initials);
    } else if (ride.status === 'in_progress') {
      const userName = ride.userName || 'Usuario';
      const initials = userName.split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2);
      this._driverShowTripInProgress(ride, userName, initials);
    } else if (ride.status === 'completed' && d.activeRideId) {
      d.activeRideId = null;
      this._driverShowCompletedView();
    } else if (ride.status === 'cancelled' && d.activeRideId) {
      const wasDriver = ride.cancelledBy === 'driver';
      d.activeRideId = null;
      this._driverShowCancelledView(ride, wasDriver);
    }
  },

  createRide(userEmail, fromName, toName, fromCoords, toCoords) {
    const user = this.getCurrentUser();
    const rides = this.getRides();
    const ride = {
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      userEmail,
      userName: user ? user.name : '',
      fromName, toName,
      fromLat: fromCoords[0], fromLng: fromCoords[1],
      toLat: toCoords[0], toLng: toCoords[1],
      status: 'searching',
      createdAt: Date.now(),
      acceptedAt: null,
      arrivedAt: null,
      startedAt: null,
      completedAt: null,
      driverLocation: null
    };
    rides.push(ride);
    this.saveRides(rides);
    return ride;
  },

  driverArrived(rideId) {
    const rides = this.getRides();
    const ride = rides.find(r => r.id === rideId);
    if (!ride) return null;
    ride.status = 'arrived';
    ride.arrivedAt = Date.now();
    this.saveRides(rides);
    return ride;
  },

  startTrip(rideId) {
    const rides = this.getRides();
    const ride = rides.find(r => r.id === rideId);
    if (!ride) return null;
    ride.status = 'in_progress';
    ride.startedAt = Date.now();
    this.saveRides(rides);
    return ride;
  },

  completeTrip(rideId) {
    const rides = this.getRides();
    const ride = rides.find(r => r.id === rideId);
    if (!ride) return null;
    ride.status = 'completed';
    ride.completedAt = Date.now();
    this.saveRides(rides);

    if (ride.driverEmail) {
      const users = this.getUsers();
      const driver = users.find(u => u.email === ride.driverEmail);
      if (driver) {
        driver.available = true;
        driver.rides++;
        this.saveUsers(users);
      }
    }

    return ride;
  },

  cancelRide(rideId, byRole) {
    const rides = this.getRides();
    const ride = rides.find(r => r.id === rideId);
    if (!ride) return null;
    if (ride.status === 'completed' || ride.status === 'cancelled') return ride;

    ride.status = 'cancelled';
    ride.cancelledBy = byRole;
    ride.cancelledAt = Date.now();
    this.saveRides(rides);

    if (ride.driverEmail) {
      const users = this.getUsers();
      const driver = users.find(u => u.email === ride.driverEmail);
      if (driver) {
        driver.available = true;
        this.saveUsers(users);
      }
    }

    this.enviarMIT('RIDE_CANCELLED|' + byRole);
    return ride;
  },

  getPendingRidesForDrivers() {
    return this.getRides().filter(r => r.status === 'searching');
  },

  /* ══════════════════════════════════════════════════════════════
     VIEW: LANDING
     ══════════════════════════════════════════════════════════════ */

  _activateLandingView() {
    const session = this.getSession();
    let banner = document.getElementById('landing-banner');
    if (session) {
      if (!banner) {
        banner = document.createElement('div');
        banner.id = 'landing-banner';
        banner.className = 'fixed top-0 left-0 right-0 z-50 bg-[#e8f5e9] text-[#2e7d32] text-sm text-center py-2 px-4 font-medium';
        banner.addEventListener('click', (e) => {
          const link = e.target.closest('[data-view]');
          if (link) this.mostrarVista(link.dataset.view);
        });
        document.getElementById('view-landing').prepend(banner);
      }
      const target = session.role === 'driver' ? 'driver' : 'passenger';
      banner.innerHTML = `Ya has iniciado sesión. <a href="#" data-view="${target}" class="underline font-semibold">Ir a la app</a> o <a href="#" data-view="login" class="underline font-semibold">cambiar de cuenta</a>.`;
      banner.classList.remove('hidden');
    } else if (banner) {
      banner.classList.add('hidden');
    }
  },

  /* ══════════════════════════════════════════════════════════════
     VIEW: LOGIN
     ══════════════════════════════════════════════════════════════ */

  _setupLoginView() {
    const form = document.getElementById('login-form');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const email = document.getElementById('login-email').value;
      const password = document.getElementById('login-password').value;
      const errorEl = document.getElementById('login-error');
      const btn = form.querySelector('button[type="submit"]');
      const btnText = btn.innerHTML;
      this._loginBtnHTML = btnText;

      btn.disabled = true;
      btn.innerHTML = '<span class="material-symbols-outlined animate-spin">progress_activity</span>';
      errorEl.classList.add('hidden');

      const result = await APP.login(email, password);

      if (!result.success) {
        btn.disabled = false;
        btn.innerHTML = btnText;
        errorEl.textContent = result.error;
        errorEl.classList.remove('hidden');
        return;
      }

      const target = result.user.role === 'driver' ? 'driver' : 'passenger';
      setTimeout(() => { APP.mostrarVista(target); }, 800);
    });

    document.querySelectorAll('#view-login input').forEach(input => {
      input.addEventListener('focus', () => {
        const p = input.closest('.relative');
        if (p) p.classList.add('scale-[1.01]');
      });
      input.addEventListener('blur', () => {
        const p = input.closest('.relative');
        if (p) p.classList.remove('scale-[1.01]');
      });
    });
  },

  _activateLoginView() {
    const loginBtn = document.getElementById('login-form').querySelector('button[type="submit"]');
    loginBtn.disabled = false;
    if (this._loginBtnHTML) loginBtn.innerHTML = this._loginBtnHTML;

    const session = this.getSession();
    let banner = document.getElementById('login-banner');
    if (session) {      if (!banner) {
        banner = document.createElement('div');
        banner.id = 'login-banner';
        banner.className = 'fixed top-0 left-0 right-0 z-50 bg-[#e8f5e9] text-[#2e7d32] text-sm text-center py-2 px-4 font-medium';
        banner.addEventListener('click', (e) => {
          const link = e.target.closest('[data-view]');
          if (link) this.mostrarVista(link.dataset.view);
        });
        document.getElementById('view-login').prepend(banner);
      }
      const target = session.role === 'driver' ? 'driver' : 'passenger';
      banner.innerHTML = `Ya has iniciado sesión. <a href="#" data-view="${target}" class="underline font-semibold">Ir a la app</a>`;
      banner.classList.remove('hidden');
    } else if (banner) {
      banner.classList.add('hidden');
    }
    document.getElementById('login-error').classList.add('hidden');
  },

  /* ══════════════════════════════════════════════════════════════
     VIEW: REGISTER
     ══════════════════════════════════════════════════════════════ */

  _setupRegisterView() {
    let selectedRole = 'user';

    document.getElementById('reg-role-user').addEventListener('click', () => {
      selectedRole = 'user';
      this._setRegisterRole('user');
    });

    document.getElementById('reg-role-driver').addEventListener('click', () => {
      selectedRole = 'driver';
      this._setRegisterRole('driver');
    });

    document.getElementById('reg-toggle-pass').addEventListener('click', () => {
      const pass = document.getElementById('reg-password');
      const isPass = pass.type === 'password';
      pass.type = isPass ? 'text' : 'password';
      document.getElementById('reg-toggle-pass').querySelector('span').textContent = isPass ? 'visibility_off' : 'visibility';
    });

    document.querySelectorAll('#view-register input').forEach(input => {
      input.addEventListener('focus', () => {
        const p = input.closest('.relative') || input.parentElement;
        if (p) p.classList.add('scale-[1.01]');
      });
      input.addEventListener('blur', () => {
        const p = input.closest('.relative') || input.parentElement;
        if (p) p.classList.remove('scale-[1.01]');
      });
    });

    document.getElementById('reg-form').addEventListener('submit', async (e) => {
      e.preventDefault();

      const name = document.getElementById('reg-name').value;
      const email = document.getElementById('reg-email').value;
      const phone = document.getElementById('reg-phone').value;
      const password = document.getElementById('reg-password').value;
      const errorEl = document.getElementById('reg-error');
      const successEl = document.getElementById('reg-success');
      const btn = document.getElementById('reg-form').querySelector('button[type="submit"]');
      const btnText = btn.innerHTML;

      errorEl.classList.add('hidden');
      successEl.classList.add('hidden');

      if (!name || !email || !phone || !password) {
        errorEl.textContent = 'Todos los campos son obligatorios.';
        errorEl.classList.remove('hidden');
        return;
      }

      btn.disabled = true;
      btn.innerHTML = '<span class="material-symbols-outlined animate-spin">progress_activity</span>';

      const result = await APP.register(name, email, phone, password, selectedRole);

      if (!result.success) {
        btn.disabled = false;
        btn.innerHTML = btnText;
        errorEl.textContent = result.error;
        errorEl.classList.remove('hidden');
        return;
      }

      if (selectedRole === 'driver') {
        const carModel = document.getElementById('reg-car-model').value;
        const carColor = document.getElementById('reg-car-color').value;
        const carPlate = document.getElementById('reg-car-plate').value;
        if (carModel && carColor && carPlate) {
          const users = APP.getUsers();
          const driver = users.find(u => u.email === email);
          if (driver) {
            driver.car = { model: carModel, color: carColor, plate: carPlate };
            APP.saveUsers(users);
          }
        }
      }

      successEl.textContent = 'Cuenta creada con éxito. Redirigiendo...';
      successEl.classList.remove('hidden');

      setTimeout(() => {
        const target = selectedRole === 'driver' ? 'driver' : 'passenger';
        APP.mostrarVista(target);
      }, 1500);
    });
  },

  _setRegisterRole(role) {
    const userBtn = document.getElementById('reg-role-user');
    const driverBtn = document.getElementById('reg-role-driver');
    const fields = document.getElementById('reg-driver-fields');
    const btnText = document.getElementById('reg-btn-text');

    if (role === 'user') {
      userBtn.classList.add('active');
      driverBtn.classList.remove('active');
      userBtn.querySelector('.material-symbols-outlined').style.color = '#004ac6';
      driverBtn.querySelector('.material-symbols-outlined').style.color = '#545f73';
      fields.classList.add('hidden');
      fields.classList.remove('flex');
      btnText.textContent = 'Registrarse';
    } else {
      driverBtn.classList.add('active');
      userBtn.classList.remove('active');
      driverBtn.querySelector('.material-symbols-outlined').style.color = '#004ac6';
      userBtn.querySelector('.material-symbols-outlined').style.color = '#545f73';
      fields.classList.remove('hidden');
      fields.classList.add('flex');
      btnText.textContent = 'Registrarse como Conductor';
    }
  },

  _activateRegisterView() {
    document.getElementById('reg-error').classList.add('hidden');
    document.getElementById('reg-success').classList.add('hidden');
  },

  /* ══════════════════════════════════════════════════════════════
     VIEW: PASSENGER
     ══════════════════════════════════════════════════════════════ */

  _pass: {
    map: null, userMarker: null, routeLine: null, destMarker: null,
    userCoords: null, destCoords: null, destName: '',
    rideId: null, notifiedStatus: null
  },

  _setupPassengerView() {
    const p = APP._pass;

    document.getElementById('pass-avatar-btn').addEventListener('click', () => {
      document.getElementById('pass-dropdown').classList.toggle('hidden');
    });
    document.addEventListener('click', (e) => {
      if (!e.target.closest('#pass-avatar-btn') && !e.target.closest('#pass-dropdown')) {
        document.getElementById('pass-dropdown').classList.add('hidden');
      }
    });
    document.getElementById('pass-logout-btn').addEventListener('click', () => APP.logout());

    document.getElementById('pass-search-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const q = document.getElementById('pass-dest-input').value;
      if (!q.trim()) return;
      APP._passengerSearchPlace(q);
    });

    APP._setupPassengerAutocomplete();

    document.getElementById('pass-request-btn').addEventListener('click', () => APP._passengerRequestRide());

    document.getElementById('pass-btn-home').addEventListener('click', () => {
      APP._passengerSearchPlace('Miraflores, Lima, Perú');
    });
    document.getElementById('pass-btn-work').addEventListener('click', () => {
      APP._passengerSearchPlace('San Isidro, Lima, Perú');
    });

    window.addEventListener('resize', () => { if (p.map) setTimeout(() => p.map.invalidateSize(), 50); });
  },

  _activatePassengerView() {
    const user = this.requireRole('user');
    if (!user) return;

    const p = APP._pass;

    document.getElementById('pass-avatar-btn').textContent = user.name.split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2);
    document.getElementById('pass-drop-name').textContent = user.name;
    document.getElementById('pass-drop-email').textContent = user.email;
    document.getElementById('pass-drop-role').textContent = 'Usuario';

    this._passengerGetLocation();
  },

  _passengerInitMap(lat, lng) {
    const p = APP._pass;
    const w = window.innerWidth;

    if (p.map) {
      p.map.setView([lat, lng], w < 640 ? 17 : 18);
      if (p.userMarker) p.userMarker.setLatLng([lat, lng]);
      setTimeout(() => p.map.invalidateSize(), 50);
      return;
    }

    p.map = L.map('map-passenger', {
      center: [lat, lng],
      zoom: w < 640 ? 17 : 18,
      zoomControl: w >= 768,
      attributionControl: false
    });
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19 }).addTo(p.map);

    const icon = L.divIcon({
      html: '<div style="background:#004ac6;width:22px;height:22px;border:4px solid white;border-radius:50%;box-shadow:0 2px 10px rgba(0,0,0,0.35)"></div>',
      iconSize: [22, 22], iconAnchor: [11, 11], className: ''
    });
    p.userMarker = L.marker([lat, lng], { icon }).addTo(p.map).bindPopup('Estás aquí').openPopup();
    p.userCoords = [lat, lng];
    document.getElementById('pass-status-bar').classList.remove('hidden');
    setTimeout(() => p.map.invalidateSize(), 100);
  },

  _gpsRetryAttached: false,

  _getLocation(onSuccess) {
    if (!navigator.geolocation) {
      this._markLocationLost();
      return;
    }

    const ACCEPT = 40;
    let best = null;
    let settled = false;

    const finish = (lat, lng, accuracy) => {
      this._markLocationFound();
      if (settled) { this._refreshMapVisibility(); return; }
      settled = true;
      if (onSuccess) onSuccess(lat, lng, accuracy);
    };

    const fail = () => {
      if (settled) return;
      settled = true;
      this._locAvailable = false;
      this._refreshMapVisibility();
    };

    const onRead = pos => {
      const lat = pos.coords.latitude;
      const lng = pos.coords.longitude;
      const acc = pos.coords.accuracy || 0;
      if (best === null || acc < best.accuracy) best = { lat, lng, accuracy: acc };
      if (acc <= ACCEPT) {
        finish(best.lat, best.lng, best.accuracy);
      }
    };

    const onErr = err => {
      if (best) { finish(best.lat, best.lng, best.accuracy); return; }
      if (err && err.code === err.POSITION_UNAVAILABLE) {
        this._locAvailable = false;
        this._refreshMapVisibility();
      }
    };

    navigator.geolocation.getCurrentPosition(onRead, onErr,
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });

    if (typeof navigator.geolocation.watchPosition === 'function') {
      navigator.geolocation.watchPosition(onRead, () => {},
        { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
    }

    setTimeout(() => {
      if (settled) return;
      if (best) {
        finish(best.lat, best.lng, best.accuracy);
      } else {
        fail();
      }
    }, 20000);

    this._refreshMapVisibility();
  },

  _showGpsOverlay(msg) {
    const overlay = document.getElementById('gps-overlay');
    if (!overlay) return;
    this._startGpsRetry && this._startGpsRetry();
  },

  _hideGpsOverlay() {
    const overlay = document.getElementById('gps-overlay');
    if (overlay) overlay.classList.add('hidden');
  },

  _markLocationFound() {
    if (this._locLostTimer) { clearTimeout(this._locLostTimer); this._locLostTimer = null; }
    this._locAvailable = true;
    this._refreshMapVisibility();
  },

  _markLocationLost() {
    if (this._locLostTimer) return;
    this._locLostTimer = setTimeout(() => {
      this._locLostTimer = null;
      this._locAvailable = false;
      this._refreshMapVisibility();
    }, 4000);
  },

  _refreshMapVisibility() {
    const view = this._currentView;
    const available = !!this._locAvailable;
    if (view === 'passenger') {
      const el = document.getElementById('map-passenger');
      if (!el) return;
      if (available) {
        el.style.display = '';
        if (APP._pass && APP._pass.map) setTimeout(() => APP._pass.map.invalidateSize(), 80);
      } else {
        el.style.display = 'none';
      }
    } else if (view === 'driver') {
      const el = document.getElementById('map-driver');
      if (!el) return;
      if (available) {
        el.style.display = '';
        if (APP._drv && APP._drv.map) setTimeout(() => APP._drv.map.invalidateSize(), 80);
      } else {
        el.style.display = 'none';
      }
    }
  },

  _passengerGetLocation() {
    const p = APP._pass;
    if (p.map) { setTimeout(() => p.map.invalidateSize(), 50); return; }

    this._getLocation((lat, lng, accuracy) => {
      this._passengerInitMap(lat, lng);
    });
  },

  _passengerSearchPlace(q) {
    this._searchPlaces(q, 5).then(results => {
      if (!results || results.length === 0) { alert('No se encontró el lugar.'); return; }
      const p = results[0];
      this._passengerShowRoute(parseFloat(p.lat), parseFloat(p.lon), p.display_name);
    }).catch(() => alert('No se pudo buscar el lugar. Revisa tu conexión.'));
  },

  _haversine(aLat, aLng, bLat, bLng) {
    const R = 6371;
    const dLat = (bLat - aLat) * Math.PI / 180;
    const dLng = (bLng - aLng) * Math.PI / 180;
    const s = Math.sin(dLat / 2) ** 2 +
      Math.cos(aLat * Math.PI / 180) * Math.cos(bLat * Math.PI / 180) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
  },

  _searchPlaces(q, limit) {
    const query = encodeURIComponent(q);
    const url = `https://nominatim.openstreetmap.org/search?format=json&q=${query}` +
      `&countrycodes=pe&limit=${limit || 8}&viewbox=-74.50,-14.30,-73.80,-15.10`;
    return fetch(url)
      .then(r => r.json())
      .then(data => this._prioritizePuquio(data || [], q))
      .catch(() => []);
  },

  _prioritizePuquio(results, q) {
    if (!Array.isArray(results) || !results.length) return results;
    const p = APP._pass;
    const hasUser = !!(p && p.userCoords);
    const score = r => {
      const n = (r.display_name || '').toLowerCase();
      let s = 0;
      if (n.includes('puquio')) s += 100;
      if (n.includes('lucanas')) s += 40;
      if (n.includes('ayacucho')) s += 20;
      if (n.includes('peru')) s += 5;
      return s;
    };
    const inPuquio = results.filter(r => score(r) >= 100);
    const others = results.filter(r => score(r) < 100);
    if (hasUser) {
      const d = r => this._haversine(p.userCoords[0], p.userCoords[1], parseFloat(r.lat), parseFloat(r.lon));
      inPuquio.sort((a, b) => d(a) - d(b));
      others.sort((a, b) => d(a) - d(b));
    } else {
      inPuquio.sort((a, b) => score(b) - score(a));
      others.sort((a, b) => score(b) - score(a));
    }
    return inPuquio.concat(others);
  },

  _setupPassengerAutocomplete() {
    const input = document.getElementById('pass-dest-input');
    const box = document.getElementById('pass-autocomplete');
    if (!input || !box) return;
    let t = null;
    const render = items => {
      if (!items || !items.length) { box.classList.add('hidden'); box.innerHTML = ''; return; }
      box.innerHTML = items.map(r => `
        <button type="button" class="w-full text-left px-3 py-2.5 text-sm text-[#191b23] hover:bg-[#f3f3fe] border-b border-[#c3c6d7]/40 last:border-0 flex items-start gap-2">
          <span class="material-symbols-outlined text-[18px] text-[#004ac6] mt-0.5">place</span>
          <span class="truncate">${r.display_name}</span>
        </button>`).join('');
      box.querySelectorAll('button').forEach((btn, i) => {
        btn.addEventListener('click', () => {
          box.classList.add('hidden');
          box.innerHTML = '';
          input.value = items[i].display_name;
          this._passengerSearchPlace(items[i].display_name);
        });
      });
      box.classList.remove('hidden');
    };
    input.addEventListener('input', () => {
      const q = input.value.trim();
      clearTimeout(t);
      if (q.length < 3) { box.classList.add('hidden'); return; }
      t = setTimeout(() => { this._searchPlaces(q, 6).then(render); }, 350);
    });
    document.addEventListener('click', (e) => {
      if (!e.target.closest('#pass-autocomplete') && e.target !== input) box.classList.add('hidden');
    });
  },

  _passengerGetRoute(fLat, fLng, tLat, tLng) {
    return fetch(`https://router.project-osrm.org/route/v1/driving/${fLng},${fLat};${tLng},${tLat}?overview=full&geometries=geojson`).then(r => r.json());
  },

  _passengerShowRoute(destLat, destLng, destName) {
    const p = APP._pass;
    if (!p.userCoords) return;
    if (p.routeLine) p.map.removeLayer(p.routeLine);
    if (p.destMarker) p.map.removeLayer(p.destMarker);
    p.destCoords = [destLat, destLng];
    p.destName = destName;

    const icon = L.divIcon({
      html: '<div style="background:#bc4800;width:14px;height:14px;border:3px solid white;border-radius:50%;box-shadow:0 2px 8px rgba(0,0,0,0.3)"></div>',
      iconSize: [14, 14], iconAnchor: [7, 7], className: ''
    });
    p.destMarker = L.marker([destLat, destLng], { icon }).addTo(p.map).bindPopup(destName).openPopup();

    this._passengerGetRoute(p.userCoords[0], p.userCoords[1], destLat, destLng).then(data => {
      if (!data || !data.routes || !data.routes[0]) return;
      const r = data.routes[0];
      const coords = r.geometry.coordinates.map(c => [c[1], c[0]]);
      p.routeLine = L.polyline(coords, { color: '#004ac6', weight: 5, opacity: 0.8 }).addTo(p.map);
      p.map.fitBounds(p.routeLine.getBounds().pad(0.15));
      document.getElementById('pass-dist-value').textContent = this._fmtDist(r.distance);
      document.getElementById('pass-time-value').textContent = this._fmtTime(r.duration);
      document.getElementById('pass-route-info').classList.remove('hidden');
    });
  },

  _fmtDist(m) { return m >= 1000 ? `${(m/1000).toFixed(1)} km` : `${Math.round(m)} m`; },
  _fmtTime(s) {
    const m = Math.round(s / 60);
    return m >= 60 ? `${Math.floor(m/60)}h ${m%60}min` : `${m} min`;
  },

  _passengerResetUI() {
    const p = APP._pass;
    if (p.routeLine) { p.map.removeLayer(p.routeLine); p.routeLine = null; }
    if (p.destMarker) { p.map.removeLayer(p.destMarker); p.destMarker = null; }
    document.getElementById('pass-route-info').classList.add('hidden');
    document.getElementById('pass-ride-form').classList.remove('hidden');
    document.getElementById('pass-ride-status').classList.add('hidden');
    document.getElementById('pass-ride-status').innerHTML = '';
    document.getElementById('pass-dest-input').value = '';
    p.destCoords = null;
    p.destName = '';
    p.rideId = null;
    p.notifiedStatus = null;
  },

  _passengerCheckRideStatus(ride) {
    const p = APP._pass;
    if (!ride) {
      if (!p.rideId) return;
      ride = this.getRides().find(r => r.id === p.rideId);
    }
    if (!ride) return;

    if (ride.status === 'searching' && p.notifiedStatus !== 'searching') {
      p.notifiedStatus = 'searching';
      const statusView = document.getElementById('pass-ride-status');
      document.getElementById('pass-ride-form').classList.add('hidden');
      statusView.classList.remove('hidden');
      statusView.innerHTML = `
        <div class="text-center py-6 animate-slide-up">
          <div class="inline-flex items-center justify-center w-16 h-16 bg-[#eeefff] rounded-full mb-4 animate-search-pulse">
            <span class="material-symbols-outlined text-[#004ac6] text-[32px]" style="font-variation-settings:'FILL' 1;">radar</span>
          </div>
          <p class="text-base font-semibold text-[#191b23]">Buscando conductor</p>
          <p class="text-sm text-[#434655] mt-1">Esperando a que un conductor acepte tu solicitud...</p>
          <button id="pass-cancel-ride-btn" class="mt-5 h-11 px-5 bg-[#ffdad6] text-[#ba1a1a] text-sm font-semibold rounded-xl hover:bg-[#ffd1cc] active:scale-[0.98] transition-all cursor-pointer">
            Cancelar Viaje
          </button>
        </div>
      `;
      document.getElementById('pass-status-text').textContent = 'Buscando conductor...';
      this._attachPassengerCancelBtn();
      return;
    }

    if (ride.status === 'accepted' && p.notifiedStatus !== 'accepted') {
      p.notifiedStatus = 'accepted';
      const driver = ride.driverName
        ? {
            name: ride.driverName,
            car: ride.driverCar || { color: '', model: '', plate: '' },
            rating: ride.driverRating || 5.0,
            rides: ride.driverRides || 0
          }
        : this.getDriverByEmail(ride.driverEmail);
      if (driver) this._passengerShowDriverFound(driver);
    }

    if (ride.status === 'arrived' && p.notifiedStatus !== 'arrived') {
      p.notifiedStatus = 'arrived';
      this._passengerShowDriverArrived();
    }

    if (ride.status === 'in_progress') {
      p.destCoords = [ride.toLat, ride.toLng];
      p.destName = ride.toName || 'Destino';
      if (p.notifiedStatus !== 'in_progress') {
        p.notifiedStatus = 'in_progress';
        this._passengerCurrentTrip();
      }
    }

    if (ride.status === 'completed' && p.notifiedStatus !== 'completed') {
      p.notifiedStatus = 'completed';
      this._passengerCompletedTrip();
    }

    if (ride.status === 'cancelled' && p.notifiedStatus !== 'cancelled') {
      p.notifiedStatus = 'cancelled';
      const byDriver = ride.cancelledBy === 'driver';
      this._passengerShowCancelled(byDriver);
    }
  },

  _passengerRequestRide() {
    const p = APP._pass;
    if (!p.destCoords || !p.userCoords) return;

    const user = this.getCurrentUser();
    if (!user) return;

    const ride = this.createRide(user.email, 'Tu ubicación', p.destName, p.userCoords, p.destCoords);
    p.rideId = ride.id;
    p.notifiedStatus = null;
    this.enviarMIT('RIDE_REQUESTED');

    document.getElementById('pass-ride-form').classList.add('hidden');
    const statusView = document.getElementById('pass-ride-status');
    statusView.classList.remove('hidden');
    statusView.innerHTML = `
      <div class="text-center py-6 animate-slide-up">
        <div class="inline-flex items-center justify-center w-16 h-16 bg-[#eeefff] rounded-full mb-4 animate-search-pulse">
          <span class="material-symbols-outlined text-[#004ac6] text-[32px]" style="font-variation-settings:'FILL' 1;">radar</span>
        </div>
        <p class="text-base font-semibold text-[#191b23]">Buscando conductor</p>
        <p class="text-sm text-[#434655] mt-1">Esperando a que un conductor acepte tu solicitud...</p>
        <button id="pass-cancel-ride-btn" class="mt-5 h-11 px-5 bg-[#ffdad6] text-[#ba1a1a] text-sm font-semibold rounded-xl hover:bg-[#ffd1cc] active:scale-[0.98] transition-all cursor-pointer">
          Cancelar Viaje
        </button>
      </div>
    `;
    document.getElementById('pass-status-text').textContent = 'Buscando conductor...';
    this._attachPassengerCancelBtn();
  },

  _attachPassengerCancelBtn() {
    const btn = document.getElementById('pass-cancel-ride-btn');
    if (!btn) return;
    btn.addEventListener('click', () => {
      const p = APP._pass;
      if (!p.rideId) return;
      const rideId = p.rideId;
      APP._showConfirm(
        '¿Estás seguro de que deseas cancelar el viaje? El conductor será notificado y el viaje finalizará.',
        () => {
          APP.cancelRide(rideId, 'passenger');
          p.rideId = null;
          p.notifiedStatus = 'cancelled';
          APP._passengerShowCancelled(false);
        },
        { title: 'Cancelar viaje' }
      );
    });
  },

  _showConfirm(message, onConfirm, opts) {
    const modal = document.getElementById('confirm-modal');
    if (!modal) { onConfirm(); return; }
    document.getElementById('confirm-message').textContent = message;
    document.getElementById('confirm-title').textContent = (opts && opts.title) ? opts.title : '¿Cancelar viaje?';
    const okBtn = document.getElementById('confirm-ok-btn');
    const cancelBtn = document.getElementById('confirm-cancel-btn');
    okBtn.onclick = () => { APP._hideConfirm(); onConfirm(); };
    cancelBtn.onclick = () => { APP._hideConfirm(); };
    modal.classList.remove('hidden');
  },

  _hideConfirm() {
    const modal = document.getElementById('confirm-modal');
    if (modal) modal.classList.add('hidden');
  },

  _passengerShowDriverFound(driver) {
    this.enviarMIT('DRIVER_FOUND');
    const statusView = document.getElementById('pass-ride-status');
    statusView.innerHTML = `
      <div class="animate-slide-up">
        <div class="flex items-center gap-3 p-3 bg-[#f0f7ff] rounded-xl">
          <div class="w-12 h-12 rounded-full bg-[#004ac6] text-white flex items-center justify-center text-lg font-bold flex-shrink-0">
            ${driver.name.split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2)}
          </div>
          <div class="min-w-0 flex-1">
            <p class="text-sm font-semibold text-[#191b23]">${driver.name}</p>
            <p class="text-xs text-[#434655]">${driver.car.color} ${driver.car.model} · ${driver.car.plate}</p>
            <div class="flex items-center gap-1 mt-0.5">
              <span class="material-symbols-outlined text-[13px] text-[#f59e0b]" style="font-variation-settings:'FILL' 1;">star</span>
              <span class="text-xs text-[#434655]">${driver.rating} · ${driver.rides} viajes</span>
            </div>
          </div>
        </div>
        <div class="mt-3 text-center">
          <p class="text-sm font-medium text-[#191b23]">Conductor asignado</p>
          <p class="text-xs text-[#434655] mt-0.5">Se dirige a tu ubicación...</p>
          <div class="mt-2 flex items-center justify-center gap-4 text-xs text-[#434655]">
            <span class="flex items-center gap-1"><span class="material-symbols-outlined text-[16px]">motorcycle</span> 2 min</span>
            <span class="flex items-center gap-1"><span class="material-symbols-outlined text-[16px]">location_on</span> 0.5 km</span>
          </div>
          <button id="pass-cancel-ride-btn" class="mt-4 h-10 px-5 bg-[#ffdad6] text-[#ba1a1a] text-sm font-semibold rounded-xl hover:bg-[#ffd1cc] active:scale-[0.98] transition-all cursor-pointer">
            Cancelar Viaje
          </button>
        </div>
      </div>
    `;
    document.getElementById('pass-status-text').textContent = 'Conductor en camino';
    this._attachPassengerCancelBtn();
  },

  _passengerShowDriverArrived() {
    const statusView = document.getElementById('pass-ride-status');
    statusView.innerHTML = `
      <div class="animate-slide-up">
        <div class="flex items-center gap-3 p-3 bg-[#e8f5e9] rounded-xl mb-3">
          <span class="material-symbols-outlined text-[#2e7d32] text-[28px]" style="font-variation-settings:'FILL' 1;">check_circle</span>
          <div>
            <p class="text-sm font-semibold text-[#191b23]">Conductor llegó</p>
            <p class="text-xs text-[#434655]">Ya está en tu ubicación</p>
          </div>
        </div>
        <button id="pass-start-trip-btn" class="w-full h-12 bg-[#004ac6] text-white text-sm font-semibold rounded-xl shadow-[0_4px_12px_rgba(0,74,198,0.2)] hover:bg-[#2563eb] active:scale-[0.98] transition-all flex items-center justify-center gap-2 cursor-pointer">
          <span class="material-symbols-outlined">play_arrow</span>
          Iniciar Viaje
        </button>
        <button id="pass-cancel-ride-btn" class="mt-3 w-full h-11 bg-[#ffdad6] text-[#ba1a1a] text-sm font-semibold rounded-xl hover:bg-[#ffd1cc] active:scale-[0.98] transition-all cursor-pointer">
          Cancelar Viaje
        </button>
      </div>
    `;
    document.getElementById('pass-status-text').textContent = 'Conductor llegó';
    this._attachPassengerCancelBtn();

    document.getElementById('pass-start-trip-btn').addEventListener('click', () => {
      APP.startTrip(APP._pass.rideId);
      APP._passengerCurrentTrip();
    }, { once: true });
  },

  _passengerCurrentTrip() {
    this.enviarMIT('RIDE_STARTED');
    const statusView = document.getElementById('pass-ride-status');
    statusView.innerHTML = `
      <div class="animate-slide-up">
        <div class="flex items-center gap-3 p-3 bg-[#e8f5e9] rounded-xl mb-3">
          <div class="animate-pulse-dot w-3 h-3 bg-[#2e7d32] rounded-full flex-shrink-0"></div>
          <div>
            <p class="text-sm font-semibold text-[#191b23]">En viaje</p>
            <p class="text-xs text-[#434655]">Dirigiéndose a ${APP._pass.destName}</p>
          </div>
        </div>
        <div class="p-3 bg-[#f9f9ff] rounded-xl text-center">
          <p class="text-xs text-[#434655]">Tiempo estimado de llegada</p>
          <p class="text-2xl font-bold text-[#004ac6] mt-1">5 min</p>
        </div>
        <button id="pass-cancel-ride-btn" class="mt-4 w-full h-11 bg-[#ffdad6] text-[#ba1a1a] text-sm font-semibold rounded-xl hover:bg-[#ffd1cc] active:scale-[0.98] transition-all cursor-pointer">
          Cancelar Viaje
        </button>
      </div>
    `;
    document.getElementById('pass-status-text').textContent = 'En viaje';
    this._attachPassengerCancelBtn();
  },

  _passengerCompletedTrip() {
    this.enviarMIT('RIDE_COMPLETED');
    const statusView = document.getElementById('pass-ride-status');
    statusView.innerHTML = `
      <div class="animate-slide-up text-center">
        <div class="inline-flex items-center justify-center w-16 h-16 bg-[#e8f5e9] rounded-full mb-3">
          <span class="material-symbols-outlined text-[#2e7d32] text-[36px]" style="font-variation-settings:'FILL' 1;">check_circle</span>
        </div>
        <p class="text-lg font-bold text-[#191b23]">Viaje completado</p>
        <p class="text-sm text-[#434655] mt-1">Gracias por viajar con ChasquiMoto</p>
        <button id="pass-new-ride-btn" class="mt-4 w-full h-12 bg-[#004ac6] text-white text-sm font-semibold rounded-xl hover:bg-[#2563eb] active:scale-[0.98] transition-all cursor-pointer">
          Nuevo Viaje
        </button>
      </div>
    `;
    document.getElementById('pass-status-bar').classList.add('hidden');
    document.getElementById('pass-status-text').textContent = 'Viaje completado';

    document.getElementById('pass-new-ride-btn').addEventListener('click', () => {
      this._passengerResetUI();
      document.getElementById('pass-status-bar').classList.remove('hidden');
      document.getElementById('pass-status-text').textContent = 'Conductores disponibles cerca';
    }, { once: true });
  },

  _passengerShowCancelled(byDriver) {
    this.enviarMIT('RIDE_CANCELLED');
    const statusView = document.getElementById('pass-ride-status');
    statusView.innerHTML = `
      <div class="animate-slide-up text-center">
        <div class="inline-flex items-center justify-center w-16 h-16 bg-[#ffdad6] rounded-full mb-3">
          <span class="material-symbols-outlined text-[#ba1a1a] text-[36px]" style="font-variation-settings:'FILL' 1;">cancel</span>
        </div>
        <p class="text-lg font-bold text-[#191b23]">Viaje cancelado</p>
        <p class="text-sm text-[#434655] mt-1">${byDriver ? 'El conductor canceló el viaje.' : 'Has cancelado el viaje.'}</p>
        <button id="pass-new-ride-btn" class="mt-4 w-full h-12 bg-[#004ac6] text-white text-sm font-semibold rounded-xl hover:bg-[#2563eb] active:scale-[0.98] transition-all cursor-pointer">
          Nuevo Viaje
        </button>
      </div>
    `;
    document.getElementById('pass-status-bar').classList.add('hidden');
    document.getElementById('pass-status-text').textContent = 'Viaje cancelado';

    document.getElementById('pass-new-ride-btn').addEventListener('click', () => {
      this._passengerResetUI();
      document.getElementById('pass-status-bar').classList.remove('hidden');
      document.getElementById('pass-status-text').textContent = 'Conductores disponibles cerca';
    }, { once: true });
  },

  /* ══════════════════════════════════════════════════════════════
     VIEW: DRIVER
     ══════════════════════════════════════════════════════════════ */

  _drv: {
    map: null, marker: null, pickupMarker: null, routeLine: null,
    available: true, activeRideId: null
  },

  _setupDriverView() {
    const d = APP._drv;

    document.getElementById('drv-avatar-btn').addEventListener('click', () => {
      document.getElementById('drv-dropdown').classList.toggle('hidden');
    });
    document.addEventListener('click', (e) => {
      if (!e.target.closest('#drv-avatar-btn') && !e.target.closest('#drv-dropdown')) {
        document.getElementById('drv-dropdown').classList.add('hidden');
      }
    });
    document.getElementById('drv-logout-btn').addEventListener('click', () => APP.logout());

    document.getElementById('drv-toggle-avail').addEventListener('click', () => {
      d.available = !d.available;
      const driver = APP.getCurrentUser();
      if (driver) APP.setDriverAvailable(driver.email, d.available);
      APP._driverUpdateAvailUI();
    });

    document.getElementById('drv-refresh-btn').addEventListener('click', () => APP._driverLoadRequests());

    let _drvResizeTimer = null;
    const _drvInvalidateMap = () => {
      if (!APP._drv.map) return;
      clearTimeout(_drvResizeTimer);
      _drvResizeTimer = setTimeout(() => {
        APP._drv.map.invalidateSize();
      }, 60);
    };
    window.addEventListener('resize', _drvInvalidateMap);
    window.addEventListener('orientationchange', _drvInvalidateMap);
    ['fullscreenchange', 'webkitfullscreenchange', 'mozfullscreenchange', 'MSFullscreenChange'].forEach(evt => {
      document.addEventListener(evt, () => {
        setTimeout(_drvInvalidateMap, 150);
        setTimeout(_drvInvalidateMap, 450);
      });
    });

    /* Auth overlay tabs */
    document.getElementById('drv-auth-tab-login').addEventListener('click', () => {
      document.getElementById('drv-auth-tab-login').className = 'flex-1 py-2 text-sm font-semibold text-[#004ac6] border-b-2 border-[#004ac6] cursor-pointer';
      document.getElementById('drv-auth-tab-reg').className = 'flex-1 py-2 text-sm font-semibold text-[#737686] border-b-2 border-transparent cursor-pointer';
      document.getElementById('drv-auth-login-form').classList.remove('hidden');
      document.getElementById('drv-auth-reg-form').classList.add('hidden');
    });

    document.getElementById('drv-auth-tab-reg').addEventListener('click', () => {
      document.getElementById('drv-auth-tab-reg').className = 'flex-1 py-2 text-sm font-semibold text-[#004ac6] border-b-2 border-[#004ac6] cursor-pointer';
      document.getElementById('drv-auth-tab-login').className = 'flex-1 py-2 text-sm font-semibold text-[#737686] border-b-2 border-transparent cursor-pointer';
      document.getElementById('drv-auth-reg-form').classList.remove('hidden');
      document.getElementById('drv-auth-login-form').classList.add('hidden');
    });

    document.getElementById('drv-auth-login-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const email = document.getElementById('drv-auth-login-email').value;
      const password = document.getElementById('drv-auth-login-pass').value;
      const errorEl = document.getElementById('drv-auth-error');
      const btn = document.getElementById('drv-auth-login-form').querySelector('button[type="submit"]');
      const btnText = btn.innerHTML;
      errorEl.classList.add('hidden');

      btn.disabled = true;
      btn.innerHTML = '<span class="material-symbols-outlined animate-spin">progress_activity</span>';

      const result = await APP.login(email, password);
      if (!result.success) {
        btn.disabled = false;
        btn.innerHTML = btnText;
        errorEl.textContent = result.error;
        errorEl.classList.remove('hidden');
        return;
      }
      if (result.user.role !== 'driver') {
        btn.disabled = false;
        btn.innerHTML = btnText;
        errorEl.textContent = 'Esta cuenta no es de conductor. Usa una cuenta de conductor.';
        errorEl.classList.remove('hidden');
        APP.logout();
        return;
      }
      APP.mostrarVista('driver');
    });

    document.getElementById('drv-auth-reg-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const name = document.getElementById('drv-auth-reg-name').value;
      const email = document.getElementById('drv-auth-reg-email').value;
      const phone = document.getElementById('drv-auth-reg-phone').value;
      const password = document.getElementById('drv-auth-reg-pass').value;
      const carModel = document.getElementById('drv-auth-reg-model').value;
      const carColor = document.getElementById('drv-auth-reg-color').value;
      const carPlate = document.getElementById('drv-auth-reg-plate').value;
      const errorEl = document.getElementById('drv-auth-error');
      const btn = document.getElementById('drv-auth-reg-form').querySelector('button[type="submit"]');
      const btnText = btn.innerHTML;
      errorEl.classList.add('hidden');

      if (!name || !email || !phone || !password || !carModel || !carColor || !carPlate) {
        errorEl.textContent = 'Todos los campos son obligatorios.';
        errorEl.classList.remove('hidden');
        return;
      }

      btn.disabled = true;
      btn.innerHTML = '<span class="material-symbols-outlined animate-spin">progress_activity</span>';

      const result = await APP.register(name, email, phone, password, 'driver', { model: carModel, color: carColor, plate: carPlate });
      if (!result.success) {
        btn.disabled = false;
        btn.innerHTML = btnText;
        errorEl.textContent = result.error;
        errorEl.classList.remove('hidden');
        return;
      }

      APP.mostrarVista('driver');
    });
  },

  _activateDriverView() {
    const user = this.getCurrentUser();
    const overlay = document.getElementById('drv-auth-overlay');
    const dash = document.getElementById('driver-dashboard');

    if (!user || user.role !== 'driver') {
      overlay.classList.remove('hidden');
      dash.classList.add('hidden');
      document.getElementById('drv-auth-error').classList.add('hidden');
      return;
    }

    overlay.classList.add('hidden');
    dash.classList.remove('hidden');
    const d = APP._drv;

    document.getElementById('drv-avatar-btn').textContent = user.name.split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2);
    document.getElementById('drv-drop-name').textContent = user.name;
    document.getElementById('drv-drop-email').textContent = user.email;
    document.getElementById('drv-drop-role').textContent = 'Conductor';
    if (user.car) {
      document.getElementById('drv-drop-name').textContent = user.name + ' · ' + user.car.plate;
    }

    d.available = user.available !== false;
    this._driverUpdateAvailUI();

    this._driverInitMap();

    const active = this.getActiveRideForDriver(user.email);
    if (active) {
      d.activeRideId = active.id;
      this._driverCheckActiveRide(active.id);
    } else {
      d.activeRideId = null;
      this._driverLoadRequests();
    }
  },

  _driverUpdateAvailUI() {
    const d = APP._drv;
    const badge = document.getElementById('drv-available-badge');
    const text = document.getElementById('drv-toggle-text');

    if (d.available) {
      badge.innerHTML = '<span class="w-1.5 h-1.5 bg-[#2e7d32] rounded-full"></span> Disponible';
      badge.className = 'flex items-center gap-1.5 text-xs font-medium text-[#2e7d32] bg-[#e8f5e9] px-3 py-1 rounded-full';
      text.textContent = 'Desconectarse';
      document.getElementById('drv-status-bar').classList.remove('hidden');
      this._driverLoadRequests();
    } else {
      badge.innerHTML = '<span class="w-1.5 h-1.5 bg-[#737686] rounded-full"></span> Desconectado';
      badge.className = 'flex items-center gap-1.5 text-xs font-medium text-[#737686] bg-[#f3f3fe] px-3 py-1 rounded-full';
      text.textContent = 'Conectarse';
      document.getElementById('drv-status-bar').classList.add('hidden');
    }
  },

  _driverInitMap() {
    const d = APP._drv;
    if (d.map) { setTimeout(() => d.map.invalidateSize(), 50); return; }

    const driver = this.getCurrentUser();
    if (!driver) return;

    this._getLocation((lat, lng, accuracy) => {
      this._driverInitMapWithCoords(lat, lng);
    });
  },

  _driverInitMapWithCoords(lat, lng) {
    const d = APP._drv;
    const w = window.innerWidth;

    const driver = this.getCurrentUser();
    if (!driver) return;

    d.map = L.map('map-driver', {
      center: [lat, lng],
      zoom: w < 640 ? 17 : 18,
      zoomControl: w >= 768,
      attributionControl: false
    });
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19 }).addTo(d.map);

    const icon = L.divIcon({
      html: '<div style="background:#004ac6;width:22px;height:22px;border:4px solid white;border-radius:50%;box-shadow:0 2px 10px rgba(0,0,0,0.35)"></div>',
      iconSize: [22, 22], iconAnchor: [11, 11], className: ''
    });
    d.marker = L.marker([lat, lng], { icon }).addTo(d.map).bindPopup('Tu ubicación').openPopup();
    this.updateDriverLocation(driver.email, lat, lng);
    document.getElementById('drv-status-bar').classList.remove('hidden');
    setTimeout(() => d.map.invalidateSize(), 100);
  },

  _driverLoadRequests() {
    const rides = this.getPendingRidesForDrivers();
    const list = document.getElementById('drv-requests-list');

    if (rides.length === 0) {
      list.innerHTML = `
        <div class="text-center py-6 text-sm text-[#737686]">
          <span class="material-symbols-outlined text-[32px] block mb-2">radar</span>
          Esperando solicitudes de viaje...
        </div>
      `;
      return;
    }

    list.innerHTML = rides.map(r => {
      const userName = r.userName || 'Usuario';
      const initials = userName.split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2);
      return `
        <div class="request-card animate-slide-up">
          <div class="flex items-center gap-3">
            <div class="w-11 h-11 rounded-full bg-[#2563eb]/10 text-[#004ac6] flex items-center justify-center text-base font-bold flex-shrink-0">${initials}</div>
            <div class="min-w-0 flex-1">
              <p class="text-sm font-semibold text-[#191b23]">${userName}</p>
              <p class="text-xs text-[#434655] truncate">${r.fromName || 'Recoger'} → ${r.toName ? r.toName.slice(0, 40) : 'Destino'}</p>
            </div>
          </div>
          <button class="drv-accept-btn w-full mt-3 h-10 bg-[#004ac6] text-white text-sm font-semibold rounded-xl hover:bg-[#2563eb] active:scale-[0.98] transition-all cursor-pointer" data-ride-id="${r.id}">
            Aceptar Viaje
          </button>
        </div>
      `;
    }).join('');

    list.querySelectorAll('.drv-accept-btn').forEach(btn => {
      btn.addEventListener('click', () => this._driverAcceptRide(btn.dataset.rideId));
    });
  },

  _driverAcceptRide(rideId) {
    const d = APP._drv;
    const ride = this.getRides().find(r => r.id === rideId);
    if (!ride || ride.status !== 'searching') {
      this._driverLoadRequests();
      return;
    }

    const rides = this.getRides();
    const r = rides.find(x => x.id === rideId);
    if (!r) return;

    const driver = this.getCurrentUser();
    if (!driver) return;

    r.driverEmail = driver.email;
    r.driverName = driver.name;
    r.driverCar = driver.car || { color: '', model: '', plate: '' };
    r.driverRating = driver.rating || 5.0;
    r.driverRides = driver.rides || 0;
    r.status = 'accepted';
    r.acceptedAt = Date.now();
    this.saveRides(rides);
    this.setDriverAvailable(driver.email, false);
    d.activeRideId = rideId;
    this.enviarMIT('RIDE_ACCEPTED');

    document.getElementById('drv-available-badge').innerHTML = '<span class="w-1.5 h-1.5 bg-[#f59e0b] rounded-full"></span> En viaje';
    document.getElementById('drv-available-badge').className = 'flex items-center gap-1.5 text-xs font-medium text-[#f59e0b] bg-[#fef3c7] px-3 py-1 rounded-full';

    this._driverShowActiveRide(r);
  },

  _driverShowActiveRide(ride) {
    const userName = ride.userName || 'Usuario';
    const initials = userName.split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2);

    document.getElementById('drv-requests-view').classList.add('hidden');
    const activeView = document.getElementById('drv-active-ride');
    activeView.classList.remove('hidden');
    document.getElementById('drv-status-text').textContent = 'Viaje aceptado';

    const d = APP._drv;
    if (d.pickupMarker) d.map.removeLayer(d.pickupMarker);

    const userIcon = L.divIcon({
      html: '<div style="background:#bc4800;width:14px;height:14px;border:3px solid white;border-radius:50%;box-shadow:0 2px 8px rgba(0,0,0,0.3)"></div>',
      iconSize: [14, 14], iconAnchor: [7, 7], className: ''
    });

    if (ride.fromLat && ride.fromLng) {
      d.pickupMarker = L.marker([ride.fromLat, ride.fromLng], { icon: userIcon }).addTo(d.map)
        .bindPopup(`<b>${userName}</b><br/>Punto de recogida`);
      if (d.marker) {
        const group = L.featureGroup([d.marker, d.pickupMarker]);
        d.map.fitBounds(group.getBounds().pad(0.2));
      }
    }

    activeView.innerHTML = `
      <div class="bg-white rounded-2xl p-4 md:p-5 shadow-[0_10px_30px_rgba(30,41,59,0.15)] animate-slide-up">
        <div class="flex items-center gap-3 mb-4">
          <div class="w-12 h-12 rounded-full bg-[#2563eb]/10 text-[#004ac6] flex items-center justify-center text-lg font-bold flex-shrink-0">${initials}</div>
          <div class="min-w-0 flex-1">
            <p class="text-sm font-bold text-[#191b23]">${userName}</p>
            <p class="text-xs text-[#434655] truncate">${ride.toName ? ride.toName.slice(0, 50) : 'Destino'}</p>
          </div>
        </div>
        <div class="flex items-center gap-3 p-3 bg-[#fef3c7] rounded-xl mb-4">
          <span class="material-symbols-outlined text-[#f59e0b]" style="font-variation-settings:'FILL' 1;">info</span>
          <p class="text-xs text-[#92400e]">Dirígete al punto de recogida del usuario.</p>
        </div>
        <div class="flex gap-3">
          <button id="drv-arrived-btn" class="flex-1 h-11 bg-[#2e7d32] text-white text-sm font-semibold rounded-xl hover:bg-[#1b5e20] transition-all cursor-pointer">
            Llegué al usuario
          </button>
          <button id="drv-cancel-ride-btn" class="flex-1 h-11 bg-[#ffdad6] text-[#ba1a1a] text-sm font-semibold rounded-xl hover:bg-[#ffd1cc] active:scale-[0.98] transition-all cursor-pointer">
            Cancelar Viaje
          </button>
        </div>
      </div>
    `;

    document.getElementById('drv-arrived-btn').addEventListener('click', () => {
      this.driverArrived(ride.id);
      this._driverShowArrivedView(ride, userName, initials);
    }, { once: true });

    this._attachDriverCancelBtn(ride.id);
  },

  _driverShowArrivedView(ride, userName, initials) {
    this.enviarMIT('DRIVER_ARRIVED');
    const activeView = document.getElementById('drv-active-ride');
    document.getElementById('drv-status-text').textContent = 'Llegaste al usuario';

    activeView.innerHTML = `
      <div class="bg-white rounded-2xl p-4 md:p-5 shadow-[0_10px_30px_rgba(30,41,59,0.15)] animate-slide-up">
        <div class="flex items-center gap-3 mb-4">
          <div class="w-12 h-12 rounded-full bg-[#e8f5e9] text-[#2e7d32] flex items-center justify-center">
            <span class="material-symbols-outlined text-[28px]" style="font-variation-settings:'FILL' 1;">check_circle</span>
          </div>
          <div class="min-w-0 flex-1">
            <p class="text-sm font-bold text-[#191b23]">${userName}</p>
            <p class="text-xs text-[#2e7d32] font-medium">Llegaste al usuario</p>
          </div>
        </div>
        <div class="flex items-center gap-3 p-3 bg-[#e8f5e9] rounded-xl mb-4">
          <span class="material-symbols-outlined text-[#2e7d32]">hourglass_top</span>
          <p class="text-xs text-[#1b5e20]">Esperando que el usuario inicie el viaje...</p>
        </div>
        <button id="drv-cancel-ride-btn" class="w-full h-11 bg-[#ffdad6] text-[#ba1a1a] text-sm font-semibold rounded-xl hover:bg-[#ffd1cc] active:scale-[0.98] transition-all cursor-pointer">
          Cancelar Viaje
        </button>
      </div>
    `;
    this._attachDriverCancelBtn(ride.id);
  },

  _driverShowTripInProgress(ride, userName, initials) {
    this.enviarMIT('RIDE_STARTED');
    const activeView = document.getElementById('drv-active-ride');
    document.getElementById('drv-status-text').textContent = 'Viaje en curso';

    activeView.innerHTML = `
      <div class="bg-white rounded-2xl p-4 md:p-5 shadow-[0_10px_30px_rgba(30,41,59,0.15)] animate-slide-up">
        <div class="flex items-center gap-3 mb-4">
          <div class="animate-pulse-dot w-3 h-3 bg-[#004ac6] rounded-full flex-shrink-0"></div>
          <div class="min-w-0 flex-1">
            <p class="text-sm font-bold text-[#191b23]">Viaje en curso</p>
            <p class="text-xs text-[#434655]">Llevando a ${userName} al destino</p>
          </div>
        </div>
        <div class="flex items-center gap-3 p-3 bg-[#f0f7ff] rounded-xl mb-4">
          <span class="material-symbols-outlined text-[#004ac6]">location_on</span>
          <p class="text-xs text-[#434655]">Destino: ${ride.toName ? ride.toName.slice(0, 60) : 'Destino'}</p>
        </div>
        <button id="drv-complete-btn" class="w-full h-11 bg-[#2e7d32] text-white text-sm font-semibold rounded-xl hover:bg-[#1b5e20] transition-all cursor-pointer">
          Completar Viaje
        </button>
        <button id="drv-cancel-ride-btn" class="mt-3 w-full h-11 bg-[#ffdad6] text-[#ba1a1a] text-sm font-semibold rounded-xl hover:bg-[#ffd1cc] active:scale-[0.98] transition-all cursor-pointer">
          Cancelar Viaje
        </button>
      </div>
    `;

    document.getElementById('drv-complete-btn').addEventListener('click', () => {
      this.completeTrip(ride.id);
      this._driverShowCompletedView();
    }, { once: true });

    this._attachDriverCancelBtn(ride.id);
  },

  _attachDriverCancelBtn(rideId) {
    const btn = document.getElementById('drv-cancel-ride-btn');
    if (!btn) return;
    btn.addEventListener('click', () => {
      APP._showConfirm(
        '¿Estás seguro de que deseas cancelar el viaje? El usuario será notificado y el viaje finalizará.',
        () => {
          const d = APP._drv;
          APP.cancelRide(rideId, 'driver');
          d.activeRideId = null;
          APP._driverUpdateAvailUI();
          APP._driverShowCancelledView(null, true);
        },
        { title: 'Cancelar viaje' }
      );
    });
  },

  _driverShowCancelledView(ride, wasDriver) {
    const activeView = document.getElementById('drv-active-ride');
    document.getElementById('drv-status-text').textContent = 'Viaje cancelado';

    activeView.innerHTML = `
      <div class="bg-white rounded-2xl p-4 md:p-5 shadow-[0_10px_30px_rgba(30,41,59,0.15)] animate-slide-up text-center">
        <div class="inline-flex items-center justify-center w-14 h-14 bg-[#ffdad6] rounded-full mb-3">
          <span class="material-symbols-outlined text-[#ba1a1a] text-[32px]" style="font-variation-settings:'FILL' 1;">cancel</span>
        </div>
        <p class="text-base font-bold text-[#191b23]">Viaje cancelado</p>
        <p class="text-sm text-[#434655] mt-1">${wasDriver ? 'Has cancelado el viaje.' : 'El usuario canceló el viaje.'}</p>
        <button id="drv-cancel-back-btn" class="mt-4 w-full h-11 bg-[#004ac6] text-white text-sm font-semibold rounded-xl hover:bg-[#2563eb] transition-all cursor-pointer">
          Buscar más viajes
        </button>
      </div>
    `;

    document.getElementById('drv-cancel-back-btn').addEventListener('click', () => {
      const d = APP._drv;
      d.activeRideId = null;
      document.getElementById('drv-active-ride').classList.add('hidden');
      document.getElementById('drv-requests-view').classList.remove('hidden');
      document.getElementById('drv-status-text').textContent = 'Esperando solicitudes...';
      if (d.pickupMarker) { d.map.removeLayer(d.pickupMarker); d.pickupMarker = null; }
      if (d.routeLine) { d.map.removeLayer(d.routeLine); d.routeLine = null; }
      const c = d.marker.getLatLng();
      d.map.setView([c.lat, c.lng], 16);
      this._driverUpdateAvailUI();
      this._driverLoadRequests();
    }, { once: true });
  },

  _driverShowCompletedView() {
    this.enviarMIT('RIDE_COMPLETED');
    const activeView = document.getElementById('drv-active-ride');
    document.getElementById('drv-status-text').textContent = 'Viaje completado';
    document.getElementById('drv-available-badge').innerHTML = '<span class="w-1.5 h-1.5 bg-[#2e7d32] rounded-full"></span> Disponible';
    document.getElementById('drv-available-badge').className = 'flex items-center gap-1.5 text-xs font-medium text-[#2e7d32] bg-[#e8f5e9] px-3 py-1 rounded-full';

    activeView.innerHTML = `
      <div class="bg-white rounded-2xl p-4 md:p-5 shadow-[0_10px_30px_rgba(30,41,59,0.15)] animate-slide-up text-center">
        <div class="inline-flex items-center justify-center w-14 h-14 bg-[#e8f5e9] rounded-full mb-3">
          <span class="material-symbols-outlined text-[#2e7d32] text-[32px]" style="font-variation-settings:'FILL' 1;">check_circle</span>
        </div>
        <p class="text-base font-bold text-[#191b23]">Viaje completado</p>
        <p class="text-sm text-[#434655] mt-1">Gracias por conducir con ChasquiMoto</p>
        <button id="drv-back-btn" class="mt-4 w-full h-11 bg-[#004ac6] text-white text-sm font-semibold rounded-xl hover:bg-[#2563eb] transition-all cursor-pointer">
          Buscar más viajes
        </button>
      </div>
    `;

    document.getElementById('drv-back-btn').addEventListener('click', () => {
      const d = APP._drv;
      d.activeRideId = null;
      document.getElementById('drv-active-ride').classList.add('hidden');
      document.getElementById('drv-requests-view').classList.remove('hidden');
      document.getElementById('drv-status-text').textContent = 'Esperando solicitudes...';
      if (d.pickupMarker) { d.map.removeLayer(d.pickupMarker); d.pickupMarker = null; }
      if (d.routeLine) { d.map.removeLayer(d.routeLine); d.routeLine = null; }
      const c = d.marker.getLatLng();
      d.map.setView([c.lat, c.lng], 16);
      this._driverLoadRequests();
    }, { once: true });
  },

  /* ══════════════════════════════════════════════════════════════
     INIT
     ══════════════════════════════════════════════════════════════ */

  init() {
    this._listenRides();
    this._listenUsers();
    let hash = window.location.hash.replace('#', '') || 'landing';
    const session = this.getSession();
    if (session && hash === 'landing') {
      hash = session.role === 'driver' ? 'driver' : 'passenger';
    }
    this.mostrarVista(hash);
  }
};

/* ─── Bootstrap ─── */

APP.restoreSessionFromUrl();
APP.init();
