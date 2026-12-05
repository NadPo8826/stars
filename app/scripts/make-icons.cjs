// Draws the Starloom icon at the sizes the web manifest, iOS and the Android project need.
// The mark is an astroid (four-point star) woven from straight gold threads; ui/Splash.tsx draws the same shape as SVG.
const { chromium } = require('playwright'); const path = require('path'), fs = require('fs');
const OUT = process.env.ICON_OUT || path.join(__dirname, '../public');
(async () => {
  const b = await chromium.launch();
  // name, size in pixels, radius of the mark as a share of the size, backdrop ('full', 'none' for a transparent picture, 'only' for the backdrop alone), round mask
  const web = [['icon-512.png', 512], ['icon-192.png', 192], ['apple-touch-icon.png', 180]].map(([n, s]) => [path.join(OUT, n), s, 0.36, 'full', false]);
  // Android: the old square and round icons, and the two layers of the adaptive icon (the mark must stay inside the middle 61% of the layer).
  const RES = path.join(__dirname, '../android/app/src/main/res'), android = [];
  if (fs.existsSync(RES)) for (const [dpi, k] of [['mdpi', 1], ['hdpi', 1.5], ['xhdpi', 2], ['xxhdpi', 3], ['xxxhdpi', 4]]) {
    const d = path.join(RES, 'mipmap-' + dpi);
    android.push([path.join(d, 'ic_launcher.png'), 48 * k, 0.36, 'full', false], [path.join(d, 'ic_launcher_round.png'), 48 * k, 0.33, 'full', true],
      [path.join(d, 'ic_launcher_foreground.png'), 108 * k, 0.235, 'none', false], [path.join(d, 'ic_launcher_background.png'), 108 * k, 0, 'only', false]);
  }
  // iOS: the one app icon the project wants (its transparency is removed afterwards, as the App Store requires), and the launch picture.
  const IOS = path.join(__dirname, '../ios/App/App/Assets.xcassets'), ios = [];
  if (fs.existsSync(IOS)) {
    ios.push([path.join(IOS, 'AppIcon.appiconset/AppIcon-512@2x.png'), 1024, 0.36, 'full', false]);
    for (const n of ['splash-2732x2732.png', 'splash-2732x2732-1.png', 'splash-2732x2732-2.png']) ios.push([path.join(IOS, 'Splash.imageset', n), 2732, 0.07, 'full', false]);
  }
  for (const [file, size, ratio, back, round] of [...web, ...android, ...ios]) {
    const p = await b.newPage({ viewport: { width: size, height: size } });
    await p.setContent(`<body style="margin:0;background:transparent"><canvas id="c" width="${size}" height="${size}"></canvas></body>`);
    await p.evaluate(([s, ratio, back, round]) => {
      const g = document.getElementById('c').getContext('2d');
      if (round) { g.beginPath(); g.arc(s / 2, s / 2, s / 2, 0, 7); g.clip(); }
      if (back !== 'none') {
        const bg = g.createRadialGradient(s * 0.5, s * 0.45, 0, s * 0.5, s * 0.5, s * 0.78); bg.addColorStop(0, '#17234f'); bg.addColorStop(1, '#060918'); g.fillStyle = bg; g.fillRect(0, 0, s, s);
        let seed = 5; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
        for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(220,230,255,${0.2 + rnd() * 0.5})`; g.beginPath(); g.arc(rnd() * s, rnd() * s, s * (0.002 + rnd() * 0.004), 0, 7); g.fill(); }
      }
      if (back === 'only') return;
      const cx = s / 2, cy = s / 2, R = s * ratio, u = s * ratio / 0.36, K = 13; g.lineCap = 'round';
      g.strokeStyle = 'rgba(156,203,255,0.55)'; g.lineWidth = u * 0.006;
      for (let q = 0; q < 4; q++) { const a = q * Math.PI / 2; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R); g.stroke(); }
      g.shadowColor = 'rgba(242,200,121,0.55)'; g.shadowBlur = u * 0.02;
      for (let q = 0; q < 4; q++) { const a0 = q * Math.PI / 2 - Math.PI / 2, a1 = a0 + Math.PI / 2;
        for (let k = 1; k < K; k++) { const t = k / K; g.strokeStyle = k % 3 === 0 ? '#FBE3B0' : '#F2C879'; g.lineWidth = u * 0.0075; g.beginPath(); g.moveTo(cx + Math.cos(a0) * R * t, cy + Math.sin(a0) * R * t); g.lineTo(cx + Math.cos(a1) * R * (1 - t), cy + Math.sin(a1) * R * (1 - t)); g.stroke(); } }
      g.shadowBlur = u * 0.05; g.shadowColor = 'rgba(255,240,200,0.9)';
      for (let q = 0; q < 4; q++) { const a = q * Math.PI / 2; g.fillStyle = '#FFF6DC'; g.beginPath(); g.arc(cx + Math.cos(a) * R, cy + Math.sin(a) * R, u * 0.018, 0, 7); g.fill(); }
      g.fillStyle = '#FFFFFF'; g.beginPath(); g.arc(cx, cy, u * 0.026, 0, 7); g.fill();
    }, [size, ratio, back, round]);
    await p.locator('#c').screenshot({ path: file, omitBackground: true }); await p.close();
  }
  await b.close();
})();
