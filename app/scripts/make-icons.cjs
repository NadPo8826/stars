// Draws the app icon (placeholder artwork) at the sizes the web manifest and iOS need.
const { chromium } = require('playwright'); const path = require('path');
(async () => {
  const b = await chromium.launch();
  for (const [name, size] of [['icon-512.png', 512], ['icon-192.png', 192], ['apple-touch-icon.png', 180]]) {
    const p = await b.newPage({ viewport: { width: size, height: size } });
    await p.setContent(`<body style="margin:0"><canvas id="c" width="${size}" height="${size}"></canvas></body>`);
    await p.evaluate(s => {
      const g = document.getElementById('c').getContext('2d'), bg = g.createRadialGradient(s * 0.5, s * 0.42, 0, s * 0.5, s * 0.5, s * 0.75);
      bg.addColorStop(0, '#16224d'); bg.addColorStop(1, '#060918'); g.fillStyle = bg; g.fillRect(0, 0, s, s);
      let seed = 3; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      for (let i = 0; i < 46; i++) { g.fillStyle = `rgba(220,230,255,${0.25 + rnd() * 0.6})`; g.beginPath(); g.arc(rnd() * s, rnd() * s, s * (0.003 + rnd() * 0.006), 0, 7); g.fill(); }
      const pts = [[0.30, 0.66], [0.42, 0.56], [0.55, 0.60], [0.66, 0.44], [0.60, 0.30]];
      g.strokeStyle = 'rgba(156,203,255,0.7)'; g.lineWidth = s * 0.012; g.lineCap = 'round'; g.beginPath(); pts.forEach((q, i) => i ? g.lineTo(q[0] * s, q[1] * s) : g.moveTo(q[0] * s, q[1] * s)); g.stroke();
      pts.forEach(q => { g.fillStyle = '#EAF2FF'; g.beginPath(); g.arc(q[0] * s, q[1] * s, s * 0.022, 0, 7); g.fill(); });
      const cx = s * 0.66, cy = s * 0.44, R = s * 0.2, r = s * 0.045; g.fillStyle = '#F2C879'; g.shadowColor = 'rgba(242,200,121,0.7)'; g.shadowBlur = s * 0.08; g.beginPath();
      for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4 - Math.PI / 2, rr = i % 2 ? r : R; g.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); } g.closePath(); g.fill();
    }, size);
    await p.locator('#c').screenshot({ path: path.join(__dirname, '../public', name) }); await p.close();
  }
  await b.close();
})();
