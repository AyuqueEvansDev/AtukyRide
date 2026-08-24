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
  }
});
