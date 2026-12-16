'use strict';
// Pagina Lampada: stato del controller, ventola, failsafe, storico temperatura e luci.

Pages.lampinfo = function ({ byId, every }) {
  const RESET_REASONS = { 1: 'accensione', 2: 'reset esterno', 3: 'riavvio software', 4: 'panic', 5: 'watchdog interrupt', 6: 'watchdog task', 7: 'watchdog', 8: 'deep sleep', 9: 'brownout' };

  function setText(id, text) { byId(id).textContent = text; }
  function fxLabel(e) { return !e ? 'nessuno' : typeof e === 'object' ? (e.name || 'attivo') : e; }
  function fmtNum(v, d, unit) { return typeof v === 'number' ? v.toFixed(d) + (unit || '') : '--'; }

  function fmtDuration(sec) {
    if (typeof sec !== 'number') return '--';
    const d = Math.floor(sec / 86400), h = Math.floor(sec % 86400 / 3600), m = Math.floor(sec % 3600 / 60);
    return d > 0 ? d + 'g ' + h + 'h' : h > 0 ? h + 'h ' + m + 'min' : m + 'min ' + (sec % 60) + 's';
  }

  function renderStatus(data) {
    if (data.ip) {
      byId('esp-link').href = 'http://' + data.ip + '/';
      byId('esp-log-link').href = 'http://' + data.ip + '/log';
    }
    const st = data.status;
    if (!st) return;
    const cool = st.cooling || {}, fan = st.fan || {}, th = st.thermal;

    setText('esp-fw', st.fw || '--');
    setText('esp-mode', st.mode === 'MANUAL'
      ? 'MANUALE' + (st.manualLeftS > 0 ? ' (torna AUTO tra ' + fmtDuration(st.manualLeftS) + ')' : ' (finché non torna AUTO)')
      : (st.mode || '--'));
    setText('esp-effect', fxLabel(st.effect));
    setText('esp-schedule', st.schedule ? st.schedule.steps + ' step · hash ' + st.schedule.hash : '--');
    setText('esp-uptime', fmtDuration(st.uptime));
    setText('esp-rssi', typeof st.rssi === 'number' ? st.rssi + ' dBm' : '--');
    setText('esp-reset', st.resetReason === undefined ? '--' : (RESET_REASONS[st.resetReason] || 'codice ' + st.resetReason));

    setText('stat-temp', fmtNum(st.Temperature, 1));
    setText('stat-fan', typeof st.FanPct === 'number' ? st.FanPct + '%' : '--');
    setText('stat-fan-rpm', 'Ventola · ' + fmtNum(st.FanSpeed, 0, ' rpm'));
    setText('stat-time', data.time || '--');

    const modeEl = byId('fan-mode'), marginEl = byId('fan-margin');
    if (fan.mode && document.activeElement !== modeEl) modeEl.value = fan.mode;
    if (typeof fan.margin === 'number' && document.activeElement !== marginEl) { marginEl.value = fan.margin; setText('fan-margin-val', fan.margin); }
    byId('fan-margin-box').classList.toggle('hidden', modeEl.value !== 'margin');
    setText('fan-need', typeof fan.need === 'number'
      ? 'Minimo calcolato ' + fan.need + '% · in uso ' + (typeof st.FanPct === 'number' ? st.FanPct + '%' : '--') + (typeof fan.forced === 'number' ? ' · forzato ' + fan.forced + '% (taratura)' : '') + (fan.mode === 'auto' ? ' · in Auto la ventola si ferma quando non serve' : '')
      : '--');
    setText('cool-state', cool.calibrated ? 'Tarato' : 'Da tarare');
    setText('cool-quality', cool.quality >= 0 ? cool.quality + '%' : '--');
    setText('cool-k', Object.entries(cool.k || {}).filter(([, v]) => v !== null).map(([lv, v]) => lv + '%: ' + fmtNum(v, 1)).join(' · ') || '--');
    setText('cool-amb', fmtNum(cool.t_amb, 1, ' °C'));

    const stateEl = byId('thermal-state');
    if (!th) { stateEl.textContent = '--'; }
    else {
      stateEl.textContent = th.lock ? 'BLOCCO: lampada spenta, serve lo sblocco' : th.trip ? 'Failsafe attivo: troppo caldo' : th.sensor_lost ? 'Sensore di temperatura perso' : 'OK';
      stateEl.className = 'text-sm font-semibold ' + (th.lock ? 'text-red-600' : th.trip || th.sensor_lost ? 'text-amber-500' : 'text-emerald-500');
      setText('thermal-limits', 'Soglia ' + fmtNum(th.crit, 0, ' °C') + ' · rientro sotto ' + fmtNum(th.ok, 0, ' °C'));
    }
    byId('btn-unlock').style.display = th && th.lock ? '' : 'none';
  }

  // fresh = lettura vera dall'ESP (apertura pagina, dopo un'azione); altrimenti basta la cache dello shim.
  async function loadLampInfo(fresh) {
    try { renderStatus(await fetchJson(fresh ? '/api/lampinfo' : '/api/home')); }
    catch (e) { showToast('Errore caricamento info', 'error'); }
  }

  async function saveFan() {
    const mode = byId('fan-mode').value;
    byId('fan-margin-box').classList.toggle('hidden', mode !== 'margin');
    try {
      await postJson('/api/fan', { mode, margin: Number(byId('fan-margin').value) });
      showToast('Ventola impostata', 'success');
      await loadLampInfo(true);
    } catch(e) { showToast('Errore: ' + e.message, 'error'); }
  }

  async function unlockThermal() {
    if (!confirm("Sbloccare il failsafe termico? Controlla prima che la ventola giri.")) return;
    try {
      await postJson('/api/thermal/unlock', {});
      showToast('Failsafe sbloccato', 'success');
      await loadLampInfo(true);
    } catch(e) { showToast('Errore: ' + e.message, 'error'); }
  }

  async function loadHistory() {
    try {
      const data = await fetchJson('/api/lampstatus/history');
      drawTemperature(data);
      drawLight(data.samples);
    } catch (e) { console.warn('storico non disponibile', e); }
  }

  const hhmm = (at) => new Date(at).toTimeString().slice(0, 5);

  // Assi, griglia ed etichette (valori a sinistra, ore in basso). Ritorna ctx, bordi e scale x(indice), y(valore).
  function chartFrame(id, samples, { min, max, step, unit }) {
    const canvas = byId(id), rect = canvas.getBoundingClientRect(), ctx = canvas.getContext('2d');
    canvas.width = rect.width;
    canvas.height = rect.height;
    const left = 50, right = canvas.width - 20, top = 20, bottom = canvas.height - 40;
    const x = (idx) => left + (idx / Math.max(1, samples.length - 1)) * (right - left);
    const y = (v) => bottom - ((v - min) / (max - min)) * (bottom - top);

    ctx.strokeStyle = '#ccc';
    ctx.beginPath();
    ctx.moveTo(left, top); ctx.lineTo(left, bottom); ctx.lineTo(right, bottom);
    ctx.stroke();

    ctx.font = '11px sans-serif';
    ctx.fillStyle = '#999';
    ctx.strokeStyle = '#eee';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (let v = min; v <= max; v += step) {
      ctx.fillText(v + unit, left - 8, y(v));
      ctx.beginPath();
      ctx.moveTo(left, y(v)); ctx.lineTo(right, y(v));
      ctx.stroke();
    }

    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    const every = Math.max(1, Math.floor(samples.length / 6));
    samples.forEach((s, idx) => {
      if (idx % every === 0 || idx === samples.length - 1) ctx.fillText(hhmm(s.at), x(idx), bottom + 15);
    });
    return { ctx, left, right, x, y };
  }
  function drawLine(ctx, color, points) {
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    points.forEach(([x, y]) => ctx.lineTo(x, y));
    ctx.stroke();
  }

  function drawTemperature({ samples: all, stats, alertThreshold }) {
    const samples = all.filter((s) => typeof s.tempC === 'number');
    byId('chart-no-data').style.display = samples.length ? 'none' : 'flex';
    if (!samples.length) return;

    const temp = stats.temperature, span = stats.spanMinutes, hours = Math.floor(span / 60);
    ['min', 'avg', 'max'].forEach((k) => setText('stat-temp-' + k, temp[k].toFixed(2) + '°'));
    setText('chart-span', 'Periodo: ' + (hours > 0 ? hours + 'h ' : '') + (span % 60) + 'min (' + samples.length + ' campioni)');

    const min = Math.floor(temp.min - 2), max = Math.ceil(temp.max + 2);
    const { ctx, left, right, x, y } = chartFrame('tempChart', samples, { min, max, step: Math.max(1, Math.floor((max - min) / 5)), unit: '°' });
    ctx.setLineDash([5, 5]);
    drawLine(ctx, '#ff4444', [[left, y(alertThreshold)], [right, y(alertThreshold)]]);
    ctx.setLineDash([]);

    const points = samples.map((s, idx) => [x(idx), y(s.tempC)]);
    drawLine(ctx, '#ff9500', points);
    ctx.fillStyle = '#ff9500';
    points.forEach(([px, py]) => { ctx.beginPath(); ctx.arc(px, py, 2, 0, 2 * Math.PI); ctx.fill(); });
  }

  const LIGHT_COLORS = { Amber: '#ff9500', Blue: '#3b82f6', White: '#9ca3af' };
  function drawLight(samples) {
    byId('light-no-data').style.display = samples.length ? 'none' : 'flex';
    if (!samples.length) return;
    const { ctx, x, y } = chartFrame('lightChart', samples, { min: 0, max: 100, step: 25, unit: '%' });
    Object.entries(LIGHT_COLORS).forEach(([ch, color]) => drawLine(ctx, color, samples.map((s, idx) => [x(idx), y(s.color[ch])])));

    // Modo ed effetti spiegano gli scarti dalla schedule: non sono guasti.
    const last = samples[samples.length - 1], at = ' alle ' + hhmm(last.at);
    setText('light-drift', last.mode && last.mode !== 'AUTO' ? 'Modo ' + last.mode + at + ': la lampada non segue la schedule.'
      : last.effect ? 'Effetto ' + fxLabel(last.effect) + at + ': i canali variano rispetto alla schedule.' : '');
  }

  loadLampInfo(true);
  loadHistory();
  every(() => { loadLampInfo(false); loadHistory(); }, 60000);

  byId('fan-mode').onchange = saveFan;
  byId('fan-margin').onchange = saveFan;
  byId('fan-margin').oninput = (e) => setText('fan-margin-val', e.target.value);
  byId('btn-unlock').onclick = unlockThermal;
};
