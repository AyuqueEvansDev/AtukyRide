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
    const raw = this.PRICING.perKm * km;
    const price = Math.max(this.PRICING.min, raw);
    return Math.round(price * 10) / 10;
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
