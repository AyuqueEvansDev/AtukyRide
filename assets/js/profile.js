Object.assign(APP, {
  _photoInputBound: false,
  _mitPhotoPollerStarted: false,

  _avatarRender(el, user) {
    if (!el || !user) return;
    if (user.photo) {
      el.innerHTML = `<img src="${user.photo}" alt="Foto de perfil" class="w-full h-full object-cover"/>`;
    } else {
      el.textContent = this._initials(user.name);
    }
  },

  _avatarProfileHTML(user) {
    if (user.photo) {
      return `<img src="${user.photo}" alt="Foto de perfil" class="w-20 h-20 rounded-full object-cover border-2 border-[#2563eb] mb-3 mx-auto block"/>`;
    }
    return `<div class="inline-flex items-center justify-center w-20 h-20 rounded-full bg-[#004ac6] text-white text-2xl font-bold mb-3">${this._initials(user.name)}</div>`;
  },

  _roleBadgeHTML(user) {
    const isDriver = !!(user && user.role === 'driver');
    return `<span class="inline-block mt-1.5 text-[11px] font-semibold px-3 py-1 rounded-full ${isDriver ? 'bg-[#ffede6] text-[#943700]' : 'bg-[#d5e0f8] text-[#004ac6]'}">${isDriver ? 'Conductor' : 'Cuenta de usuario'}</span>`;
  },

  _bindPhotoInput() {
    if (this._photoInputBound) return;
    this._photoInputBound = true;
    const input = document.getElementById('photo-file-input');
    if (!input) return;
    input.addEventListener('change', e => {
      const file = e.target && e.target.files && e.target.files[0];
      if (file) this._readPhotoFile(file);
      e.target.value = '';
    });
  },

  _choosePhoto() {
    const input = document.getElementById('photo-file-input');
    if (input) {
      try { input.click(); } catch (e) { /* WebViewer sin selector de archivos */ }
    }
    this.enviarMIT('PHOTO|CHOOSE');
  },

  _readPhotoFile(file) {
    if (!file || !/^image\//.test(file.type)) return;
    const reader = new FileReader();
    reader.onload = e => {
      if (e.target && e.target.result) this._processPhoto(String(e.target.result));
    };
    reader.readAsDataURL(file);
  },

  _processPhoto(dataUrl) {
    /* Descarta datos inválidos o truncados para no romper el avatar. */
    if (!dataUrl || typeof dataUrl !== 'string' || !/^data:image\/(png|jpeg|jpg|webp);base64,/i.test(dataUrl) || dataUrl.length < 100) {
      this.enviarMIT('PHOTO|INVALID');
      return;
    }
    const img = new Image();
    img.onload = () => {
      const MAX = 256;
      const scale = Math.min(1, MAX / Math.max(img.width, img.height));
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      let out = dataUrl;
      try {
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, w, h);
          out = canvas.toDataURL('image/jpeg', 0.8);
        }
      } catch (e) { /* se conserva la imagen original */ }
      this._setUserPhoto(out);
    };
    img.onerror = () => this._setUserPhoto(dataUrl);
    img.src = dataUrl;
  },

  _setUserPhoto(dataUrl) {
    const user = this.getCurrentUser();
    if (!user) return;
    const users = this.getUsers();
    const i = users.findIndex(u => u.email === user.email);
    if (i >= 0) {
      users[i].photo = dataUrl;
      this.saveUsers(users);
    }
    this._refreshAvatars();
    /* Reintento por si un snapshot de Firestore llegó antes que la
       subida de la foto y revirtió el avatar del encabezado. */
    setTimeout(() => this._refreshAvatars(), 1500);
    const passOpen = document.getElementById('pass-profile-view') && !document.getElementById('pass-profile-view').classList.contains('hidden');
    const drvOpen = document.getElementById('drv-profile-view') && !document.getElementById('drv-profile-view').classList.contains('hidden');
    if (passOpen) this._openPassengerProfile();
    if (drvOpen) this._openDriverProfile();
    this.enviarMIT('PHOTO|DONE');
  },

  _refreshAvatars() {
    const user = this.getCurrentUser();
    if (!user) return;
    this._avatarRender(document.getElementById('pass-avatar-btn'), user);
    this._avatarRender(document.getElementById('drv-avatar-btn'), user);
  },

  _startMITPhotoPoller() {
    if (this._mitPhotoPollerStarted || !this.isMIT()) return;
    if (typeof window.AppInventor.getWebViewString !== 'function') return;
    this._mitPhotoPollerStarted = true;
    setInterval(() => {
      try {
        const s = window.AppInventor.getWebViewString();
        if (s && s.indexOf('PHOTO|DATA|') === 0) {
          let dataUrl = s.substring('PHOTO|DATA|'.length);
          /* Tolerante al formato devuelto por las extensiones de App Inventor:
             acepta dataURL completo, "base64,..." o base64 puro. */
          if (!/^data:/i.test(dataUrl)) {
            dataUrl = 'data:image/jpeg;base64,' + dataUrl.replace(/^base64,/i, '').trim();
          }
          window.AppInventor.setWebViewString('PHOTO|DONE');
          this._processPhoto(dataUrl);
        }
      } catch (e) { /* WebViewString no disponible */ }
    }, 500);
  },

  _profileField(icon, label, value) {
    return `
      <div class="flex items-center gap-3 p-3 bg-white rounded-xl shadow-[0_4px_14px_rgba(30,41,59,0.08)]">
        <span class="material-symbols-outlined text-[#004ac6] text-[22px]">${icon}</span>
        <div class="min-w-0">
          <p class="text-[10px] font-semibold uppercase tracking-wide text-[#737686]">${label}</p>
          <p class="text-sm text-[#191b23] font-medium truncate">${value || '—'}</p>
        </div>
      </div>`;
  },

  _openPassengerProfile() {
    const user = this.getCurrentUser();
    if (!user) return;
    document.getElementById('pass-profile-content').innerHTML = `
      <div class="text-center mb-5">
        ${this._avatarProfileHTML(user)}
        <p class="text-lg font-bold text-[#191b23]">${user.name}</p>
        ${this._roleBadgeHTML(user)}
        <button id="pass-change-photo-btn" class="mt-3 inline-flex items-center gap-1.5 h-10 px-4 bg-[#d5e0f8] text-[#003ea8] text-sm font-semibold rounded-full hover:bg-[#c3d4f5] active:scale-95 transition-all cursor-pointer">
          <span class="material-symbols-outlined text-[18px]">photo_camera</span>
          Cambiar foto
        </button>
      </div>
      <div class="space-y-2">
        ${this._profileField('person', 'Nombre completo', user.name)}
        ${this._profileField('mail', 'Correo electrónico', user.email)}
        ${this._profileField('call', 'Teléfono', user.phone)}
        ${this._profileField('calendar_month', 'Miembro desde', this._fmtDate(user.created))}
      </div>`;
    const btn = document.getElementById('pass-change-photo-btn');
    if (btn) btn.addEventListener('click', () => this._choosePhoto());
    document.getElementById('pass-profile-view').classList.remove('hidden');
  },

  _closePassengerProfile() {
    document.getElementById('pass-profile-view').classList.add('hidden');
  },

  _openDriverProfile() {
    const user = this.getCurrentUser();
    if (!user) return;
    const car = user.car || {};
    document.getElementById('drv-profile-content').innerHTML = `
      <div class="text-center mb-5">
        ${this._avatarProfileHTML(user)}
        <p class="text-lg font-bold text-[#191b23]">${user.name}</p>
        ${this._roleBadgeHTML(user)}
        <button id="drv-change-photo-btn" class="mt-3 inline-flex items-center gap-1.5 h-10 px-4 bg-[#d5e0f8] text-[#003ea8] text-sm font-semibold rounded-full hover:bg-[#c3d4f5] active:scale-95 transition-all cursor-pointer">
          <span class="material-symbols-outlined text-[18px]">photo_camera</span>
          Cambiar foto
        </button>
      </div>
      <div class="space-y-2">
        ${this._profileField('person', 'Nombre completo', user.name)}
        ${this._profileField('mail', 'Correo electrónico', user.email)}
        ${this._profileField('call', 'Teléfono', user.phone)}
        ${this._profileField('directions_car', 'Vehículo', [car.model, car.color].filter(Boolean).join(' '))}
        ${this._profileField('pin', 'Placa', car.plate)}
        ${this._profileField('route', 'Viajes completados', user.rides != null ? user.rides : 0)}
        ${this._profileField('calendar_month', 'Miembro desde', this._fmtDate(user.created))}
      </div>
      <button id="drv-edit-profile-btn" class="mt-4 w-full h-11 bg-[#004ac6] text-white text-sm font-semibold rounded-xl hover:bg-[#2563eb] active:scale-[0.98] transition-all cursor-pointer">
        Editar información
      </button>`;
    const btn = document.getElementById('drv-change-photo-btn');
    if (btn) btn.addEventListener('click', () => this._choosePhoto());
    document.getElementById('drv-edit-profile-btn').addEventListener('click', () => this._editDriverProfile(), { once: true });
    document.getElementById('drv-profile-view').classList.remove('hidden');
  },

  _editDriverProfile() {
    const user = this.getCurrentUser();
    if (!user) return;
    const car = user.car || {};
    document.getElementById('drv-profile-content').innerHTML = `
      <div class="space-y-3">
        <div>
          <label class="text-xs font-medium text-[#434655] ml-1 block mb-1">Teléfono</label>
          <input id="drv-edit-phone" class="w-full h-12 px-4 bg-[#ededf9] rounded-xl border-none text-[#191b23] focus:ring-2 focus:ring-[#004ac6] outline-none" type="tel" value="${user.phone || ''}"/>
        </div>
        <div>
          <label class="text-xs font-medium text-[#434655] ml-1 block mb-1">Modelo del vehículo</label>
          <input id="drv-edit-model" class="w-full h-12 px-4 bg-[#ededf9] rounded-xl border-none text-[#191b23] focus:ring-2 focus:ring-[#004ac6] outline-none" type="text" value="${car.model || ''}"/>
        </div>
        <div>
          <label class="text-xs font-medium text-[#434655] ml-1 block mb-1">Color del vehículo</label>
          <input id="drv-edit-color" class="w-full h-12 px-4 bg-[#ededf9] rounded-xl border-none text-[#191b23] focus:ring-2 focus:ring-[#004ac6] outline-none" type="text" value="${car.color || ''}"/>
        </div>
        <div>
          <label class="text-xs font-medium text-[#434655] ml-1 block mb-1">Placa</label>
          <input id="drv-edit-plate" class="w-full h-12 px-4 bg-[#ededf9] rounded-xl border-none text-[#191b23] focus:ring-2 focus:ring-[#004ac6] outline-none" type="text" value="${car.plate || ''}"/>
        </div>
      </div>
      <div class="flex gap-3 mt-4">
        <button id="drv-edit-cancel" class="flex-1 h-11 bg-[#ededf9] text-[#191b23] text-sm font-semibold rounded-xl hover:bg-[#e7e7f3] transition-all cursor-pointer">Cancelar</button>
        <button id="drv-edit-save" class="flex-1 h-11 bg-[#004ac6] text-white text-sm font-semibold rounded-xl hover:bg-[#2563eb] transition-all cursor-pointer">Guardar</button>
      </div>`;
    document.getElementById('drv-edit-cancel').addEventListener('click', () => this._openDriverProfile(), { once: true });
    document.getElementById('drv-edit-save').addEventListener('click', () => this._saveDriverProfile(), { once: true });
  },

  _saveDriverProfile() {
    const user = this.getCurrentUser();
    if (!user) return;
    const phone = (document.getElementById('drv-edit-phone').value || '').trim();
    const model = (document.getElementById('drv-edit-model').value || '').trim();
    const color = (document.getElementById('drv-edit-color').value || '').trim();
    const plate = (document.getElementById('drv-edit-plate').value || '').trim();
    const users = this.getUsers();
    const u = users.find(x => x.email === user.email);
    if (u) {
      if (phone) u.phone = phone;
      u.car = {
        model: model || (u.car ? u.car.model : ''),
        color: color || (u.car ? u.car.color : ''),
        plate: plate || (u.car ? u.car.plate : '')
      };
      this.saveUsers(users);
    }
    this._openDriverProfile();
  },

  _closeDriverProfile() {
    document.getElementById('drv-profile-view').classList.add('hidden');
  }
});
