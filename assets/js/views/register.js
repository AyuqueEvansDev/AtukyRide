Object.assign(APP, {
  _setupRegisterView() {
    let selectedRole = 'user';

    document.getElementById('reg-role-user').addEventListener('click', () => {
      selectedRole = 'user';
      this._setRegisterRole('user');
    });

    document.getElementById('reg-role-driver').addEventListener('click', () => {
      selectedRole = 'driver';
      this._setRegisterRole('driver');
    });

    this._bindPassToggle('reg-toggle-pass', 'reg-password');
    this._bindFocusScale('view-register');

    document.getElementById('reg-form').addEventListener('submit', async (e) => {
      e.preventDefault();

      const name = document.getElementById('reg-name').value;
      const email = document.getElementById('reg-email').value;
      const phone = document.getElementById('reg-phone').value;
      const password = document.getElementById('reg-password').value;
      const errorEl = document.getElementById('reg-error');
      const successEl = document.getElementById('reg-success');
      const btn = document.getElementById('reg-form').querySelector('button[type="submit"]');

      errorEl.classList.add('hidden');
      successEl.classList.add('hidden');

      if (!name || !email || !phone || !password) {
        errorEl.textContent = 'Todos los campos son obligatorios.';
        errorEl.classList.remove('hidden');
        return;
      }

      const phonePe = APP._normalizePhone(phone);
      if (!phonePe) {
        errorEl.textContent = 'Ingresa un teléfono peruano válido con +51 (ej. +51 987 654 321).';
        errorEl.classList.remove('hidden');
        return;
      }

      this._setButtonLoading(btn, true);

      const result = await APP.register(name, email, phonePe, password, selectedRole);

      if (!result.success) {
        this._setButtonLoading(btn, false);
        errorEl.textContent = result.error;
        errorEl.classList.remove('hidden');
        return;
      }

      if (selectedRole === 'driver') {
        this._saveDriverCar(email);
      }

      successEl.textContent = 'Cuenta creada con éxito. Redirigiendo...';
      successEl.classList.remove('hidden');

      setTimeout(() => {
        const target = selectedRole === 'driver' ? 'driver' : 'passenger';
        APP.mostrarVista(target);
      }, 1500);
    });
  },

  _saveDriverCar(email) {
    const carModel = document.getElementById('reg-car-model').value;
    const carColor = document.getElementById('reg-car-color').value;
    const carPlate = document.getElementById('reg-car-plate').value;
    if (!carModel || !carColor || !carPlate) return;
    const users = APP.getUsers();
    const driver = users.find(u => u.email === email);
    if (driver) {
      driver.car = { model: carModel, color: carColor, plate: carPlate };
      APP.saveUsers(users);
    }
  },

  _setRegisterRole(role) {
    const userBtn = document.getElementById('reg-role-user');
    const driverBtn = document.getElementById('reg-role-driver');
    const fields = document.getElementById('reg-driver-fields');
    const btnText = document.getElementById('reg-btn-text');

    if (role === 'user') {
      userBtn.classList.add('active');
      driverBtn.classList.remove('active');
      userBtn.querySelector('.material-symbols-outlined').style.color = '#004ac6';
      driverBtn.querySelector('.material-symbols-outlined').style.color = '#545f73';
      fields.classList.add('hidden');
      fields.classList.remove('flex');
      btnText.textContent = 'Registrarse';
    } else {
      driverBtn.classList.add('active');
      userBtn.classList.remove('active');
      driverBtn.querySelector('.material-symbols-outlined').style.color = '#004ac6';
      userBtn.querySelector('.material-symbols-outlined').style.color = '#545f73';
      fields.classList.remove('hidden');
      fields.classList.add('flex');
      btnText.textContent = 'Registrarse como Conductor';
    }
  },

  _activateRegisterView() {
    document.getElementById('reg-error').classList.add('hidden');
    document.getElementById('reg-success').classList.add('hidden');
  }
});