'use strict';
// Pagina Colore: canali, luce per foto, effetti.

Pages.color = function ({ byId, signal }) {
  // Barre con zoom sui decimali: setSlider(k, v) e' l'unico modo di cambiarle da codice.
  const fineSet = {};
  ['amber', 'blue', 'white'].forEach(k => { fineSet[k] = fineRange(byId('slider-' + k), byId('fine-' + k)); });
  function setSlider(k, v) { fineSet[k](v); updatePreview(); }
  function updatePreview() {
    const a = +byId('slider-amber').value;
    const b = +byId('slider-blue').value;
    const w = +byId('slider-white').value;

    byId('val-amber').textContent = a;
    byId('val-blue').textContent = b;
    byId('val-white').textContent = w;

    const rgb = lightRgb(a, b, w);
    byId('color-preview').style.background = `radial-gradient(ellipse at 50% -20%, rgb(${rgb}) 0%, rgb(${rgb} / .55) 55%, rgb(8 24 22) 100%)`;
    if (byId('live-mode').checked && userMoved) queueLive();
  }

  // In tempo reale: un invio alla volta, sempre l'ultimo valore; il primo chiede se fermare l'experimental.
  let userMoved = false, sending = false, again = false, liveOk = null;
  async function queueLive() {
    if (sending) { again = true; return; }
    if (liveOk === null) liveOk = await confirmStopsExperimental('un colore fisso');
    if (!liveOk) { byId('live-mode').checked = false; liveOk = null; return; }
    sending = true;
    try { await postJson('/api/color', { Amber: +byId('slider-amber').value, Blue: +byId('slider-blue').value, White: +byId('slider-white').value, fadeMs: 250 }); }
    catch (e) { showToast('Errore: ' + e.message, 'error'); }
    sending = false;
    if (again) { again = false; queueLive(); }
  }

  async function applyColor() {
    if (!(await confirmStopsExperimental('un colore fisso'))) return;
    const btn = byId('btn-apply'), label = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'Caricamento...';
    try {
      await postJson('/api/color', {
        Amber: +byId('slider-amber').value,
        Blue:  +byId('slider-blue').value,
        White: +byId('slider-white').value
      });
      showToast('Colore impostato con successo', 'success');
    } catch(e) {
      showToast('Errore impostazione colore', 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = label;
    }
  }

  // Meno blu e piu' bianco/ambra: la fotocamera bilancia il bianco senza dominante blu. Poi la lampada torna da sola alla schedule.
  const PHOTO = { Amber: 60, Blue: 30, White: 100, holdMin: 3 };
  async function photoLight() {
    try { await postJson('/api/color', PHOTO); showToast('Luce foto per 3 minuti, poi torna la schedule', 'success'); }
    catch (e) { showToast('Errore: ' + e.message, 'error'); }
  }
  async function backToSchedule() {
    try { await postJson('/api/color/auto'); showToast('Torna alla schedule', 'success'); }
    catch (e) { showToast('Errore: ' + e.message, 'error'); }
  }
  byId('fx-buttons').addEventListener('click', async (ev) => {
    const btn = ev.target.closest('[data-fx]');
    if (!btn) return;
    try {
      await postJson('/api/effect', {
        name: btn.dataset.fx,
        intensity: +byId('fx-intensity').value,
        speed: +byId('fx-speed').value,
        durationMin: +byId('fx-duration').value
      });
      showToast('Effetto avviato', 'success');
    } catch (e) { showToast('Errore: ' + e.message, 'error'); }
  });
  async function stopEffect() {
    try { await postJson('/api/effect/stop'); }
    catch (e) { showToast('Errore: ' + e.message, 'error'); }
  }

  // Carica colore attuale
  fetchJson('/api/color').then(c => {
    setSlider('amber', c.Amber); setSlider('blue', c.Blue); setSlider('white', c.White);
  }).catch(() => {});

  byId('btn-apply').onclick = applyColor;
  byId('btn-photo').onclick = photoLight;
  byId('btn-auto').onclick = backToSchedule;
  byId('btn-fx-stop').onclick = stopEffect;
  ['amber', 'blue', 'white'].forEach((k) => byId('slider-' + k).addEventListener('input', () => { userMoved = true; updatePreview(); }));
  const live = byId('live-mode');
  live.checked = localStorage.getItem('xaqua.liveColor') === '1';
  const syncLive = () => { byId('btn-apply').hidden = live.checked; };
  live.onchange = () => { localStorage.setItem('xaqua.liveColor', live.checked ? '1' : '0'); syncLive(); };
  syncLive();
  const FXL = { clouds: 'Nuvole', rain: 'Pioggia', lightning: 'Fulmini', storm: 'Temporale', ripple: 'Riflessi', fog: 'Nebbia' };
  function showFx(st) {
    const fx = st && st.effect && !st.effect.stopping ? st.effect : null;
    byId('fx-buttons').querySelectorAll('[data-fx]').forEach((b) => b.setAttribute('aria-pressed', !!fx && fx.name === b.dataset.fx));
    byId('btn-fx-stop').disabled = !fx || fx.source !== 'manual';
    byId('fx-status').textContent = !fx ? 'Nessun effetto attivo' : `Attivo: ${FXL[fx.name] || fx.name}` + (fx.source === 'schedule' ? ' (dalla giornata: si ferma da solo a fine fascia)' : '');
  }
  window.addEventListener('xa:state', (e) => showFx(e.detail.status), { signal });
  if (window.liveState && window.liveState()) showFx(window.liveState().status);
  initTypePicker(byId, (k, v) => { userMoved = true; setSlider(k, v); });
};
