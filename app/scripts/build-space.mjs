// Builds the 3D star map that the flight to the stars uses: where each star is in space and how bright it really is.
// Source: the HYG database v4.0 by David Nash (astronexus), CC BY-SA 4.0, https://github.com/astronexus/HYG-Database.
// Its distances come from the Hipparcos parallaxes (new reduction, van Leeuwen 2007), plus Yale and Gliese for a few stars.
// Usage: node scripts/build-space.mjs [path to hygdata_v40.csv.gz]   (downloaded when no path is given)
//
// Output, public/data/space.bin, little-endian blocks in this order:
//   uint32 n, uint32 k                 number of stars; the first k are the ones the sky map lists (they carry an HIP number)
//   float32 x[n], y[n], z[n]           position in parsecs from the Sun, J2000 equatorial axes (x to RA 0h, y to RA 6h, z to the north pole)
//   int32 hip[k]                       Hipparcos number of the first k stars (0 for the Sun, which is star 0)
//   int16 absmag[n]                    absolute visual magnitude × 100
//   int8 ci[n]                         B−V colour index × 50
// and public/data/space-names.json: English names, by index, of the named stars that are not on the sky map.
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { fileURLToPath } from 'url';

const here = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(here, '../public/data/space.bin');
const URL_HYG = 'https://raw.githubusercontent.com/astronexus/HYG-Database/main/hyg/CURRENT/hygdata_v40.csv.gz';

const src = process.argv[2];
const gz = src ? fs.readFileSync(src) : Buffer.from(await (await fetch(URL_HYG)).arrayBuffer());
const text = zlib.gunzipSync(gz).toString('utf8');

// A small CSV reader: HYG quotes some fields, and none of them hold commas.
const lines = text.split(/\r?\n/).filter(Boolean), head = lines[0].split(',').map(s => s.replace(/"/g, ''));
const col = Object.fromEntries(head.map((h, i) => [h, i]));
const listed = new Set(JSON.parse(fs.readFileSync(path.join(here, '../public/data/stars.json'), 'utf8')).data.filter((_, i) => i % 5 === 4));

const rows = [];
for (let i = 1; i < lines.length; i++) {
  const f = lines[i].split(',').map(s => s.replace(/"/g, ''));
  const dist = +f[col.dist], hip = +f[col.hip] || 0, sun = f[col.proper] === 'Sol';
  // HYG marks a star without a usable parallax with a distance of 100000 pc.
  if (!sun && !(dist > 0 && dist < 99999)) continue;
  const ci = f[col.ci] === '' ? 0.65 : +f[col.ci];
  rows.push({ sun, hip, proper: f[col.proper], x: sun ? 0 : +f[col.x], y: sun ? 0 : +f[col.y], z: sun ? 0 : +f[col.z], abs: +f[col.absmag], ci, keep: sun || listed.has(hip) });
}
// The Sun first, then the stars the sky map lists (brightest first), then the rest by distance.
rows.sort((a, b) => (b.sun - a.sun) || (b.keep - a.keep) || (a.keep ? a.abs - b.abs : Math.hypot(a.x, a.y, a.z) - Math.hypot(b.x, b.y, b.z)));
const n = rows.length, k = rows.filter(r => r.keep).length;
const buf = Buffer.alloc(8 + n * 12 + k * 4 + n * 2 + n + 3);
let o = 0;
buf.writeUInt32LE(n, o); o += 4; buf.writeUInt32LE(k, o); o += 4;
for (const key of ['x', 'y', 'z']) for (const r of rows) { buf.writeFloatLE(r[key], o); o += 4; }
for (let i = 0; i < k; i++) { buf.writeInt32LE(rows[i].sun ? 0 : rows[i].hip, o); o += 4; }
for (const r of rows) { buf.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(r.abs * 100))), o); o += 2; }
for (const r of rows) { buf.writeInt8(Math.max(-128, Math.min(127, Math.round(r.ci * 50))), o); o += 1; }
fs.writeFileSync(OUT, buf.subarray(0, o));
// English names of stars the sky map does not list (too faint to see from Earth), by star index: Proxima Centauri, Barnard's Star…
const extra = {}; rows.forEach((r, i) => { if (!r.keep && r.proper) extra[i] = r.proper; });
fs.writeFileSync(path.join(path.dirname(OUT), 'space-names.json'), JSON.stringify(extra));

const missing = [...listed].filter(h => !rows.some(r => r.keep && r.hip === h)).length;
console.log(`space.bin: ${n} stars, ${k} of them on the sky map (${missing} sky-map stars have no usable distance), ${(o / 1024).toFixed(0)} KB`);
