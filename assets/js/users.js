Object.assign(APP, {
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
    if (this.fsUserReady()) {
      const current = firebase.auth().currentUser;
      const me = current && users.find(u => u.uid === current.uid);
      if (me) this._usersDb().doc(me.uid).set(me).catch(() => {});
    }
  },

  _upsertUser(user) {
    const users = this.getUsers();
    const i = users.findIndex(u => u.uid === user.uid || (u.email && u.email === user.email));
    if (i >= 0) users[i] = user;
    else users.push(user);
    this.saveUsers(users);
  },

  _listenUsers() {
    if (!this.fsReady()) return;
    /* Igual que en viajes: sin sesión activa request.auth es null y las reglas
       deniegan la lectura. Esperamos a onAuthStateChanged para adjuntar la
       escucha solo cuando el usuario está autenticado. */
    if (!this.fsUserReady()) return;
    if (this._usersListenerAttached) return;
    this._usersListenerAttached = true;
    if (this._usersUnsub) { try { this._usersUnsub(); } catch (e) {} this._usersUnsub = null; }
    this._usersUnsub = this._usersDb().onSnapshot(
      snap => {
        const remote = [];
        snap.forEach(doc => {
          let d = doc.data();
          /* Conserva los datos locales (foto, teléfono y vehículo) si la
             copia remota aún no los tiene, para que el snapshot de Firestore
             no sobrescriba la información registrada por el conductor. */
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
        if (err && (err.code === 'permission-denied' || err.code === 'unauthenticated' || err.code === 'unknown')) {
          this._usersListenerAttached = false;
          if (this._usersUnsub) { try { this._usersUnsub(); } catch (e) {} this._usersUnsub = null; }
        }
        if (err && err.code === 'permission-denied') {
          console.warn('Firestore usuarios: revisa las reglas de seguridad (se requiere auth).');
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
      this._avatarRender(avatar, user);
      if (dropName) dropName.textContent = user.name;
      if (dropEmail) dropEmail.textContent = user.email;
    }
    if (view === 'driver') {
      const d = APP._drv;
      if (d && !d.activeRideId && d.available) this._driverLoadRequests();
      if (d && !d.map) this._driverInitMap();
      if (d && d.map) this._driverUpdateUserMarker();
    }
    if (view === 'passenger') {
      const p = APP._pass;
      if (p && !p.map) this._passengerGetLocation();
      if (p && p.map) this._passengerUpdateDriverMarkers();
    }
  },

  setDriverAvailable(email, available) {
    const users = this.getUsers();
    const driver = users.find(u => u.email === email);
    if (driver) {
      driver.available = available;
      this.saveUsers(users);
    }
  },

  updateDriverLocation(email, lat, lng) {
    this.updateUserLocation(email, lat, lng);
  },

  updateUserLocation(email, lat, lng) {
    const users = this.getUsers();
    const u = users.find(x => x.email === email);
    if (u) {
      u.location = { lat, lng };
      this.saveUsers(users);
    }
  },

  getDriverByEmail(email) {
    return this.getUsers().find(u => u.email === email && u.role === 'driver');
  }
});
