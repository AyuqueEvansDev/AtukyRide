Object.assign(APP, {
  _memStore: {},

  _localStorage() {
    try {
      if (typeof localStorage === 'object' && localStorage !== null) return localStorage;
    } catch (e) { /* localStorage bloqueado (MIT WebViewer) */ }
    return null;
  },

  _get(key, defaultVal) {
    const store = this._localStorage();
    if (store) {
      try {
        const val = store.getItem(key);
        if (val !== null) return JSON.parse(val);
      } catch (e) { /* JSON mal formado */ }
    }
    const name = this._readName();
    if (name && key in name) return name[key];
    if (key in this._memStore) return this._memStore[key];
    return defaultVal;
  },

  _set(key, value) {
    const store = this._localStorage();
    if (store) {
      try { store.setItem(key, JSON.stringify(value)); } catch (e) { /* cuota/bloqueado */ }
    }
    this._memStore[key] = value;
    this._writeName(key, value);
  },

  _remove(key) {
    const store = this._localStorage();
    if (store) {
      try { store.removeItem(key); } catch (e) { /* bloqueado */ }
    }
    delete this._memStore[key];
    this._deleteName(key);
  },

  _readName() {
    try {
      const all = JSON.parse(window.name || '{}');
      return (all && typeof all === 'object') ? all : null;
    } catch (e) { return null; }
  },

  _writeName(key, value) {
    try {
      let all = JSON.parse(window.name || '{}');
      if (!all || typeof all !== 'object') all = {};
      all[key] = value;
      window.name = JSON.stringify(all);
    } catch (e) { /* window.name no disponible */ }
  },

  _deleteName(key) {
    try {
      const all = JSON.parse(window.name || '{}');
      if (all && typeof all === 'object') {
        delete all[key];
        window.name = JSON.stringify(all);
      }
    } catch (e) { /* window.name no disponible */ }
  },

  getUrlParam(name) {
    return new URLSearchParams(window.location.search).get(name);
  }
});
