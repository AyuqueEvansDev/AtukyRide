window.APP = window.APP || {};

Object.assign(APP, {
  STORAGE_KEY: 'chasquimoto_users',
  SESSION_KEY: 'chasquimoto_session',
  RIDES_KEY: 'chasquimoto_rides',
  ACTIVE_RIDE_KEY: 'chasquimoto_active_ride',

  PRICING: { min: 2, perKm: 2 },

  /* Límites de negociación: cada parte puede contraofertar a lo sumo
     MAX_COUNTERS veces (el usuario además tiene su propuesta inicial).
     Esto evita ciclos infinitos de ofertas y contraofertas. */
  NEGOTIATION: { MAX_COUNTERS: 1 },

  GPS: {
    ACCURACY_ACCEPT: 40,
    WATCH_TIMEOUT: 15000,
    WATCH_MAX_AGE: 5000,
    FIX_TIMEOUT: 20000,
    DB_PUSH_INTERVAL: 5000,
    RETRY_INTERVAL: 4000,
    MIT_POLL_INTERVAL: 500
  },

  MAP: {
    TILE_URL: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    MAX_ZOOM: 19,
    COLORS: {
      driver: '#004ac6',
      passenger: '#7c3aed',
      start: '#2e7d32',
      dest: '#bc4800',
      route: '#004ac6'
    }
  },

  /* Contexto de búsqueda de lugares: prioriza Puquio, Lucanas, Ayacucho, Perú.
     viewbox = minlon,maxlat,maxlon,minlat (área amplia centrada en Puquio). */
  PLACES: {
    COUNTRY: 'pe',
    VIEWBOX: '-75.20,-13.20,-72.60,-15.60',
    FOCUS: 'Puquio, Lucanas, Ayacucho, Perú'
  },

  /* Zona prioritaria del sistema (aprox. 90% del enfoque). Usada como
     centro por defecto y para reforzar la búsqueda/rutas en Puquio. */
  PUQUIO: {
    lat: -14.4333,
    lng: -74.1167,
    name: 'Puquio, Lucanas, Ayacucho, Perú',
    zoom: 16
  },

  UI: {
    TEXT_MAP_HINT: 'Toca el mapa para elegir tu destino',
    TEXT_DRIVER_WAITING: 'Esperando solicitudes...',
    STATUS_SEARCHING: 'Buscando conductor...',
    STATUS_DRIVER_FOUND: 'Conductor en camino',
    STATUS_DRIVER_ARRIVED: 'Conductor llegó',
    STATUS_TRIP: 'Viaje en curso',
    STATUS_COMPLETED: 'Viaje finalizado',
    STATUS_CANCELLED: 'Viaje cancelado',
    STATUS_ACCEPTED: 'Viaje aceptado',
    STATUS_ARRIVED: 'Llegaste al usuario'
  }
});
