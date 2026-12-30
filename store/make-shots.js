// Raw store screenshots: the real app at an iPhone 6.7" size (430 x 932 points at 3x = 1290 x 2796), in English and Hebrew.
// Needs the dev server (cd app && npx vite --port 5199) and Playwright. Usage:
//   node store/make-shots.js <out dir> [shot names, e.g. 2-object 5-time]
// SHOT_LANG=en (or he) takes one language only, so several can run side by side.
// The clock, the place and the weather are fixed, so the pictures come out the same every time. frame-shots.js then
// adds the captions.
const { chromium } = require('playwright');
const SHOTS = { '1-sky': 1, '2-object': 1, '3-tonight': 1, '4-tour': 1, '5-time': 1, '6-certificate': 1, '7-learn': 1, '8-night': 1 };
const CFG = {
  en: { locale: 'en-GB', tz: 'Europe/London', loc: { lat: 51.51, lon: -0.13, name: 'London', source: 'city' }, when: '2026-12-02T21:40:00', star: 'Emma’s Star', from: 'Grandma and Grandpa', msg: 'So you always know where to look.', tourStop: 1 },
  he: { locale: 'he-IL', tz: 'Asia/Jerusalem', loc: { lat: 32.08, lon: 34.78, name: 'תל אביב', source: 'city' }, when: '2026-12-02T21:40:00', star: 'הכוכב של נועה', from: 'סבא וסבתא', msg: 'שתמיד תדעי לאן להסתכל.' },
};
(async () => {
  const out = process.argv[2], only = process.argv.slice(3), b = await chromium.launch(), errs = [];
  for (const lang of (process.env.SHOT_LANG || 'en,he').split(',')) {
    if (only.length && !Object.keys(SHOTS).some(n => only.includes(n))) break;
    const c = CFG[lang], ctx = await b.newContext({ viewport: { width: 430, height: 932 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, locale: c.locale, timezoneId: c.tz, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' });
    await ctx.clock.install({ time: new Date(c.when) });
    // A clear night, so the forecast card looks the same on every run.
    await ctx.route('https://api.met.no/**', r => {
      const t0 = Math.floor(new Date(c.when).getTime() / 3600e3) * 3600e3, ts = [];
      for (let i = -2; i < 60; i++) { const k = i < 3 ? 34 - i * 4 : i < 9 ? 6 + (i * 5) % 9 : 18 + (i * 7) % 30; ts.push({ time: new Date(t0 + i * 3600e3).toISOString().replace('.000', ''), data: { instant: { details: { cloud_area_fraction: k } } } }); }
      r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ properties: { timeseries: ts } }) });
    });
    const p = await ctx.newPage(); p.on('pageerror', e => errs.push(lang + ': ' + e));
    await p.addInitScript(() => localStorage.setItem('starloom.tier', 'plus'));
    await p.goto('http://localhost:5199/?nosplash'); await ctx.clock.runFor(3000);
    await p.waitForFunction(() => window.app && window.app.getState().catalog && window.sky.current, null, { timeout: 30000 });
    const tick = async ms => { await ctx.clock.runFor(ms); await p.waitForTimeout(250); };
    const set = st => p.evaluate(st => window.app.setState(st), st);
    const fly = (id, fov, lift) => p.evaluate(([id, fov, lift]) => window.sky.current.flyTo(id, fov, lift), [id, fov, lift]);
    await set({ location: c.loc }); await tick(1500);

    const shots = {
      '1-sky': async () => { await fly('con:Ori', 62, -0.08); await tick(2500); await tick(2500); },
      '2-object': async () => { await set({ stack: [{ name: 'object', id: 'planet:saturn' }] }); await tick(2500); },
      '3-tonight': async () => { await set({ stack: [{ name: 'tonight' }] }); await tick(2500); },
      '4-tour': async () => {
        await set({ stack: [{ name: 'tonight' }] }); await tick(800); await p.click('.next-lesson'); await tick(3500); await tick(2500);
        // The stop that makes the best picture is not always the first one.
        for (let i = 0; i < (c.tourStop || 0); i++) { await p.click('.ov-tour button.primary'); await tick(3500); await tick(2000); }
        return () => p.click('.ov-tour .round[aria-label]');
      },
      '5-time': async () => {
        await fly('con:Tau', 75); await tick(2500); await set({ timePanel: true }); await tick(800);
        // A running time-lapse, a little over two and a half hours ahead: the panel steps aside and the sky shows through.
        await p.evaluate(() => window.app.setState({ clock: { real: Date.now(), sim: Date.now() + 2.6 * 3600e3, rate: 120 } })); await tick(1500); await tick(1500);
        return () => p.evaluate(() => window.app.setState({ timePanel: false, clock: { real: Date.now(), sim: Date.now(), rate: 1 } }));
      },
      '6-certificate': async () => {
        await p.evaluate(c => window.app.setState({ gifts: [{ gid: 'gshot', obj: 'star:91262', name: c.star, from: c.from, message: c.msg, at: Date.now() }], stack: [{ name: 'gift', gid: 'gshot' }] }), c);
        await tick(3000); await p.waitForFunction(() => !!document.querySelector('img.certpic'), null, { timeout: 20000 }).catch(() => console.log('no certificate picture')); await tick(800);
      },
      '7-learn': async () => { await set({ stack: [{ name: 'learn' }] }); await tick(2500); },
      // Night vision: the whole screen in red, with the Hero and the Queen overhead.
      '8-night': async () => { await fly('con:Per', 64, -0.06); await tick(2500); await set({ night: true }); await tick(2500); return () => set({ night: false }); },
    };
    for (const [name, run] of Object.entries(shots)) {
      if (only.length && !only.includes(name)) continue;
      const after = await run(); await p.screenshot({ path: `${out}/${lang}/${name}.png` }); console.log(lang, name);
      if (after) await after(); await set({ stack: [] }); await tick(600);
    }
    await ctx.close();
  }
  // The sky alone, wide, for Google Play's feature graphic: Orion in the middle, no buttons and no names.
  if (!only.length || only.includes('feature')) {
    const ctx = await b.newContext({ viewport: { width: 1700, height: 500 }, deviceScaleFactor: 2, locale: 'en-GB', timezoneId: 'Europe/London' });
    await ctx.clock.install({ time: new Date('2026-12-02T23:30:00') });
    const p = await ctx.newPage(); p.on('pageerror', e => errs.push('feature: ' + e));
    await p.goto('http://localhost:5199/dev-sky.html'); await ctx.clock.runFor(3000);
    await p.waitForFunction(() => window.app && window.app.getState().catalog && window.sky.current, null, { timeout: 30000 });
    await p.addStyleTag({ content: '.sky ~ *, .sky > :not(canvas), canvas.labels { display: none !important; }' });
    const tick = async ms => { await ctx.clock.runFor(ms); await p.waitForTimeout(250); };
    await p.evaluate(loc => window.app.setState({ location: loc }), CFG.en.loc); await tick(1500);
    await p.evaluate(() => window.sky.current.flyTo('con:Ori', 84, 0.14)); await tick(2500); await tick(2500);
    await p.screenshot({ path: `${out}/feature-sky.png` }); console.log('feature'); await ctx.close();
  }
  console.log('errors:', errs.length ? errs : 'none'); await b.close();
})();
