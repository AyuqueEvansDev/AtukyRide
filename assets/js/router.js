Object.assign(APP, {
  _viewReady: {},
  _currentView: null,

  mostrarVista(nombre) {
    if (this._currentView === nombre) return;
    this._currentView = nombre;

    document.querySelectorAll('.view').forEach(v => v.classList.add('hidden'));
    const el = document.getElementById('view-' + nombre);
    if (el) {
      el.classList.remove('hidden');
      el.classList.remove('view-fade-out');
    }

    if (!this._viewReady[nombre]) {
      const setup = this['_setup' + this._viewCaps(nombre) + 'View'];
      if (setup) {
        try {
          setup.call(this);
          this._viewReady[nombre] = true;
        } catch (err) {
          /* Si el setup falla, NO marcar la vista como lista para que
             se reintente en la próxima activación. */
          console.error('Error al preparar la vista "' + nombre + '":', err);
        }
      } else {
        this._viewReady[nombre] = true;
      }
    }

    const activate = this['_activate' + this._viewCaps(nombre) + 'View'];
    if (activate) {
      try {
        activate.call(this);
      } catch (err) {
        console.error('Error al activar la vista "' + nombre + '":', err);
      }
    }

    this.enviarMIT('VIEW|' + nombre.toUpperCase());
    window.location.hash = nombre;
  },

  _viewCaps(nombre) {
    return nombre.charAt(0).toUpperCase() + nombre.slice(1);
  },

  navegar(url, mensajeMIT) {
    if (mensajeMIT) this.enviarMIT(mensajeMIT);
    this.mostrarVista(this._urlToView(url));
  },

  _urlToView(url) {
    const page = url.split('?')[0].split('/').pop().split('.')[0];
    const map = { index: 'landing', login: 'login', registro: 'register', principal: 'passenger', conductor: 'driver' };
    return map[page] || 'landing';
  },

  _updateSessionBanner(viewId, bannerId, innerHTML) {
    const session = this.getSession();
    let banner = document.getElementById(bannerId);
    if (session) {
      if (!banner) {
        banner = document.createElement('div');
        banner.id = bannerId;
        banner.className = 'fixed top-0 left-0 right-0 z-50 bg-[#e8f5e9] text-[#2e7d32] text-sm text-center py-2 px-4 font-medium';
        banner.addEventListener('click', (e) => {
          const link = e.target.closest('[data-view]');
          if (link) this.mostrarVista(link.dataset.view);
        });
        const viewEl = document.getElementById('view-' + viewId);
        if (viewEl) viewEl.prepend(banner);
      }
      banner.innerHTML = innerHTML;
      banner.classList.remove('hidden');
    } else if (banner) {
      banner.classList.add('hidden');
    }
  }
});
