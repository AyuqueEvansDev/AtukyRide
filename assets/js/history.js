Object.assign(APP, {
  _historyRideCard(ride) {
    const startName = ride.fromName || 'Inicio';
    const endName = ride.toName || 'Destino';
    const dateStr = ride.completedAt ? this._fmtDate(ride.completedAt) : this._fmtDate(ride.createdAt);
    const startTime = this._fmtTimeHM(ride.startedAt);
    const endTime = this._fmtTimeHM(ride.completedAt);
    return `
      <div class="bg-white rounded-2xl p-3 md:p-4 shadow-[0_10px_30px_rgba(30,41,59,0.12)]">
        <div class="flex justify-between items-center mb-2">
          <p class="text-xs font-semibold text-[#737686] uppercase tracking-wide">${dateStr}</p>
          <span class="text-[10px] font-semibold text-[#2e7d32] bg-[#e8f5e9] px-2 py-0.5 rounded-full">Finalizado</span>
        </div>
        <div class="space-y-1.5">
          <div class="flex items-start gap-2">
            <span class="material-symbols-outlined text-[#2e7d32] text-[18px] mt-0.5">trip_origin</span>
            <div class="min-w-0">
              <p class="text-[10px] font-semibold uppercase tracking-wide text-[#737686]">Inicio</p>
              <p class="text-sm text-[#191b23] truncate">${startName}</p>
            </div>
          </div>
          <div class="flex items-start gap-2">
            <span class="material-symbols-outlined text-[#bc4800] text-[18px] mt-0.5">location_on</span>
            <div class="min-w-0">
              <p class="text-[10px] font-semibold uppercase tracking-wide text-[#737686]">Destino</p>
              <p class="text-sm text-[#191b23] truncate">${endName}</p>
            </div>
          </div>
          <div class="flex items-start gap-2">
            <span class="material-symbols-outlined text-[#004ac6] text-[18px] mt-0.5">schedule</span>
            <div class="min-w-0">
              <p class="text-[10px] font-semibold uppercase tracking-wide text-[#737686]">Horario</p>
              <p class="text-sm text-[#191b23]">${startTime} – ${endTime}</p>
            </div>
          </div>
        </div>
      </div>`;
  },

  _renderHistoryList(listEl, rides, emptyMsg) {
    const completed = rides
      .filter(r => r && r.status === 'completed')
      .sort((a, b) => (b.completedAt || 0) - (a.completedAt || 0));
    if (!completed.length) {
      listEl.innerHTML = `
        <div class="text-center py-12">
          <span class="material-symbols-outlined text-[44px] block mb-3 text-[#c3c6d7]">history</span>
          <p class="text-sm text-[#737686]">${emptyMsg}</p>
        </div>`;
      return;
    }
    listEl.innerHTML = completed.map(r => this._historyRideCard(r)).join('');
  },

  _openPassengerHistory() {
    const view = document.getElementById('pass-history-view');
    if (!view.classList.contains('hidden')) {
      this._closePassengerHistory();
      return;
    }
    const user = this.getCurrentUser();
    if (!user) return;
    const rides = this.getRides().filter(r => r.userEmail === user.email);
    this._renderHistoryList(document.getElementById('pass-history-list'), rides, 'Aún no tienes viajes realizados.');
    view.classList.remove('hidden');
  },

  _closePassengerHistory() {
    document.getElementById('pass-history-view').classList.add('hidden');
  },

  _openDriverHistory() {
    const view = document.getElementById('drv-history-view');
    if (!view.classList.contains('hidden')) {
      this._closeDriverHistory();
      return;
    }
    const user = this.getCurrentUser();
    if (!user) return;
    const rides = this.getRides().filter(r => r.driverEmail === user.email);
    this._renderHistoryList(document.getElementById('drv-history-list'), rides, 'Aún no tienes viajes realizados.');
    view.classList.remove('hidden');
  },

  _closeDriverHistory() {
    document.getElementById('drv-history-view').classList.add('hidden');
  }
});