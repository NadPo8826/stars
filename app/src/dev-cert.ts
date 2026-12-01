// Development page: renders one certificate look with sample data. dev-cert.html?style=charter&lang=he&case=photo
import '@fontsource/inter/latin-400.css'; import '@fontsource/inter/latin-500.css'; import '@fontsource/inter/latin-600.css'; import '@fontsource/marcellus/latin-400.css';
import '@fontsource/heebo/hebrew-400.css'; import '@fontsource/heebo/hebrew-500.css'; import '@fontsource/heebo/hebrew-600.css'; import '@fontsource/heebo/latin-400.css'; import '@fontsource/heebo/latin-500.css'; import '@fontsource/heebo/latin-600.css';
import '@fontsource/frank-ruhl-libre/hebrew-400.css'; import '@fontsource/frank-ruhl-libre/hebrew-500.css'; import '@fontsource/frank-ruhl-libre/latin-400.css'; import '@fontsource/frank-ruhl-libre/latin-500.css'; import '@fontsource/frank-ruhl-libre/hebrew-700.css'; import '@fontsource/frank-ruhl-libre/latin-700.css';
import '@fontsource/cormorant-garamond/latin-400.css'; import '@fontsource/cormorant-garamond/latin-500.css'; import '@fontsource/cormorant-garamond/latin-600.css';
import '@fontsource/cormorant-garamond/latin-400-italic.css'; import '@fontsource/cormorant-garamond/latin-500-italic.css'; import '@fontsource/cormorant-garamond/latin-600-italic.css';
import { loadCatalog } from './core/catalog';
import { drawCertificate, type CertData, type CertStyle } from './core/certificate';

const q = new URLSearchParams(location.search), style = (q.get('style') ?? 'charter') as CertStyle, he = q.get('lang') === 'he', kase = q.get('case') ?? 'plain';
function avatar() { const c = document.createElement('canvas'); c.width = c.height = 420; const g = c.getContext('2d')!; const bg = g.createLinearGradient(0, 0, 0, 420); bg.addColorStop(0, '#d9c2a8'); bg.addColorStop(1, '#b98f77'); g.fillStyle = bg; g.fillRect(0, 0, 420, 420);
  g.fillStyle = '#5a4034'; g.beginPath(); g.arc(210, 170, 80, 0, 7); g.fill(); g.beginPath(); g.ellipse(210, 410, 160, 150, 0, 0, 7); g.fill(); g.fillStyle = 'rgba(255,255,255,0.9)'; g.font = '600 24px sans-serif'; g.textAlign = 'center'; g.fillText('sample photo', 210, 396); return c.toDataURL('image/jpeg', 0.85); }
void (async () => {
  const cat = await loadCatalog();
  const en: CertData = { rtl: false, lang: 'en', title: 'Star Certificate', pre: 'This certifies that the star', real: 'Sirius · Alpha Canis Majoris', verb: 'is now called, in the Starloom sky,', name: 'Maya',
    message: 'For your tenth birthday. Look up and find it.', from: 'From Dad',
    facts: [{ label: 'Constellation', value: 'Canis Major' }, { label: 'Right ascension', value: '6h 45m' }, { label: 'Declination', value: '−16° 43′' }, { label: 'Brightness', value: '−1.4 mag' }],
    dateLabel: 'Date', date: 'December 1, 2026', noLabel: 'Certificate no.', no: 'SL-BMM8-7GFF', note: 'This name appears in the Starloom app only. It is not an official astronomical name.', year: 2026, cardinals: ['N', 'E', 'S', 'W'],
    chart: { ra: 101.287, dec: -16.716, radius: 24, target: { ra: 101.287, dec: -16.716 }, host: 'CMa' } };
  const hb: CertData = { rtl: true, lang: 'he', title: 'תעודת כוכב', pre: 'תעודה זו מאשרת כי הכוכב', real: 'ביטלג׳וז · α Orionis', verb: 'נקרא מעתה, בשמי Starloom,', name: 'נועה',
    message: 'כוכב משלך, שיאיר לך תמיד את הדרך.', from: 'מאת סבא וסבתא',
    facts: [{ label: 'קבוצת כוכבים', value: 'אוריון' }, { label: 'עלייה ישרה', value: '5h 55m' }, { label: 'נטייה', value: '⁦+7° 24′⁩' }, { label: 'בהירות', value: '0.5' }],
    dateLabel: 'תאריך', date: '1 בדצמבר 2026', noLabel: 'מספר תעודה', no: 'SL-G7CP-S7EF', note: 'השם מופיע באפליקציית Starloom בלבד. אין זה שם אסטרונומי רשמי.', year: 2026, cardinals: ['צ', 'מז', 'ד', 'מע'],
    chart: { ra: 88.793, dec: 7.407, radius: 24, target: { ra: 88.793, dec: 7.407 }, host: 'Ori' } };
  const d = he ? hb : en;
  if (kase === 'photo') d.photo = avatar();
  if (kase === 'long') { d.photo = avatar(); d.name = he ? 'אלכסנדרה-מרגריטה' : 'Alexandra-Margarethe'; d.message = he ? 'ליום ההולדת השמונה עשר שלך, כדי שתזכרי תמיד להרים את הראש ולחלום רחוק יותר ממה שנראה אפשרי היום.' : 'For your eighteenth birthday, so that you always remember to look up and to dream further than seems possible today, with all our love.'; }
  const c = await drawCertificate(style, d, cat, +(q.get('scale') ?? 1.5)); document.body.appendChild(c); (window as unknown as { done: boolean }).done = true;
})();
