// Turns the raw screenshots from make-shots.js into store pictures: a caption over the screen in a thin phone frame,
// at the App Store size (1290 x 2796) and the Google Play size (1080 x 2160), plus Google Play's 1024 x 500 feature
// graphic. Usage:  node store/frame-shots.js <raw dir> [shot names]   (writes into store/screenshots)
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const only = process.argv.slice(3), raw = path.resolve(process.argv[2]), out = path.join(__dirname, 'screenshots'), fonts = path.join(__dirname, '../app/node_modules/@fontsource');
const b64 = f => fs.readFileSync(f).toString('base64');
const face = (family, pkg, file, weight) => `@font-face{font-family:'${family}';font-weight:${weight};src:url(data:font/woff2;base64,${b64(path.join(fonts, pkg, 'files', file))}) format('woff2')}`;
const FONTS = [
  face('Marcellus', 'marcellus', 'marcellus-latin-400-normal.woff2', 400),
  face('Inter', 'inter', 'inter-latin-400-normal.woff2', 400),
  face('Frank Ruhl Libre', 'frank-ruhl-libre', 'frank-ruhl-libre-hebrew-500-normal.woff2', 500),
  face('Heebo', 'heebo', 'heebo-hebrew-400-normal.woff2', 400),
].join('\n');

const CAPTIONS = {
  en: {
    '1-sky': ['Point your phone at the sky', 'Stars, planets and constellations, right where they are'],
    '2-object': ['Every light has a story', 'Facts, photographs and a full article for every object'],
    '3-tonight': ['Know what to look for tonight', 'The planets, the Moon and a stargazing forecast'],
    '4-tour': ['A guided tour of tonight’s sky', 'The best sights, one by one, read aloud if you like'],
    '5-time': ['Travel through time', 'The sky on any night, past or future'],
    '6-certificate': ['Name a star', 'A gift with a personal certificate, for someone you love'],
    '7-learn': ['Get to know the sky', 'Short lessons, myths and legends'],
    '8-night': ['Easy on your eyes in the dark', 'A red night mode that keeps your night vision'],
    feature: 'Every star in the sky, and its story',
  },
  he: {
    '1-sky': ['כוונו את הטלפון אל השמיים', 'כוכבים, כוכבי לכת וקבוצות כוכבים, בדיוק במקומם'],
    '2-object': ['לכל נקודת אור יש סיפור', 'נתונים, תמונות וערך מלא על כל עצם'],
    '3-tonight': ['מה רואים הלילה', 'כוכבי הלכת, הירח ותחזית תנאי הצפייה'],
    '4-tour': ['סיור מודרך בשמי הלילה', 'הדברים הכי יפים, אחד אחד, גם בהקראה'],
    '5-time': ['מסע בזמן', 'השמיים בכל לילה, בעבר או בעתיד'],
    '6-certificate': ['תנו שם לכוכב', 'מתנה עם תעודה אישית, למי שאוהבים'],
    '7-learn': ['להכיר את השמיים', 'שיעורים קצרים, מיתוסים ואגדות'],
    '8-night': ['לא מסנוור בחושך', 'מצב לילה אדום ששומר על ראיית הלילה'],
    feature: 'כל כוכב בשמיים, עם הסיפור שלו',
  },
};
const SIZES = { apple: [1290, 2796], play: [1080, 2160] };

// A fixed scatter of faint stars for the background (the same on every run).
function stars(W, H, n) {
  let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647, dots = [];
  for (let i = 0; i < n; i++) { const r = 0.6 + rnd() * rnd() * 2.6; dots.push(`<circle cx="${(rnd() * W).toFixed(1)}" cy="${(rnd() * H).toFixed(1)}" r="${(r * W / 1290).toFixed(2)}" fill="#DCE6FF" opacity="${(0.18 + rnd() * 0.5).toFixed(2)}"/>`); }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" style="position:absolute;inset:0">${dots.join('')}</svg>`;
}
const BASE = `${FONTS}
*{box-sizing:border-box;margin:0}
body{position:relative;overflow:hidden;color:#EEF2FF;background:radial-gradient(120% 60% at 50% 0%,#1B2757 0%,#0B1230 46%,#060918 100%)}
.en h1,.en .word{font-family:'Marcellus',serif;font-weight:400}.en p{font-family:'Inter',sans-serif}
.he h1{font-family:'Frank Ruhl Libre',serif;font-weight:500}.he p{font-family:'Heebo',sans-serif}
h1{color:#F2C879;text-wrap:balance}p{color:#C9D2F5;text-wrap:balance}`;

function shotPage(lang, name, W, H) {
  const [title, sub] = CAPTIONS[lang][name], u = W / 1290, capTop = Math.round(118 * u), gap = Math.round(64 * u);
  // The phone fills what is left under the caption, keeping the screen's own proportions.
  const capH = Math.round((lang === 'he' ? 400 : 420) * u), side = Math.round(26 * u), availH = H - capTop - capH - gap - Math.round(50 * u);
  const pw = Math.min(Math.round(W * 0.83), Math.round(availH * 430 / 932)), ph = Math.round(pw * 932 / 430), rad = Math.round(pw * 0.115), bez = Math.round(14 * u);
  return `<!doctype html><html lang="${lang}" dir="${lang === 'he' ? 'rtl' : 'ltr'}"><meta charset="utf-8"><style>${BASE}
body{width:${W}px;height:${H}px}
.cap{position:absolute;top:${capTop}px;left:${Math.round(70 * u)}px;right:${Math.round(70 * u)}px;height:${capH}px;display:flex;flex-direction:column;justify-content:center;gap:${Math.round(26 * u)}px;text-align:center}
h1{font-size:${Math.round((lang === 'he' ? 112 : 104) * u)}px;line-height:1.1;letter-spacing:${lang === 'he' ? '0' : '0.01em'}}
p{font-size:${Math.round(44 * u)}px;line-height:1.3}
.phone{position:absolute;left:50%;top:${capTop + capH + gap}px;width:${pw + 2 * bez}px;height:${ph + 2 * bez}px;margin-left:${-(pw + 2 * bez) / 2}px;padding:${bez}px;border-radius:${rad + bez}px;background:#05070F;box-shadow:0 0 0 ${Math.max(2, Math.round(3 * u))}px rgba(170,195,255,.34),0 ${Math.round(40 * u)}px ${Math.round(140 * u)}px rgba(0,0,0,.6),0 0 ${Math.round(190 * u)}px rgba(242,200,121,.13)}
.phone img{display:block;width:${pw}px;height:${ph}px;border-radius:${rad}px}
</style><body class="${lang}">${stars(W, H, 150)}
<div class="cap"><h1>${title}</h1><p>${sub}</p></div>
<div class="phone"><img src="data:image/png;base64,${b64(path.join(raw, lang, name + '.png'))}"></div></body></html>`;
}

function featurePage(lang) {
  // The same layout in both languages (the wordmark is Latin either way); the Hebrew line sits flush with its right end.
  const W = 1024, H = 500, he = lang === 'he';
  return `<!doctype html><html lang="${lang}" dir="ltr"><meta charset="utf-8"><style>${BASE}
body{width:${W}px;height:${H}px}
.sky{position:absolute;top:0;left:-56px;height:500px;width:1700px;background:url(data:image/png;base64,${b64(path.join(raw, 'feature-sky.png'))}) 0 0/1700px 500px}
.shade{position:absolute;inset:0;background:linear-gradient(90deg,rgba(6,9,24,.96) 0%,rgba(6,9,24,.86) 40%,rgba(6,9,24,0) 72%)}
.txt{position:absolute;top:0;bottom:0;left:64px;display:flex;flex-direction:column;justify-content:center;gap:22px;align-items:${he ? 'flex-end' : 'flex-start'}}
.brand{display:flex;align-items:center;gap:22px}
.brand img{width:96px;height:96px;border-radius:22px;box-shadow:0 0 0 1px rgba(242,200,121,.35),0 10px 40px rgba(0,0,0,.6)}
.word{font-family:'Marcellus',serif;font-size:58px;letter-spacing:.2em;margin-right:-.2em;color:#F6D696}
p{font-size:${he ? 36 : 33}px;line-height:1.3;color:#E8ECFF;direction:${he ? 'rtl' : 'ltr'}}
</style><body class="${lang}"><div class="sky"></div><div class="shade"></div>
<div class="txt"><div class="brand"><img src="data:image/png;base64,${b64(path.join(__dirname, '../app/public/icon-512.png'))}"><span class="word">STARLOOM</span></div><p>${CAPTIONS[lang].feature}</p></div></body></html>`;
}

(async () => {
  const b = await chromium.launch(), page = await b.newPage();
  const render = async (html, W, H, file) => { await page.setViewportSize({ width: W, height: H }); await page.setContent(html); await page.evaluate(() => document.fonts.ready); await page.screenshot({ path: file, type: 'jpeg', quality: 92 }); };
  for (const [store, [W, H]] of Object.entries(SIZES)) for (const lang of ['en', 'he']) {
    fs.mkdirSync(path.join(out, store, lang), { recursive: true });
    for (const name of Object.keys(CAPTIONS[lang])) if (name !== 'feature' && (!only.length || only.includes(name))) await render(shotPage(lang, name, W, H), W, H, path.join(out, store, lang, name + '.jpg'));
    console.log(store, lang);
  }
  if (!only.length || only.includes('feature')) for (const lang of ['en', 'he']) await render(featurePage(lang), 1024, 500, path.join(out, 'play', `feature-${lang}.jpg`));
  await b.close();
})();
