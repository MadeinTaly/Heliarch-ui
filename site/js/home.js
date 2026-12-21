'use strict';
// Home: la luce di adesso sulla giornata di oggi, comandi rapidi, salute, invito all'installazione. Stato da 'xa:state' (livebar.js), giornata da /api/today.

Pages.home = function ({ byId, signal, every }) {
  const MODELS = Object.fromEntries((window.PAGE_DATA.sm.models || []).map((m) => [m.id, m]));
  const FX = { clouds: 'Nuvole', rain: 'Pioggia', lightning: 'Fulmini', storm: 'Temporale', ripple: 'Riflessi', fog: 'Nebbia' };
  const hm = (t) => { const [h, m] = String(t).split(':'); return +h * 3600 + +m * 60; };
  const dur = (s) => s >= 3600 ? Math.floor(s / 3600) + ' h' + (s % 3600 >= 60 ? ' ' + Math.round(s % 3600 / 60) + ' min' : '') : Math.max(1, Math.round(s / 60)) + ' min';
  const ago = (s) => s >= 86400 ? Math.floor(s / 86400) + ' g ' + Math.floor(s % 86400 / 3600) + ' h' : dur(s);
  const set = (id, v) => { byId(id).textContent = v; };
  let state = null, day = null, masterBusy = false;

  // Fasce dell'editor ordinate; quella in corso e la prossima all'ora della lampada.
  function slotsAt(sec) {
    const sl = (day && day.selection || []).map((s) => ({ ...s, sec: hm(s.time), m: MODELS[s.modelId] || {} })).sort((a, b) => a.sec - b.sec);
    if (!sl.length) return {};
    let i = sl.findIndex((s) => s.sec > sec);
    i = i < 0 ? 0 : i;
    return { sl, cur: sl[(i + sl.length - 1) % sl.length], next: sl[i] };
  }
  const lampSec = () => { const m = /(\d\d):(\d\d):(\d\d)/.exec(state && state.time || ''); return m ? +m[1] * 3600 + +m[2] * 60 + +m[3] : null; };

  function renderDay() {
    if (!day || !day.list.length) return;
    const k = (state && state.status && state.status.master != null ? state.status.master : 100) / 100, stops = [];
    for (let s = 0; s <= 86400; s += 900) {
      const c = XA.colorAt(day.list, s % 86400) || { Amber: 0, Blue: 0, White: 0 };
      stops.push(`rgb(${lightRgb(c.Amber * k, c.Blue * k, c.White * k)}) ${(s / 864).toFixed(2)}%`);
    }
    byId('hm-day-bar').style.background = `linear-gradient(90deg, ${stops.join(',')})`;
    const { sl } = slotsAt(0);
    byId('hm-day-slots').replaceChildren(...(sl || []).map((s) => {
      const e = document.createElement('span');
      e.style.left = (s.sec / 864) + '%'; e.title = `${s.time} ${s.m.label || s.modelId}`;
      return e;
    }));
    renderNow();
  }

  function renderNow() {
    const sec = lampSec();
    if (sec == null) return;
    byId('hm-day-now').style.left = (sec / 864) + '%';
    set('hm-day-clock', state.time.slice(0, 5));
    const { cur, next } = slotsAt(sec);
    const st = state.status;
    if (!next) { set('hm-next', day && day.list.length ? 'Giornata caricata sulla lampada (fasce non salvate dall\'editor).' : 'Nessuna giornata sulla lampada.'); return; }
    const wait = (next.sec - sec + 86400) % 86400;
    byId('hm-next').innerHTML = `Alle ${next.time} passa a <b>${escapeHtml(next.m.label || next.modelId)}</b>, tra ${dur(wait)}.`;
    if (st && st.mode === 'AUTO' && !state.lampOff) { set('hm-now', cur.m.label || 'Giornata'); set('hm-since', `Dalle ${cur.time}`); }
  }

  // Anteprima: tinta reale dei canali, ma mai sotto un quarto di luminosita', se no la luna e' nero.
  function tint(c) {
    const a = c.Amber || 0, b = c.Blue || 0, w = c.White || 0, peak = Math.max(a, b, w);
    if (peak <= 0) return null;
    const rgb = lightRgb(a / peak * 100, b / peak * 100, w / peak * 100).split(' ').map(Number), f = .25 + .75 * Math.sqrt(peak / 100);
    return `rgb(${rgb.map((v) => Math.round(v * f)).join(' ')})`;
  }

  function render(d) {
    state = d;
    const st = d.status, tank = byId('hm-tank');
    byId('hm-power').disabled = !st;
    if (!st) { set('hm-mode', 'Non raggiungibile'); set('hm-now', 'Plafoniera offline'); set('hm-since', 'Controlla Wi-Fi e alimentazione: riprovo da solo.'); tank.dataset.off = ''; return; }
    const exp = st.exp && st.exp.active;
    set('hm-mode', d.lampOff ? 'Spenta' : st.mode === 'MANUAL' ? 'Colore manuale' : exp ? `Ciclo experimental, luce al ${st.exp.factor}%` : 'Giornata in corso');
    if (d.lampOff) { set('hm-now', 'Lampada spenta'); set('hm-since', 'Accendi per riprendere la giornata.'); }
    else if (st.mode === 'MANUAL') { set('hm-now', 'Colore fisso'); set('hm-since', st.manualLeftS > 0 ? `Torna alla giornata tra ${dur(st.manualLeftS)}` : 'Resta così finché non torni alla giornata.'); }
    else if (!day || !slotsAt(0).sl) { set('hm-now', 'Giornata'); set('hm-since', 'La luce segue la giornata salvata sulla lampada.'); }
    byId('hm-power').setAttribute('aria-pressed', !d.lampOff);

    const c = d.color || {};
    [['a', 'Amber'], ['b', 'Blue'], ['w', 'White']].forEach(([k, K]) => {
      const v = Math.max(0, Math.min(100, c[K] || 0));
      set('hm-' + k, v >= 10 ? Math.round(v) : String(v).replace('.', ','));
    });
    const light = d.lampOff ? null : tint(c);
    if (light) { tank.style.setProperty('--hm-light', light); delete tank.dataset.off; } else tank.dataset.off = '';
    if (!masterBusy && st.master != null) { byId('hm-master').value = st.master; set('hm-master-val', Math.round(st.master) + '%'); }

    const fx = st.effect && !st.effect.stopping ? st.effect : null;
    byId('hm-q-auto').hidden = st.mode !== 'MANUAL' || d.lampOff;
    byId('hm-q-fxstop').hidden = !fx || fx.source !== 'manual';
    set('hm-q-fxname', fx ? 'Ferma ' + (FX[fx.name] || fx.name).toLowerCase() : 'Ferma effetto');
    byId('hm-quick').querySelectorAll('[data-q=clouds],[data-q=storm]').forEach((b) => b.classList.toggle('is-on', !!fx && fx.name === b.dataset.q));

    const t = st.Temperature, th = st.thermal || {};
    byId('hm-v-temp').dataset.tone = th.trip || th.lock || t >= 60 ? 'danger' : th.sensor_lost || t >= 45 ? 'warn' : '';
    set('hm-temp', t != null ? t.toFixed(1).replace('.', ',') + ' °C' : '—');
    set('hm-temp-note', th.lock ? 'Blocco termico' : th.trip ? 'Troppo caldo: luci spente' : th.sensor_lost ? 'Sensore muto' : t >= 45 ? 'Calda: ventola in spinta' : 'Nella norma');
    set('hm-fan', st.FanPct == null ? '—' : st.FanPct ? st.FanPct + '%' : 'Ferma');
    set('hm-fan-note', st.FanSpeed ? st.FanSpeed + ' giri/min' : 'Non serve raffreddare');
    const r = st.rssi;
    set('hm-wifi', r == null ? '—' : r > -60 ? 'Ottimo' : r > -70 ? 'Buono' : r > -80 ? 'Debole' : 'Scarso');
    set('hm-wifi-note', r != null ? r + ' dBm' : '');
    set('hm-time', (d.time || '—').slice(0, 5));
    set('hm-uptime', st.timeOk ? (st.uptime ? 'Accesa da ' + ago(st.uptime) : '') : 'Ora non sincronizzata');
    renderDay();
    renderNow();
  }

  async function loadDay() { try { day = await fetchJson('/api/today'); renderDay(); } catch (e) { set('hm-next', 'Giornata non disponibile.'); } }

  async function act(fn, ok) {
    try { await fn(); showToast(ok, 'success'); } catch (e) { showToast('Errore: ' + e.message, 'error'); }
  }
  const QUICK = {
    auto: () => act(() => postJson('/api/color/auto'), 'Giornata ripresa'),
    photo: () => act(() => postJson('/api/color', { Amber: 60, Blue: 30, White: 100, holdMin: 3 }), 'Luce per foto: 3 minuti'),
    clouds: () => act(() => postJson('/api/effect', { name: 'clouds', intensity: 50, speed: 50, durationMin: 30 }), 'Nuvole per 30 minuti'),
    storm: () => act(() => postJson('/api/effect', { name: 'storm', intensity: 60, speed: 50, durationMin: 20 }), 'Temporale per 20 minuti'),
    fxstop: () => act(() => postJson('/api/effect/stop'), 'Effetto in uscita')
  };
  byId('hm-quick').addEventListener('click', (e) => { const b = e.target.closest('button[data-q]'); if (b && !b.disabled) QUICK[b.dataset.q](); });
  byId('hm-power').onclick = () => { if (state && state.status) window.togglePower(!!state.lampOff); };
  const master = byId('hm-master');
  master.addEventListener('input', () => { masterBusy = true; set('hm-master-val', master.value + '%'); });
  master.addEventListener('change', async () => {
    try { await postJson('/api/settings', { powerScale: +master.value }); } catch (e) { showToast('Errore: ' + e.message, 'error'); }
    masterBusy = false;
  });

  const inst = byId('hm-install'), ios = /iPhone|iPad/.test(navigator.userAgent);
  const showInstall = () => { inst.hidden = !window.xaInstall || window.xaInstall.installed() || !matchMedia('(pointer: coarse)').matches || localStorage.getItem('xaqua.installHidden') === '1'; };
  byId('hm-install-go').onclick = async () => {
    if (await window.xaInstall.prompt()) return;
    byId('hm-howto-android').hidden = ios; byId('hm-howto-ios').hidden = !ios;
    byId('hm-howto').showModal();
  };
  byId('hm-install-x').onclick = () => { localStorage.setItem('xaqua.installHidden', '1'); inst.hidden = true; };
  window.addEventListener('xa:install', showInstall, { signal });
  showInstall();

  window.addEventListener('xa:state', (e) => render(e.detail), { signal });
  if (window.liveState && window.liveState()) render(window.liveState());
  loadDay();
  every(loadDay, 60000);
};
