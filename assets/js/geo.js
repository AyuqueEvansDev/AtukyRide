Object.assign(APP, {
  _gpsRetryAttached: false,

  _gps: {
    state: null,
    retryId: null,
    mitPollerStarted: false,
    permissionRequested: false,
    requestSeq: 0
  },

  _tracking: {
    watcherId: null,
    best: null,
    last: null,
    applied: null,
    firstFixDone: false,
    firstFixCb: null,
    timeoutId: null,
    lastDbPush: 0
  },

  _startTracking(onFirstFix) {
    const T = this._tracking;

    if (onFirstFix && !T.firstFixDone) T.firstFixCb = T.firstFixCb || onFirstFix;

    if (this.isMIT()) {
      this._startMITLocationPoller();
      if (!T.firstFixDone) this._requestMITPermission();
    }

    if (!navigator.geolocation) {
      this._showGpsState('unavailable', {
        title: 'Ubicación no disponible',
        msg: 'Tu dispositivo no expone el GPS del navegador. En MIT App Inventor la ubicación se obtiene con el sensor nativo.',
        btn: 'Reintentar'
      });
      return;
    }

    if (T.watcherId === null && typeof navigator.geolocation.watchPosition === 'function') {
      T.watcherId = navigator.geolocation.watchPosition(
        pos => this._onTrackPosition(pos),
        err => this._onTrackError(err),
        { enableHighAccuracy: true, timeout: this.GPS.WATCH_TIMEOUT, maximumAge: this.GPS.WATCH_MAX_AGE }
      );
    }

    if (typeof navigator.geolocation.getCurrentPosition === 'function') {
      navigator.geolocation.getCurrentPosition(
        pos => this._onTrackPosition(pos),
        err => this._onTrackError(err),
        { enableHighAccuracy: true, timeout: 10000, maximumAge: this.GPS.WATCH_MAX_AGE }
      );
    }

    if (T.timeoutId) clearTimeout(T.timeoutId);
    T.timeoutId = setTimeout(() => {
      if (T.firstFixDone) return;
      if (T.best) {
        this._applyFirstFix(T.best);
      } else if (this._gps.state !== 'permission') {
        this._showGpsState('timeout', {
          title: 'Buscando tu ubicación',
          msg: 'No pudimos obtener tu ubicación todavía. Verifica que la ubicación esté activada y que tengas señal GPS.',
          btn: 'Reintentar'
        });
      }
    }, this.GPS.FIX_TIMEOUT);
  },

  _onTrackPosition(pos) {
    const T = this._tracking;
    if (!pos || !pos.coords) return;
    const lat = pos.coords.latitude;
    const lng = pos.coords.longitude;
    const accuracy = pos.coords.accuracy || 0;
    T.last = { lat, lng, accuracy };

    if (!T.best || accuracy < T.best.accuracy) T.best = { lat, lng, accuracy };

    if (!T.firstFixDone && accuracy <= this.GPS.ACCURACY_ACCEPT) {
      this._applyFirstFix(T.best);
      return;
    }

    if (T.firstFixDone) {
      this._onPositionUpdate(lat, lng, accuracy);
    }
  },

  _onTrackError(err) {
    const T = this._tracking;
    if (T.firstFixDone) return;

    if (T.best) {
      this._applyFirstFix(T.best);
      return;
    }

    if (err && err.code === err.PERMISSION_DENIED) {
      this._showGpsState('permission', {
        title: 'Permiso de ubicación requerido',
        msg: this.isMIT()
          ? 'Concede el permiso de ubicación para continuar. La aplicación lo solicitará automáticamente.'
          : 'Concede el permiso de ubicación para este sitio y presiona Reintentar.',
        btn: 'Conceder permiso'
      });
    } else if (err && err.code === err.POSITION_UNAVAILABLE) {
      this._showGpsState('unavailable', {
        title: 'Activa tu ubicación',
        msg: 'Activa la ubicación de tu dispositivo para continuar. La aplicación lo detectará automáticamente cuando esté disponible.',
        btn: 'Reintentar'
      });
    } else if (err && err.code === err.TIMEOUT) {
      this._showGpsState('timeout', {
        title: 'Buscando tu ubicación',
        msg: 'No se pudo obtener tu ubicación. Verifica que tengas señal GPS y vista al cielo.',
        btn: 'Reintentar'
      });
    } else {
      this._showGpsState('unavailable', {
        title: 'Ubicación no disponible',
        msg: 'No pudimos obtener tu ubicación. Activa la ubicación de tu dispositivo.',
        btn: 'Reintentar'
      });
    }
  },

  _applyFirstFix(pos) {
    const T = this._tracking;
    if (T.firstFixDone || !pos) return;
    T.firstFixDone = true;
    if (T.timeoutId) { clearTimeout(T.timeoutId); T.timeoutId = null; }
    this._stopGpsRetry();
    this._hideGpsOverlay();
    const cb = T.firstFixCb;
    T.firstFixCb = null;
    if (cb) cb(pos.lat, pos.lng, pos.accuracy);
    this._onPositionUpdate(pos.lat, pos.lng, pos.accuracy);
  },

  _onPositionUpdate(lat, lng, accuracy) {
    const T = this._tracking;
    if (T.applied) {
      const dist = this._haversine(T.applied.lat, T.applied.lng, lat, lng);
      if (dist < 2) return;
    }
    T.applied = { lat, lng, accuracy };

    const view = this._currentView;

    if (view === 'passenger') {
      const p = APP._pass;
      if (p && p.map && p.userMarker) {
        p.userCoords = [lat, lng];
        this._smoothMarker(p.userMarker, lat, lng);
        this._keepMarkerInView(p.map, lat, lng);
      }
    } else if (view === 'driver') {
      const d = APP._drv;
      if (d && d.map && d.marker) {
        this._smoothMarker(d.marker, lat, lng);
        this._keepMarkerInView(d.map, lat, lng);
        const driver = this.getCurrentUser();
        if (driver && Date.now() - T.lastDbPush > this.GPS.DB_PUSH_INTERVAL) {
          this.updateDriverLocation(driver.email, lat, lng);
          T.lastDbPush = Date.now();
        }
      }
    }
  },

  _showGpsState(state, opts) {
    this._gps.state = state;
    const titleEl = document.getElementById('gps-overlay-title');
    const msgEl = document.getElementById('gps-overlay-msg');
    const btnTextEl = document.getElementById('gps-retry-btn-text');
    if (titleEl) titleEl.textContent = opts.title;
    if (msgEl) msgEl.textContent = opts.msg;
    if (btnTextEl) btnTextEl.textContent = opts.btn || 'Reintentar';
    const overlay = document.getElementById('gps-overlay');
    if (overlay) overlay.classList.remove('hidden');
    this._startGpsRetry();
    if (state === 'permission') this._requestMITPermission();

    if (!this._gpsRetryAttached) {
      this._gpsRetryAttached = true;
      document.getElementById('gps-retry-btn').addEventListener('click', () => {
        this._hideGpsOverlay();
        const view = this._currentView;
        if (view === 'driver') {
          this._driverInitMap();
        } else if (view === 'passenger') {
          this._passengerGetLocation();
        } else {
          this._hideGpsOverlay();
        }
      });
    }
  },

  _startGpsRetry() {
    this._stopGpsRetry();
    this._gps.retryId = setInterval(() => {
      if (this._tracking.firstFixDone) { this._stopGpsRetry(); return; }
      if (!navigator.geolocation || typeof navigator.geolocation.getCurrentPosition !== 'function') return;
      navigator.geolocation.getCurrentPosition(
        pos => this._onTrackPosition(pos),
        () => { /* el error ya se gestiona; se reintenta en el siguiente ciclo */ },
        { enableHighAccuracy: true, timeout: 8000, maximumAge: 3000 }
      );
    }, this.GPS.RETRY_INTERVAL);
  },

  _stopGpsRetry() {
    if (this._gps.retryId) { clearInterval(this._gps.retryId); this._gps.retryId = null; }
  },

  _requestMITPermission() {
    if (!this.isMIT()) return;
    if (this._gps.permissionRequested) return;
    this._gps.permissionRequested = true;
    this._gps.requestSeq++;
    this.enviarMIT('LOCATION|REQUEST|' + this._gps.requestSeq);
  },

  _startMITLocationPoller() {
    if (this._gps.mitPollerStarted || !this.isMIT()) return;
    if (typeof window.AppInventor.getWebViewString !== 'function') return;
    this._gps.mitPollerStarted = true;
    setInterval(() => {
      try {
        const s = window.AppInventor.getWebViewString();
        if (s && s.indexOf('LOCATION|') === 0) this._handleMITLocationMessage(s);
      } catch (e) { /* WebViewString no disponible */ }
    }, this.GPS.MIT_POLL_INTERVAL);
  },

  _handleMITLocationMessage(s) {
    try {
      const parts = s.split('|');
      const cmd = parts[0] + '|' + parts[1];

      if (cmd === 'LOCATION|DATA' && parts.length >= 4) {
        const lat = parseFloat(parts[2]);
        const lng = parseFloat(parts[3]);
        if (!isNaN(lat) && !isNaN(lng)) {
          this._onTrackPosition({ coords: { latitude: lat, longitude: lng, accuracy: 5 } });
        }
      } else if (cmd === 'LOCATION|GRANTED') {
        this._gps.state = null;
        this._startTracking(this._tracking.firstFixCb);
      } else if (cmd === 'LOCATION|NO_PERMISSION') {
        this._showGpsState('permission', {
          title: 'Permiso de ubicación requerido',
          msg: 'Concede el permiso de ubicación para continuar. La aplicación lo solicitará automáticamente.',
          btn: 'Conceder permiso'
        });
      } else if (cmd === 'LOCATION|GPS_OFF') {
        this._showGpsState('unavailable', {
          title: 'Activa tu ubicación',
          msg: 'Activa la ubicación de tu dispositivo para continuar. La aplicación lo detectará automáticamente cuando esté disponible.',
          btn: 'Reintentar'
        });
      }

      if (typeof window.AppInventor.setWebViewString === 'function') {
        window.AppInventor.setWebViewString('LOCATION|ACK');
      }
    } catch (e) { /* mensaje malformado */ }
  },

  _hideGpsOverlay() {
    const overlay = document.getElementById('gps-overlay');
    if (overlay) overlay.classList.add('hidden');
  }
});