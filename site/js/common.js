'use strict';
// Helper condivisi da tutte le pagine.

// Registro delle pagine: ogni file fa Pages.<nome> = (ctx) => {...}, avviata da router.js (li' e' descritto ctx).
const Pages = {};

function showToast(message, type = 'success') {
  const colors = { success: 'bg-emerald-600', error: 'bg-red-600', info: 'bg-blue-600' };
  const toast = document.createElement('div');
  toast.className = `toast ${colors[type] || colors.info}`;
  toast.textContent = message;
  const container = document.getElementById('toast-container');
  while (container.children.length >= 3) container.firstChild.remove();
  container.appendChild(toast);
  const close = () => { toast.style.opacity = '0'; toast.style.transform = 'translateX(100%)'; setTimeout(() => toast.remove(), 300); };
  toast.onclick = close;
  setTimeout(close, type === 'error' ? 7000 : 3000);
}

// Colore visto della somma dei tre LED (ambra, blu royal, bianco freddo): tinta normalizzata, luminosita' in radice (si vede anche il 5%).
function lightRgb(a, b, w) {
  const mix = [0, 1, 2].map((i) => a / 100 * [255, 170, 40][i] + b / 100 * [30, 80, 255][i] + w / 100 * [235, 245, 255][i]);
  const peak = Math.max(...mix, 1), lum = Math.sqrt(Math.max(a, b, w, 0) / 100);
  return mix.map((v) => Math.round(v / peak * 255 * lum)).join(' ');
}

// Tinta da anteprima: colore reale dei canali, mai sotto un quarto di luminosita' (se no la luce lunare e' nero). null = spenta.
function lightTint(c) {
  const a = c.Amber || 0, b = c.Blue || 0, w = c.White || 0, peak = Math.max(a, b, w);
  if (peak <= 0) return null;
  const rgb = lightRgb(a / peak * 100, b / peak * 100, w / peak * 100).split(' ').map(Number), f = .25 + .75 * Math.sqrt(peak / 100);
  return `rgb(${rgb.map((v) => Math.round(v * f)).join(' ')})`;
}

const escapeHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// JSON della risposta; lancia con il messaggio dell'ESP per stato d'errore, `error` o `ok: false`.
async function fetchJson(url, init) {
  const r = await fetch(url, init);
  const d = await r.json().catch(() => ({}));
  if (!r.ok || d.error || d.ok === false) throw new Error(d.error || 'HTTP ' + r.status);
  return d;
}
const postJson = (url, body = {}) => fetchJson(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  .then((d) => { window.dispatchEvent(new Event('xa:changed')); return d; });

// Colore fisso e giornata nuova fermano il ciclo experimental della lampada: si chiede prima.
async function confirmStopsExperimental(what) {
  let active = false;
  try { active = ((window.liveState && window.liveState()) || await fetchJson('/api/home')).status.exp.active; } catch (e) { /* stato ignoto: si procede */ }
  return !active || confirm(`C’è un ciclo experimental attivo (acclimatazione o trattamento): ${what} lo ferma. Continuare?`);
}
