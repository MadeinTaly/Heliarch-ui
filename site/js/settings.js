'use strict';
// Pagina Impostazioni.

const byId = (id) => document.getElementById(id);

async function loadSettings() {
  try {
    const { device, powerScale, fanTarget } = await fetchJson('/api/settings');
    byId('device-ip').value = device.ip;
    byId('ui-url').value = device.uiUrl;
    fillTimezones(device.timezone);
    byId('power-scale').value = powerScale;
    byId('power-scale-val').textContent = powerScale + '%';
    if (fanTarget !== undefined) {
      byId('fan-target').value = fanTarget;
      byId('fan-target-val').textContent = fanTarget + ' °C';
      byId('fan-target-card').hidden = false;
    }
  } catch (e) { showToast('Errore caricamento impostazioni', 'error'); }
}

async function saveSettings() {
  const btn = byId('btn-save'), label = btn.textContent;
  btn.disabled = true;
  btn.textContent = 'Caricamento...';
  try {
    await postJson('/api/settings', {
      device: { uiUrl: byId('ui-url').value.trim(), timezone: byId('tz-select').value },
      weather: { apiKey: byId('weather-apikey').value },
      powerScale: parseInt(byId('power-scale').value),
      fanTarget: byId('fan-target-card').hidden ? undefined : parseInt(byId('fan-target').value)
    });
    showToast('Impostazioni salvate', 'success');
  } catch (e) { showToast(e.message, 'error'); }
  finally { btn.disabled = false; btn.textContent = label; }
}

async function testConnection() {
  const btn = byId('btn-test'), result = byId('test-result');
  const show = (text, color) => { result.textContent = text; result.className = 'flex items-center text-sm font-medium px-3 ' + color; };
  btn.disabled = true;
  show('...', 'text-gray-400');
  try { await postJson('/api/settings/test-connection'); show('✓ Connesso', 'text-emerald-500'); }
  catch (e) { show('✗ Non raggiungibile', 'text-red-500'); }
  finally { btn.disabled = false; }
}

function fillTimezones(current) {
  var sel = byId('tz-select');
  var zones = (Intl.supportedValuesOf && Intl.supportedValuesOf('timeZone')) || ['Europe/Rome'];
  if (zones.indexOf(current) < 0) zones.unshift(current);
  sel.innerHTML = zones.map(function (z) { return '<option>' + z + '</option>'; }).join('');
  sel.value = current;
}

async function testWeather() {
  const btn = byId('btn-weather-test'), box = byId('weather-test-result'), label = btn.textContent;
  btn.disabled = true; btn.textContent = 'Verifico...';
  try {
    const d = await fetchJson('/api/weather/test');
    box.className = 'mt-3 text-sm rounded-xl p-3 bg-emerald-50 dark:bg-emerald-900/20 text-emerald-700 dark:text-emerald-300';
    box.innerHTML = '✓ <b>' + escapeHtml(d.resolved) + '</b> · ' + escapeHtml(d.desc || d.condition) +
      (d.tempC != null ? ' · ' + d.tempC + '°C' : '') +
      '<div class="text-xs opacity-70 mt-1">condizione: ' + d.condition + ' · query: ' + escapeHtml(d.query) + '</div>';
  } catch (e) {
    box.className = 'mt-3 text-sm rounded-xl p-3 bg-red-50 dark:bg-red-900/20 text-red-700 dark:text-red-300';
    box.textContent = '✕ ' + e.message;
  } finally { btn.disabled = false; btn.textContent = label; }
}

loadSettings();
fetchJson('/api/home').then((d) => { if (d.time) byId('firmware-time').textContent = d.time; }).catch(() => {});
