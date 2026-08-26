Object.assign(APP, {
  _initials(name) {
    return name.split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2);
  },

  _fmtDist(m) {
    return m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m)} m`;
  },

  _fmtTime(s) {
    const m = Math.round(s / 60);
    return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}min` : `${m} min`;
  },

  _fare(distM) {
    const km = distM / 1000;
    const price = this.PRICING.min + this.PRICING.perKm * km;
    return Math.max(this.PRICING.min, Math.round(price * 100) / 100);
  },

  _isInPuquio(lat, lng) {
    const c = this.PUQUIO;
    if (!c || typeof lat !== 'number' || typeof lng !== 'number') return false;
    const r = c.radiusM || 3500;
    return this._haversine(lat, lng, c.lat, c.lng) <= r;
  },

  /* Tarifa del viaje según zona. Dentro de Puquio se usa una tarifa plana
     fija; fuera de Puquio se calcula por distancia. Preparado para añadir
     más zonas/tarifas diferenciadas en el futuro. */
  _tripFare(fLat, fLng, tLat, tLng, distM) {
    if (this._isInPuquio(fLat, fLng) && this._isInPuquio(tLat, tLng)) {
      return this.PRICING.puquioFlat != null ? this.PRICING.puquioFlat : 2.0;
    }
    return this._fare(distM);
  },

  _fmtFare(fare) {
    return 'S/ ' + (fare != null ? fare.toFixed(2) : '--');
  },

  _fmtDate(ts) {
    if (!ts) return '';
    return new Date(ts).toLocaleDateString('es-PE', { day: '2-digit', month: 'short', year: 'numeric' });
  },

  _fmtTimeHM(ts) {
    if (!ts) return '--:--';
    return new Date(ts).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' });
  }
});
