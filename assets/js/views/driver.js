Object.assign(APP, {
  _drv: {
    map: null, marker: null, pickupMarker: null, userMarker: null, routeLine: null,
    available: true, activeRideId: null
  },

  _setupDriverView() {
    const d = APP._drv;

    this._bindPassToggle('drv-login-toggle-pass', 'drv-auth-login-pass');
    this._bindPassToggle('drv-reg-toggle-pass', 'drv-auth-reg-pass');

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

    document.getElementById('drv-nav-history').addEventListener('click', () => APP._openDriverHistory());
    document.getElementById('drv-history-back').addEventListener('click', () => APP._closeDriverHistory());
    document.getElementById('drv-nav-home').addEventListener('click', () => {
      APP._closeDriverHistory();
      APP._closeDriverProfile();
    });
    document.getElementById('drv-nav-profile').addEventListener('click', () => {
      const v = document.getElementById('drv-profile-view');
      if (v.classList.contains('hidden')) APP._openDriverProfile();
      else APP._closeDriverProfile();
    });
    document.getElementById('drv-profile-back').addEventListener('click', () => APP._closeDriverProfile());

    this._bindDriverMapResize();

    document.getElementById('drv-auth-tab-login').addEventListener('click', () => this._driverSetAuthTab('login'));
    document.getElementById('drv-auth-tab-reg').addEventListener('click', () => this._driverSetAuthTab('register'));

    document.getElementById('drv-auth-login-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const email = document.getElementById('drv-auth-login-email').value;
      const password = document.getElementById('drv-auth-login-pass').value;
      const errorEl = document.getElementById('drv-auth-error');
      const btn = document.getElementById('drv-auth-login-form').querySelector('button[type="submit"]');
      errorEl.classList.add('hidden');
      this._setButtonLoading(btn, true);

      const result = await APP.login(email, password);
      if (!result.success) {
        this._setButtonLoading(btn, false);
        errorEl.textContent = result.error;
        errorEl.classList.remove('hidden');
        return;
      }
      if (result.user.role !== 'driver') {
        this._setButtonLoading(btn, false);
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
      errorEl.classList.add('hidden');

      if (!name || !email || !phone || !password || !carModel || !carColor || !carPlate) {
        errorEl.textContent = 'Todos los campos son obligatorios.';
        errorEl.classList.remove('hidden');
        return;
      }

      const phonePe = APP._normalizePhone(phone);
      if (!phonePe) {
        errorEl.textContent = 'Ingresa un teléfono peruano válido con +51 (ej. +51 987 654 321).';
        errorEl.classList.remove('hidden');
        return;
      }

      this._setButtonLoading(btn, true);

      const result = await APP.register(name, email, phonePe, password, 'driver', { model: carModel, color: carColor, plate: carPlate });
      if (!result.success) {
        this._setButtonLoading(btn, false);
        errorEl.textContent = result.error;
        errorEl.classList.remove('hidden');
        return;
      }

      APP.mostrarVista('driver');
    });
  },

  _driverSetAuthTab(tab) {
    const isLogin = tab === 'login';
    const loginTab = document.getElementById('drv-auth-tab-login');
    const regTab = document.getElementById('drv-auth-tab-reg');
    loginTab.className = 'flex-1 py-2 text-sm font-semibold '
      + (isLogin ? 'text-[#004ac6] border-b-2 border-[#004ac6]' : 'text-[#737686] border-b-2 border-transparent')
      + ' cursor-pointer';
    regTab.className = 'flex-1 py-2 text-sm font-semibold '
      + (isLogin ? 'text-[#737686] border-b-2 border-transparent' : 'text-[#004ac6] border-b-2 border-[#004ac6]')
      + ' cursor-pointer';
    document.getElementById('drv-auth-login-form').classList.toggle('hidden', !isLogin);
    document.getElementById('drv-auth-reg-form').classList.toggle('hidden', isLogin);
  },

  _bindDriverMapResize() {
    let resizeTimer = null;
    const invalidate = () => {
      if (!APP._drv.map) return;
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => APP._drv.map.invalidateSize(), 60);
    };
    window.addEventListener('resize', invalidate);
    window.addEventListener('orientationchange', invalidate);
    ['fullscreenchange', 'webkitfullscreenchange', 'mozfullscreenchange', 'MSFullscreenChange'].forEach(evt => {
      document.addEventListener(evt, () => {
        setTimeout(invalidate, 150);
        setTimeout(invalidate, 450);
      });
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

    this._avatarRender(document.getElementById('drv-avatar-btn'), user);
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
      this._driverUpdateUserMarker();
    } else {
      d.activeRideId = null;
      this._driverLoadRequests();
    }
  },

  _setDriverBadge(state) {
    const badge = document.getElementById('drv-available-badge');
    if (!badge) return;
    const styles = {
      available: {
        html: '<span class="w-1.5 h-1.5 bg-[#2e7d32] rounded-full"></span> Disponible',
        cls: 'flex items-center gap-1.5 text-xs font-medium text-[#2e7d32] bg-[#e8f5e9] px-3 py-1 rounded-full'
      },
      offline: {
        html: '<span class="w-1.5 h-1.5 bg-[#737686] rounded-full"></span> Desconectado',
        cls: 'flex items-center gap-1.5 text-xs font-medium text-[#737686] bg-[#f3f3fe] px-3 py-1 rounded-full'
      },
      busy: {
        html: '<span class="w-1.5 h-1.5 bg-[#f59e0b] rounded-full"></span> En viaje',
        cls: 'flex items-center gap-1.5 text-xs font-medium text-[#f59e0b] bg-[#fef3c7] px-3 py-1 rounded-full'
      }
    };
    const s = styles[state] || styles.available;
    badge.innerHTML = s.html;
    badge.className = s.cls;
  },

  _driverUpdateAvailUI() {
    const d = APP._drv;
    const text = document.getElementById('drv-toggle-text');

    if (d.available) {
      this._setDriverBadge('available');
      text.textContent = 'Desconectarse';
      document.getElementById('drv-status-bar').classList.remove('hidden');
      this._driverLoadRequests();
    } else {
      this._setDriverBadge('offline');
      text.textContent = 'Conectarse';
      document.getElementById('drv-status-bar').classList.add('hidden');
    }
  },

  _driverInitMap() {
    const d = APP._drv;
    if (d.map) { setTimeout(() => d.map.invalidateSize(), 50); return; }

    const driver = this.getCurrentUser();
    if (!driver) return;

    this._startTracking((lat, lng) => {
      this._driverInitMapWithCoords(lat, lng);
    });
  },

  _driverInitMapWithCoords(lat, lng) {
    const d = APP._drv;
    const w = window.innerWidth;

    const driver = this.getCurrentUser();
    if (!driver) return;

    const mapEl = document.getElementById('map-driver');
    if (mapEl) {
      mapEl.style.height = '100%';
      mapEl.style.width = '100%';
    }

    d.map = this._createMap('map-driver', [lat, lng], w < 640 ? 17 : 18);
    d.marker = L.marker([lat, lng], { icon: this._driverIcon(this.MAP.COLORS.driver, 30) })
      .addTo(d.map).bindPopup('Tu ubicación').openPopup();
    this.updateDriverLocation(driver.email, lat, lng);
    document.getElementById('drv-status-bar').classList.remove('hidden');
    setTimeout(() => d.map.invalidateSize(), 100);
  },

  _driverUpdateUserMarker() {
    const d = APP._drv;
    if (!d.map) return;
    const ride = d.activeRideId ? this.getRides().find(r => r.id === d.activeRideId) : null;
    const show = ride && ['accepted', 'arrived', 'in_progress'].includes(ride.status);
    if (!show) {
      if (d.userMarker) { d.map.removeLayer(d.userMarker); d.userMarker = null; }
      return;
    }
    const name = ride.userName || 'Usuario';
    let lat = ride.fromLat, lng = ride.fromLng;
    const user = this.getUsers().find(u => u.email === ride.userEmail);
    if (user && user.location && user.location.lat) { lat = user.location.lat; lng = user.location.lng; }
    if (!lat || !lng) {
      if (d.userMarker) { d.map.removeLayer(d.userMarker); d.userMarker = null; }
      return;
    }
    const pos = [lat, lng];
    if (d.userMarker) {
      this._smoothMarker(d.userMarker, lat, lng);
      d.userMarker.setPopupContent(name);
    } else {
      d.userMarker = L.marker(pos, { icon: this._dotIcon(this.MAP.COLORS.passenger, 18) })
        .addTo(d.map).bindPopup(name);
    }
  },

  _driverLoadRequests() {
    const driver = this.getCurrentUser();
    const rides = this.getPendingRidesForDrivers(driver ? driver.email : null);
    const d = APP._drv;
    if (d) {
      d._pendingIds = new Set(rides.map(r => r.id));
      d._seenReq = d._seenReq || new Set();
      const fresh = rides.filter(r => !d._seenReq.has(r.id));
      fresh.forEach(r => d._seenReq.add(r.id));
      if (fresh.length) {
        const f = fresh[fresh.length - 1];
        this._toast('Nueva solicitud de viaje' + (f.userName ? ' de ' + f.userName : ''));
      }
    }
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
      const fare = r.fare;
      const from = r.fromName || 'Por definir';
      const to = r.toName || 'Por definir';
      return `
        <div class="request-card animate-slide-up">
          <div class="flex items-center gap-2.5 mb-2.5">
            <div class="w-9 h-9 rounded-full bg-[#2563eb]/10 text-[#004ac6] flex items-center justify-center text-xs font-bold flex-shrink-0">${this._initials(userName)}</div>
            <div class="min-w-0 flex-1">
              <p class="text-sm font-bold text-[#191b23] truncate">${userName}</p>
              <p class="text-[11px] font-medium text-[#737686]">Solicita un viaje</p>
            </div>
            <span class="text-base font-bold text-[#004ac6] whitespace-nowrap">${APP._fmtFare(fare)}</span>
          </div>
          <div class="rounded-xl bg-[#f3f3fe] p-3 space-y-2.5 mb-2.5">
            <div class="flex items-start gap-2.5">
              <span class="material-symbols-outlined text-[#2e7d32]" style="font-variation-settings:'FILL' 1; font-size:22px;">place</span>
              <div class="min-w-0">
                <p class="text-[10px] font-bold uppercase tracking-wide text-[#2e7d32] mb-0.5">📍 Recogida</p>
                <p class="text-[15px] font-semibold text-[#191b23] leading-snug break-words">${from}</p>
              </div>
            </div>
            <div class="flex items-start gap-2.5">
              <span class="material-symbols-outlined text-[#bc4800]" style="font-variation-settings:'FILL' 1; font-size:22px;">flag</span>
              <div class="min-w-0">
                <p class="text-[10px] font-bold uppercase tracking-wide text-[#bc4800] mb-0.5">🏁 Llegada</p>
                <p class="text-[15px] font-semibold text-[#191b23] leading-snug break-words">${to}</p>
              </div>
            </div>
          </div>
          <button class="drv-accept-btn w-full h-10 bg-[#004ac6] text-white text-sm font-semibold rounded-lg hover:bg-[#2563eb] active:scale-[0.98] transition-all cursor-pointer" data-ride-id="${r.id}">Aceptar ${APP._fmtFare(fare)}</button>
          <button class="drv-reject-btn mt-1.5 w-full text-[11px] text-[#737686] underline cursor-pointer" data-ride-id="${r.id}">Rechazar</button>
        </div>
      `;
    }).join('');

    list.querySelectorAll('.drv-accept-btn').forEach(btn => {
      btn.addEventListener('click', () => this._driverAcceptOffer(btn.dataset.rideId));
    });
    list.querySelectorAll('.drv-reject-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const d = this.getCurrentUser();
        this.declineRide(btn.dataset.rideId, d.email);
        this._driverLoadRequests();
      });
    });
  },

  _driverAcceptOffer(rideId) {
    const ride = this.getRides().find(r => r.id === rideId);
    if (!ride || ride.status !== 'searching' || ride.fareBy !== 'user') {
      this._driverLoadRequests();
      return;
    }
    const me = this.getCurrentUser();
    this.acceptFare(rideId, 'driver').then(r => {
      if (!r || r.status !== 'accepted' || r.driverEmail !== (me && me.email)) {
        this._driverLoadRequests();
        return;
      }
      const d = APP._drv;
      d.activeRideId = rideId;
      this.enviarMIT('RIDE_ACCEPTED');
      this._setDriverBadge('busy');
      this._driverShowActiveRide(r);
    });
  },

  _driverNotifyUserCancellation(prevPending) {
    const d = APP._drv;
    if (!d) return;
    const pending = prevPending || d._pendingIds || new Set();
    d._notified = d._notified || {};
    this.getRides().forEach(r => {
      if (r.status !== 'cancelled' || r.cancelledBy !== 'passenger') return;
      if (d.activeRideId === r.id) return;
      if (!pending.has(r.id)) return;
      if (d._notified[r.id] === 'cancelled') return;
      d._notified[r.id] = 'cancelled';
      this._toast('El usuario canceló el viaje.');
    });
  },

  _driverShowActiveRide(ride) {
    const userName = ride.userName || 'Usuario';

    document.getElementById('drv-requests-view').classList.add('hidden');
    const activeView = document.getElementById('drv-active-ride');
    activeView.classList.remove('hidden');
    document.getElementById('drv-status-text').textContent = this.UI.STATUS_ACCEPTED;

    const d = APP._drv;
    if (d.pickupMarker) d.map.removeLayer(d.pickupMarker);

    if (ride.fromLat && ride.fromLng) {
      d.pickupMarker = L.marker([ride.fromLat, ride.fromLng], { icon: this._dotIcon(this.MAP.COLORS.dest, 20) }).addTo(d.map)
        .bindPopup(`<b>${userName}</b><br/>Punto de recogida`);
      if (d.marker) {
        const group = L.featureGroup([d.marker, d.pickupMarker]);
        d.map.fitBounds(group.getBounds().pad(0.2));
      }
    }

    activeView.innerHTML = `
      <div class="bg-white rounded-2xl p-4 md:p-5 shadow-[0_10px_30px_rgba(30,41,59,0.15)] animate-slide-up">
        <div class="flex items-center gap-3 mb-4">
          <div class="w-12 h-12 rounded-full bg-[#2563eb]/10 text-[#004ac6] flex items-center justify-center text-lg font-bold flex-shrink-0">${this._initials(userName)}</div>
          <div class="min-w-0 flex-1">
            <p class="text-sm font-bold text-[#191b23]">${userName}</p>
            <p class="text-[11px] font-medium text-[#737686]">Detalles del viaje</p>
          </div>
          <div class="flex flex-col items-end flex-shrink-0">
            <span class="text-[10px] uppercase tracking-wide text-[#737686]">Tarifa</span>
            <span class="text-lg font-bold text-[#004ac6]">${this._fmtFare(ride.fare)}</span>
          </div>
        </div>
        <div class="rounded-xl bg-[#f3f3fe] p-3 space-y-2.5 mb-4">
          <div class="flex items-start gap-2.5">
            <span class="material-symbols-outlined text-[#2e7d32]" style="font-variation-settings:'FILL' 1; font-size:22px;">place</span>
            <div class="min-w-0">
              <p class="text-[10px] font-bold uppercase tracking-wide text-[#2e7d32] mb-0.5">📍 Recogida</p>
              <p class="text-[15px] font-semibold text-[#191b23] leading-snug break-words">${ride.fromName || 'Por definir'}</p>
            </div>
          </div>
          <div class="flex items-start gap-2.5">
            <span class="material-symbols-outlined text-[#bc4800]" style="font-variation-settings:'FILL' 1; font-size:22px;">flag</span>
            <div class="min-w-0">
              <p class="text-[10px] font-bold uppercase tracking-wide text-[#bc4800] mb-0.5">🏁 Llegada</p>
              <p class="text-[15px] font-semibold text-[#191b23] leading-snug break-words">${ride.toName || 'Por definir'}</p>
            </div>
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
      this._driverShowArrivedView(ride, userName);
    }, { once: true });

    this._attachDriverCancelBtn(ride.id);
  },

  _driverShowArrivedView(ride, userName) {
    this.enviarMIT('DRIVER_ARRIVED');
    const activeView = document.getElementById('drv-active-ride');
    document.getElementById('drv-status-text').textContent = this.UI.STATUS_ARRIVED;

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

  _driverShowTripInProgress(ride, userName) {
    this.enviarMIT('RIDE_STARTED');
    const activeView = document.getElementById('drv-active-ride');
    document.getElementById('drv-status-text').textContent = this.UI.STATUS_TRIP;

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
          APP._driverShowCancelledView(true);
        },
        { title: 'Cancelar viaje' }
      );
    });
  },

  _driverShowCancelledView(wasDriver) {
    const activeView = document.getElementById('drv-active-ride');
    document.getElementById('drv-status-text').textContent = this.UI.STATUS_CANCELLED;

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
      this._driverResetToRequestsView();
    }, { once: true });
  },

  _driverShowCompletedView() {
    this.enviarMIT('RIDE_COMPLETED');
    const activeView = document.getElementById('drv-active-ride');
    document.getElementById('drv-status-text').textContent = this.UI.STATUS_COMPLETED;
    this._setDriverBadge('available');

    activeView.innerHTML = `
      <div class="bg-white rounded-2xl p-4 md:p-5 shadow-[0_10px_30px_rgba(30,41,59,0.15)] animate-slide-up text-center">
        <div class="inline-flex items-center justify-center w-14 h-14 bg-[#e8f5e9] rounded-full mb-3">
          <span class="material-symbols-outlined text-[#2e7d32] text-[32px]" style="font-variation-settings:'FILL' 1;">check_circle</span>
        </div>
        <p class="text-base font-bold text-[#191b23]">Viaje completado</p>
        <p class="text-sm text-[#434655] mt-1">Gracias por conducir con AtukyRide</p>
        <button id="drv-back-btn" class="mt-4 w-full h-11 bg-[#004ac6] text-white text-sm font-semibold rounded-xl hover:bg-[#2563eb] transition-all cursor-pointer">
          Buscar más viajes
        </button>
      </div>
    `;

    document.getElementById('drv-back-btn').addEventListener('click', () => {
      this._driverResetToRequestsView();
    }, { once: true });
  },

  _driverResetToRequestsView() {
    const d = APP._drv;
    d.activeRideId = null;
    document.getElementById('drv-active-ride').classList.add('hidden');
    document.getElementById('drv-requests-view').classList.remove('hidden');
    document.getElementById('drv-status-text').textContent = this.UI.TEXT_DRIVER_WAITING;
    if (d.pickupMarker) { d.map.removeLayer(d.pickupMarker); d.pickupMarker = null; }
    if (d.routeLine) { d.map.removeLayer(d.routeLine); d.routeLine = null; }
    const c = d.marker.getLatLng();
    d.map.setView([c.lat, c.lng], 16);
    this._driverUpdateAvailUI();
    this._driverLoadRequests();
  }
});