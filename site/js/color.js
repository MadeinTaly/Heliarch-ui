'use strict';
// Pagina Colore: canali, luce per foto, effetti.

Pages.color = function ({ byId }) {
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

    const r = Math.round((a / 100) * 200);
    const g = Math.round((w / 100) * 150 + (a / 100) * 50);
    const bl = Math.round((b / 100) * 255 + (w / 100) * 100);
    byId('color-preview').style.background = `rgb(${r},${g},${bl})`;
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
      byId('fx-status').textContent = 'Attivo: ' + btn.textContent.trim();
      showToast('Effetto avviato', 'success');
    } catch (e) { showToast('Errore: ' + e.message, 'error'); }
  });
  async function stopEffect() {
    try { await postJson('/api/effect/stop'); byId('fx-status').textContent = 'Effetto in uscita (5 s)'; }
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
  ['amber', 'blue', 'white'].forEach((k) => byId('slider-' + k).addEventListener('input', updatePreview));
  initTypePicker(byId, setSlider);
};
