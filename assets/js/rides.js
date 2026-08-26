Object.assign(APP, {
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
      this._driverUpdateUserMarker();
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
      driverLocation: null,
      fare: null,
      fareBy: null,
      fareAgreed: false,
      negotiatingWith: null,
      declinedBy: [],
      offers: [],
      counters: { user: 0, driver: 0 },
      negotiationClosed: false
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
      (!r.negotiatingWith || r.negotiatingWith === email) &&
      (!email || !(r.declinedBy || []).includes(email))
    );
  },

  /* Contadores de contraofertas: el usuario tiene 1 propuesta inicial +
     MAX_COUNTERS contraofertas; los conductores (en conjunto) tienen
     MAX_COUNTERS contraofertas. Esto acota el total de idas y vueltas y
     evita ciclos infinitos de negociación. */
  _negMaxCounters() {
    return (this.NEGOTIATION && this.NEGOTIATION.MAX_COUNTERS) || 1;
  },

  _userOfferCount(r) {
    return (r.offers || []).filter(o => o.by === 'user').length;
  },

  _driverOfferCount(r) {
    return (r.offers || []).filter(o => o.by === 'driver').length;
  },

  _userOffersLeft(r) {
    return (this._negMaxCounters() + 1) - this._userOfferCount(r);
  },

  _driverOffersLeft(r) {
    return this._negMaxCounters() - this._driverOfferCount(r);
  },

  proposeFare(rideId, by, amount, email) {
    const rides = this.getRides();
    const r = rides.find(x => x.id === rideId);
    if (!r || r.status !== 'searching' || r.fareAgreed) return null;
    amount = Math.max(0, Number(amount) || 0);
    if (!amount) return null;

    const max = this._negMaxCounters();
    const userOffers = this._userOfferCount(r);
    const driverOffers = this._driverOfferCount(r);

    if (by === 'user' && userOffers >= max + 1) return null;
    if (by === 'driver' && driverOffers >= max) return null;

    r.fare = amount;
    r.fareBy = by;
    r.fareAgreed = false;
    r.negotiationClosed = false;
    if (by === 'driver') r.negotiatingWith = email;
    r.counters = { user: userOffers + (by === 'user' ? 1 : 0), driver: driverOffers + (by === 'driver' ? 1 : 0) };
    r.offers = r.offers || [];
    r.offers.push({ by, amount, at: Date.now() });
    if (r.offers.length > 30) r.offers = r.offers.slice(-30);

    this._maybeEndNegotiation(r);
    this.saveRides(rides);
    return r;
  },

  /* Si la parte que debe responder ya no tiene contraofertas disponibles y
     no hay acuerdo, la negociación termina automáticamente y el viaje queda
     disponible para que otro conductor acepte el monto en pie. */
  _maybeEndNegotiation(r) {
    if (r.fareAgreed || r.status !== 'searching') return;
    const lastBy = r.offers && r.offers.length ? r.offers[r.offers.length - 1].by : null;
    const respondent = lastBy === 'user' ? 'driver' : 'user';
    const respondentLeft = respondent === 'driver' ? this._driverOffersLeft(r) : this._userOffersLeft(r);
    if (respondentLeft <= 0) {
      this._reopenRide(r);
    }
  },

  _reopenRide(r) {
    r.negotiationClosed = true;
    r.negotiatingWith = null;
    r.fareBy = 'user';
    r.offers = r.offers || [];
    r.offers.push({ by: 'system', note: 'Negociación finalizada sin acuerdo. Disponible para aceptar.', at: Date.now() });
  },

  _claimRide(rideId, email) {
    return new Promise((resolve) => {
      if (!this.dbReady()) { resolve(true); return; }
      const ref = this._ridesDb().child(rideId).child('claim');
      ref.transaction(
        current => {
          if (current && current.email) return current;
          return { email, at: Date.now() };
        },
        (err, committed, snap) => {
          if (err) { resolve(false); return; }
          const val = snap && snap.val();
          resolve(!!(committed && val && val.email === email));
        }
      );
    });
  },

  acceptFare(rideId, by) {
    return new Promise((resolve) => {
      const rides = this.getRides();
      const r = rides.find(x => x.id === rideId);
      if (!r || r.status !== 'searching' || r.fareAgreed) { resolve(r); return; }
      let driverEmail = null;
      if (by === 'driver') {
        const me = this.getCurrentUser();
        if (!me) { resolve(null); return; }
        driverEmail = r.fareBy === 'user' ? me.email : (r.negotiatingWith || me.email);
      } else {
        driverEmail = r.negotiatingWith;
      }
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
    if (r.negotiatingWith === email) {
      r.negotiatingWith = null;
      r.fareBy = 'user';
      r.offers = r.offers || [];
      r.offers.push({ by: 'system', note: 'Conductor rechazó. Disponible para otro conductor.', at: Date.now() });
    }
    this.saveRides(rides);
  }
});