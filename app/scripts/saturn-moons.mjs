// Fetches Titan's position and velocity around Saturn from NASA JPL Horizons, every 120 days for ten years, and
// writes public/data/moons.json. The app follows the orbit from the nearest of these dates, so the file only needs
// regenerating when the last date gets close.   node scripts/saturn-moons.mjs [startYear]
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '../public/data/moons.json');
const UA = 'StarloomApp/0.1 (content build script)', y0 = +(process.argv[2] ?? new Date().getUTCFullYear());
const q = new URLSearchParams({ format: 'text', COMMAND: "'606'", OBJ_DATA: "'NO'", MAKE_EPHEM: "'YES'", EPHEM_TYPE: "'VECTORS'", CENTER: "'500@699'", REF_PLANE: "'FRAME'",
  START_TIME: `'${y0}-01-01'`, STOP_TIME: `'${y0 + 10}-06-01'`, STEP_SIZE: "'120 d'", VEC_TABLE: "'2'", CSV_FORMAT: "'YES'", OUT_UNITS: "'AU-D'" });
const url = 'https://ssd.jpl.nasa.gov/api/horizons.api?' + q;
let txt; try { const r = await fetch(url, { headers: { 'User-Agent': UA } }); if (!r.ok) throw new Error(String(r.status)); txt = await r.text(); }
catch { txt = execFileSync('curl', ['-fsS', '--max-time', '90', '-A', UA, url], { encoding: 'utf8' }); }
const body = txt.split('$$SOE')[1]?.split('$$EOE')[0]; if (!body) throw new Error('unexpected Horizons reply');
// each row: Julian day, calendar date, x, y, z (AU), vx, vy, vz (AU/day), relative to Saturn, in the J2000 equatorial frame
const rows = body.trim().split('\n').map(l => l.split(',').map(s => s.trim())).filter(c => c.length >= 8).map(c => [+c[0], ...c.slice(2, 8).map(Number)]);
if (rows.length < 10 || rows.some(r => r.some(v => !Number.isFinite(v)))) throw new Error('could not read the vectors');
fs.writeFileSync(OUT, JSON.stringify({ source: 'NASA JPL Horizons', saturn: { titan: rows } }));
console.log(`titan: ${rows.length} dates, JD ${rows[0][0]} to ${rows.at(-1)[0]}`);
