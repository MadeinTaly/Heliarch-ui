'use strict';
// Helper condivisi da tutte le pagine.

// Registro delle pagine: ogni file fa Pages.<nome> = (ctx) => {...}, avviata da router.js (li' e' descritto ctx).
const Pages = {};

function showToast(message, type = 'success') {
  const colors = { success: 'bg-emerald-600', error: 'bg-red-600', info: 'bg-blue-600' };
  const toast = document.createElement('div');
  toast.className = `toast ${colors[type] || colors.info}`;
  toast.textContent = message;
  document.getElementById('toast-container').appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateX(100%)';
    setTimeout(() => toast.remove(), 300);
  }, 3000);
}

const escapeHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// JSON della risposta; lancia con il messaggio dell'ESP per stato d'errore, `error` o `ok: false`.
async function fetchJson(url, init) {
  const r = await fetch(url, init);
  const d = await r.json().catch(() => ({}));
  if (!r.ok || d.error || d.ok === false) throw new Error(d.error || 'HTTP ' + r.status);
  return d;
}
const postJson = (url, body = {}) => fetchJson(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

// Colore fisso e giornata nuova fermano il ciclo experimental della lampada: si chiede prima.
async function confirmStopsExperimental(what) {
  let active = false;
  try { active = (await fetchJson('/api/home')).status.exp.active; } catch (e) { /* stato ignoto: si procede */ }
  return !active || confirm(`C’è un ciclo experimental attivo (acclimatazione o trattamento): ${what} lo ferma. Continuare?`);
}
