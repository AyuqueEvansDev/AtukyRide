const APP = {
  STORAGE_KEY: 'atukiride_users',
  SESSION_KEY: 'atukiride_session',
  RIDES_KEY: 'atukiride_rides',
  MESSAGES_KEY: 'atukiride_messages',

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

  _get(key, defaultVal) {
    const val = localStorage.getItem(key);
    if (val !== null) return JSON.parse(val);
    try {
      const all = JSON.parse(window.name || '{}');
      if (all && key in all) return all[key];
    } catch (e) { /* window.name not available */ }
    return defaultVal;
  },

  _set(key, value) {
    localStorage.setItem(key, JSON.stringify(value));
    try {
      const all = JSON.parse(window.name || '{}');
      all[key] = value;
      window.name = JSON.stringify(all);
    } catch (e) { /* window.name not available */ }
  },

  _remove(key) {
    localStorage.removeItem(key);
    try {
      const all = JSON.parse(window.name || '{}');
      delete all[key];
      window.name = JSON.stringify(all);
    } catch (e) { /* window.name not available */ }
  },

  getUrlParam(name) {
    return new URLSearchParams(window.location.search).get(name);
  },

  /* ─── Auth ─── */

  getUsers() {
    return this._get(this.STORAGE_KEY, []);
  },

  saveUsers(users) {
    this._set(this.STORAGE_KEY, users);
  },

  getSession() {
    const val = sessionStorage.getItem(this.SESSION_KEY);
    return val ? JSON.parse(val) : null;
  },

  saveSession(email, role) {
    sessionStorage.setItem(this.SESSION_KEY, JSON.stringify({
      email, role, timestamp: Date.now()
    }));
  },

  clearSession() {
    sessionStorage.removeItem(this.SESSION_KEY);
  },

  restoreSessionFromUrl() {
    const email = this.getUrlParam('session');
    const role = this.getUrlParam('role');
    if (email && role && !this.getSession()) {
      const users = this.getUsers();
      if (users.find(u => u.email === email)) {
        this.saveSession(email, role);
      }
      try {
        const url = new URL(window.location);
        url.searchParams.delete('session');
        url.searchParams.delete('role');
        window.history.replaceState({}, '', url);
      } catch (e) { /* URL cleanup not critical */ }
    }
  },

  register(name, email, phone, password, role) {
    const users = this.getUsers();
    if (users.find(u => u.email === email)) {
      this.enviarMIT('REGISTER_ERROR');
      return { success: false, error: 'Este correo ya está registrado.' };
    }
    const user = {
      name, email, phone, password, role,
      photo: '',
      created: Date.now()
    };
    if (role === 'driver') {
      user.available = true;
      user.car = { model: '', color: '', plate: '', photo: '' };
      user.rating = 5.0;
      user.rides = 0;
      user.location = null;
    }
    users.push(user);
    this.saveUsers(users);
    this.enviarMIT('REGISTER_OK');
    return { success: true };
  },

  login(email, password) {
    const users = this.getUsers();
    const user = users.find(u => u.email === email && u.password === password);
    if (!user) {
      this.enviarMIT('LOGIN_ERROR');
      return { success: false, error: 'Correo o contraseña incorrectos.' };
    }
    this.saveSession(email, user.role);
    const roleLabel = user.role === 'driver' ? 'driver' : 'passenger';
    this.enviarMIT('LOGIN_OK|' + roleLabel);
    return { success: true, user };
  },

  logout() {
    const session = this.getSession();
    if (session && session.role === 'driver') {
      this.setDriverAvailable(session.email, false);
    }
    this._passengerStopWatch();
    this._driverStopWatch();
    this.clearSession();
    this.navegar('login.html', 'LOGOUT');
  },

  getCurrentUser() {
    const session = this.getSession();
    if (!session) return null;
    const users = this.getUsers();
    return users.find(u => u.email === session.email) || null;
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

  /* ─── Drivers & Seed ─── */

  seedUsers() {
    const users = this.getUsers();
    const existingDrivers = users.filter(u => u.role === 'driver');
    if (existingDrivers.length >= 3 && users.find(u => u.email === 'maria@atukiride.com')) return;

    if (!users.find(u => u.email === 'maria@atukiride.com')) {
      users.push({
        name: 'María García', email: 'maria@atukiride.com', phone: '+51 999 111 222',
        password: 'user123', role: 'user', created: Date.now() - 86400000 * 30
      });
    }

    const fakeDrivers = [
      {
        name: 'Carlos Méndez', email: 'carlos@atukiride.com', phone: '+51 999 123 456',
        password: 'driver123', role: 'driver', available: true,
        car: { model: 'Toyota Prius', color: 'Plata', plate: 'ABC-123' },
        rating: 4.9, rides: 342, created: Date.now() - 86400000 * 30, location: null
      },
      {
        name: 'Ana López', email: 'ana@atukiride.com', phone: '+51 999 876 543',
        password: 'driver123', role: 'driver', available: true,
        car: { model: 'Nissan Leaf', color: 'Blanco', plate: 'XYZ-789' },
        rating: 4.8, rides: 215, created: Date.now() - 86400000 * 20, location: null
      },
      {
        name: 'Roberto Díaz', email: 'roberto@atukiride.com', phone: '+51 999 246 810',
        password: 'driver123', role: 'driver', available: true,
        car: { model: 'Chevrolet Bolt', color: 'Azul', plate: 'DEF-456' },
        rating: 4.7, rides: 178, created: Date.now() - 86400000 * 15, location: null
      }
    ];

    fakeDrivers.forEach(d => {
      if (!users.find(u => u.email === d.email)) {
        users.push(d);
      }
    });

    this.saveUsers(users);
  },

  getAvailableDrivers() {
    return this.getUsers().filter(u => u.role === 'driver' && u.available);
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

  getRides() {
    return this._get(this.RIDES_KEY, []);
  },

  saveRides(rides) {
    this._set(this.RIDES_KEY, rides);
  },

  createRide(userEmail, fromName, toName, fromCoords, toCoords, objetos, precio) {
    const rides = this.getRides();
    const ride = {
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      userEmail,
      driverEmail: null,
      fromName, toName,
      fromLat: fromCoords[0], fromLng: fromCoords[1],
      toLat: toCoords[0], toLng: toCoords[1],
      objetos: objetos || 0,
      precio: precio || 0,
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

  findDriverForRide(rideId) {
    const available = this.getAvailableDrivers();
    if (available.length === 0) return null;
    const driver = available[Math.floor(Math.random() * available.length)];
    const rides = this.getRides();
    const ride = rides.find(r => r.id === rideId);
    if (!ride || ride.status !== 'searching') return null;

    ride.driverEmail = driver.email;
    ride.status = 'accepted';
    ride.acceptedAt = Date.now();
    this.saveRides(rides);

    this.setDriverAvailable(driver.email, false);

    return driver;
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

  cancelRide(rideId) {
    const rides = this.getRides();
    const ride = rides.find(r => r.id === rideId);
    if (!ride) return null;
    ride.status = 'cancelled';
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

  getActiveRideForUser(email) {
    return this.getRides().find(r =>
      r.userEmail === email &&
      ['searching', 'accepted', 'arrived', 'in_progress'].includes(r.status)
    );
  },

  getPendingRidesForDrivers() {
    return this.getRides().filter(r => r.status === 'searching');
  },

  getActiveRideForDriver(email) {
    return this.getRides().find(r =>
      r.driverEmail === email &&
      ['accepted', 'arrived', 'in_progress'].includes(r.status)
    );
  },

  /* ─── Simulation ─── */

  simulateDriverSearch(rideId, callbacks) {
    const timeout = 2000 + Math.random() * 2000;

    const timer = setTimeout(() => {
      const driver = this.findDriverForRide(rideId);
      if (driver && callbacks.onFound) {
        callbacks.onFound(driver);

        setTimeout(() => {
          if (callbacks.onArriving) callbacks.onArriving();
        }, 5000);

        setTimeout(() => {
          this.driverArrived(rideId);
          if (callbacks.onArrived) callbacks.onArrived();
        }, 10000);
      } else {
        if (callbacks.onNotFound) callbacks.onNotFound();
      }
    }, timeout);

    return { cancel: () => clearTimeout(timer) };
  },

  /* ══════════════════════════════════════════════════════════════
     CHAT (pasajero ↔ conductor)
     ══════════════════════════════════════════════════════════════ */

  _chat: null,

  getMessages() {
    return this._get(this.MESSAGES_KEY, []);
  },

  saveMessages(messages) {
    this._set(this.MESSAGES_KEY, messages);
  },

  getConversation(rideId) {
    return this.getMessages()
      .filter(m => m.rideId === rideId)
      .sort((a, b) => a.timestamp - b.timestamp);
  },

  _chatOtherEmail(user, rideId) {
    const ride = this.getRides().find(r => r.id === rideId);
    if (!ride) return null;
    return user.role === 'driver' ? ride.userEmail : (ride.driverEmail || null);
  },

  openChat(rideId, otherName) {
    this._stopChatPolling();
    this._chat = { rideId, otherName, poll: null };
    document.getElementById('chat-title').textContent = 'Chat con la moto taxi';
    document.getElementById('chat-subtitle').textContent = otherName || 'Moto taxi';
    document.getElementById('chat-modal').classList.remove('hidden');
    this._chatRender();
    this._startChatPolling();
    const input = document.getElementById('chat-input');
    input.value = '';
    setTimeout(() => input.focus(), 100);
  },

  closeChat() {
    this._stopChatPolling();
    this._chat = null;
    document.getElementById('chat-modal').classList.add('hidden');
  },

  sendChatMessage(text) {
    const user = this.getCurrentUser();
    if (!user || !this._chat || !this._chat.rideId) return false;
    const messages = this.getMessages();
    messages.push({
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      rideId: this._chat.rideId,
      from: user.email,
      to: this._chatOtherEmail(user, this._chat.rideId),
      text,
      timestamp: Date.now()
    });
    this.saveMessages(messages);
    return true;
  },

  _startChatPolling() {
    this._stopChatPolling();
    if (!this._chat) return;
    this._chat.poll = setInterval(() => this._chatRender(), 2000);
  },

  _stopChatPolling() {
    if (this._chat && this._chat.poll) {
      clearInterval(this._chat.poll);
      this._chat.poll = null;
    }
  },

  _chatInit() {
    document.getElementById('chat-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const input = document.getElementById('chat-input');
      const text = input.value.trim();
      if (!text) return;
      if (APP.sendChatMessage(text)) {
        input.value = '';
        APP._chatRender();
      }
    });
  },

  _chatRender() {
    const user = this.getCurrentUser();
    if (!user || !this._chat) return;
    const container = document.getElementById('chat-messages');
    const messages = this.getConversation(this._chat.rideId);

    if (messages.length === 0) {
      container.innerHTML = `
        <div class="text-center py-8 text-sm text-[#737686]">
          <span class="material-symbols-outlined text-[32px] block mb-2">forum</span>
          Envía un mensaje para iniciar la conversación
        </div>
      `;
      return;
    }

    container.innerHTML = messages.map(m => {
      const mine = m.from === user.email;
      const time = new Date(m.timestamp);
      const timeStr = time.toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' });
      return `
        <div class="flex ${mine ? 'justify-end' : 'justify-start'}">
          <div class="${mine ? 'bg-[#004ac6] text-white' : 'bg-[#f3f3fe] text-[#191b23]'} max-w-[75%] px-3 py-2 rounded-2xl text-sm">
            <p class="break-words">${this._escapeHtml(m.text)}</p>
            <p class="${mine ? 'text-white/60' : 'text-[#737686]'} text-[10px] mt-0.5 text-right">${timeStr}</p>
          </div>
        </div>
      `;
    }).join('');

    container.scrollTop = container.scrollHeight;
  },

  _escapeHtml(str) {
    return String(str).replace(/[&<>"']/g, c => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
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
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const email = document.getElementById('login-email').value;
      const password = document.getElementById('login-password').value;
      const errorEl = document.getElementById('login-error');
      const btn = form.querySelector('button[type="submit"]');

      const result = APP.login(email, password);

      if (!result.success) {
        errorEl.textContent = result.error;
        errorEl.classList.remove('hidden');
        return;
      }

      errorEl.classList.add('hidden');
      btn.disabled = true;
      btn.innerHTML = '<span class="material-symbols-outlined animate-spin">progress_activity</span>';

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
    const session = this.getSession();
    let banner = document.getElementById('login-banner');
    if (session) {
      if (!banner) {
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

    document.getElementById('reg-form').addEventListener('submit', (e) => {
      e.preventDefault();

      const name = document.getElementById('reg-name').value;
      const email = document.getElementById('reg-email').value;
      const phone = document.getElementById('reg-phone').value;
      const password = document.getElementById('reg-password').value;
      const errorEl = document.getElementById('reg-error');
      const successEl = document.getElementById('reg-success');
      const btn = document.getElementById('reg-form').querySelector('button[type="submit"]');

      errorEl.classList.add('hidden');
      successEl.classList.add('hidden');

      if (!name || !email || !phone || !password) {
        errorEl.textContent = 'Todos los campos son obligatorios.';
        errorEl.classList.remove('hidden');
        return;
      }

      const result = APP.register(name, email, phone, password, selectedRole);

      if (!result.success) {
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

      APP.saveSession(email, selectedRole);
      successEl.textContent = 'Cuenta creada con éxito. Redirigiendo...';
      successEl.classList.remove('hidden');
      btn.disabled = true;
      btn.innerHTML = '<span class="material-symbols-outlined animate-spin">progress_activity</span>';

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
    objetos: 0, distanceM: 0, precio: 0,
    locality: '', follow: false, availableMarkers: [], availablePollTimer: null,
    watchId: null, driverEmail: null, driverMarker: null, driverTrackingTimer: null,
    trafficTimer: null, etaInterval: null, traffic: 1.0, durationS: 0, etaMs: 0,
    rideId: null, pollInterval: null, notifiedStatus: null, simTimer: null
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

    document.getElementById('pass-request-btn').addEventListener('click', () => APP._passengerRequestRide());

    document.querySelectorAll('#pass-route-info .obj-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        APP._pass.objetos = parseInt(btn.dataset.obj, 10);
        document.querySelectorAll('#pass-route-info .obj-btn').forEach(b => {
          if (b === btn) {
            b.className = 'obj-btn flex-1 h-10 rounded-xl border-2 border-[#004ac6] bg-[#eeefff] text-[#004ac6] text-sm font-semibold transition-all cursor-pointer';
          } else {
            b.className = 'obj-btn flex-1 h-10 rounded-xl border-2 border-[#c3c6d7] bg-transparent text-[#434655] text-sm font-semibold transition-all cursor-pointer';
          }
        });
        APP._passengerRefreshPrecio();
      });
    });

    document.getElementById('pass-btn-home').addEventListener('click', () => {
      APP._passengerSearchPlace('Miraflores, Lima, Perú');
    });
    document.getElementById('pass-btn-work').addEventListener('click', () => {
      APP._passengerSearchPlace('San Isidro, Lima, Perú');
    });

    document.getElementById('pass-history-btn').addEventListener('click', () => {
      APP._showHistory('user');
    });

    document.getElementById('pass-profile-btn').addEventListener('click', () => {
      APP._openProfile();
    });

    document.getElementById('pass-locate-btn').addEventListener('click', () => {
      const p = APP._pass;
      if (p.userCoords && p.map) {
        p.follow = true;
        p.map.setView(p.userCoords, 16);
        APP._passengerGetLocality(p.userCoords[0], p.userCoords[1]);
      }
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
      p.map.setView([lat, lng], w < 640 ? 13 : w < 1024 ? 14 : 15);
      if (p.userMarker) p.userMarker.setLatLng([lat, lng]);
      setTimeout(() => p.map.invalidateSize(), 50);
      return;
    }

    p.map = L.map('map-passenger', {
      center: [lat, lng],
      zoom: w < 640 ? 13 : w < 1024 ? 14 : 15,
      zoomControl: w >= 768,
      attributionControl: false
    });
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19 }).addTo(p.map);

    p.map.on('dragstart', () => { p.follow = false; });
    p.follow = true;

    const icon = L.divIcon({
      html: '<div style="background:#004ac6;width:16px;height:16px;border:3px solid white;border-radius:50%;box-shadow:0 2px 8px rgba(0,0,0,0.3)"></div>',
      iconSize: [16, 16], iconAnchor: [8, 8], className: ''
    });
    p.userMarker = L.marker([lat, lng], { icon }).addTo(p.map).bindPopup('Estás aquí').openPopup();
    p.userCoords = [lat, lng];
    document.getElementById('pass-status-bar').classList.remove('hidden');
    this._passengerGetLocality(lat, lng);
    this._passengerStartAvailablePoll();
    setTimeout(() => p.map.invalidateSize(), 100);
  },

  _passengerGetLocation() {
    const p = APP._pass;
    if (p.watchId) return;
    if (!navigator.geolocation) { this._passengerInitMap(-12.0464, -77.0428); return; }
    let geoDone = false;
    setTimeout(() => { if (!geoDone) { geoDone = true; this._passengerInitMap(-12.0464, -77.0428); } }, 5000);
    p.watchId = navigator.geolocation.watchPosition(
      pos => {
        const { latitude, longitude } = pos.coords;
        if (!geoDone) { geoDone = true; this._passengerInitMap(latitude, longitude); }
        else { this._passengerUpdatePosition(latitude, longitude); }
      },
      () => { if (!geoDone) { geoDone = true; this._passengerInitMap(-12.0464, -77.0428); } },
      { enableHighAccuracy: true, maximumAge: 2000, timeout: 10000 }
    );
  },

  _passengerUpdatePosition(lat, lng) {
    const p = APP._pass;
    p.userCoords = [lat, lng];
    if (p.userMarker) p.userMarker.setLatLng([lat, lng]);
    if (p.follow && !p.driverEmail && p.map) {
      p.map.setView([lat, lng], Math.max(p.map.getZoom(), 15));
    }
    if (!p._locFetched || Date.now() - p._locFetched > 60000) {
      p._locFetched = Date.now();
      this._passengerGetLocality(lat, lng);
    }
    if (p.destCoords && p.routeLine && !p.rideId) {
      const now = Date.now();
      if (!p._lastRouteUpdate || now - p._lastRouteUpdate > 30000) {
        p._lastRouteUpdate = now;
        this._passengerGetRoute(lat, lng, p.destCoords[0], p.destCoords[1]).then(data => {
          if (!data || !data.routes || !data.routes[0] || p.rideId) return;
          const r = data.routes[0];
          p.routeLine.setLatLngs(r.geometry.coordinates.map(c => [c[1], c[0]]));
          p.distanceM = r.distance;
          p.durationS = r.duration;
          document.getElementById('pass-dist-value').textContent = this._fmtDist(r.distance);
          document.getElementById('pass-time-value').textContent = this._fmtTime(r.duration);
          this._passengerUpdateETA();
        });
      }
    }
  },

  _passengerStopWatch() {
    const p = APP._pass;
    if (p.watchId) { navigator.geolocation.clearWatch(p.watchId); p.watchId = null; }
  },

  _passengerStartDriverTracking(driver) {
    this._passengerStopDriverTracking();
    const p = APP._pass;
    p.driverEmail = driver.email;
    p.follow = true;

    const motoIcon = L.divIcon({
      html: '<div style="background:#004ac6;width:24px;height:24px;border-radius:50%;display:flex;align-items:center;justify-content:center;color:#fff;border:3px solid white;box-shadow:0 2px 8px rgba(0,0,0,0.4)">' +
            '<span style="font-size:13px;font-family:\'Material Symbols Outlined\';">two_wheeler</span></div>',
      iconSize: [24, 24], iconAnchor: [12, 12], className: ''
    });

    const from = p.userCoords || [-12.0464, -77.0428];
    const lat0 = from[0] + 0.006, lng0 = from[1] - 0.006;
    const lat1 = from[0], lng1 = from[1];

    p.driverMarker = L.marker([lat0, lng0], { icon: motoIcon })
      .addTo(p.map)
      .bindPopup('<b>' + driver.name + '</b><br/>En camino hacia ti');
    p.driverTripStart = Date.now();
    p.driverMoveDur = 10000;

    p.driverTrackingTimer = setInterval(() => {
      const cur = p.driverEmail ? APP.getDriverByEmail(p.driverEmail) : null;
      let tlat, tlng;
      if (cur && cur.location && cur.location.lat) {
        tlat = cur.location.lat;
        tlng = cur.location.lng;
      } else {
        const elapsed = Date.now() - p.driverTripStart;
        const t = Math.min(1, elapsed / p.driverMoveDur);
        tlat = lat0 + (lat1 - lat0) * t;
        tlng = lng0 + (lng1 - lng0) * t;
      }
      p.driverMarker.setLatLng([tlat, tlng]);
      if (p.follow && p.map) {
        p.map.setView([tlat, tlng], Math.max(p.map.getZoom(), 15));
      }
    }, 1000);
  },

  _passengerStopDriverTracking() {
    const p = APP._pass;
    if (p.driverTrackingTimer) { clearInterval(p.driverTrackingTimer); p.driverTrackingTimer = null; }
    if (p.driverMarker) { p.driverMarker.remove(); p.driverMarker = null; }
    p.driverEmail = null;
  },

  _passengerGetLocality(lat, lng) {
    this._passengerReverseGeocode(lat, lng);
  },

  _passengerReverseGeocode(lat, lng) {
    const p = APP._pass;
    fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&zoom=16`)
      .then(r => r.json())
      .then(d => {
        const name = this._localityName(d);
        if (!name) return;
        p.locality = name;
        const el = document.getElementById('pass-locality-value');
        if (el) el.textContent = 'Localidad: ' + name;
        document.getElementById('pass-locality-chip').classList.remove('hidden');
      })
      .catch(() => {});
  },

  _localityName(d) {
    const a = d.address || {};
    return a.suburb || a.neighbourhood || a.town || a.city_district ||
           a.city || a.municipality || a.village || a.district || '';
  },

  _passengerStartAvailablePoll() {
    this._passengerStopAvailablePoll();
    const p = APP._pass;
    this._passengerShowAvailableDrivers();
    p.availablePollTimer = setInterval(() => this._passengerShowAvailableDrivers(), 15000);
  },

  _passengerStopAvailablePoll() {
    const p = APP._pass;
    if (p.availablePollTimer) { clearInterval(p.availablePollTimer); p.availablePollTimer = null; }
  },

  _passengerShowAvailableDrivers() {
    const p = APP._pass;
    if (!p.map) return;
    const AvailableDrivers = this.getAvailableDrivers();
    p.availableMarkers.forEach(m => p.map.removeLayer(m));
    p.availableMarkers = [];

    const base = p.userCoords || [-12.0464, -77.0428];
    AvailableDrivers.forEach(d => {
      let lat, lng;
      if (d.location && d.location.lat) {
        lat = d.location.lat;
        lng = d.location.lng;
      } else {
        const h = this._hash(d.email);
        lat = base[0] + ((h % 13) - 6) * 0.0025;
        lng = base[1] + ((Math.floor(h / 7) % 13) - 6) * 0.0025;
      }
      const icon = L.divIcon({
        html: '<div style="background:#2e7d32;width:16px;height:16px;border:2px solid white;border-radius:50%;box-shadow:0 2px 8px rgba(0,0,0,0.35)"></div>',
        iconSize: [16, 16], iconAnchor: [8, 8], className: ''
      });
      const m = L.marker([lat, lng], { icon }).addTo(p.map)
        .bindPopup(`<b>${d.name}</b><br/>Disponible · ⭐ ${d.rating} · ${d.rides} viajes`);
      p.availableMarkers.push(m);
    });
  },

  _hash(str) {
    let h = 0;
    for (let i = 0; i < str.length; i++) h = ((h * 31) + str.charCodeAt(i)) >>> 0;
    return h;
  },

  _passengerStartTripEtaCountdown() {
    this._passengerStopTripEtaCountdown();
    const p = APP._pass;
    if (p.etaMs <= 0) p.etaMs = 5 * 60 * 1000 * p.traffic;
    const tick = () => {
      if (p.etaMs > 0) p.etaMs = Math.max(0, p.etaMs - 1000);
      const abs = new Date(Date.now() + p.etaMs);
      const el = document.getElementById('pass-trip-eta');
      if (el) el.textContent = `${abs.getHours().toString().padStart(2, '0')}:${abs.getMinutes().toString().padStart(2, '0')}`;
      const rem = document.getElementById('pass-trip-eta-remaining');
      if (rem) rem.textContent = `En ${Math.max(1, Math.round(p.etaMs / 60000))} min aproximadamente`;
    };
    tick();
    p.etaInterval = setInterval(tick, 1000);
  },

  _passengerStopTripEtaCountdown() {
    const p = APP._pass;
    if (p.etaInterval) { clearInterval(p.etaInterval); p.etaInterval = null; }
  },

  _passengerSearchPlace(q) {
    fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(q)}&limit=5`)
      .then(r => r.json())
      .then(results => {
        if (!results || results.length === 0) { alert('No se encontró el lugar.'); return; }
        const p = results[0];
        this._passengerShowRoute(parseFloat(p.lat), parseFloat(p.lon), p.display_name);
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
      p.distanceM = r.distance;
      p.durationS = r.duration;
      document.getElementById('pass-dist-value').textContent = this._fmtDist(r.distance);
      document.getElementById('pass-time-value').textContent = this._fmtTime(r.duration);
      document.getElementById('pass-route-info').classList.remove('hidden');
      this._passengerSelectObjetos(0);
      this._passengerStartTrafficTimer();
      this._passengerUpdateETA();
    });
  },

  _fmtDist(m) { return m >= 1000 ? `${(m/1000).toFixed(1)} km` : `${Math.round(m)} m`; },
  _fmtTime(s) {
    const m = Math.round(s / 60);
    return m >= 60 ? `${Math.floor(m/60)}h ${m%60}min` : `${m} min`;
  },

  _passengerCalcularPrecio(distanceM, objetos) {
    const TARIFA_BASE = 5.00;
    const TARIFA_KM = 1.50;
    const TARIFA_OBJETO = 1.00;
    const BONIFICACION = 0.10;
    const km = Math.max(0, (distanceM || 0) / 1000);
    const subtotal = TARIFA_BASE + km * TARIFA_KM + objetos * TARIFA_OBJETO;
    return subtotal * (1 + BONIFICACION);
  },

  _passengerSelectObjetos(n) {
    APP._pass.objetos = n;
    document.querySelectorAll('#pass-route-info .obj-btn').forEach(btn => {
      if (parseInt(btn.dataset.obj, 10) === n) {
        btn.className = 'obj-btn flex-1 h-10 rounded-xl border-2 border-[#004ac6] bg-[#eeefff] text-[#004ac6] text-sm font-semibold transition-all cursor-pointer';
      } else {
        btn.className = 'obj-btn flex-1 h-10 rounded-xl border-2 border-[#c3c6d7] bg-transparent text-[#434655] text-sm font-semibold transition-all cursor-pointer';
      }
    });
    this._passengerRefreshPrecio();
  },

  _passengerRefreshPrecio() {
    const p = APP._pass;
    p.precio = this._passengerCalcularPrecio(p.distanceM, p.objetos);
    document.getElementById('pass-precio-value').textContent = 'S/ ' + p.precio.toFixed(2);
  },

  _passengerStartTrafficTimer() {
    this._passengerStopTrafficTimer();
    const p = APP._pass;
    this._passengerUpdateTraffic();
    p.trafficTimer = setInterval(() => this._passengerUpdateTraffic(), 20000);
  },

  _passengerStopTrafficTimer() {
    const p = APP._pass;
    if (p.trafficTimer) { clearInterval(p.trafficTimer); p.trafficTimer = null; }
  },

  _passengerUpdateTraffic() {
    const p = APP._pass;
    const r = Math.random();
    let label, color, factor;
    if (r < 0.4) { label = 'Bajo'; color = '#2e7d32'; factor = 1.0; }
    else if (r < 0.75) { label = 'Moderado'; color = '#f59e0b'; factor = 1.35; }
    else { label = 'Alto'; color = '#ba1a1a'; factor = 1.8; }
    p.traffic = factor;
    const el = document.getElementById('pass-traffic-value');
    if (el) { el.textContent = label; el.style.color = color; }
    this._passengerUpdateETA();
  },

  _passengerUpdateETA() {
    const p = APP._pass;
    p.etaMs = (p.durationS || 0) * 1000 * p.traffic;
    this._passengerRenderETA();
  },

  _passengerRenderETA() {
    const p = APP._pass;
    const el = document.getElementById('pass-eta-value');
    if (!el) return;
    const etaAbs = new Date(Date.now() + p.etaMs);
    const hh = etaAbs.getHours().toString().padStart(2, '0');
    const mm = etaAbs.getMinutes().toString().padStart(2, '0');
    el.textContent = `${hh}:${mm}`;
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
    document.getElementById('pass-precio-value').textContent = 'S/ --';
    document.getElementById('pass-traffic-value').textContent = 'Calculando...';
    document.getElementById('pass-eta-value').textContent = '--:--';
    p.destCoords = null;
    p.destName = '';
    p.objetos = 0;
    p.distanceM = 0;
    p.precio = 0;
    p.durationS = 0;
    p.rideId = null;
    this._passengerStopTrafficTimer();
    this._passengerStopDriverTracking();
    this._passengerStopTripEtaCountdown();
    this._passengerPollCleanup();
  },

  _passengerStartRidePolling(initialStatus) {
    this._passengerStopRidePolling();
    const p = APP._pass;
    p.notifiedStatus = initialStatus || null;
    p.pollInterval = setInterval(() => this._passengerCheckRideStatus(), 2000);
  },

  _passengerStopRidePolling() {
    const p = APP._pass;
    if (p.pollInterval) { clearInterval(p.pollInterval); p.pollInterval = null; }
  },

  _passengerPollCleanup() {
    this._passengerStopRidePolling();
    const p = APP._pass;
    if (p.simTimer) { p.simTimer.cancel(); p.simTimer = null; }
  },

  _passengerCheckRideStatus() {
    const p = APP._pass;
    if (!p.rideId) { this._passengerStopRidePolling(); return; }
    const ride = this.getRides().find(r => r.id === p.rideId);
    if (!ride) { this._passengerStopRidePolling(); return; }

    if (ride.status === 'accepted' && p.notifiedStatus !== 'accepted') {
      p.notifiedStatus = 'accepted';
      const driver = this.getDriverByEmail(ride.driverEmail);
      if (driver) this._passengerShowDriverFound(driver);
    }

    if (ride.status === 'arrived' && p.notifiedStatus !== 'arrived') {
      p.notifiedStatus = 'arrived';
      this._passengerShowDriverArrived();
    }

    if (ride.status === 'completed' && p.notifiedStatus !== 'completed') {
      p.notifiedStatus = 'completed';
      this._passengerStopRidePolling();
      this._passengerCompletedTrip();
    }
  },

  _passengerCancelRide() {
    const p = APP._pass;
    if (!p.rideId) return;
    this.cancelRide(p.rideId);
    this._passengerPollCleanup();
    this._passengerResetUI();
    document.getElementById('pass-status-bar').classList.remove('hidden');
    document.getElementById('pass-status-text').textContent = 'Conductores disponibles cerca';
  },

  _passengerRequestRide() {
    const p = APP._pass;
    if (!p.destCoords || !p.userCoords) return;

    const user = this.getCurrentUser();
    if (!user) return;

    const fromLabel = p.locality ? 'Tu ubicación · ' + p.locality : 'Tu ubicación';
    const ride = this.createRide(user.email, fromLabel, p.destName, p.userCoords, p.destCoords, p.objetos, p.precio);
    p.rideId = ride.id;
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
        <button id="pass-cancel-ride-btn" class="mt-4 w-full h-12 bg-[#ffdad6] text-[#ba1a1a] text-sm font-semibold rounded-xl hover:bg-[#ffcdc8] active:scale-[0.98] transition-all flex items-center justify-center gap-2 cursor-pointer">
          <span class="material-symbols-outlined">close</span>
          Cancelar Viaje
        </button>
      </div>
    `;
    document.getElementById('pass-status-text').textContent = 'Buscando conductor...';
    document.getElementById('pass-cancel-ride-btn').addEventListener('click', () => {
      APP._passengerCancelRide();
    }, { once: true });
    this._passengerStartRidePolling();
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
          <div class="mt-3 flex items-center justify-center gap-4 text-xs text-[#434655]">
            <span class="flex items-center gap-1"><span class="material-symbols-outlined text-[16px]">motorcycle</span> 2 min</span>
            <span class="flex items-center gap-1"><span class="material-symbols-outlined text-[16px]">location_on</span> 0.5 km</span>
          </div>
        </div>
        <button id="pass-chat-btn" class="mt-3 w-full h-11 bg-[#004ac6]/10 text-[#004ac6] text-sm font-semibold rounded-xl hover:bg-[#004ac6]/20 active:scale-[0.98] transition-all flex items-center justify-center gap-2 cursor-pointer">
          <span class="material-symbols-outlined" style="font-variation-settings:'FILL' 1;">chat</span>
          Chatear con la moto taxi
        </button>
        <button id="pass-cancel-ride-btn" class="mt-3 w-full h-11 bg-[#ffdad6] text-[#ba1a1a] text-sm font-semibold rounded-xl hover:bg-[#ffcdc8] active:scale-[0.98] transition-all flex items-center justify-center gap-2 cursor-pointer">
          <span class="material-symbols-outlined">close</span>
          Cancelar Viaje
        </button>
      </div>
    `;
    document.getElementById('pass-status-text').textContent = 'Conductor en camino';
    APP._passengerStartDriverTracking(driver);
    document.getElementById('pass-chat-btn').addEventListener('click', () => {
      APP.openChat(APP._pass.rideId, driver.name);
    });
    document.getElementById('pass-cancel-ride-btn').addEventListener('click', () => {
      APP._passengerCancelRide();
    }, { once: true });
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
        <button id="pass-chat-btn" class="w-full h-11 bg-[#004ac6]/10 text-[#004ac6] text-sm font-semibold rounded-xl hover:bg-[#004ac6]/20 active:scale-[0.98] transition-all flex items-center justify-center gap-2 cursor-pointer mb-3">
          <span class="material-symbols-outlined" style="font-variation-settings:'FILL' 1;">chat</span>
          Chatear con la moto taxi
        </button>
        <button id="pass-start-trip-btn" class="w-full h-12 bg-[#004ac6] text-white text-sm font-semibold rounded-xl shadow-[0_4px_12px_rgba(0,74,198,0.2)] hover:bg-[#2563eb] active:scale-[0.98] transition-all flex items-center justify-center gap-2 cursor-pointer">
          <span class="material-symbols-outlined">play_arrow</span>
          Iniciar Viaje
        </button>
      </div>
    `;
    document.getElementById('pass-status-text').textContent = 'Conductor llegó';

    document.getElementById('pass-chat-btn').addEventListener('click', () => {
      const drv = APP._pass.driverEmail ? APP.getDriverByEmail(APP._pass.driverEmail) : null;
      APP.openChat(APP._pass.rideId, drv ? drv.name : 'Moto taxi');
    });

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
          <p class="text-xs text-[#434655]">Tiempo estimado de llegada (hora exacta)</p>
          <p class="text-2xl font-bold text-[#004ac6] mt-1" id="pass-trip-eta">--:--</p>
          <p class="text-xs text-[#434655] mt-0.5" id="pass-trip-eta-remaining"></p>
        </div>
        <button id="pass-chat-btn" class="mt-3 w-full h-11 bg-[#004ac6]/10 text-[#004ac6] text-sm font-semibold rounded-xl hover:bg-[#004ac6]/20 active:scale-[0.98] transition-all flex items-center justify-center gap-2 cursor-pointer">
          <span class="material-symbols-outlined" style="font-variation-settings:'FILL' 1;">chat</span>
          Chatear con la moto taxi
        </button>
      </div>
    `;
    document.getElementById('pass-status-text').textContent = 'En viaje';

    document.getElementById('pass-chat-btn').addEventListener('click', () => {
      const ride = APP.getRides().find(r => r.id === APP._pass.rideId);
      const drv = ride ? APP.getDriverByEmail(ride.driverEmail) : null;
      APP.openChat(APP._pass.rideId, drv ? drv.name : 'Moto taxi');
    });

    this._passengerStartRidePolling('in_progress');
    this._passengerStopTrafficTimer();
    this._passengerStartTripEtaCountdown();
  },

  _passengerCompletedTrip() {
    this.enviarMIT('RIDE_COMPLETED');
    this._passengerPollCleanup();
    const statusView = document.getElementById('pass-ride-status');
    statusView.innerHTML = `
      <div class="animate-slide-up text-center">
        <div class="inline-flex items-center justify-center w-16 h-16 bg-[#e8f5e9] rounded-full mb-3">
          <span class="material-symbols-outlined text-[#2e7d32] text-[36px]" style="font-variation-settings:'FILL' 1;">check_circle</span>
        </div>
        <p class="text-lg font-bold text-[#191b23]">Viaje completado</p>
        <p class="text-sm text-[#434655] mt-1">Gracias por viajar con AtukiRide</p>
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

  /* ══════════════════════════════════════════════════════════════
     VIEW: DRIVER
     ══════════════════════════════════════════════════════════════ */

  _drv: {
    map: null, marker: null, pickupMarker: null, routeLine: null,
    available: true, activeRideId: null, watchId: null,
    pollInterval: null, tripPollInterval: null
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

    document.getElementById('drv-history-btn').addEventListener('click', () => {
      APP._showHistory('driver');
    });

    document.getElementById('drv-profile-btn').addEventListener('click', () => {
      APP._openProfile();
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

    document.getElementById('drv-auth-login-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const email = document.getElementById('drv-auth-login-email').value;
      const password = document.getElementById('drv-auth-login-pass').value;
      const errorEl = document.getElementById('drv-auth-error');
      errorEl.classList.add('hidden');

      const result = APP.login(email, password);
      if (!result.success) {
        errorEl.textContent = result.error;
        errorEl.classList.remove('hidden');
        return;
      }
      if (result.user.role !== 'driver') {
        errorEl.textContent = 'Esta cuenta no es de conductor. Usa una cuenta de conductor.';
        errorEl.classList.remove('hidden');
        APP.logout();
        return;
      }
      APP.mostrarVista('driver');
    });

    document.getElementById('drv-auth-reg-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const name = document.getElementById('drv-auth-reg-name').value;
      const email = document.getElementById('drv-auth-reg-email').value;
      const phone = document.getElementById('drv-auth-reg-phone').value;
      const password = document.getElementById('drv-auth-reg-pass').value;
      const carModel = document.getElementById('drv-auth-reg-model').value;
      const carColor = document.getElementById('drv-auth-reg-color').value;
      const carPlate = document.getElementById('drv-auth-reg-plate').value;
      const errorEl = document.getElementById('drv-auth-error');
      errorEl.classList.add('hidden');

      if (!name || !email || !phone || !password || !carModel || !carColor || !carPlate) {
        errorEl.textContent = 'Todos los campos son obligatorios.';
        errorEl.classList.remove('hidden');
        return;
      }

      const result = APP.register(name, email, phone, password, 'driver');
      if (!result.success) {
        errorEl.textContent = result.error;
        errorEl.classList.remove('hidden');
        return;
      }

      const users = APP.getUsers();
      const driverUser = users.find(u => u.email === email);
      if (driverUser) {
        driverUser.car = { model: carModel, color: carColor, plate: carPlate };
        APP.saveUsers(users);
      }

      APP.login(email, password);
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
    this._driverStartWatch();
    this._driverStartPolling();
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
      this._driverStartPolling();
    } else {
      badge.innerHTML = '<span class="w-1.5 h-1.5 bg-[#737686] rounded-full"></span> Desconectado';
      badge.className = 'flex items-center gap-1.5 text-xs font-medium text-[#737686] bg-[#f3f3fe] px-3 py-1 rounded-full';
      text.textContent = 'Conectarse';
      document.getElementById('drv-status-bar').classList.add('hidden');
      this._driverStopPolling();
    }
  },

  _driverInitMap() {
    const d = APP._drv;
    if (d.map) { setTimeout(() => d.map.invalidateSize(), 50); return; }

    const driver = this.getCurrentUser();
    if (!driver) return;

    if (!navigator.geolocation) {
      this._driverInitMapWithCoords(-12.0464, -77.0428);
      return;
    }
    let geoDone = false;
    setTimeout(() => { if (!geoDone) { geoDone = true; this._driverInitMapWithCoords(-12.0464, -77.0428); } }, 5000);
    navigator.geolocation.getCurrentPosition(
      pos => { if (!geoDone) { geoDone = true; this._driverInitMapWithCoords(pos.coords.latitude, pos.coords.longitude); } },
      () => { if (!geoDone) { geoDone = true; this._driverInitMapWithCoords(-12.0464, -77.0428); } },
      { enableHighAccuracy: false, timeout: 4000, maximumAge: 120000 }
    );
  },

  _driverInitMapWithCoords(lat, lng) {
    const d = APP._drv;
    const w = window.innerWidth;

    const driver = this.getCurrentUser();
    if (!driver) return;

    d.map = L.map('map-driver', {
      center: [lat, lng],
      zoom: w < 640 ? 12 : 13,
      zoomControl: w >= 768,
      attributionControl: false
    });
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19 }).addTo(d.map);

    const icon = L.divIcon({
      html: '<div style="background:#004ac6;width:16px;height:16px;border:3px solid white;border-radius:50%;box-shadow:0 2px 8px rgba(0,0,0,0.3)"></div>',
      iconSize: [16, 16], iconAnchor: [8, 8], className: ''
    });
    d.marker = L.marker([lat, lng], { icon }).addTo(d.map).bindPopup('Tu ubicación').openPopup();
    this.updateDriverLocation(driver.email, lat, lng);
    document.getElementById('drv-status-bar').classList.remove('hidden');
    this._driverStartWatch();
    setTimeout(() => d.map.invalidateSize(), 100);
  },

  _driverStartWatch() {
    const d = APP._drv;
    if (d.watchId || !navigator.geolocation) return;
    d.watchId = navigator.geolocation.watchPosition(
      pos => {
        const { latitude, longitude } = pos.coords;
        if (d.marker) {
          const ll = d.marker.getLatLng();
          if (ll.lat !== latitude || ll.lng !== longitude) d.marker.setLatLng([latitude, longitude]);
        }
        const driver = this.getCurrentUser();
        if (driver) this.updateDriverLocation(driver.email, latitude, longitude);
      },
      () => {},
      { enableHighAccuracy: true, maximumAge: 2000, timeout: 10000 }
    );
  },

  _driverStopWatch() {
    const d = APP._drv;
    if (d.watchId) { navigator.geolocation.clearWatch(d.watchId); d.watchId = null; }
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
      const user_ = this.getUsers().find(u => u.email === r.userEmail);
      const userName = user_ ? user_.name : 'Usuario';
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
    r.status = 'accepted';
    r.acceptedAt = Date.now();
    this.saveRides(rides);
    this.setDriverAvailable(driver.email, false);
    d.activeRideId = rideId;
    this.enviarMIT('RIDE_ACCEPTED');

    document.getElementById('drv-available-badge').innerHTML = '<span class="w-1.5 h-1.5 bg-[#f59e0b] rounded-full"></span> En viaje';
    document.getElementById('drv-available-badge').className = 'flex items-center gap-1.5 text-xs font-medium text-[#f59e0b] bg-[#fef3c7] px-3 py-1 rounded-full';

    this._driverShowActiveRide(r);
    this._driverStopPolling();
  },

  _driverShowActiveRide(ride) {
    const user_ = this.getUsers().find(u => u.email === ride.userEmail);
    const userName = user_ ? user_.name : 'Usuario';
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
        <div class="flex items-center justify-between p-3 bg-[#f9f9ff] rounded-xl mb-3 text-xs">
          <span class="font-medium text-[#434655]">Objetos: <b class="text-[#191b23]">${ride.objetos || 0}</b></span>
          <span class="font-medium text-[#434655]">Precio: <b class="text-[#004ac6]">S/ ${(ride.precio || 0).toFixed(2)}</b></span>
        </div>
        <div class="flex items-center gap-3 p-3 bg-[#fef3c7] rounded-xl mb-4">
          <span class="material-symbols-outlined text-[#f59e0b]" style="font-variation-settings:'FILL' 1;">info</span>
          <p class="text-xs text-[#92400e]">Dirígete al punto de recogida del usuario.</p>
        </div>
        <div class="flex gap-3 mb-3">
          <button id="drv-chat-btn" class="flex-1 h-11 bg-[#004ac6]/10 text-[#004ac6] text-sm font-semibold rounded-xl hover:bg-[#004ac6]/20 transition-all flex items-center justify-center gap-2 cursor-pointer">
            <span class="material-symbols-outlined" style="font-variation-settings:'FILL' 1;">chat</span>
            Chatear
          </button>
        </div>
        <div class="flex gap-3">
          <button id="drv-arrived-btn" class="flex-1 h-11 bg-[#2e7d32] text-white text-sm font-semibold rounded-xl hover:bg-[#1b5e20] transition-all cursor-pointer">
            Llegué al usuario
          </button>
        </div>
      </div>
    `;

    document.getElementById('drv-arrived-btn').addEventListener('click', () => {
      this.driverArrived(ride.id);
      this._driverShowArrivedView(ride, userName, initials);
    }, { once: true });

    document.getElementById('drv-chat-btn').addEventListener('click', () => {
      APP.openChat(ride.id, userName);
    });
  },

  _driverStartTripPolling(ride, userName, initials) {
    this._driverStopTripPolling();
    const d = APP._drv;
    d.tripPollInterval = setInterval(() => {
      const rides = this.getRides();
      const currentRide = rides.find(r => r.id === ride.id);
      if (!currentRide) { this._driverStopTripPolling(); return; }
      if (currentRide.status === 'cancelled') {
        this._driverStopTripPolling();
        this._driverShowRideCancelled(ride);
        return;
      }
      if (currentRide.status === 'in_progress') {
        this._driverStopTripPolling();
        this._driverShowTripInProgress(ride, userName, initials);
      }
    }, 2000);
  },

  _driverStopTripPolling() {
    const d = APP._drv;
    if (d.tripPollInterval) { clearInterval(d.tripPollInterval); d.tripPollInterval = null; }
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
        <button id="drv-chat-btn" class="w-full h-11 bg-[#004ac6]/10 text-[#004ac6] text-sm font-semibold rounded-xl hover:bg-[#004ac6]/20 transition-all flex items-center justify-center gap-2 cursor-pointer">
          <span class="material-symbols-outlined" style="font-variation-settings:'FILL' 1;">chat</span>
          Chatear
        </button>
      </div>
    `;

    document.getElementById('drv-chat-btn').addEventListener('click', () => {
      APP.openChat(ride.id, userName);
    });

    this._driverStartTripPolling(ride, userName, initials);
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
        <button id="drv-chat-btn" class="w-full h-11 bg-[#004ac6]/10 text-[#004ac6] text-sm font-semibold rounded-xl hover:bg-[#004ac6]/20 transition-all flex items-center justify-center gap-2 cursor-pointer">
          <span class="material-symbols-outlined" style="font-variation-settings:'FILL' 1;">chat</span>
          Chatear
        </button>
        <button id="drv-complete-btn" class="w-full h-11 bg-[#2e7d32] text-white text-sm font-semibold rounded-xl hover:bg-[#1b5e20] transition-all cursor-pointer mt-3">
          Completar Viaje
        </button>
      </div>
    `;

    document.getElementById('drv-chat-btn').addEventListener('click', () => {
      APP.openChat(ride.id, userName);
    });

    document.getElementById('drv-complete-btn').addEventListener('click', () => {
      this.completeTrip(ride.id);
      this._driverShowCompletedView();
    }, { once: true });
  },

  _driverShowCompletedView() {
    this.enviarMIT('RIDE_COMPLETED');
    this._driverStopTripPolling();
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
        <p class="text-sm text-[#434655] mt-1">Gracias por conducir con AtukiRide</p>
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
      d.map.setView([c.lat, c.lng], 13);
      this._driverLoadRequests();
      this._driverStartPolling();
    }, { once: true });
  },

  _driverShowRideCancelled(ride) {
    const activeView = document.getElementById('drv-active-ride');
    document.getElementById('drv-status-text').textContent = 'Viaje cancelado';
    activeView.innerHTML = `
      <div class="bg-white rounded-2xl p-4 md:p-5 shadow-[0_10px_30px_rgba(30,41,59,0.15)] animate-slide-up text-center">
        <div class="inline-flex items-center justify-center w-14 h-14 bg-[#ffdad6] rounded-full mb-3">
          <span class="material-symbols-outlined text-[#ba1a1a] text-[32px]" style="font-variation-settings:'FILL' 1;">cancel</span>
        </div>
        <p class="text-base font-bold text-[#191b23]">Viaje cancelado</p>
        <p class="text-sm text-[#434655] mt-1">El pasajero canceló el viaje</p>
        <button id="drv-back-btn" class="mt-4 w-full h-11 bg-[#004ac6] text-white text-sm font-semibold rounded-xl hover:bg-[#2563eb] transition-all cursor-pointer">
          Buscar más viajes
        </button>
      </div>
    `;

    document.getElementById('drv-available-badge').innerHTML = '<span class="w-1.5 h-1.5 bg-[#2e7d32] rounded-full"></span> Disponible';
    document.getElementById('drv-available-badge').className = 'flex items-center gap-1.5 text-xs font-medium text-[#2e7d32] bg-[#e8f5e9] px-3 py-1 rounded-full';

    document.getElementById('drv-back-btn').addEventListener('click', () => {
      const d = APP._drv;
      d.activeRideId = null;
      document.getElementById('drv-active-ride').classList.add('hidden');
      document.getElementById('drv-requests-view').classList.remove('hidden');
      document.getElementById('drv-status-text').textContent = 'Esperando solicitudes...';
      if (d.pickupMarker) { d.map.removeLayer(d.pickupMarker); d.pickupMarker = null; }
      if (d.routeLine) { d.map.removeLayer(d.routeLine); d.routeLine = null; }
      const c = d.marker.getLatLng();
      d.map.setView([c.lat, c.lng], 13);
      this._driverLoadRequests();
      this._driverStartPolling();
    }, { once: true });
  },

  _driverStartPolling() {
    this._driverStopPolling();
    const d = APP._drv;
    if (!d.available) return;
    this._driverLoadRequests();
    d.pollInterval = setInterval(() => this._driverLoadRequests(), 5000);
  },

  _driverStopPolling() {
    const d = APP._drv;
    if (d.pollInterval) { clearInterval(d.pollInterval); d.pollInterval = null; }
  },

  /* ══════════════════════════════════════════════════════════════
     HISTORY
     ══════════════════════════════════════════════════════════════ */

  _showHistory(role) {
    const user = this.getCurrentUser();
    if (!user) return;

    const rides = this.getRides().filter(r => {
      if (r.status !== 'completed') return false;
      return role === 'driver' ? r.driverEmail === user.email : r.userEmail === user.email;
    });

    rides.sort((a, b) => (b.completedAt || 0) - (a.completedAt || 0));

    const title = document.getElementById('history-title');
    const list = document.getElementById('history-list');
    const modal = document.getElementById('history-modal');

    title.textContent = role === 'driver' ? 'Historial de Viajes' : 'Mis Viajes';

    if (rides.length === 0) {
      list.innerHTML = '<div class="text-center py-8 text-sm text-[#737686]">No hay viajes realizados</div>';
    } else {
      list.innerHTML = rides.map(r => {
        const d = new Date(r.completedAt);
        const fecha = d.toLocaleDateString('es-PE', { day: 'numeric', month: 'long', year: 'numeric' });
        const hora = d.toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' });

        const otro = role === 'driver'
          ? (this.getUsers().find(u => u.email === r.userEmail)?.name || 'Pasajero')
          : (this.getDriverByEmail(r.driverEmail)?.name || 'Conductor');

        return `
          <div class="bg-[#f3f3fe] rounded-xl p-3 space-y-1">
            <div class="flex items-center justify-between">
              <span class="text-xs font-semibold text-[#004ac6]">${fecha}</span>
              <span class="text-xs text-[#737686]">${hora}</span>
            </div>
            <div class="flex items-start gap-2 text-sm">
              <div class="flex flex-col items-center gap-0.5 pt-0.5">
                <span class="w-2 h-2 rounded-full bg-[#004ac6] flex-shrink-0"></span>
                <span class="w-0.5 h-5 bg-[#c3c6d7] flex-shrink-0"></span>
                <span class="w-2 h-2 rounded-full bg-[#bc4800] flex-shrink-0"></span>
              </div>
              <div class="flex-1 min-w-0">
                <p class="text-[#191b23] font-medium truncate">${r.fromName || 'Tu ubicación'}</p>
                <p class="text-[#191b23] truncate">${r.toName || 'Destino'}</p>
              </div>
            </div>
            <div class="flex items-center gap-2 text-xs text-[#434655] pt-1 border-t border-[#c3c6d7]/30">
              <span class="material-symbols-outlined text-[14px]">person</span>
              <span>${otro}</span>
            </div>
          </div>
        `;
      }).join('');
    }

    modal.classList.remove('hidden');
  },

  _closeHistory() {
    document.getElementById('history-modal').classList.add('hidden');
  },

  /* ══════════════════════════════════════════════════════════════
     PROFILE
     ══════════════════════════════════════════════════════════════ */

  _openProfile() {
    const user = this.getCurrentUser();
    if (!user) return;

    const modal = document.getElementById('profile-modal');
    const isDriver = user.role === 'driver';

    document.getElementById('profile-name').value = user.name || '';
    document.getElementById('profile-email').value = user.email || '';
    document.getElementById('profile-phone').value = user.phone || '';

    const fields = document.getElementById('profile-driver-fields');
    if (isDriver) {
      fields.classList.remove('hidden');
      document.getElementById('profile-car-model').value = user.car?.model || '';
      document.getElementById('profile-car-color').value = user.car?.color || '';
      document.getElementById('profile-car-plate').value = user.car?.plate || '';
      this._setProfileImage('profile-car-photo-preview', user.car?.photo);
    } else {
      fields.classList.add('hidden');
    }

    this._setProfileImage('profile-photo-preview', user.photo);

    this._setupPhotoInput('profile-photo-input', 'profile-photo-preview', (dataUrl) => {
      user.photo = dataUrl;
      this._saveUser(user);
    });

    if (isDriver) {
      this._setupPhotoInput('profile-car-photo-input', 'profile-car-photo-preview', (dataUrl) => {
        if (!user.car) user.car = { model: '', color: '', plate: '', photo: '' };
        user.car.photo = dataUrl;
        this._saveUser(user);
      });
    }

    const saveBtn = document.getElementById('profile-save-btn');
    const newBtn = saveBtn.cloneNode(true);
    saveBtn.parentNode.replaceChild(newBtn, saveBtn);
    newBtn.addEventListener('click', () => {
      user.name = document.getElementById('profile-name').value.trim() || user.name;
      user.phone = document.getElementById('profile-phone').value.trim() || user.phone;

      if (isDriver) {
        if (!user.car) user.car = { model: '', color: '', plate: '', photo: '' };
        user.car.model = document.getElementById('profile-car-model').value.trim();
        user.car.color = document.getElementById('profile-car-color').value.trim();
        user.car.plate = document.getElementById('profile-car-plate').value.trim();
      }

      this._saveUser(user);
      this._refreshUI(user);
      this._closeProfile();
    });

    modal.classList.remove('hidden');
  },

  _setProfileImage(previewId, dataUrl) {
    const preview = document.getElementById(previewId);
    if (dataUrl) {
      preview.innerHTML = `<img src="${dataUrl}" class="w-full h-full object-cover"/>`;
    } else {
      const icon = previewId.includes('car')
        ? 'directions_car'
        : 'person';
      preview.innerHTML = `<span class="material-symbols-outlined text-[#737686] text-[36px]">${icon}</span>`;
    }
  },

  _setupPhotoInput(inputId, previewId, onSave) {
    const input = document.getElementById(inputId);
    const newInput = input.cloneNode(true);
    input.parentNode.replaceChild(newInput, input);
    newInput.addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (ev) => {
        const dataUrl = ev.target.result;
        const preview = document.getElementById(previewId);
        preview.innerHTML = `<img src="${dataUrl}" class="w-full h-full object-cover"/>`;
        if (onSave) onSave(dataUrl);
      };
      reader.readAsDataURL(file);
    });
  },

  _saveUser(updated) {
    const users = this.getUsers();
    const idx = users.findIndex(u => u.email === updated.email);
    if (idx !== -1) {
      users[idx] = updated;
      this.saveUsers(users);
    }
  },

  _refreshUI(user) {
    const avatarId = user.role === 'driver' ? 'drv-avatar-btn' : 'pass-avatar-btn';
    const avatar = document.getElementById(avatarId);
    if (user.photo) {
      avatar.innerHTML = `<img src="${user.photo}" class="w-full h-full object-cover rounded-full"/>`;
      avatar.style.background = 'transparent';
      avatar.style.border = 'none';
    } else {
      avatar.textContent = user.name.split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2);
      avatar.style.background = '';
      avatar.style.border = '';
    }

    if (user.role === 'driver') {
      document.getElementById('drv-drop-name').textContent = user.name;
      if (user.car?.plate) {
        document.getElementById('drv-drop-name').textContent = user.name + ' · ' + user.car.plate;
      }
    } else {
      document.getElementById('pass-drop-name').textContent = user.name;
    }
  },

  _closeProfile() {
    document.getElementById('profile-modal').classList.add('hidden');
  },

  /* ══════════════════════════════════════════════════════════════
     INIT
     ══════════════════════════════════════════════════════════════ */

  init() {
    this._chatInit();
    const hash = window.location.hash.replace('#', '') || 'landing';
    this.mostrarVista(hash);
  }
};

/* ─── Bootstrap ─── */

(function migrate() {
  const users = APP._get(APP.STORAGE_KEY, []);
  let changed = false;
  users.forEach(u => { if (!u.role) { u.role = 'user'; changed = true; } });
  if (changed) APP._set(APP.STORAGE_KEY, users);
})();
APP.seedUsers();
APP.restoreSessionFromUrl();
APP.init();
