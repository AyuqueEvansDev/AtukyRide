Object.assign(APP, {
  _bindPassToggle(btnId, inputId) {
    const btn = document.getElementById(btnId);
    const input = document.getElementById(inputId);
    if (!btn || !input) return;
    btn.addEventListener('click', () => {
      const isPass = input.type === 'password';
      input.type = isPass ? 'text' : 'password';
      btn.querySelector('span').textContent = isPass ? 'visibility_off' : 'visibility';
    });
  },

  _bindFocusScale(containerId) {
    document.querySelectorAll('#' + containerId + ' input').forEach(input => {
      input.addEventListener('focus', () => {
        const parent = input.closest('.relative') || input.parentElement;
        if (parent) parent.classList.add('scale-[1.01]');
      });
      input.addEventListener('blur', () => {
        const parent = input.closest('.relative') || input.parentElement;
        if (parent) parent.classList.remove('scale-[1.01]');
      });
    });
  },

  _setButtonLoading(btn, loading) {
    if (!btn) return;
    if (loading) {
      if (!btn.dataset.originalHtml) btn.dataset.originalHtml = btn.innerHTML;
      btn.disabled = true;
      btn.innerHTML = '<span class="material-symbols-outlined animate-spin">progress_activity</span>';
    } else {
      btn.disabled = false;
      if (btn.dataset.originalHtml) {
        btn.innerHTML = btn.dataset.originalHtml;
        delete btn.dataset.originalHtml;
      }
    }
  },

  _showConfirm(message, onConfirm, opts) {
    const modal = document.getElementById('confirm-modal');
    if (!modal) { onConfirm(); return; }
    document.getElementById('confirm-message').textContent = message;
    document.getElementById('confirm-title').textContent = (opts && opts.title) ? opts.title : '¿Cancelar viaje?';
    const okBtn = document.getElementById('confirm-ok-btn');
    const cancelBtn = document.getElementById('confirm-cancel-btn');
    okBtn.onclick = () => { this._hideConfirm(); onConfirm(); };
    cancelBtn.onclick = () => { this._hideConfirm(); };
    modal.classList.remove('hidden');
  },

  _hideConfirm() {
    const modal = document.getElementById('confirm-modal');
    if (modal) modal.classList.add('hidden');
  },

  _toast(message, ms) {
    if (!message) return;
    let host = document.getElementById('app-toast-host');
    if (!host) {
      host = document.createElement('div');
      host.id = 'app-toast-host';
      host.className = 'fixed top-3 left-1/2 -translate-x-1/2 z-[2000] flex flex-col items-center gap-2 w-[92%] max-w-sm';
      document.body.appendChild(host);
    }
    const el = document.createElement('div');
    el.className = 'bg-[#191b23] text-white text-xs font-medium px-4 py-2.5 rounded-xl shadow-lg animate-slide-up';
    el.textContent = message;
    host.appendChild(el);
    setTimeout(() => { if (el.parentNode) el.remove(); }, ms || 3500);
  },

  /* Indicador visible del estado de la comunicación en tiempo real. Permite
     verificar de inmediato si Firestore está conectado y con permisos, o si
     falla (reglas bloqueadas, base de datos no creada, auth sin dominio). */
  _realtimeStatus(ok, detail) {
    APP._realtimeOk = ok;
    let host = document.getElementById('rt-status-host');
    if (!host) {
      host = document.createElement('div');
      host.id = 'rt-status-host';
      host.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);bottom:72px;z-index:3000;pointer-events:none;';
      document.body.appendChild(host);
    }
    if (ok) { host.innerHTML = ''; return; }
    host.innerHTML = '<div style="background:#93000a;color:#fff;font-size:11px;line-height:1.35;padding:8px 12px;border-radius:10px;box-shadow:0 6px 18px rgba(0,0,0,.3);max-width:92vw;text-align:center;">⚠ Tiempo real no disponible (Firestore). Verifica que la base de datos exista y que las reglas permitan lectura/escritura autenticada. ' + (detail || '') + '</div>';
  }
});
