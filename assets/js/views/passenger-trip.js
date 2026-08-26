Object.assign(APP, {
  _passengerBeginTrip() {
    const p = APP._pass;
    const ride = this.getRides().find(r => r.id === p.rideId);
    if (!ride || !p.destCoords) return;

    this.enviarMIT('RIDE_STARTED');
    p.notifiedStatus = 'in_progress';

    if (ride.fromLat != null && ride.fromLng != null) {
      this._passengerAddStartMarker(ride.fromLat, ride.fromLng, 'Punto de partida');
    }

    if (!p.routeLine) this._passengerDrawRoute(ride);
    if (p.map && !p.destMarker && p.destCoords) {
      p.destMarker = L.marker(p.destCoords, { icon: this._dotIcon(this.MAP.COLORS.dest, 14) })
        .addTo(p.map).bindPopup(p.destName).openPopup();
    }

    const dist = p.routeLine
      ? this._polylineLength(p.routeLine.getLatLngs())
      : this._haversine(ride.fromLat, ride.fromLng, ride.toLat, ride.toLng);
    p.trip.dist = dist;
    p.trip.fare = this._tripFare(ride.fromLat, ride.fromLng, ride.toLat, ride.toLng, dist);
    ride.fare = p.trip.fare;
    this.saveRides(this.getRides());

    this._passengerRenderTripView();
  },

  _passengerDrawRoute(ride) {
    const p = APP._pass;
    if (!ride || ride.fromLat == null || ride.toLat == null || !p.map) return;
    const start = [ride.fromLat, ride.fromLng];
    this._passengerGetRoute(start[0], start[1], ride.toLat, ride.toLng)
      .then(data => {
        if (!data || !data.routes || !data.routes[0]) return;
        const r = data.routes[0];
        const coords = r.geometry.coordinates.map(c => [c[1], c[0]]);
        if (p.routeLine) p.map.removeLayer(p.routeLine);
        p.routeLine = this._drawRoutePolyline(p.map, coords);
        if (p.trip.fare == null) {
          p.trip.dist = this._polylineLength(p.routeLine.getLatLngs());
          p.trip.fare = this._tripFare(ride.fromLat, ride.fromLng, ride.toLat, ride.toLng, p.trip.dist || 0);
          ride.fare = p.trip.fare;
          this.saveRides(this.getRides());
        }
      })
      .catch(() => {});
  },

  _passengerRenderTripView() {
    const p = APP._pass;
    document.getElementById('pass-ride-form').classList.add('hidden');
    const statusView = document.getElementById('pass-ride-status');
    statusView.classList.remove('hidden');
    statusView.innerHTML = `
      <div class="animate-slide-up">
        <div class="flex items-center gap-3 p-3 bg-[#e8f5e9] rounded-xl mb-3">
          <div class="animate-pulse-dot w-3 h-3 bg-[#2e7d32] rounded-full flex-shrink-0"></div>
          <div class="min-w-0 flex-1">
            <p class="text-sm font-semibold text-[#191b23]">Viaje en curso</p>
            <p class="text-xs text-[#434655] truncate">Dirigiéndose a ${p.destName || 'destino'}</p>
          </div>
        </div>
        <div class="p-3 bg-[#f9f9ff] rounded-xl text-center">
          <p class="text-xs text-[#434655]">Tiempo estimado de llegada</p>
          <p id="pass-eta-value" class="text-2xl font-bold text-[#004ac6] mt-1">--</p>
        </div>
        <div class="flex justify-between items-center bg-[#eeefff] rounded-xl p-3 mt-2">
          <p class="text-xs text-[#434655] font-medium">Tarifa</p>
          <p class="text-lg font-semibold text-[#004ac6]">${this._fmtFare(p.trip.fare)}</p>
        </div>
        <button id="pass-cancel-ride-btn" class="mt-4 w-full h-11 bg-[#ffdad6] text-[#ba1a1a] text-sm font-semibold rounded-xl hover:bg-[#ffd1cc] active:scale-[0.98] transition-all cursor-pointer">
          <span class="material-symbols-outlined">cancel</span>
          Cancelar viaje
        </button>
      </div>
    `;
    document.getElementById('pass-status-text').textContent = this.UI.STATUS_TRIP;

    this._attachPassengerCancelBtn();
  },

  _bindPassengerNewRide() {
    document.getElementById('pass-new-ride-btn').addEventListener('click', () => {
      this._passengerResetUI();
      document.getElementById('pass-status-bar').classList.remove('hidden');
      document.getElementById('pass-status-text').textContent = this.UI.TEXT_MAP_HINT;
    }, { once: true });
  }
});