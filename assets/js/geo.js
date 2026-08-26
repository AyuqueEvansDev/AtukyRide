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
    lastDbPush: 0,
    locAvailable: false,
    lostTimer: null
  },

  _startTracking(onFirstFix) {
    const T = this._tracking;

    if (onFirstFix && typeof onFirstFix === 'function') {
      if (T.firstFixDone && T.applied) {
        onFirstFix(T.applied.lat, T.applied.lng, T.applied.accuracy);
      } else if (!T.firstFixDone) {
        T.firstFixCb = T.firstFixCb || onFirstFix;
      }
    }

    if (this.isMIT()) {
      this._startMITLocationPoller();
      if (!T.firstFixDone) this._requestMITPermission();
    }

    if (!navigator.geolocation) {
      this._markLocationLost();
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
      } else {
        this._markLocationLost();
      }
    }, this.GPS.FIX_TIMEOUT);

    this._refreshMapVisibility();
  },

  _onTrackPosition(pos) {
    const T = this._tracking;
    if (!pos || !pos.coords) return;
    const lat = pos.coords.latitude;
    const lng = pos.coords.longitude;
    const accuracy = pos.coords.accuracy || 0;
    T.last = { lat, lng, accuracy };

    if (!T.best || accuracy < T.best.accuracy) T.best = { lat, lng, accuracy };

    this._markLocationFound();

    if (!T.firstFixDone && accuracy <= this.GPS.ACCURACY_ACCEPT) {
      this._applyFirstFix(T.best);
      return;
    }

    if (T.firstFixDone) {
      this._onPositionUpdate(lat, lng, accuracy);
    }

    this._refreshMapVisibility();
  },

  _onTrackError(err) {
    const T = this._tracking;

    if (!T.firstFixDone && T.best) {
      this._applyFirstFix(T.best);
      return;
    }

    if (T.firstFixDone) {
      if (err && (err.code === err.POSITION_UNAVAILABLE || err.code === err.TIMEOUT)) {
        this._markLocationLost();
      }
      return;
    }

    this._markLocationLost();
  },

  _applyFirstFix(pos) {
    const T = this._tracking;
    if (T.firstFixDone || !pos) return;
    T.firstFixDone = true;
    if (T.timeoutId) { clearTimeout(T.timeoutId); T.timeoutId = null; }
    this._stopGpsRetry();
    this._hideGpsOverlay();
    this._markLocationFound();
    const cb = T.firstFixCb;
    T.firstFixCb = null;
    if (cb) cb(pos.lat, pos.lng, pos.accuracy);
    this._onPositionUpdate(pos.lat, pos.lng, pos.accuracy);
    this._refreshMapVisibility();
  },

  _markLocationFound() {
    const T = this._tracking;
    if (T.lostTimer) { clearTimeout(T.lostTimer); T.lostTimer = null; }
    T.locAvailable = true;
    this._refreshMapVisibility();
  },

  _markLocationLost() {
    const T = this._tracking;
    if (T.lostTimer) return;
    T.lostTimer = setTimeout(() => {
      T.lostTimer = null;
      T.locAvailable = false;
      this._refreshMapVisibility();
    }, 4000);
  },

  _refreshMapVisibility() {
    const view = this._currentView;
    const available = this._tracking.locAvailable;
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
      const user = this.getCurrentUser();
      if (user && p && p.rideId && Date.now() - T.lastDbPush > this.GPS.DB_PUSH_INTERVAL) {
        this.updateUserLocation(user.email, lat, lng);
        T.lastDbPush = Date.now();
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
    if (state === 'permission') this._requestMITPermission();
    this._startGpsRetry();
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
        this._markLocationLost();
      } else if (cmd === 'LOCATION|GPS_OFF') {
        this._markLocationLost();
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