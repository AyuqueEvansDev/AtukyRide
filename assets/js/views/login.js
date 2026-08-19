Object.assign(APP, {
  _setupLoginView() {
    this._bindPassToggle('login-toggle-pass', 'login-password');
    this._bindFocusScale('view-login');

    const form = document.getElementById('login-form');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const email = document.getElementById('login-email').value;
      const password = document.getElementById('login-password').value;
      const errorEl = document.getElementById('login-error');
      const btn = form.querySelector('button[type="submit"]');

      errorEl.classList.add('hidden');
      this._setButtonLoading(btn, true);

      const result = await APP.login(email, password);

      if (!result.success) {
        this._setButtonLoading(btn, false);
        errorEl.textContent = result.error;
        errorEl.classList.remove('hidden');
        return;
      }

      const target = result.user.role === 'driver' ? 'driver' : 'passenger';
      setTimeout(() => { APP.mostrarVista(target); }, 800);
    });
  },

  _activateLoginView() {
    const loginBtn = document.getElementById('login-form').querySelector('button[type="submit"]');
    loginBtn.disabled = false;
    if (loginBtn.dataset.originalHtml) {
      loginBtn.innerHTML = loginBtn.dataset.originalHtml;
      delete loginBtn.dataset.originalHtml;
    }
    document.getElementById('login-error').classList.add('hidden');

    const session = this.getSession();
    if (session) {
      const target = session.role === 'driver' ? 'driver' : 'passenger';
      this._updateSessionBanner('login', 'login-banner', 'Ya has iniciado sesión. Entrando a la aplicación...');
      setTimeout(() => {
        if (this.getSession() && this._currentView === 'login') {
          this.mostrarVista(target);
        }
      }, 600);
      return;
    }
    this._updateSessionBanner('login', 'login-banner', '');
  }
});