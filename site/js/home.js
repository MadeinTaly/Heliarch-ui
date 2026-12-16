'use strict';

(function () {
  const byId = id => document.getElementById(id);
  let statusLoading = false;
  const channels = ['amber', 'blue', 'white'];
  const numeric = value => value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value));
  const percent = value => numeric(value) ? Math.max(0, Math.min(100, Number(value))) : null;

  function renderStatus(data) {
    const available = !!(data.status || data.color || data.time);
    const complete = !!(data.status && data.color && data.time);
    byId('device-name').textContent = available ? 'Plafoniera Xaqua' : 'Plafoniera non raggiungibile';
    const badge = byId('home-live-status');
    badge.dataset.state = complete ? 'live' : 'error';
    badge.textContent = !available ? 'Non disponibile' : !complete ? 'Dati parziali' : data.lampOff ? 'Spenta' : 'Connessa';
    byId('stat-temp').textContent = data.status && numeric(data.status.Temperature) ? Number(data.status.Temperature).toFixed(1) : '—';
    byId('stat-fan').textContent = data.status && numeric(data.status.FanSpeed) ? data.status.FanSpeed : '—';
    // salute raffreddamento: k misurato a regime vs taratura (100% = come appena tarata)
    const st = data.status || {}, cool = st.cooling;
    byId('stat-cooling').textContent = numeric(st.FanPct) ? 'Ventola ' + st.FanPct + '%' + (cool && cool.quality >= 0 ? ' · raffreddamento ' + cool.quality + '%' : cool && cool.calibrated ? '' : ' · da tarare') : 'Raffreddamento';
    if (st.thermal && (st.thermal.trip || st.thermal.lock)) byId('stat-cooling').textContent = st.thermal.lock ? 'BLOCCO TERMICO' : 'FAILSAFE: troppo caldo';
    byId('stat-time').textContent = data.time || '—';
    channels.forEach(channel => {
      const key = channel[0].toUpperCase() + channel.slice(1);
      const value = data.color ? percent(data.color[key]) : null;
      byId('color-' + channel + '-preview').textContent = value === null ? '—' : value;
      byId('channel-' + channel + '-fill').style.width = (value || 0) + '%';
      // scala percettiva (radice): anche il 5% si vede, il 100% non satura
      byId('light-instrument').style.setProperty('--' + channel + '-level', data.lampOff ? 0 : Math.sqrt((value || 0) / 100).toFixed(3));
    });
    byId('home-update-status').textContent = !available ? 'Verifica la connessione nelle impostazioni, poi aggiorna.' : !complete ? 'Alcune letture non sono disponibili. Riprova con Aggiorna.' : 'Aggiornato alle ' + new Date().toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
  }

  // fresh=true (bottone Aggiorna) salta la cache di 4 s dello shim.
  async function loadStatus(fresh) {
    if (statusLoading) return;
    statusLoading = true;
    byId('home-refresh').disabled = true;
    byId('light-instrument').setAttribute('aria-busy', 'true');
    try { renderStatus(await fetchJson(fresh === true ? '/api/home?fresh=1' : '/api/home')); }
    catch (error) { renderStatus({}); }
    finally {
      statusLoading = false;
      byId('home-refresh').disabled = false;
      byId('light-instrument').setAttribute('aria-busy', 'false');
    }
  }

  byId('home-refresh').addEventListener('click', () => loadStatus(true));
  loadStatus();
  setInterval(loadStatus, 30000);
})();
