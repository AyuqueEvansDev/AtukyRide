Object.assign(APP, {
  _ridesCache: null,
  _ridesListenerAttached: false,

  dbReady() {
    return this.fbReady() && typeof firebase.firestore === 'function';
  },

  _ridesDb() {
    return firebase.firestore().collection('rides');
  },

  _cleanFs(obj) {
    if (Array.isArray(obj)) return obj.map(v => this._cleanFs(v));
    if (obj && typeof obj === 'object') {
      const out = {};
      Object.keys(obj).forEach(k => {
        if (obj[k] === undefined) return;
        out[k] = this._cleanFs(obj[k]);
      });
      return out;
    }
    return obj;
  },

  getRides() {
    if (this._ridesCache) return this._ridesCache;
    this._ridesCache = this._get(this.RIDES_KEY, []);
    return this._ridesCache;
  },

  saveRides(rides) {
    this._ridesCache = rides;
    this._set(this.RIDES_KEY, rides);
    if (this.fsUserReady()) {
      rides.forEach(r => {
        if (r && r.id) {
          this._ridesDb().doc(r.id).set(this._cleanFs(r), { merge: true }).catch(e => {
            console.warn('[AtukyRide] No se pudo guardar el viaje en Firestore:', e && e.message ? e.message : e);
          });
        }
      });
    } else {
      console.warn('[AtukyRide] Firestore no está listo: la solicitud solo se guardó localmente y no llegará al conductor.');
    }
  },

  _listenRides() {
    if (!this.dbReady()) return;
    /* No intentamos leer de Firestore hasta tener un usuario autenticado:
       con request.auth nulo las reglas deniegan y dispara la notificación de
       "permisos insuficientes". onAuthStateChanged (app.js) vuelve a llamar
       aquí en cuanto la sesión se restaura. */
    if (!this.fsUserReady()) return;
    if (this._ridesListenerAttached) return;
    this._ridesListenerAttached = true;
    if (this._ridesUnsub) { try { this._ridesUnsub(); } catch (e) {} this._ridesUnsub = null; }
    this._ridesUnsub = this._ridesDb().onSnapshot(
      snap => {
        if (this._ridesRetryTimer) { clearTimeout(this._ridesRetryTimer); this._ridesRetryTimer = null; }
        if (!this._ridesSnapOk) {
          this._ridesSnapOk = true;
          this._realtimeStatus(true);
          console.log('[AtukyRide] Conexión en tiempo real (Firestore) establecida.');
        }
        const remote = [];
        snap.forEach(d => { if (d.data()) remote.push(d.data()); });
        this._ridesCache = remote;
        this._set(this.RIDES_KEY, remote);
        this._onRidesChanged();
      },
      err => {
        const code = err && err.code;
        if (code === 'permission-denied' || code === 'unauthenticated' || code === 'unknown') {
          /* Reglas bloqueadas o auth no disponible: desconectamos y liberamos
             el flag. Reintentamos periódicamente para reconectar automáticamente
             en cuanto se corrijan las reglas, sin necesidad de recargar. */
          this._ridesListenerAttached = false;
          if (this._ridesUnsub) { try { this._ridesUnsub(); } catch (e) {} this._ridesUnsub = null; }
          this._realtimeStatus(false, (err && err.message) ? err.message : '');
          console.error('[AtukyRide] Firestore rechazó la lectura de viajes (reglas de seguridad o BD no creada):', err && err.message ? err.message : err);
          if (!this._ridesRetryTimer) {
            this._ridesRetryTimer = setTimeout(() => {
              this._ridesRetryTimer = null;
              this._ridesListenerAttached = false;
              this._listenRides();
            }, 5000);
          }
        } else {
          console.error('[AtukyRide] Error al escuchar viajes en Firestore:', err && err.message ? err.message : err);
        }
      }
    );
  },

  _onRidesChanged() {
    const view = this._currentView;
    const user = this.getCurrentUser();
    if (view === 'driver') {
      const d = APP._drv;
      if (!d) return;
      const prevPending = new Set(d._pendingIds || []);
      const prevId = d.activeRideId;
      if (user) {
        const active = this.getActiveRideForDriver(user.email);
        /* Solo adoptamos la vista del servidor cuando este confirma un viaje
           activo. Si el snapshot aún no incluye el viaje que acabamos de
           aceptar/crear (propagación en curso), conservamos el id local para
           no perder el estado ni resetear la interfaz por un instante. */
        if (active) d.activeRideId = active.id;
      }
      const ride = d.activeRideId
        ? this.getRides().find(r => r.id === d.activeRideId)
        : (prevId ? this.getRides().find(r => r.id === prevId) : null);
      if (ride) {
        this._driverCheckActiveRide(ride.id);
      } else if (d.available && !d.activeRideId) {
        this._driverLoadRequests();
      }
      this._driverNotifyUserCancellation(prevPending);
      this._driverUpdateUserMarker();
    } else if (view === 'passenger') {
      const p = APP._pass;
      if (!p) return;
      const prevId = p.rideId;
      if (user) {
        const active = this.getActiveRideForUser(user.email);
        /* Igual que en conductor: mantenemos el id local mientras el servidor
           no confirme el viaje, para evitar resets falsos durante la
           sincronización inicial del snapshot. */
        if (active) p.rideId = active.id;
      }
      const ride = p.rideId
        ? this.getRides().find(r => r.id === p.rideId)
        : (prevId ? this.getRides().find(r => r.id === prevId) : null);
      if (ride) {
        this._passengerCheckRideStatus(ride);
      }
      /* No resetear aquí ante la ausencia momentánea del viaje en el cache:
         la finalización/cancelación ya limpia p.rideId y resetea la UI cuando
         el snapshot trae el estado terminal confirmado. */
      this._passengerUpdateDriverMarkers();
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
      this._driverShowArrivedView(ride, ride.userName || 'Usuario');
    } else if (ride.status === 'in_progress') {
      this._driverShowTripInProgress(ride, ride.userName || 'Usuario');
    } else if (ride.status === 'completed' && d.activeRideId) {
      d.activeRideId = null;
      this._driverShowCompletedView();
    } else if (ride.status === 'cancelled' && d.activeRideId) {
      d.activeRideId = null;
      this._driverShowCancelledView(ride.cancelledBy === 'driver');
    }
  },

  createRide(userEmail, fromName, toName, fromCoords, toCoords, fare) {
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
      driverLocation: null,
      fare: typeof fare === 'number' ? fare : null,
      fareBy: 'user',
      fareAgreed: false,
      declinedBy: []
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

  getPendingRidesForDrivers(email) {
    return this.getRides().filter(r =>
      r.status === 'searching' &&
      (!email || !(r.declinedBy || []).includes(email))
    );
  },


  _claimRide(rideId, email) {
    return new Promise((resolve) => {
      if (!this.fsUserReady()) { resolve(true); return; }
      const docRef = this._ridesDb().doc(rideId);
      firebase.firestore().runTransaction(async tx => {
        const snap = await tx.get(docRef);
        const data = snap.data() || {};
        if (data.claim && data.claim.email) return false;
        tx.update(docRef, { claim: { email, at: Date.now() } });
        return true;
      }).then(ok => resolve(!!ok)).catch(() => resolve(false));
    });
  },

  acceptFare(rideId, by) {
    return new Promise((resolve) => {
      const rides = this.getRides();
      const r = rides.find(x => x.id === rideId);
      if (!r || r.status !== 'searching' || r.fareAgreed) { resolve(r); return; }
      const me = this.getCurrentUser();
      if (!me) { resolve(null); return; }
      const driverEmail = by === 'driver' ? me.email : (r.driverEmail || me.email);
      if (!driverEmail) { resolve(null); return; }

      const finalize = () => {
        const driver = this.getUsers().find(u => u.email === driverEmail);
        r.driverEmail = driverEmail;
        r.driverName = driver ? driver.name : '';
        r.driverCar = driver ? (driver.car || { color: '', model: '', plate: '' }) : { color: '', model: '', plate: '' };
        r.driverRating = driver ? (driver.rating || 5.0) : 5.0;
        r.driverRides = driver ? (driver.rides || 0) : 0;
        r.fareAgreed = true;
        r.status = 'accepted';
        r.acceptedAt = Date.now();
        this.saveRides(rides);
        this.setDriverAvailable(driverEmail, false);
        resolve(r);
      };

      if (by === 'driver') {
        this._claimRide(rideId, driverEmail).then(won => {
          if (!won) { resolve(r); return; }
          finalize();
        });
      } else {
        finalize();
      }
    });
  },

  declineRide(rideId, email) {
    const rides = this.getRides();
    const r = rides.find(x => x.id === rideId);
    if (!r) return;
    r.declinedBy = r.declinedBy || [];
    if (!r.declinedBy.includes(email)) r.declinedBy.push(email);
    r.lastDecline = { by: email, at: Date.now() };
    this.saveRides(rides);
  },

  rerequestRide(rideId) {
    const rides = this.getRides();
    const r = rides.find(x => x.id === rideId);
    if (!r) return;
    r.declinedBy = [];
    r.lastDecline = null;
    this.saveRides(rides);
  }
});