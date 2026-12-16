'use strict';
// Sezione Experimental: acclimatazione coralli e trattamenti alghe. Il ciclo lo conta e lo applica l'ESP.
// Il pallino sotto il nome imposta/riprende il giorno di trattamento.

Pages.experimental = function ({ byId }) {
  const BLACKOUT_DAYS = 3;  // cianobatteri e dinoflagellati
  const box = byId('exp-cycles');
  let cycles = {};          // { acclimation, treatment }: riassunti dell'ESP
  const dayEdit = {};       // editor del giorno aperto, per ciclo
  const notes = {};         // esito dell'ultimo comando, per ciclo

  function el(tag, cls, html) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    return e;
  }
  function showError(message) { box.replaceChildren(el('div', 'card text-sm text-red-500', escapeHtml(message))); }

  async function load() {
    try { cycles = await fetchJson('/api/experimental'); } catch (e) { return showError(e.message); }
    if (!cycles.acclimation) return showError('Lampada non raggiungibile');
    render();
  }
  async function save(kind, body) {
    try {
      const d = await postJson('/api/experimental/' + kind, body), c = cycles[kind] = d.summary || cycles[kind];
      notes[kind] = d.applied ? `✓ Applicato al ${c.factorPct}% (${d.applied.steps} step) — ${c.phase ? c.phase + ' ' : ''}giorno ${c.currentDay}/${c.totalDays}` : '';
    } catch (e) { notes[kind] = '✕ ' + e.message; }
    render();
  }

  function render() {
    box.replaceChildren(acclimationCard());
    if (cycles.treatment) box.append(treatmentCard());
  }

  // ---- pezzi comuni alle due card ----
  const TINT = {
    acclimation: { pill: 'border-emerald-400 text-emerald-600 dark:text-emerald-300', dot: 'bg-emerald-500', toggle: 'peer-checked:bg-emerald-600' },
    treatment: { pill: 'border-violet-400 text-violet-600 dark:text-violet-300', dot: 'bg-violet-500', toggle: 'peer-checked:bg-violet-600' }
  };

  function cardHeader(kind, title, extra, pillSuffix) {
    const c = cycles[kind], tint = TINT[kind];
    const head = el('div', 'flex items-start justify-between gap-3'), left = el('div');
    left.append(el('div', 'font-semibold flex items-center gap-2', title));
    if (extra) left.append(extra);

    const pill = el('button', 'mt-1 inline-flex items-center gap-2 text-xs px-2 py-1 rounded-full border ' + (c.active ? tint.pill : 'border-gray-300 dark:border-ocean-600 text-gray-500'),
      `<span class="w-2.5 h-2.5 rounded-full ${c.active ? tint.dot : 'bg-gray-400'}"></span> Giorno ${c.currentDay} / ${c.totalDays}${pillSuffix}`);
    pill.onclick = () => { dayEdit[kind] = !dayEdit[kind]; render(); };
    left.append(pill);
    if (dayEdit[kind]) left.append(dayEditor(kind));

    const toggle = el('label', 'relative inline-flex items-center cursor-pointer shrink-0'), chk = el('input', 'sr-only peer');
    chk.type = 'checkbox'; chk.checked = c.active;
    chk.onchange = () => save(kind, { active: chk.checked });
    toggle.append(chk, el('div', "w-11 h-6 bg-gray-200 rounded-full peer dark:bg-gray-700 peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all " + tint.toggle));
    head.append(left, toggle);
    return head;
  }

  function dayEditor(kind) {
    const { currentDay, totalDays } = cycles[kind];
    const row = el('div', 'mt-2 flex items-center gap-2'), inp = el('input', 'input w-24 py-1 text-sm'), ok = el('button', 'btn-secondary py-1 px-3 text-sm', 'Imposta');
    inp.type = 'number'; inp.min = 1; inp.max = totalDays; inp.value = currentDay;
    ok.onclick = () => {
      dayEdit[kind] = false;
      save(kind, { day: Math.max(1, Math.min(totalDays, parseInt(inp.value, 10) || 1)) });
    };
    row.append(el('span', 'text-xs text-gray-500', 'Riprendi al giorno'), inp, ok);
    return row;
  }

  function applyControls(kind) {
    const btn = el('button', 'btn-primary w-full', 'Applica ora alla lampada'), status = el('div', 'text-xs text-gray-400 mt-2 text-center', escapeHtml(notes[kind]));
    btn.onclick = () => { btn.disabled = true; status.textContent = 'Invio...'; save(kind, { active: true, apply: true }); };
    return [btn, status];
  }

  // ---- card ----
  function acclimationCard() {
    const c = cycles.acclimation, card = el('div', 'card mb-4');
    card.append(cardHeader('acclimation', '<span class="text-lg">🪸</span> Acclimatazione coralli', null, ` · ${c.factorPct}%`),
      el('div', 'text-xs text-gray-500 mt-2 mb-3', 'Nuovo impianto: l\'intensità parte ridotta e sale fino al 100% nell\'arco del trattamento, per non stressare i coralli. Si applica sopra la giornata composta in Schedule.'),
      el('div', 'h-2 rounded-full bg-gray-100 dark:bg-ocean-900 overflow-hidden mb-3', `<div class="h-full bg-gradient-to-r from-amber-400 to-emerald-500" style="width:${c.factorPct}%"></div>`));

    const grid = el('div', 'grid grid-cols-2 gap-3 mb-3'), weeks = el('div'), start = el('div');
    const select = el('select', 'input py-2', [2, 3, 4, 6, 8, 10, 12].map((w) => `<option value="${w}"${w === c.weeks ? ' selected' : ''}>${w}</option>`).join(''));
    select.onchange = () => save('acclimation', { weeks: parseInt(select.value, 10) });
    weeks.append(el('label', 'label', 'Durata (settimane)'), select);

    const label = el('label', 'label', `Intensità iniziale: <span>${c.startPct}%</span>`), range = el('input', 'w-full accent-emerald-600');
    range.type = 'range'; range.min = 5; range.max = 100; range.step = 5; range.value = c.startPct;
    range.oninput = () => { label.lastChild.textContent = range.value + '%'; };
    range.onchange = () => save('acclimation', { startPct: parseInt(range.value, 10) });
    start.append(label, range);

    grid.append(weeks, start);
    card.append(grid, ...applyControls('acclimation'));
    return card;
  }

  const PHASES = {
    blackout: ['🌑 Blackout', 'bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700'],
    recovery: ['🌱 Recovery', 'bg-amber-50 dark:bg-amber-950 border border-amber-200 dark:border-amber-800'],
    done: ['✓ Completato', 'bg-emerald-50 dark:bg-emerald-950 border border-emerald-200 dark:border-emerald-800']
  };
  function treatmentCard() {
    const c = cycles.treatment, card = el('div', 'card mb-4');
    const type = el('select', 'input py-2 text-sm mt-1', '<option value="cyano">🦠 Cianobatteri (3gg blackout + 4gg recovery)</option><option value="dino">🟤 Dinoflagellati (3gg blackout + 7gg recovery)</option>');
    type.value = c.type || 'cyano';
    type.disabled = c.active;
    type.onchange = () => save('treatment', { type: type.value });
    card.append(cardHeader('treatment', '<span class="text-lg">🦠</span> Trattamento alghe', type, ''));

    const [phaseName, phaseCls] = PHASES[c.phase] || PHASES.done;
    const text = c.active ? `${phaseName} — giorno ${c.currentDay}/${c.totalDays} — luce ${c.factorPct}%`
      : `⏸ Non attivo — attiva il ciclo per iniziare (${c.totalDays} giorni: blackout + recovery)`;
    card.append(el('div', 'mt-3 mb-3 p-3 rounded-lg ' + phaseCls, `<div class="text-sm font-medium">${text}</div>`));
    if (cycles.acclimation.active && c.active) {
      card.append(el('div', 'text-xs text-amber-600 dark:text-amber-400 mb-3 p-2 bg-amber-100 dark:bg-amber-900/30 rounded',
        '⚠️ Il trattamento ha precedenza sull\'acclimatazione quando entrambi sono attivi.'));
    }
    card.append(phaseDots(c), ...applyControls('treatment'));
    return card;
  }

  function phaseDots(c) {
    const row = el('div', 'flex gap-1 mb-4 flex-wrap'), done = c.phase === 'done';
    for (let day = 1; day <= c.totalDays; day++) {
      const blackout = day <= BLACKOUT_DAYS;
      const dot = el('button', 'w-3 h-3 rounded-full transition cursor-pointer ' +
        (done ? 'bg-emerald-400' : blackout ? 'bg-slate-600 dark:bg-slate-400' : 'bg-gradient-to-r from-amber-400 to-emerald-400') +
        (day === c.currentDay ? ' ring-2 ring-offset-1 ring-violet-500 dark:ring-offset-slate-800' : ''));
      if (!done && !blackout) dot.style.opacity = 0.3 + 0.7 * (day - BLACKOUT_DAYS) / (c.totalDays - BLACKOUT_DAYS);
      dot.onclick = () => save('treatment', { day });
      row.append(dot);
    }
    return row;
  }

  load();
};
