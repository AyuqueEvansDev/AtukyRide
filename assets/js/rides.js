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
    if (view === 'driver') {
      const d = APP._drv;
      if (!d) return;
      if (d.activeRideId) {
        this._driverCheckActiveRide(d.activeRideId);
      } else if (d.available) {
        this._driverLoadRequests();
      }
    } else if (view === 'passenger') {
      const p = APP._pass;
      if (p && p.rideId) {
        this._passengerCheckRideStatus();
      }
    }
  },

  _driverCheckActiveRide(rideId) {
    const d = APP._drv;
    const ride = this.getRides().find(r => r.id === rideId);
    if (!ride) return;
    if (ride.status === 'in_progress') {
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
  }
});