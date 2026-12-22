'use strict';
// La plafoniera (scheda XF 45 V3) vista da sotto: 45 LED in 7 file sfalzate, 24 bianchi, 15 blu, 6 ambra.
// Misure in cm: larghezza 18,5, il resto ricavato da una foto.
(function () {
  const L = 30, H = 18.5, LEDS = [];
  const RGB = { A: [255, 122, 38], B: [70, 60, 255], W: [255, 246, 226] };
  const FILE = ['W W W W W W', ' B B B B B ', 'WAW WAW WAW', ' B B B B B ', 'WAW WAW WAW', ' B B B B B ', 'W W W W W W'];
  FILE.forEach((row, r) => [...row].forEach((k, c) => { if (k !== ' ') LEDS.push({ x: 6.1 + 2.1 * c, y: 3.2 + 2 * r, k }); }));
  const css = (c, a) => `rgb(${c.map((v) => Math.round(Math.min(255, v))).join(' ')} / ${a})`;

  // c = { Amber, Blue, White } in % di potenza; l'occhio vede circa la radice.
  function drawLamp(g, x0, y0, width, c) {
    const s = width / L, eye = (v) => Math.pow(Math.max(0, Math.min(100, v || 0)) / 100, 1 / 2.2);
    const a = eye(c.Amber), b = eye(c.Blue), w = eye(c.White), lv = { A: a, B: b, W: w };
    const wash = [0, 1, 2].map((i) => 14 + 0.16 * a * RGB.A[i] + 0.42 * b * [95, 85, 255][i] + 0.5 * w * RGB.W[i]);
    const box = (x, y, bw, bh, r, fill) => { g.fillStyle = fill; g.beginPath(); g.roundRect(x * s, y * s, bw * s, bh * s, r * s); g.fill(); };
    g.save(); g.translate(x0, y0);
    box(0, 0, L, H, 0.4, css(wash.map((v) => v * 0.3 + 26), 1));
    box(0.9, 0.9, L - 1.8, H - 1.8, 0.15, css(wash.map((v) => v * 0.8), 1));
    box(4.7, 1.5, L - 6.1, H - 3, 0.1, css(wash.map((v) => v * 0.5), 1));
    box(0.9, 0.9, 3.7, H - 1.8, 0.15, css(wash.map((v) => v * 0.7 + 8), 1));
    g.save(); g.translate(2.7 * s, H / 2 * s); g.rotate(Math.PI / 2); g.fillStyle = 'rgb(0 0 0 / 55%)';
    g.font = `600 ${2.3 * s}px system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('xaqua', 0, 0); g.restore();
    g.beginPath(); g.rect(0, 0, L * s, H * s); g.clip();
    g.globalCompositeOperation = 'lighter';
    for (const d of LEDS) {
      const v = lv[d.k], x = d.x * s, y = d.y * s, rgb = RGB[d.k];
      if (v < 0.01) { g.fillStyle = 'rgb(255 255 255 / 14%)'; g.beginPath(); g.arc(x, y, 0.22 * s, 0, 7); g.fill(); continue; }
      // un LED guardato in faccia abbaglia gia' a poca potenza: centro bianco, alone del suo colore
      const lit = Math.sqrt(v), r = (0.8 + 1.2 * v) * s, glow = g.createRadialGradient(x, y, 0, x, y, r);
      glow.addColorStop(0, css([255, 255, 255], lit)); glow.addColorStop(0.14, css(rgb.map((q) => q + (255 - q) * 0.7), lit));
      glow.addColorStop(0.3, css(rgb, 0.75 * lit)); glow.addColorStop(0.6, css(rgb, 0.2 * v)); glow.addColorStop(1, css(rgb, 0));
      g.fillStyle = glow; g.fillRect(x - r, y - r, 2 * r, 2 * r);
    }
    g.restore();
  }
  drawLamp.ratio = H / L;

  // Dentro un <canvas> largo quanto il suo spazio; si ridisegna se cambia misura.
  function lampView(canvas) {
    let last = {};
    const draw = () => {
      const w = canvas.clientWidth, d = Math.min(3, window.devicePixelRatio || 1);
      if (!w) return;
      canvas.width = Math.round(w * d); canvas.height = Math.round(w * drawLamp.ratio * d);
      const g = canvas.getContext('2d');
      g.scale(d, d); drawLamp(g, 0, 0, w, last);
    };
    new ResizeObserver(draw).observe(canvas);
    return (c) => { last = c || {}; draw(); };
  }
  window.drawLamp = drawLamp;
  window.lampView = lampView;
})();
