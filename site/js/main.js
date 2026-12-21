'use strict';
// Barra di navigazione: stato della connessione e interruttore della lampada (desktop e mobile), da 'xa:state' di livebar.js.

(function () {
  const all = (sel, fn) => document.querySelectorAll(sel).forEach(fn);
  let heldUntil = 0;  // dopo un clic l'interruttore non si fa riscrivere da una lettura vecchia

  window.addEventListener('xa:state', ({ detail: d }) => {
    const on = !!d.status;
    all('.dev-dot', (el) => {
      el.classList.remove('bg-gray-400', 'bg-emerald-500', 'bg-red-500');
      el.classList.add(on ? 'bg-emerald-500' : 'bg-red-500');
      el.title = on ? 'Lampada online' : 'Lampada offline';
    });
    all('.dev-dot-label', (el) => { el.textContent = on ? 'online' : 'offline'; });
    all('#status-dot, #status-dot-mobile', (el) => { el.className = 'w-2 h-2 rounded-full ' + (on ? 'bg-emerald-400' : 'bg-red-400') + ' shrink-0'; });
    const dot = document.getElementById('status-dot'); if (dot) dot.style.background = on ? '#4fd1a1' : '#ff7a6b';
    document.getElementById('status-text').textContent = on ? 'Connessa' : 'Non raggiungibile';
    if (on && Date.now() > heldUntil) showPower(!d.lampOff);
  });
  function showPower(on) {
    all('#power-toggle, #power-toggle-mobile', (el) => { el.checked = on; });
    const label = document.getElementById('power-label-mobile');
    label.textContent = on ? 'ON' : 'OFF';
    label.className = 'text-[9px] font-medium mt-0.5 ' + (on ? 'text-emerald-500' : 'text-gray-400 dark:text-gray-500');
  }

  window.togglePower = function (on) {
    showPower(on);
    heldUntil = Date.now() + 3000;
    postJson('/api/power', { on })
      .then(() => showToast(on ? 'Lampada accesa' : 'Lampada spenta', 'success'))
      .catch((e) => { showPower(!on); showToast('Errore: ' + e.message, 'error'); });
  };
})();
