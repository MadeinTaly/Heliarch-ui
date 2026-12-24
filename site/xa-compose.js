(function () {
const defs = {
presets: function (module, exports, require) {
'use strict';

// Tabella colori dell'app originale (profilo "Barriera corallina intermedia"): { fascia: { condizione: { A, B, W } } },
// intensità già inclusa nei canali. Tramonto a metà dell'app: senza Power separata restava troppo forte.
const SCHEDULE = {
  sunrise:   { clear: {A:0,B:100,W:0},    cloudy: {A:0,B:80,W:0} },
  morning:   { clear: {A:0,B:100,W:20},   cloudy: {A:0,B:80,W:16} },
  day:       { clear: {A:100,B:100,W:80}, cloudy: {A:80,B:80,W:64} },
  afternoon: { clear: {A:50,B:100,W:20},  cloudy: {A:40,B:80,W:16} },
  sunset:    { clear: {A:5,B:25,W:3},     cloudy: {A:4,B:20,W:2} }
};

module.exports = { SCHEDULE };

},
scheduleUtils: function (module, exports, require) {
'use strict';

/**
 * Converte un orario HH:MM nella banda canonica.
 * Banda = fascia di durata variabile che raggruppa orari simili.
 */
function bandForTime(hhmm) {
  if (!hhmm || typeof hhmm !== 'string') return null;
  const [h, m] = hhmm.split(':').map(Number);
  if (isNaN(h) || isNaN(m)) return null;
  if (h < 0 || h > 23 || m < 0 || m > 59) return null;
  const mins = h * 60 + m;

  // Intervalli bandie: [start_mins, end_mins) → banda
  // Allineati ai preset dell'app originale: alba 09:00 = sunrise, 10:00 = morning, 11:00 = day.
  if (mins >= 5 * 60 && mins < 10 * 60) return 'sunrise';
  if (mins >= 10 * 60 && mins < 11 * 60) return 'morning';
  if (mins >= 11 * 60 && mins < 16 * 60) return 'day';
  if (mins >= 16 * 60 && mins < 19 * 60) return 'afternoon';
  if (mins >= 19 * 60 && mins < 20 * 60) return 'sunset';
  if (mins >= 20 * 60 && mins < 22 * 60) return 'evening';
  if (mins >= 22 * 60 || mins < 2 * 60) return 'night';
  if (mins >= 2 * 60 && mins < 5 * 60) return 'latenight';
  return null;
}

module.exports = { bandForTime };

},
oscilloscopeHelper: function (module, exports, require) {
'use strict';

/**
 * Colore interpolato (non arrotondato) di una ColorTransitionList a daySec secondi dalla mezzanotte; null = lista vuota.
 * Come scheduleAt del firmware: step attivo piu' recente; altrimenti To dell'ultimo step finito.
 */
function colorAt(colorTransitionList, daySec) {
  daySec = ((daySec % 86400) + 86400) % 86400;
  let best = null, bestOff = Infinity, last = null, since = Infinity;
  for (const ct of colorTransitionList || []) {
    // Time "HH:MM:SS" o "date - HH:MM:SS"
    const m = ct.Time && String(ct.Time).match(/(\d{1,2}):(\d{2})(?::(\d{2}))?\s*$/);
    if (!m) continue;
    const start = +m[1] * 3600 + +m[2] * 60 + +(m[3] || 0), len = ct.DeltaSeconds;
    const off = (daySec - start + 86400) % 86400;
    if (len && (off < len || len >= 86400) && off < bestOff) { best = ct; bestOff = off; }
    const ended = (daySec - (start + len) % 86400 + 86400) % 86400;
    if (ended < since) { since = ended; last = ct; }
  }
  if (!best) return last && last.To;
  const k = bestOff / Math.min(best.DeltaSeconds, 86400);
  const lerp = (n) => best.From[n] + (best.To[n] - best.From[n]) * k;
  return { Amber: lerp('Amber'), Blue: lerp('Blue'), White: lerp('White') };
}

/** Colore atteso a interi, per il confronto con la lampada. */
function expectedAt(colorTransitionList, daySec) {
  const c = colorAt(colorTransitionList, daySec);
  return c && { Amber: Math.round(c.Amber), Blue: Math.round(c.Blue), White: Math.round(c.White) };
}

// Ciclo experimental attivo: l'atteso e' la base dell'ESP (schedule gia' scalata e col fotoperiodo
// accorciato) x masterPower, non la lastSchedule piena. Accetta lo stato ESP grezzo.
// out dell'ESP e' gia' moltiplicato per masterPower: l'atteso va scalato allo stesso modo.
const masterK = (st) => (st && typeof st.masterPower === 'number' ? st.masterPower : 100) / 100;
function expBase(st) {
  if (!st || !st.exp || !st.exp.active || !st.base) return null;
  const k = masterK(st);
  return { Amber: (st.base.A || 0) * k, Blue: (st.base.B || 0) * k, White: (st.base.W || 0) * k };
}

module.exports = { colorAt, expectedAt, expBase };

},
timezone: function (module, exports, require) {
'use strict';

// L'ESP non ha il database dei fusi: vuole la regola POSIX (es. "<+01>-1<+02>,M3.5.0/2,M10.5.0/3"),
// che qui si ricava dai dati del browser.

const DAY_MS = 86400e3, YEARS = 5;

// Scostamento da UTC in minuti, a un dato istante.
function offsetReader(timeZone) {
  const fmt = new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' });
  return (ms) => {
    const p = Object.fromEntries(fmt.formatToParts(ms).map((x) => [x.type, +x.value]));
    return Math.round((Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - ms) / 60e3);
  };
}

// Cambi d'ora di un anno: { from, to, wall } con wall = ora locale (prima del cambio) letta come UTC.
function transitions(offsetAt, year) {
  const out = [], end = Date.UTC(year + 1, 0, 1);
  for (let t = Date.UTC(year, 0, 1), from = offsetAt(t); t < end; t += DAY_MS) {
    const to = offsetAt(t + DAY_MS);
    if (to === from) continue;
    let lo = t, hi = t + DAY_MS;
    while (hi - lo > 60e3) { const mid = lo + Math.floor((hi - lo) / 120e3) * 60e3; if (offsetAt(mid) === from) lo = mid; else hi = mid; }
    out.push({ from, to, wall: new Date(hi + from * 60e3) });
    from = to;
  }
  return out;
}

const hm = (min) => Math.floor(min / 60) + (min % 60 ? ':' + String(min % 60).padStart(2, '0') : '');
const zoneName = (off) => `<${off < 0 ? '-' : '+'}${String(Math.floor(Math.abs(off) / 60)).padStart(2, '0')}${Math.abs(off) % 60 ? String(Math.abs(off) % 60).padStart(2, '0') : ''}>`;

// "Mm.s.g/ora" valida per tutti gli anni osservati; null se il cambio non segue una regola fissa.
function rule(walls) {
  const key = (d) => [d.getUTCMonth() + 1, d.getUTCDay(), d.getUTCHours() * 60 + d.getUTCMinutes()].join();
  if (new Set(walls.map(key)).size !== 1) return null;
  const isLast = (d) => new Date(+d + 7 * DAY_MS).getUTCMonth() !== d.getUTCMonth();
  const weeks = new Set(walls.map((d) => Math.ceil(d.getUTCDate() / 7)));
  const week = walls.every(isLast) ? 5 : weeks.size === 1 ? [...weeks][0] : null;
  const d = walls[0];
  return week && `M${d.getUTCMonth() + 1}.${week}.${d.getUTCDay()}/${hm(d.getUTCHours() * 60 + d.getUTCMinutes())}`;
}

/** Regola POSIX di un fuso IANA. Lancia se il fuso non esiste o se la sua ora legale non segue una regola fissa. */
function posixTz(timeZone, year = new Date().getFullYear()) {
  const offsetAt = offsetReader(timeZone), changes = [];
  for (let y = year; y < year + YEARS; y++) changes.push(...transitions(offsetAt, y));
  // Il segno POSIX e' rovesciato: est di Greenwich = negativo.
  const std = changes.length ? Math.min(...changes.map((c) => c.to)) : offsetAt(Date.UTC(year, 0, 1));
  const base = zoneName(std) + (std > 0 ? '-' : '') + hm(Math.abs(std));
  if (!changes.length) return base;

  const dst = Math.max(...changes.map((c) => c.to));
  const on = changes.filter((c) => c.to === dst), off = changes.filter((c) => c.to === std);
  const start = on.length === YEARS && rule(on.map((c) => c.wall)), stop = off.length === YEARS && rule(off.map((c) => c.wall));
  if (!start || !stop || changes.length !== 2 * YEARS) throw new Error('Ora legale di ' + timeZone + ' irregolare: fuso non supportato dalla lampada');
  return `${base}${zoneName(dst)}${dst - std === 60 ? '' : (dst > 0 ? '-' : '') + hm(Math.abs(dst))},${start},${stop}`;
}

module.exports = { posixTz };

},
slotModels: function (module, exports, require) {
'use strict';

// Schedule a slot: una giornata = lista di slot { ora, asset }. L'ASSET e' un colore FISSO
// (le tabelle dell'app originale, presets.js): assegnato a qualunque ora da' sempre lo
// stesso punto. Tra uno slot e il successivo l'ESP rampa; da notte/spento verso il
// giorno si tiene il buio e si salta (vedi pointsToSchedule), come nell'app.
// Serializzato in ColorTransitionList (formato legacy accettato dall'ESP, una sola POST).

const { SCHEDULE } = require('./presets');
const { bandForTime } = require('./scheduleUtils');

// --- Fasce di default: quelle dell'app originale, fotoperiodo accorciato a ~10 h (10:00-20:00) ---
const FASCE = [
  { key: 'alba',       label: 'Alba',       defTime: '10:00' },
  { key: 'mattina',    label: 'Mattina',    defTime: '11:00' },
  { key: 'picco',      label: 'Picco',      defTime: '13:00' },
  { key: 'pomeriggio', label: 'Pomeriggio', defTime: '17:00' },
  { key: 'tramonto',   label: 'Tramonto',   defTime: '19:00' },
  { key: 'sera',       label: 'Sera',       defTime: '20:00' },
  { key: 'notturna',   label: 'Notte',      defTime: '22:00' },
  { key: 'notte',      label: 'Notte fonda', defTime: '00:00' }
];

// --- Asset: id -> cella FISSA della tabella { band, condition } (righe/colonne del CSV dell'app) ---
// Solo i tipi dei 6 preset (sereno e nuvoloso). hold: spento tiene il buio fino allo slot dopo.
const DAY_ASSETS = [
  ['alba', 'sunrise', 'Alba', '🌅'], ['mattina', 'morning', 'Mattina', '🌤️'], ['picco', 'day', 'Picco', '☀️'],
  ['pomeriggio', 'afternoon', 'Pomeriggio', '🌞'], ['tramonto', 'sunset', 'Tramonto', '🌇']
];
const WEATHER = [['', 'clear', '', ''], ['-nuvoloso', 'cloudy', ' nuvoloso', '⛅']];
const ASSETS = [];
DAY_ASSETS.forEach(([id, band, label, emoji]) => WEATHER.forEach(([sfx, condition, lsfx, esfx]) =>
  ASSETS.push({ id: id + sfx, label: label + lsfx, emoji: emoji + esfx, band, condition })));
ASSETS.push({ id: 'spento', label: 'Spento', emoji: '⚫', off: true, hold: true });

// Asset EXTRA: colore fisso A, B, W ed eventuale effetto dell'ESP per tutto lo slot (gruppo = divisore nel picker).
const EXTRA = [
  ['Effetti', 'day', [
    ['fx-nuvole-lente', 'Nuvole lente', '☁️', 48, 80, 56, { name: 'clouds', intensity: 45, speed: 20 }],
    ['fx-nuvole-veloci', 'Nuvole veloci', '🌬️', 48, 80, 56, { name: 'clouds', intensity: 50, speed: 85 }],
    ['fx-pioggia', 'Pioggia', '🌧️', 9, 45, 23, { name: 'rain', intensity: 50, speed: 50 }],
    ['fx-fulmini', 'Fulmini', '⚡', 4, 35, 11, { name: 'lightning', intensity: 50, speed: 50 }],
    ['fx-temporale', 'Temporale', '⛈️', 3, 30, 6, { name: 'storm', intensity: 60, speed: 50 }],
    ['fx-riflessi', 'Riflessi', '〰️', 36, 90, 81, { name: 'ripple', intensity: 35, speed: 50 }],
    ['fx-nebbia', 'Nebbia', '🌫️', 12, 36, 24, { name: 'fog', intensity: 40, speed: 30 }]]],
  // Utopya: B = indaco 420 nm, il blu 450 nm utile alla fotosintesi viene dal bianco; ambra (LED a fosfori) rende poco e scalda.
  ['Optimal', 'day', [
    ['optimal-alba', 'Optimal alba', '🌅', 0, 60, 20],
    ['optimal-mattina', 'Optimal mattina', '🌤️', 10, 100, 50],
    ['optimal-picco', 'Optimal picco', '☀️', 60, 100, 80],
    ['optimal-pomeriggio', 'Optimal pomeriggio', '🌞', 30, 100, 50]]]
];
EXTRA.forEach(([group, band, rows]) => rows.forEach(([id, label, emoji, A, B, W, fx]) =>
  ASSETS.push({ id, label, emoji, band, group, color: { A, B, W }, ...(fx && { fx }) })));

// Notte standard dei preset: Moonlight con fade temporizzato (entrata 30', uscita 30' = rampa d'alba).
ASSETS.push({ id: 'moonlight-sfumata', label: 'Moonlight (sfumata)', emoji: '🌙', band: 'night', group: 'Notte',
  color: { A: 0, B: 0.3, W: 0 }, fade: { I: 30, O: 30 } });
// Luna vera: l'ESP scala lo slot per la fase di stanotte (piena = tutta la notte, nuova = buio). Max = blu 0,3%.
ASSETS.push({ id: 'fase-lunare', label: 'Fase lunare', emoji: '🌗', band: 'night', group: 'Notte',
  color: { A: 0, B: 0.3, W: 0 }, fade: { I: 30, O: 30 }, fx: { name: 'moon' } });
// Altre lune sfumate a intensità diverse (blu sotto l'1%).
[0.2, 0.4, 0.6, 0.8, 1].forEach(B => ASSETS.push({ id: `moonlight-${String(B).replace('.', '')}`, label: `Moonlight ${String(B).replace('.', ',')}%`,
  emoji: '🌙', band: 'night', group: 'Notte', color: { A: 0, B, W: 0 }, fade: { I: 30, O: 30 } }));

// Slot ritoccato a mano: il colore sta nello slot (selection[i].color), non nell'asset.
ASSETS.push({ id: 'custom', label: 'Custom', emoji: '🎨', band: 'day', custom: true });

// Colore fisso degli asset di tabella.
ASSETS.forEach((a) => { if (!a.color && !a.off && !a.custom) a.color = { ...SCHEDULE[a.band][a.condition] }; });

// --- Preset: orari e asset di ogni fascia ---
// Tutti: dopo il tramonto la Fase lunare, un'ora dopo, fino alla rampa d'alba.
const DAY_KEYS = DAY_ASSETS.map(([id]) => id);
const DAY_TIMES = Object.fromEntries(FASCE.filter(f => DAY_KEYS.includes(f.key)).map(f => [f.key, f.defTime]));
const CLEAR = Object.fromEntries(DAY_KEYS.map(k => [k, k]));
const CLOUDY = Object.fromEntries(DAY_KEYS.map(k => [k, k + '-nuvoloso']));
const preset = (id, name, emoji, sel, times) => ({ id, name, emoji,
  sel: { ...sel, notte: 'fase-lunare' }, times: { ...DAY_TIMES, ...times, notte: '20:00' } });
const PRESETS = [
  preset('intermedia', 'Barriera intermedia', '🪸', CLEAR),
  preset('profonda', 'Barriera profonda', '🐚', CLOUDY),
  preset('plenilunio', 'Notte di plenilunio', '🌕', { ...CLEAR, pomeriggio: 'pomeriggio-nuvoloso' }),
  // ~12 h di luce (08:30-20:30), 9 h utili, 5 h di picco: Acropora cresce di piu' con fotoperiodi lunghi, Stylophora soffre sotto le 8 h.
  preset('optimal', 'Optimal', '🎯',
    { alba: 'optimal-alba', mattina: 'optimal-mattina', picco: 'optimal-picco', pomeriggio: 'optimal-pomeriggio', tramonto: 'tramonto' },
    { alba: '09:00', mattina: '10:00', picco: '12:00' })
];

const ZERO = { Amber: 0, Blue: 0, White: 0 };

function assetById(id) { return ASSETS.find(a => a.id === id) || null; }
// Canali a 0.1: sotto l'1% serve per la luce lunare.
const round1 = v => Math.round(v * 10) / 10;
function clamp100(v) { return Math.max(0, Math.min(100, round1(v))); }

// Tipi tolti (vecchi salvataggi): il tipo base della fascia oraria, Moonlight di notte.
const BAND_ASSET = { sunrise: 'alba', morning: 'mattina', day: 'picco', afternoon: 'pomeriggio', sunset: 'tramonto', evening: 'tramonto' };
function normalizeModelId(modelId, time) {
  if (assetById(modelId)) return modelId;
  if (modelId === 'off') return 'spento';
  const band = bandForTime(time);
  if (band === 'night' || band === 'latenight') return 'moonlight-sfumata';
  return (BAND_ASSET[band] || 'picco') + (/nuvol|piov|acquazz/.test(String(modelId)) ? '-nuvoloso' : '');
}
const pct = v => Math.max(0, Math.min(100, Math.round(Number(v) || 0)));
const FX_NAMES = ['clouds', 'rain', 'lightning', 'storm', 'ripple', 'fog', 'moon'];
function cleanColor(c) {
  c = c && typeof c === 'object' ? c : {};
  // Vecchi salvataggi con Power (P): intensita' fusa nei canali.
  const k = c.P == null ? 1 : pct(c.P) / 100;
  const ch = v => clamp100(Number(v) || 0);
  const out = { A: ch(c.A * k), B: ch(c.B * k), W: ch(c.W * k) };
  // F fade si/no (assente = tiene solo a fine giornata); T temporizzata: I/O minuti di rampa in entrata/uscita.
  if (typeof c.F === 'boolean') out.F = c.F;
  if (typeof c.T === 'boolean') out.T = c.T;
  for (const k of ['I', 'O']) if (c[k] != null) out[k] = Math.max(0, Math.min(1440, Math.round(Number(c[k]) || 0)));
  // X effetto (nome noto, altrimenti nessuno) con XI intensità e XS velocità 0..100.
  if (FX_NAMES.includes(c.X)) Object.assign(out, { X: c.X, XI: pct(c.XI ?? 50), XS: pct(c.XS ?? 50) });
  return out;
}
function normalizeSelection(selection) {
  return (Array.isArray(selection) ? selection : []).filter(s => s && typeof s === 'object')
    .map(s => {
      const out = { ...s, modelId: normalizeModelId(s.modelId, s.time) };
      if (out.modelId === 'custom') out.color = cleanColor(s.color); else delete out.color;
      return out;
    });
}

function timeToSec(t) { const [h, m, s = 0] = String(t).split(':').map(Number); return h * 3600 + m * 60 + s; }
function secToTime(sec) {
  sec = ((Math.round(sec) % 86400) + 86400) % 86400;
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  const p = (n) => String(n).padStart(2, '0');
  return `${p(h)}:${p(m)}:${p(s)}`;
}

/** Colore fisso di un asset: non dipende dall'ora. */
function resolveColor(asset) {
  const c = asset && !asset.off && asset.color;
  return c ? { Amber: c.A, Blue: c.B, White: c.W } : { ...ZERO };
}

// Slot normalizzato -> punto per pointsToSchedule. hold: true = tiene, false = sfuma, null = sfuma salvo
// l'ultimo slot (che tiene fino al mattino). inSec/outSec = rampe temporizzate (outSec null = automatica).
function slotPoint(s) {
  const asset = assetById(s.modelId), sec = timeToSec(s.time || '12:00');
  if (asset.custom) {
    const c = s.color, explicit = typeof c.F === 'boolean', timed = c.F && c.T;
    return { sec, color: resolveColor({ color: c }), hold: explicit ? !c.F : null, explicit,
      fx: c.X ? { name: c.X, intensity: c.XI, speed: c.XS } : null,
      inSec: timed ? (c.I || 0) * 60 : 0, outSec: timed ? (c.O || 0) * 60 : null };
  }
  const { fade, fx = null } = asset;
  return { sec, color: resolveColor(asset), hold: fade ? false : asset.hold || null, fx,
    inSec: fade ? fade.I * 60 : 0, outSec: fade ? fade.O * 60 : null };
}

/**
 * Compone gli slot in una ColorTransitionList.
 * @param {Array} selection [{ fascia, modelId (id asset), time:'HH:MM', color? (solo custom) }]
 */
function composeSchedule(selection) {
  if (!Array.isArray(selection) || !selection.length) return { Period: 86400, Steps: 0, ColorTransitionList: [] };
  const points = normalizeSelection(selection).map(slotPoint);
  if (new Set(points.map(p => p.sec)).size !== points.length) throw invalid('Orari duplicati');
  const sch = pointsToSchedule(points);
  if (sch.Steps > MAX_STEPS) throw invalid(`Troppe fasce: la giornata genera ${sch.Steps} step, max ${MAX_STEPS}`);
  if (fxWindows(sch.ColorTransitionList) > MAX_FX) throw invalid(`Troppi effetti: max ${MAX_FX} finestre`);
  return sch;
}

// Limiti di apiSchedulePost nel firmware: oltre MAX_STEPS rifiuta, oltre MAX_FX finestre le scarta in silenzio.
const MAX_STEPS = 64, MAX_FX = 32;
function invalid(msg) { const e = new Error(msg); e.status = 400; return e; }
// Come il firmware: step consecutivi e contigui con lo stesso effetto = una finestra.
function fxWindows(list) {
  let n = 0, last = null;
  for (const st of list) {
    const e = st.Effect;
    if (!e) continue;
    const start = timeToSec(st.Time);
    const k = `${e.name}|${e.intensity ?? 50}|${e.speed ?? 50}`;
    if (last && last.k === k && last.end % 86400 === start) last.end += st.DeltaSeconds;
    else { n++; last = { k, end: start + st.DeltaSeconds }; }
  }
  return n;
}

// Ogni slot = [rampa in entrata] + colore fermo + [rampa in uscita]. Tra due slot c'e' UNA rampa
// A->B da (fine A - uscita A) a (inizio B + entrata B); senza rampa il firmware salta di colpo.
const DAWN_SEC = 30 * 60;  // rampa d'alba di default (uscita dello slot notturno)
function pointsToSchedule(points) {
  const sorted = [...points].sort((a, b) => a.sec - b.sec);
  const n = sorted.length;
  const dur = sorted.map((p, i) => { const d = sorted[(i + 1) % n].sec - p.sec; return d <= 0 ? d + 86400 : d; });
  const inS = sorted.map((p, i) => Math.min(p.inSec || 0, dur[i]));
  const outS = sorted.map((p, i) => {
    const nxt = sorted[(i + 1) % n], room = dur[i] - inS[i];
    if (p.outSec != null) return Math.min(p.outSec, room);
    // Notte -> giorno: tieni il colore notturno e sali verso l'alba negli ultimi DAWN_SEC prima dello slot
    // del mattino (niente salto). Fade spento esplicito = salto netto. Notte -> notte: rampa su tutto lo slot.
    const holds = p.hold === true || (i === n - 1 && p.hold !== false);
    if (!holds) return room;
    if (p.explicit) return 0;
    return nxt.hold ? room : Math.min(DAWN_SEC, room);
  });
  const c100 = (c) => ({ Amber: clamp100(c.Amber), Blue: clamp100(c.Blue), White: clamp100(c.White) });
  const list = [];
  const push = (start, len, from, to, fx) => {
    if (len <= 0) return;
    const ct = { From: c100(from), To: c100(to), DeltaSeconds: len, Time: secToTime(start) };
    if (fx) ct.Effect = { ...fx };
    list.push(ct);
  };
  for (let i = 0; i < n; i++) {
    const p = sorted[i], nxt = sorted[(i + 1) % n], end = p.sec + dur[i];
    push(p.sec + inS[i], dur[i] - inS[i] - outS[i], p.color, p.color, p.fx);
    // Effetto dello slot in cui la rampa parte: senza uscita parte all'inizio dello slot dopo.
    // La luna vale solo sulla tenuta: nelle rampe il colore e' quello pieno dello slot.
    const rfx = outS[i] > 0 ? p.fx : nxt.fx;
    push(end - outS[i], outS[i] + inS[(i + 1) % n], p.color, nxt.color, rfx && rfx.name !== 'moon' ? rfx : null);
  }
  return { Period: 86400, Steps: list.length, ColorTransitionList: list };
}

function defaultSelection() {
  const { sel, times } = PRESETS[0];
  return Object.keys(sel).map(k => ({ fascia: k, modelId: sel[k], time: times[k] }));
}

// Luna di adesso, 0..1 del ciclo (0 = nuova, 0,5 = piena): stesso calcolo di moonAge in firmware/heliarch/core.h.
const SYNODIC = 29.530588853;
const moonPhase = (ms) => { const d = ((ms / 1000 - 947182440) / 86400) % SYNODIC; return (d < 0 ? d + SYNODIC : d) / SYNODIC; };
// Disegno della luna come si vede dall'emisfero nord: crescente illuminata a destra, calante a sinistra.
function moonSvg(phase) {
  const right = phase < 0.5, k = Math.cos(2 * Math.PI * phase), rx = Math.abs(9 * k).toFixed(2);
  return '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" fill="currentColor" fill-opacity=".22"/>' +
    `<path fill="currentColor" d="M12 3A9 9 0 0 ${right ? 1 : 0} 12 21A${rx} 9 0 0 ${right === k > 0 ? 0 : 1} 12 3Z"/></svg>`;
}

module.exports = {
  FASCE, ASSETS, PRESETS,
  resolveColor, composeSchedule, defaultSelection, normalizeSelection,
  assetById, MAX_STEPS, moonPhase, moonSvg
};

}
}, cache = {};
function req(name) {
  const k = name.replace(/^\.\//, '').replace(/\.js$/, '');
  if (!cache[k]) { if (!defs[k]) throw new Error('modulo non incluso: ' + name); const m = cache[k] = { exports: {} }; defs[k](m, m.exports, req); }
  return cache[k].exports;
}
const sm = req('slotModels'), osc = req('oscilloscopeHelper');
window.XA = {
  composeSchedule: sm.composeSchedule, normalizeSelection: sm.normalizeSelection, defaultSelection: sm.defaultSelection, moonPhase: sm.moonPhase, moonSvg: sm.moonSvg,
  colorAt: osc.colorAt, expectedAt: osc.expectedAt, expBase: osc.expBase, posixTz: req('timezone').posixTz
};
})();
