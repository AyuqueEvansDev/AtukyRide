Object.assign(APP, {
  _pass: {
    map: null, userMarker: null, routeLine: null, destMarker: null, startMarker: null,
    driverMarkers: {}, assignedMarker: null,
    userCoords: null, destCoords: null, destName: '',
    rideId: null, notifiedStatus: null,
    trip: { dist: 0, fare: null }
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

    this._setupPassengerAutocomplete();

    document.getElementById('pass-start-btn').addEventListener('click', () => APP._passengerRequestRide());

    document.getElementById('pass-btn-home').addEventListener('click', () => {
      APP._passengerSearchPlace(APP.PLACES.FOCUS);
    });

    document.getElementById('pass-nav-history').addEventListener('click', () => APP._openPassengerHistory());
    document.getElementById('pass-history-back').addEventListener('click', () => APP._closePassengerHistory());
    document.getElementById('pass-nav-home').addEventListener('click', () => {
      APP._closePassengerHistory();
      APP._closePassengerProfile();
    });
    document.getElementById('pass-nav-profile').addEventListener('click', () => {
      const v = document.getElementById('pass-profile-view');
      if (v.classList.contains('hidden')) APP._openPassengerProfile();
      else APP._closePassengerProfile();
    });
    document.getElementById('pass-profile-back').addEventListener('click', () => APP._closePassengerProfile());

    window.addEventListener('resize', () => { if (p.map) setTimeout(() => p.map.invalidateSize(), 50); });
  },

  _activatePassengerView() {
    const user = this.requireRole('user');
    if (!user) return;

    const p = APP._pass;

    this._avatarRender(document.getElementById('pass-avatar-btn'), user);
    document.getElementById('pass-drop-name').textContent = user.name;
    document.getElementById('pass-drop-email').textContent = user.email;
    document.getElementById('pass-drop-role').textContent = 'Usuario';

    this._passengerRestoreRide();
    if (!p.rideId) {
      document.getElementById('pass-status-text').textContent = this.UI.TEXT_MAP_HINT;
    }
    this._passengerGetLocation();
  },

  _passengerRestoreRide() {
    const p = APP._pass;
    const user = this.getCurrentUser();

    if (user) {
      const active = this.getActiveRideForUser(user.email);
      if (active) {
        p.rideId = active.id;
        p.notifiedStatus = active.status;
      }
    }

    if (!p.rideId) {
      const stored = this._get(this.ACTIVE_RIDE_KEY, null);
      if (stored && stored.rideId) {
        const ride = this.getRides().find(r => r.id === stored.rideId);
        if (ride && (!user || ride.userEmail === user.email)) {
          p.rideId = ride.id;
          p.notifiedStatus = ride.status;
        }
      }
    }

    if (!p.rideId) return;
    const ride = this.getRides().find(r => r.id === p.rideId);
    if (!ride) {
      p.rideId = null;
      p.notifiedStatus = null;
      this._remove(this.ACTIVE_RIDE_KEY);
      return;
    }

    if (ride.status === 'searching') {
      p.notifiedStatus = null;
      this._passengerShowSearching();
    } else if (ride.status === 'accepted') {
      const driver = this.getDriverByEmail(ride.driverEmail);
      if (driver) this._passengerShowDriverFound(driver);
    } else if (ride.status === 'arrived') {
      this._passengerShowDriverArrived();
    } else if (ride.status === 'in_progress') {
      p.destCoords = [ride.toLat, ride.toLng];
      p.destName = ride.toName || 'Destino';
      this._passengerBeginTrip();
    } else {
      p.rideId = null;
      p.notifiedStatus = null;
      this._remove(this.ACTIVE_RIDE_KEY);
    }
  },

  _passengerResumeAfterMapReady() {
    const p = APP._pass;
    const ride = p.rideId ? this.getRides().find(r => r.id === p.rideId) : null;
    if (!ride || ride.status !== 'in_progress') return;
    this._passengerBeginTrip();
  },

  _passengerInitMap(lat, lng) {
    const p = APP._pass;
    const w = window.innerWidth;

    if (p.map) {
      p.map.setView([lat, lng], w < 640 ? 17 : 18);
      if (p.userMarker) p.userMarker.setLatLng([lat, lng]);
      setTimeout(() => p.map.invalidateSize(), 50);
      this._passengerResumeAfterMapReady();
      this._passengerUpdateDriverMarkers();
      return;
    }

    const mapEl = document.getElementById('map-passenger');
    if (mapEl) {
      mapEl.style.height = '100%';
      mapEl.style.width = '100%';
    }

    p.map = this._createMap('map-passenger', [lat, lng], w < 640 ? 17 : 18);
    p.map.on('click', e => {
      if (p.rideId) return;
      this._passengerSelectDest(e.latlng.lat, e.latlng.lng);
    });
    p.map.getContainer().style.cursor = 'crosshair';

    p.userMarker = L.marker([lat, lng], { icon: this._dotIcon(this.MAP.COLORS.passenger, 18) }).addTo(p.map).bindPopup('Estás aquí').openPopup();
    p.userCoords = [lat, lng];
    document.getElementById('pass-status-bar').classList.remove('hidden');
    document.getElementById('pass-status-text').textContent = this.UI.TEXT_MAP_HINT;
    setTimeout(() => p.map.invalidateSize(), 100);
    this._passengerResumeAfterMapReady();
    this._passengerUpdateDriverMarkers();
  },

  _passengerUpdateDriverMarkers() {
    const p = APP._pass;
    if (!p.map) return;

    const ride = p.rideId ? this.getRides().find(r => r.id === p.rideId) : null;
    const status = ride ? ride.status : null;

    const countEl = document.getElementById('pass-avail-count');

    if (!ride || status === 'searching') {
      if (p.assignedMarker) { p.map.removeLayer(p.assignedMarker); p.assignedMarker = null; }
      const drivers = this.getUsers().filter(u =>
        u && u.role === 'driver' && u.available !== false &&
        u.location && u.location.lat && u.location.lng
      );

      const present = {};
      drivers.forEach(d => {
        present[d.email] = true;
        const pos = [d.location.lat, d.location.lng];
        if (p.driverMarkers[d.email]) {
          p.driverMarkers[d.email].setLatLng(pos);
        } else {
          p.driverMarkers[d.email] = L.marker(pos, {
            icon: this._driverIcon(this.MAP.COLORS.driver, 22),
            zIndexOffset: -100
          }).addTo(p.map).bindPopup(d.name ? 'Conductor disponible: ' + d.name : 'Conductor disponible');
        }
      });

      Object.keys(p.driverMarkers).forEach(email => {
        if (!present[email]) {
          p.map.removeLayer(p.driverMarkers[email]);
          delete p.driverMarkers[email];
        }
      });

      if (countEl) {
        if (drivers.length > 0) {
          countEl.textContent = drivers.length;
          countEl.classList.remove('hidden');
        } else {
          countEl.classList.add('hidden');
        }
      }
      return;
    }

    if (['accepted', 'arrived', 'in_progress'].includes(status)) {
      Object.values(p.driverMarkers).forEach(m => p.map.removeLayer(m));
      p.driverMarkers = {};
      if (countEl) countEl.classList.add('hidden');

      const driver = ride.driverEmail ? this.getDriverByEmail(ride.driverEmail) : null;
      if (driver && driver.location && driver.location.lat) {
        const pos = [driver.location.lat, driver.location.lng];
        const label = driver.name ? 'Tu conductor: ' + driver.name : 'Tu conductor';
        if (p.assignedMarker) {
          this._smoothMarker(p.assignedMarker, pos[0], pos[1]);
          p.assignedMarker.setPopupContent(label);
        } else {
          p.assignedMarker = L.marker(pos, {
            icon: this._driverIcon(this.MAP.COLORS.driver, 26),
            zIndexOffset: 200
          }).addTo(p.map).bindPopup(label);
        }
      } else if (p.assignedMarker) {
        p.map.removeLayer(p.assignedMarker);
        p.assignedMarker = null;
      }
      return;
    }

    Object.values(p.driverMarkers).forEach(m => p.map.removeLayer(m));
    p.driverMarkers = {};
    if (p.assignedMarker) { p.map.removeLayer(p.assignedMarker); p.assignedMarker = null; }
    if (countEl) countEl.classList.add('hidden');
  },

  _passengerGetLocation() {
    const p = APP._pass;
    if (p.map) { setTimeout(() => p.map.invalidateSize(), 50); return; }

    this._startTracking((lat, lng) => {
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

  _searchPlaces(q, limit) {
    const limitN = limit || 8;
    const qNorm = this._expandQuery(q);
    const rawNorm = this._normalizeText(q);
    const base = `https://nominatim.openstreetmap.org/search?format=json` +
      `&countrycodes=${this.PLACES.COUNTRY}&limit=${limitN}`;
    const tryQuery = (qq, withBox) => {
      const url = `${base}${withBox ? '&viewbox=' + this.PLACES.VIEWBOX : ''}&q=${encodeURIComponent(qq)}`;
      return fetch(url).then(r => r.json()).then(d => d || []).catch(() => []);
    };
    return tryQuery(qNorm, true)
      .then(r => (r && r.length) ? r : tryQuery(rawNorm, true))
      .then(r => (r && r.length) ? r : tryQuery(qNorm, false))
      .then(results => this._rankPlaces(results || [], qNorm, limitN));
  },

  _normalizeText(s) {
    return (s || '').toString().toLowerCase()
      .normalize('NFD').replace(/\p{Diacritic}/gu, '')
      .replace(/[^\w\s]/g, ' ')
      .replace(/\s+/g, ' ').trim();
  },

  _expandQuery(q) {
    const syn = {
      'colegio': 'institucion educativa', 'ie': 'institucion educativa', 'i.e': 'institucion educativa',
      'institucion': 'institucion educativa', 'escuela': 'institucion educativa', 'instituto': 'institucion educativa',
      'clinica': 'clinica', 'hospital': 'hospital', 'posta': 'hospital', 'centro de salud': 'hospital',
      'mercado': 'mercado', 'plaza': 'plaza', 'municipalidad': 'municipalidad', 'municipio': 'municipalidad',
      'universidad': 'universidad', 'parque': 'parque', 'av': 'avenida', 'av.': 'avenida',
      'jr': 'jiron', 'jr.': 'jiron', 'carretera': 'carretera', 'ctra': 'carretera',
      'estadio': 'estadio', 'polideportivo': 'polideportivo', 'iglesia': 'iglesia', 'templo': 'iglesia',
      'catedral': 'iglesia', 'terminal': 'terminal', 'estacion': 'estacion', 'avenida': 'avenida'
    };
    let txt = this._normalizeText(q);
    txt = txt.split(' ').map(tok => syn[tok] || tok).join(' ');
    return txt;
  },

  _levenshtein(a, b) {
    a = a || ''; b = b || '';
    const m = a.length, n = b.length;
    if (!m) return n; if (!n) return m;
    const prev = Array(n + 1);
    for (let j = 0; j <= n; j++) prev[j] = j;
    for (let i = 1; i <= m; i++) {
      let cur = [i];
      for (let j = 1; j <= n; j++) {
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      }
      prev.splice(0, prev.length, ...cur);
    }
    return prev[n];
  },

  _tokenSim(a, b) {
    if (!a || !b) return 0;
    if (a === b) return 1;
    if (a.includes(b) || b.includes(a)) return 0.85;
    const m = Math.max(a.length, b.length);
    return m ? 1 - this._levenshtein(a, b) / m : 0;
  },

  _scorePlace(r, qNorm, userCoords) {
    const name = this._normalizeText(r.display_name || '');
    const qt = qNorm.split(' ').filter(Boolean);
    const rt = name.split(' ').filter(Boolean);
    let inter = 0;
    qt.forEach(t => { if (rt.includes(t)) inter++; });
    const union = new Set([...qt, ...rt]).size || 1;
    const jacc = inter / union;
    const contains = name.includes(qNorm) ? 1 : 0;
    let fuzzy = 0, fc = 0;
    qt.forEach(t => {
      let best = 0;
      rt.forEach(rtok => { best = Math.max(best, this._tokenSim(t, rtok)); });
      fuzzy += best; fc++;
    });
    fuzzy = fc ? fuzzy / fc : 0;
    let score = 0.5 * jacc + 0.2 * contains + 0.3 * fuzzy;
    if (userCoords && r.lat && r.lon) {
      const d = this._haversine(userCoords[0], userCoords[1], parseFloat(r.lat), parseFloat(r.lon));
      const prox = 1 / (1 + d / 1000);
      score *= (0.35 + 0.65 * prox);
    }
    return score;
  },

  _inCoreZone(r) {
    const n = this._normalizeText((r && r.display_name) || '');
    return n.includes('puquio') || n.includes('lucanas') || n.includes('ayacucho');
  },

  _rankPlaces(results, qNorm, limitN) {
    if (!Array.isArray(results) || !results.length) return results;
    const p = APP._pass;
    const userCoords = p && p.userCoords;
    const scored = results.map(r => {
      let s = this._scorePlace(r, qNorm, userCoords);
      const n = this._normalizeText(r.display_name || '');
      if (n.includes('puquio')) s += 0.5;
      else if (n.includes('lucanas')) s += 0.25;
      else if (n.includes('ayacucho')) s += 0.12;
      if (n.includes('peru')) s += 0.05;
      r._score = s;
      return r;
    });
    scored.sort((a, b) => {
      const ca = this._inCoreZone(a), cb = this._inCoreZone(b);
      if (ca !== cb) return cb ? 1 : -1;
      return (b._score || 0) - (a._score || 0);
    });
    return typeof limitN === 'number' ? scored.slice(0, limitN) : scored;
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
          const fullName = items[i].display_name;
          input.value = fullName.split(',')[0].trim() || fullName;
          input.focus();
          this._passengerSearchPlace(fullName);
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

  _passengerSelectDest(lat, lng) {
    const p = APP._pass;
    if (p.rideId) return;
    this._passengerShowRoute(lat, lng, 'Destino seleccionado');
    fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}`)
      .then(r => r.json())
      .then(d => {
        if (d && d.display_name && p.destCoords && p.destCoords[0] === lat && p.destCoords[1] === lng) {
          p.destName = d.display_name;
          if (p.destMarker) p.destMarker.setPopupContent(d.display_name).openPopup();
        }
      })
      .catch(() => {});
  },

  _passengerAddStartMarker(lat, lng, name) {
    const p = APP._pass;
    if (!p.map) return;
    if (p.startMarker) p.map.removeLayer(p.startMarker);
    p.startMarker = L.marker([lat, lng], { icon: this._dotIcon(this.MAP.COLORS.start, 20) }).addTo(p.map).bindPopup(name || 'Punto de partida');
  },

  _passengerRequestRide() {
    const p = APP._pass;
    if (!p.destCoords || !p.userCoords) return;
    const user = this.getCurrentUser();
    if (!user) return;

    const offerInput = document.getElementById('pass-offer-input');
    let offer = parseFloat(offerInput && offerInput.value);
    if (!offer || offer <= 0) {
      offer = this._fare(p.trip.dist || 0) || this.PRICING.min;
    }

    const rides = this.getRides();
    const ride = this.createRide(user.email, 'Tu ubicación', p.destName, p.userCoords, p.destCoords);
    ride.status = 'searching';
    p.rideId = ride.id;
    p.notifiedStatus = 'searching';
    p._fareSig = null;
    this.saveRides(rides);
    this.proposeFare(ride.id, 'user', offer, user.email);
    this._set(this.ACTIVE_RIDE_KEY, { rideId: ride.id });
    document.getElementById('pass-ride-form').classList.add('hidden');
    this._passengerShowSearching();
  },

  _passengerShowRoute(destLat, destLng, destName) {
    const p = APP._pass;
    if (!p.userCoords) return;
    this._passengerClearRoute();
    p.destCoords = [destLat, destLng];
    p.destName = destName;

    this._passengerAddStartMarker(p.userCoords[0], p.userCoords[1], 'Punto de partida');
    p.destMarker = L.marker([destLat, destLng], { icon: this._dotIcon(this.MAP.COLORS.dest, 20) })
      .addTo(p.map).bindPopup(destName).openPopup();

    this._passengerGetRoute(p.userCoords[0], p.userCoords[1], destLat, destLng)
      .then(data => {
        if (!data || !data.routes || !data.routes[0]) {
          this._passengerShowRouteFallback(destLat, destLng);
          return;
        }
        const r = data.routes[0];
        const coords = r.geometry.coordinates.map(c => [c[1], c[0]]);
        p.routeLine = this._drawRoutePolyline(p.map, coords);
        p.map.fitBounds(p.routeLine.getBounds().pad(0.15));
        this._passengerShowRouteInfo(r.distance, r.duration);
      })
      .catch(() => this._passengerShowRouteFallback(destLat, destLng));
  },

  _passengerClearRoute() {
    const p = APP._pass;
    if (p.map && p.routeLine) { p.map.removeLayer(p.routeLine); p.routeLine = null; }
    if (p.map && p.destMarker) { p.map.removeLayer(p.destMarker); p.destMarker = null; }
  },

  _passengerShowRouteInfo(distM, durSec) {
    const p = APP._pass;
    const fare = this._fare(distM);
    p.trip.dist = distM;
    document.getElementById('pass-dist-value').textContent = this._fmtDist(distM);
    document.getElementById('pass-time-value').textContent = this._fmtTime(durSec);
    document.getElementById('pass-fare-value').textContent = this._fmtFare(fare);
    const offerInput = document.getElementById('pass-offer-input');
    if (offerInput && !offerInput.value) offerInput.value = fare.toFixed(2);
    document.getElementById('pass-route-info').classList.remove('hidden');
  },

  _passengerShowRouteFallback(destLat, destLng) {
    const p = APP._pass;
    if (!p.userCoords) return;
    const distM = this._haversine(p.userCoords[0], p.userCoords[1], destLat, destLng);
    this._passengerShowRouteInfo(distM, distM / 8.33);
  },

  _passengerCheckRideStatus(ride) {
    const p = APP._pass;
    if (!ride) {
      if (!p.rideId) return;
      ride = this.getRides().find(r => r.id === p.rideId);
    }
    if (!ride) return;

    if (ride.status === 'searching') {
      const sig = `${ride.fare}|${ride.fareBy}|${ride.fareAgreed}|${ride.negotiatingWith}`;
      if (p._fareSig !== sig) {
        p._fareSig = sig;
        p.notifiedStatus = 'searching';
        this._passengerShowSearching();
      }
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
        if (p.destCoords) {
          this._passengerBeginTrip();
        }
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

  _passengerResetUI() {
    const p = APP._pass;
    p.trip.dist = 0;
    p.trip.fare = null;
    this._passengerClearRoute();
    if (p.startMarker) { p.map.removeLayer(p.startMarker); p.startMarker = null; }
    document.getElementById('pass-route-info').classList.add('hidden');
    document.getElementById('pass-ride-form').classList.remove('hidden');
    document.getElementById('pass-ride-status').classList.add('hidden');
    document.getElementById('pass-ride-status').innerHTML = '';
    document.getElementById('pass-dest-input').value = '';
    p.destCoords = null;
    p.destName = '';
    p.rideId = null;
    p.notifiedStatus = null;
    p._fareSig = null;
    this._remove(this.ACTIVE_RIDE_KEY);
  },

  _passengerShowSearching() {
    const p = APP._pass;
    const ride = p.rideId ? this.getRides().find(r => r.id === p.rideId) : null;
    const statusView = document.getElementById('pass-ride-status');
    document.getElementById('pass-ride-form').classList.add('hidden');
    statusView.classList.remove('hidden');
    if (!ride) return;

    const fare = ride.fare;
    const byDriver = ride.fareBy === 'driver';
    const offersHtml = this._fareOffersHtml(ride);
    const userLeft = this._userOffersLeft(ride);
    const driverLeft = this._driverOffersLeft(ride);
    const canCounter = userLeft > 0 && !ride.negotiationClosed;
    p._fareSig = `${fare}|${ride.fareBy}|${ride.fareAgreed}|${ride.negotiatingWith}`;

    const chancePill = `<span class="ml-2 text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-[#eeefff] text-[#004ac6]">Te quedan ${userLeft}</span>`;

    let body = '';
    if (ride.negotiationClosed) {
      body = `
        <p class="text-[11px] text-[#737686] mt-1">Sin acuerdo. Disponible para aceptar <b class="text-[#2e7d32]">${this._fmtFare(fare)}</b></p>
        <button id="pass-accept-fare" class="w-full mt-2 h-9 bg-[#2e7d32] text-white text-xs font-semibold rounded-lg hover:bg-[#1b5e20] active:scale-[0.98] transition-all cursor-pointer">Aceptar ${this._fmtFare(fare)}</button>`;
    } else if (byDriver) {
      body = `
        <p class="text-[11px] text-[#434655] mt-1">${ride.driverName || 'El conductor'} ofrece <b class="text-[#004ac6] text-sm">${this._fmtFare(fare)}</b></p>
        <button id="pass-accept-fare" class="w-full mt-2 h-9 bg-[#2e7d32] text-white text-xs font-semibold rounded-lg hover:bg-[#1b5e20] active:scale-[0.98] transition-all cursor-pointer">Aceptar ${this._fmtFare(fare)}</button>
        ${canCounter ? `
        <div class="mt-1.5 flex items-center gap-1.5">
          <span class="text-[#004ac6] text-xs font-semibold whitespace-nowrap">S/</span>
          <input id="pass-counter-input" type="number" min="1" step="0.5" class="flex-1 bg-white border border-[#c3c6d7] rounded-lg px-2 py-1.5 text-xs outline-none min-w-0" placeholder="Tu contraoferta"/>
          <button id="pass-counter-btn" class="h-9 px-3 bg-[#004ac6] text-white text-xs font-semibold rounded-lg hover:bg-[#2563eb] active:scale-[0.98] transition-all cursor-pointer">Ofertar</button>
        </div>` : `
        <p class="text-[10px] text-[#737686] mt-1.5">Sin contraofertas restantes. Acepta o cancela.</p>`}
        `;
    } else {
      body = `
        <p class="text-[11px] text-[#434655] mt-1">Tu oferta: <b class="text-[#7c3aed] text-sm">${this._fmtFare(fare)}</b> · esperando</p>
        ${canCounter ? `
        <div class="mt-1.5 flex items-center gap-1.5">
          <span class="text-[#004ac6] text-xs font-semibold whitespace-nowrap">S/</span>
          <input id="pass-counter-input" type="number" min="1" step="0.5" class="flex-1 bg-white border border-[#c3c6d7] rounded-lg px-2 py-1.5 text-xs outline-none min-w-0" placeholder="Modificar"/>
          <button id="pass-counter-btn" class="h-9 px-3 bg-[#004ac6] text-white text-xs font-semibold rounded-lg hover:bg-[#2563eb] active:scale-[0.98] transition-all cursor-pointer">Actualizar</button>
        </div>` : `
        <p class="text-[10px] text-[#737686] mt-1.5">Esperando respuesta del conductor.</p>`}
        `;
    }

    statusView.innerHTML = `
      <div class="animate-slide-up px-1">
        <p class="text-sm font-semibold text-[#191b23] flex items-center">Negociando${chancePill}</p>
        ${body}
        <p class="text-[10px] text-[#737686] mt-1.5">Oportunidades conductor(es): <b>${driverLeft}</b></p>
        ${offersHtml ? `<div class="mt-1.5 text-[11px] text-[#434655] bg-[#f9f9ff] rounded-lg p-2 max-h-24 overflow-y-auto">${offersHtml}</div>` : ''}
        <button id="pass-cancel-ride-btn" class="mt-2 h-8 px-4 bg-[#ffdad6] text-[#ba1a1a] text-xs font-semibold rounded-lg hover:bg-[#ffd1cc] active:scale-[0.98] transition-all cursor-pointer">Cancelar</button>
      </div>
    `;
    document.getElementById('pass-status-text').textContent = this.UI.STATUS_SEARCHING;
    this._attachPassengerCancelBtn();

    const acceptBtn = document.getElementById('pass-accept-fare');
    if (acceptBtn) acceptBtn.addEventListener('click', () => {
      this.acceptFare(p.rideId, 'user').then(r => {
        if (r && r.status === 'accepted') { p.notifiedStatus = 'accepted'; this._passengerCheckRideStatus(r); }
      });
    });
    const counterBtn = document.getElementById('pass-counter-btn');
    if (counterBtn) counterBtn.addEventListener('click', () => {
      const v = parseFloat(document.getElementById('pass-counter-input').value);
      if (!v || v <= 0) { alert('Ingresa un monto válido.'); return; }
      const res = this.proposeFare(p.rideId, 'user', v, this.getCurrentUser().email);
      if (!res) { alert('Ya no puedes contraofertar más en este viaje.'); this._passengerShowSearching(); }
    });
  },

  _fareOffersHtml(ride) {
    if (!ride || !ride.offers || !ride.offers.length) return '';
    return ride.offers.slice(-4).reverse().map(o => {
      if (o.by === 'system') return `<p class="text-[10px] text-[#737686] py-0.5 italic">${o.note || ''}</p>`;
      const who = o.by === 'user' ? 'Tú' : (ride.driverName || 'Conductor');
      const cls = o.by === 'user' ? 'text-[#7c3aed]' : 'text-[#004ac6]';
      return `<p class="text-[11px] text-[#434655] py-0.5"><span class="font-semibold ${cls}">${who}</span> ofreció ${this._fmtFare(o.amount)}</p>`;
    }).join('');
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

  _passengerShowDriverFound(driver) {
    this.enviarMIT('DRIVER_FOUND');
    const p = APP._pass;
    const ride = p.rideId ? this.getRides().find(r => r.id === p.rideId) : null;
    const statusView = document.getElementById('pass-ride-status');
    statusView.innerHTML = `
      <div class="animate-slide-up">
        <div class="flex items-center gap-3 p-3 bg-[#f0f7ff] rounded-xl">
          <div class="w-12 h-12 rounded-full bg-[#004ac6] text-white flex items-center justify-center text-lg font-bold flex-shrink-0">
            ${this._initials(driver.name)}
          </div>
          <div class="min-w-0 flex-1">
            <p class="text-sm font-semibold text-[#191b23]">${driver.name}</p>
            <p class="text-xs text-[#434655]">${driver.car.color} ${driver.car.model} · ${driver.car.plate}</p>
            <div class="flex items-center gap-1 mt-0.5">
              <span class="material-symbols-outlined text-[13px] text-[#f59e0b]" style="font-variation-settings:'FILL' 1;">star</span>
              <span class="text-xs text-[#434655]">${driver.rating} · ${driver.rides} viajes</span>
            </div>
          </div>
          <div class="flex flex-col items-end flex-shrink-0">
            <span class="text-[10px] uppercase tracking-wide text-[#737686]">Tarifa</span>
            <span class="text-base font-bold text-[#004ac6]">${this._fmtFare(ride ? ride.fare : null)}</span>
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
    document.getElementById('pass-status-text').textContent = this.UI.STATUS_DRIVER_FOUND;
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
    document.getElementById('pass-status-text').textContent = this.UI.STATUS_DRIVER_ARRIVED;
    this._attachPassengerCancelBtn();

    document.getElementById('pass-start-trip-btn').addEventListener('click', () => {
      const p = APP._pass;
      p.notifiedStatus = 'in_progress';
      APP.startTrip(APP._pass.rideId);
      APP._passengerBeginTrip();
    }, { once: true });
  },

  _passengerCompletedTrip() {
    this.enviarMIT('RIDE_COMPLETED');
    this._remove(this.ACTIVE_RIDE_KEY);
    const statusView = document.getElementById('pass-ride-status');
    statusView.innerHTML = `
      <div class="animate-slide-up text-center">
        <div class="inline-flex items-center justify-center w-16 h-16 bg-[#e8f5e9] rounded-full mb-3">
          <span class="material-symbols-outlined text-[#2e7d32] text-[36px]" style="font-variation-settings:'FILL' 1;">check_circle</span>
        </div>
        <p class="text-lg font-bold text-[#191b23]">Viaje completado</p>
        <p class="text-sm text-[#434655] mt-1">Gracias por viajar con AtukyRide</p>
        <button id="pass-new-ride-btn" class="mt-4 w-full h-12 bg-[#004ac6] text-white text-sm font-semibold rounded-xl hover:bg-[#2563eb] active:scale-[0.98] transition-all cursor-pointer">
          Nuevo Viaje
        </button>
      </div>
    `;
    document.getElementById('pass-status-bar').classList.add('hidden');
    document.getElementById('pass-status-text').textContent = this.UI.STATUS_COMPLETED;
    this._bindPassengerNewRide();
  },

  _passengerShowCancelled(byDriver) {
    this.enviarMIT('RIDE_CANCELLED');
    this._remove(this.ACTIVE_RIDE_KEY);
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
    document.getElementById('pass-status-text').textContent = this.UI.STATUS_CANCELLED;
    this._bindPassengerNewRide();
  }
});