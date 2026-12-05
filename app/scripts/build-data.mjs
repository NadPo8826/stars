// Builds the compact sky catalogues the app loads at start-up.
// Sources (in ../data): d3-celestial (BSD-3) star/constellation/Messier data, Stellarium "modern" sky culture
// (constellation figures by Johan Meuris, Free Art License; anchors CC BY-SA).
// Usage: node scripts/build-data.mjs
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const here = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(here, '../../data');
const ART = path.join(here, '../../art');
const OUT = path.join(here, '../public/data');
const OUT_ART = path.join(here, '../public/art');
const J = f => JSON.parse(fs.readFileSync(path.join(SRC, f), 'utf8'));
const clean = s => (s || '').replace(/[‎‏  ]/g, ' ').replace(/\s+/g, ' ').trim();
const r = (v, n) => +v.toFixed(n);
const ra360 = v => r(((v % 360) + 360) % 360, 4);
const MAG_LIMIT = 6.5;
const NOT_LANG = new Set(['name', 'bayer', 'flam', 'var', 'hd', 'gl', 'hip', 'c', 'desig', 'gliese', 'gen', 'rank', 'display', 'sym', 'map', 'ring', 'trajectory', 'H', 'elements', 'id']);
fs.mkdirSync(OUT, { recursive: true }); fs.mkdirSync(OUT_ART, { recursive: true });

// ---- stars
const all = J('stars.8.json').features;
const byHip = new Map(all.map(f => [f.id, f]));
const stars = all.filter(f => f.properties.mag <= MAG_LIMIT).sort((a, b) => a.properties.mag - b.properties.mag);
const flat = [];
for (const f of stars) flat.push(ra360(f.geometry.coordinates[0]), r(f.geometry.coordinates[1], 4), r(f.properties.mag, 2), r(+f.properties.bv || 0.6, 2), f.id);
fs.writeFileSync(path.join(OUT, 'stars.json'), JSON.stringify({ count: stars.length, fields: ['ra', 'dec', 'mag', 'bv', 'hip'], data: flat }));

// ---- fainter stars (magnitude 6.5 to 8), shown only when zoomed in. Scenery only, so a compact binary file:
// right ascension (uint16 over 360°), declination (int16 over ±90°), magnitude above 6.5 in hundredths (uint8), colour index × 50 (int8), each as one block.
const DEEP_LIMIT = 8.0;
{
  const deep = all.filter(f => f.properties.mag > MAG_LIMIT && f.properties.mag <= DEEP_LIMIT).sort((a, b) => a.properties.mag - b.properties.mag), n = deep.length;
  const buf = new ArrayBuffer(n * 6), ra = new Uint16Array(buf, 0, n), dec = new Int16Array(buf, n * 2, n), mag = new Uint8Array(buf, n * 4, n), bv = new Int8Array(buf, n * 5, n);
  deep.forEach((f, i) => {
    ra[i] = Math.min(65535, Math.round(ra360(f.geometry.coordinates[0]) / 360 * 65536)); dec[i] = Math.round(f.geometry.coordinates[1] / 90 * 32767);
    mag[i] = Math.round((f.properties.mag - MAG_LIMIT) * 100); bv[i] = Math.max(-127, Math.min(127, Math.round((+f.properties.bv || 0.6) * 50)));
  });
  fs.writeFileSync(path.join(OUT, 'stars-deep.bin'), Buffer.from(buf));
  console.log(`deep stars ${n} (${(n * 6 / 1024).toFixed(0)} KB)`);
}

// ---- star names (proper names in every language the source has, plus Bayer/Flamsteed designations)
const sn = J('starnames.json'), names = {};
for (const f of stars) {
  const s = sn[f.id]; if (!s) continue;
  const proper = clean(s.name), b = clean(s.bayer), fl = clean(s.flam);
  if (!proper && !(f.properties.mag <= 5.2 && (b || fl))) continue;
  const e = { c: s.c || '' }; if (b) e.b = b; if (fl) e.f = fl;
  if (proper) { e.n = { en: proper }; for (const [k, v] of Object.entries(s)) if (!NOT_LANG.has(k) && clean(v)) e.n[k] = clean(v); }
  names[f.id] = e;
}
for (const v of Object.values(names)) if (v.n?.he) v.n.he = v.n.he.replace(/^או /, '').replace(/^ומינטקה$/, 'מינטקה');
// Hebrew punctuation in names: geresh and maqaf, as the rest of the app's Hebrew uses
const heMarks = t => t.replace(/(?<=[\u05d0-\u05ea])'/g, '\u05f3').replace(/(?<=[\u05d0-\u05ea])-(?=[\u05d0-\u05ea])/g, '\u05be');
for (const v of Object.values(names)) if (v.n?.he) v.n.he = heMarks(v.n.he);
for (const v of Object.values(names)) if (v.n?.en === 'Kochab') v.n.he = 'קוכב';   // the source has the ordinary word for "star"   // a stray "or" in the source list
// Zeta Centauri: the source calls it Alnair, which is officially Alpha Gruis; its IAU name since 2024 is Leepwal
if (names['68002']?.n) Object.assign(names['68002'].n, { en: 'Leepwal', he: 'ליפוואל' });
// Names checked against the IAU's list of approved star names: see star-name-fixes.json
const fix = JSON.parse(fs.readFileSync(path.join(here, 'star-name-fixes.json'), 'utf8'));
for (const [hip, [en, he]] of Object.entries(fix.rename)) if (names[hip]) names[hip].n = he ? { en, he } : { en };
for (const hip of fix.unname) if (names[hip]) delete names[hip].n;
for (const [hip, he] of Object.entries(fix.he)) if (names[hip]?.n) names[hip].n.he = he;
for (const [hip, b] of Object.entries(fix.bayer)) if (names[hip]) names[hip].b = b;
fs.writeFileSync(path.join(OUT, 'starnames.json'), JSON.stringify(names));

// ---- constellations: names, label position, stick figure, artwork anchors
// `la` holds the official IAU spelling ("Canis Major"), not classical Latin ("Canis Maior").
const stel = Object.fromEntries(J('stel.json').constellations.map(c => [c.id.split(' ').pop(), c]));
const cons = {};
for (const f of J('constellations.json').features) {
  const p = f.properties, c = cons[f.id] || (cons[f.id] = { id: f.id, n: {}, rank: +p.rank || 3, c: [ra360(f.geometry.coordinates[0]), r(f.geometry.coordinates[1], 3)], lines: [], art: null });
  if (!Object.keys(c.n).length) { c.n.la = clean(p.name || p.la); for (const [k, v] of Object.entries(p)) if (!NOT_LANG.has(k) && k !== 'la' && clean(v)) c.n[k] = clean(v).replace(/ (Caput|Cauda)$/, ''); }
}
for (const f of J('constellations.lines.json').features) {
  const c = cons[f.id]; if (!c) continue;
  for (const line of f.geometry.coordinates) c.lines.push(line.flatMap(pt => [ra360(pt[0]), r(pt[1], 3)]));
}
let artCount = 0;
for (const c of Object.values(cons)) {
  const s = stel[c.id]; if (!s) continue;
  if (s.common_name?.english) c.common = { en: s.common_name.english };
  if (!s.image) continue;
  const a = s.image.anchors.map(an => { const st = byHip.get(an.hip); return st ? [an.pos[0], an.pos[1], ra360(st.geometry.coordinates[0]), r(st.geometry.coordinates[1], 4)] : null; });
  if (a.some(x => !x)) { console.warn('missing anchor star for', c.id); continue; }
  const file = path.basename(s.image.file);
  fs.copyFileSync(path.join(ART, file), path.join(OUT_ART, file));
  c.art = { f: file, w: s.image.size[0], h: s.image.size[1], a }; artCount++;
}
// The source names the Bears after the Dippers, which are only the star patterns inside them.
if (cons.UMa?.n) cons.UMa.n.en = 'Great Bear'; if (cons.UMi?.n) cons.UMi.n.en = 'Little Bear';
for (const c of Object.values(cons)) if (c.n?.he) c.n.he = c.n.he.replace(/(?<=[\u05d0-\u05ea])'/g, '\u05f3');
for (const c of Object.values(cons)) if (c.n?.he === 'נחש מים/N') c.n.he = 'נחש המים'; if (cons.TrA?.n) cons.TrA.n.he = 'המשולש הדרומי';   // a stray marker in the source list
fs.writeFileSync(path.join(OUT, 'constellations.json'), JSON.stringify(Object.values(cons)));

// ---- deep-sky objects (Messier catalogue)
const KIND = { g: 'galaxy', s: 'galaxy', s0: 'galaxy', sd: 'galaxy', e: 'galaxy', i: 'galaxy', gg: 'galaxy', oc: 'openCluster', gc: 'globular', pn: 'planetaryNebula', snr: 'supernovaRemnant', bn: 'nebula', en: 'nebula', rn: 'nebula', dn: 'nebula', sfr: 'nebula', dss: 'openCluster', pos: 'openCluster' };
const dsos = J('messier.json').features.map(f => ({ id: f.id, ngc: clean(f.properties.desig), alt: clean(f.properties.alt), kind: KIND[f.properties.type] || 'nebula', mag: f.properties.mag, dim: f.properties.dim, ra: ra360(f.geometry.coordinates[0]), dec: r(f.geometry.coordinates[1], 3) }));
// showpieces outside the Messier list (Magellanic Clouds, Omega Centauri, Hyades, Carina Nebula, ...): scripts/extra-dsos.json
dsos.push(...JSON.parse(fs.readFileSync(new URL('./extra-dsos.json', import.meta.url), 'utf8')));
fs.writeFileSync(path.join(OUT, 'dsos.json'), JSON.stringify(dsos));

// ---- solar-system body names in every language the source has
const pl = J('planets.json'), KEY = { sol: 'sun', lun: 'moon', mer: 'mercury', ven: 'venus', mar: 'mars', jup: 'jupiter', sat: 'saturn', ura: 'uranus', nep: 'neptune', plu: 'pluto' }, bodies = {};
for (const [k, id] of Object.entries(KEY)) { const p = pl[k]; if (!p) continue; bodies[id] = { n: { en: clean(p.name || p.en) } }; for (const [lk, v] of Object.entries(p)) if (!NOT_LANG.has(lk) && typeof v === 'string' && clean(v)) bodies[id].n[lk] = clean(v); }
fs.writeFileSync(path.join(OUT, 'bodies.json'), JSON.stringify(bodies));

const kb = f => (fs.statSync(path.join(OUT, f)).size / 1024).toFixed(0) + ' KB';
console.log(`stars ${stars.length} (${kb('stars.json')}), named/designated ${Object.keys(names).length} (${kb('starnames.json')}), constellations ${Object.keys(cons).length} with art ${artCount} (${kb('constellations.json')}), dsos ${dsos.length}, bodies ${Object.keys(bodies).join(',')}`);
