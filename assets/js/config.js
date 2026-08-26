window.APP = window.APP || {};

Object.assign(APP, {
  STORAGE_KEY: 'chasquimoto_users',
  SESSION_KEY: 'chasquimoto_session',
  RIDES_KEY: 'chasquimoto_rides',
  ACTIVE_RIDE_KEY: 'chasquimoto_active_ride',

  PRICING: { flat: 2.0 },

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
     viewbox = minlon,maxlat,maxlon,minlat (área centrada en la ciudad de Puquio).
     Se usa como sesgo de búsqueda, no como restricción dura. */
  PLACES: {
    COUNTRY: 'pe',
    VIEWBOX: '-74.20,-14.60,-74.00,-14.80',
    FOCUS: 'Puquio, Lucanas, Ayacucho, Perú'
  },

  /* Centro de la ciudad de Puquio (capital de Lucanas, Ayacucho). Usado como
     sesgo por defecto y para validar que los resultados corresponden a Puquio. */
  PUQUIO: {
    lat: -14.691,
    lng: -74.124,
    name: 'Puquio, Lucanas, Ayacucho, Perú',
    zoom: 16,
    radiusM: 8000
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
