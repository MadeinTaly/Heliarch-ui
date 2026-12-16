'use strict';
// Barra di navigazione: stato della connessione e interruttore della lampada (desktop e mobile).

(function () {
  const all = (sel, fn) => document.querySelectorAll(sel).forEach(fn);

  let powerKnown = false;  // l'interruttore si legge una volta, alla prima risposta buona della lampada
  async function pollStatus() {
    let on = false;
    try { on = !!(await fetchJson('/api/ping')).online; } catch (e) { /* offline */ }
    all('.dev-dot', (el) => {
      el.classList.remove('bg-gray-400', 'bg-emerald-500', 'bg-red-500');
      el.classList.add(on ? 'bg-emerald-500' : 'bg-red-500');
      el.title = on ? 'Lampada online' : 'Lampada offline';
    });
    all('.dev-dot-label', (el) => { el.textContent = on ? 'online' : 'offline'; });
    all('#status-dot, #status-dot-mobile', (el) => { el.className = 'w-2 h-2 rounded-full ' + (on ? 'bg-emerald-400' : 'bg-red-400') + ' shrink-0'; });
    document.getElementById('status-text').textContent = on ? 'Connessa' : 'Non raggiungibile';
    if (on && !powerKnown) fetchJson('/api/power').then((d) => { if (!powerKnown) showPower(!d.lampOff); }).catch(() => {});
  }
  function showPower(on) {
    powerKnown = true;
    all('#power-toggle, #power-toggle-mobile', (el) => { el.checked = on; });
    const label = document.getElementById('power-label-mobile');
    label.textContent = on ? 'ON' : 'OFF';
    label.className = 'text-[9px] font-medium mt-0.5 ' + (on ? 'text-emerald-500' : 'text-gray-400 dark:text-gray-500');
  }

  window.togglePower = function (on) {
    showPower(on);
    postJson('/api/power', { on })
      .then(() => showToast(on ? 'Lampada accesa' : 'Lampada spenta', 'success'))
      .catch((e) => showToast('Errore: ' + e.message, 'error'));
  };

  pollStatus();
  setInterval(pollStatus, 30000);
})();
