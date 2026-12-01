// The star certificate, drawn on a canvas so it can be saved and shared as a picture.
// Four looks share the same building blocks: a real chart of the sky around the object, engraved borders,
// a seal, and the formal wording. All coordinates are in a 1080×1350 design space, scaled up for sharpness.
import type { Catalog } from './catalog';

export type CertStyle = 'charter' | 'midnight' | 'atlas' | 'modern';
export const CERT_STYLES: CertStyle[] = ['charter', 'midnight', 'atlas', 'modern'];

export interface ChartSpec {
  /** Chart centre and radius, degrees. */
  ra: number; dec: number; radius: number;
  /** The marked object (null for a constellation, where `host` is highlighted instead). */
  target: { ra: number; dec: number } | null;
  /** Constellation abbreviation drawn with stronger lines. */
  host?: string;
}
export interface CertData {
  rtl: boolean; lang: string;
  title: string; pre: string; real: string; verb: string; name: string;
  message: string; from: string;
  facts: { label: string; value: string }[];
  dateLabel: string; date: string; noLabel: string; no: string; note: string;
  year: number; cardinals: [string, string, string, string];   // N, E, S, W
  photo?: string;
  chart: ChartSpec;
}

const W = 1080, H = 1350, TAU = Math.PI * 2, DEG = Math.PI / 180;
const GOLD_INK = '#a67c2e';
type Ctx = CanvasRenderingContext2D;

/** Fonts the certificate uses; they must be loaded before drawing on a canvas. */
export async function loadCertFonts(sample: string) {
  const specs = ["400 20px 'Cormorant Garamond'", "500 20px 'Cormorant Garamond'", "600 20px 'Cormorant Garamond'", "italic 400 20px 'Cormorant Garamond'", "italic 500 20px 'Cormorant Garamond'", "italic 600 20px 'Cormorant Garamond'",
    "400 20px 'Marcellus'", "400 20px 'Inter'", "500 20px 'Inter'", "600 20px 'Inter'", "400 20px 'Frank Ruhl Libre'", "500 20px 'Frank Ruhl Libre'", "700 20px 'Frank Ruhl Libre'", "400 20px 'Heebo'", "500 20px 'Heebo'", "600 20px 'Heebo'"];
  try { await Promise.all(specs.map(s => document.fonts.load(s, sample + ' Starloom אבג'))); } catch { /* draw with fallbacks */ }
}

// ---------------------------------------------------------------------------------------------------------------
// small drawing toolkit

function seeded(seed: number) { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647; }
const roman = (n: number) => { const m: [number, string][] = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']]; let o = ''; for (const [v, s] of m) while (n >= v) { o += s; n -= v; } return o; };
const hasRtl = (s: string) => /[֐-ࣿ]/.test(s);

class Pen {
  serif: string; caps: string; sans: string; k: number;
  constructor(public x: Ctx, public d: CertData, public S: number) {
    // Hebrew (and other right-to-left scripts) use one serif for everything, slightly smaller: it has a taller body.
    this.serif = d.rtl ? `'Frank Ruhl Libre', Georgia, serif` : `'Cormorant Garamond', 'Frank Ruhl Libre', Georgia, serif`;
    this.caps = d.rtl ? `'Frank Ruhl Libre', Georgia, serif` : `'Marcellus', Georgia, serif`;
    this.sans = d.rtl ? `'Heebo', system-ui, sans-serif` : `'Inter', system-ui, sans-serif`;
    this.k = d.rtl ? 0.84 : 1;
  }
  /** Font for values (dates, numbers, coordinates): lining figures read as more formal than old-style ones. */
  val(size: number) { return this.d.rtl ? this.f(500, size) : `400 ${Math.round(size * 0.84 * 10) / 10}px 'Marcellus', Georgia, serif`; }
  /** Mirrors an x coordinate for right-to-left layouts. */
  mx(v: number) { return this.d.rtl ? W - v : v; }
  f(weight: number | string, size: number, family = this.serif, italic = false) { if (this.d.rtl && weight === 600 && family !== this.sans) weight = 500;
    return `${italic && !this.d.rtl ? 'italic ' : ''}${weight} ${Math.round(size * (family === this.sans ? (this.d.rtl ? 1.2 : 1) : this.k) * 10) / 10}px ${family}`; }
  text(s: string, px: number, y: number, font: string, color: string | CanvasGradient, align: CanvasTextAlign = 'center', maxW?: number) {
    const x = this.x; x.font = font; x.fillStyle = color; x.textAlign = align;
    if (hasRtl(s)) x.direction = this.d.rtl ? 'rtl' : 'ltr'; else { x.direction = 'ltr'; s = s.replace(/[\u2066-\u2069]/g, ''); }
    if (maxW) x.fillText(s, px, y, maxW); else x.fillText(s, px, y);
  }
  width(s: string, font: string) { this.x.font = font; return this.x.measureText(s).width; }
  /** Letter-spaced text (drawn glyph by glyph so it works in every browser). Right-to-left text is drawn plain. */
  tracked(s: string, px: number, y: number, font: string, color: string | CanvasGradient, gap: number, align: 'center' | 'left' | 'right' = 'center') {
    const x = this.x;
    if (hasRtl(s)) { this.text(s, px, y, font, color, align === 'left' ? 'left' : align === 'right' ? 'right' : 'center'); return; }
    x.font = font; x.fillStyle = color; x.direction = 'ltr'; x.textAlign = 'left';
    const ws = [...s].map(ch => x.measureText(ch).width), total = ws.reduce((a, b) => a + b, 0) + gap * (ws.length - 1);
    let cx = align === 'center' ? px - total / 2 : align === 'right' ? px - total : px;
    [...s].forEach((ch, i) => { x.fillText(ch, cx, y); cx += ws[i] + gap; });
  }
  trackedWidth(s: string, font: string, gap: number) { if (hasRtl(s)) return this.width(s, font); this.x.font = font; return [...s].reduce((a, ch) => a + this.x.measureText(ch).width + gap, -gap); }
  wrap(s: string, font: string, maxW: number) {
    this.x.font = font; const rows: string[] = []; let row = '';
    for (const w of s.trim().split(/\s+/).filter(Boolean)) { if (row && this.x.measureText(row + ' ' + w).width > maxW) { rows.push(row); row = w; } else row = row ? row + ' ' + w : w; }
    if (row) rows.push(row); return rows;
  }
  /** Wraps like `wrap`, then evens out the line lengths so no line is left with a single word. */
  balanced(s: string, font: string, maxW: number) {
    const rows = this.wrap(s, font, maxW); if (rows.length < 2) return rows; let lo = maxW * 0.45, hi = maxW, best = rows;
    for (let i = 0; i < 9; i++) { const mid = (lo + hi) / 2, r = this.wrap(s, font, mid); if (r.length <= rows.length) { best = r; hi = mid; } else lo = mid; }
    return best;
  }
  /** Largest size (down to `min`) at which `s` fits in `maxW`. */
  fit(s: string, mk: (size: number) => string, max: number, min: number, maxW: number) { let size = max; while (size > min && this.width(s, mk(size)) > maxW) size -= 2; return size; }
  line(x0: number, y0: number, x1: number, y1: number, color: string | CanvasGradient, lw = 1) { const x = this.x; x.strokeStyle = color; x.lineWidth = lw; x.beginPath(); x.moveTo(x0, y0); x.lineTo(x1, y1); x.stroke(); }
  /** Horizontal rule that fades at both ends, with a small diamond in the middle. */
  ornament(cx: number, y: number, half: number, color: string, diamond = true) {
    const x = this.x, g = x.createLinearGradient(cx - half, 0, cx + half, 0); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.5, color); g.addColorStop(1, 'rgba(0,0,0,0)');
    const gapW = diamond ? 16 : 0; this.line(cx - half, y, cx - gapW, y, g, 1.2); this.line(cx + gapW, y, cx + half, y, g, 1.2);
    if (diamond) { x.fillStyle = color; x.beginPath(); x.moveTo(cx, y - 6); x.lineTo(cx + 6, y); x.lineTo(cx, y + 6); x.lineTo(cx - 6, y); x.closePath(); x.fill();
      for (const sx of [-1, 1]) { x.beginPath(); x.arc(cx + sx * 24, y, 1.8, 0, TAU); x.fill(); } }
  }
  /** Four-point star (the Starloom mark) as a solid shape. */
  starPath(cx: number, cy: number, R: number, waist = 0.16) { const x = this.x; x.beginPath(); for (let q = 0; q < 4; q++) { const a = q * Math.PI / 2 - Math.PI / 2, b = a + Math.PI / 4, c = a + Math.PI / 2;
    if (!q) x.moveTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R); x.quadraticCurveTo(cx + Math.cos(b) * R * waist, cy + Math.sin(b) * R * waist, cx + Math.cos(c) * R, cy + Math.sin(c) * R); } x.closePath(); }
  /** The Starloom mark woven from threads. */
  mark(cx: number, cy: number, R: number, color: string | CanvasGradient, lw = 1.1, dots = '#fff6dc') {
    const x = this.x, K = 13; x.strokeStyle = color; x.lineWidth = lw;
    for (let q = 0; q < 4; q++) { const a0 = q * Math.PI / 2 - Math.PI / 2, a1 = a0 + Math.PI / 2; for (let k = 1; k < K; k++) { const t = k / K; x.beginPath(); x.moveTo(cx + Math.cos(a0) * R * t, cy + Math.sin(a0) * R * t); x.lineTo(cx + Math.cos(a1) * R * (1 - t), cy + Math.sin(a1) * R * (1 - t)); x.stroke(); } }
    x.fillStyle = dots; for (let q = 0; q < 4; q++) { x.beginPath(); x.arc(cx + Math.cos(q * Math.PI / 2) * R, cy + Math.sin(q * Math.PI / 2) * R, R * 0.05, 0, TAU); x.fill(); }
  }
  /** Text set on a circle, reading clockwise, spread evenly over the whole circle. */
  ringText(s: string, cx: number, cy: number, r: number, font: string, color: string) {
    const x = this.x; x.font = font; x.fillStyle = color; x.textAlign = 'center'; x.direction = 'ltr'; const chars = [...s], ws = chars.map(ch => x.measureText(ch).width), total = ws.reduce((a, b) => a + b, 0);
    let acc = 0; chars.forEach((ch, i) => { const a = -Math.PI / 2 + (acc + ws[i] / 2) / total * TAU; acc += ws[i]; x.save(); x.translate(cx + Math.cos(a) * r, cy + Math.sin(a) * r); x.rotate(a + Math.PI / 2); x.fillText(ch, 0, 0); x.restore(); });
  }
  noise(alpha: number, seed = 7, dark = true) {
    const x = this.x, n = 240, c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d')!, im = g.createImageData(n, n), rnd = seeded(seed);
    for (let i = 0; i < n * n; i++) { const v = rnd(); im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = dark ? (v < 0.5 ? 0 : 255) : 255; im.data[i * 4 + 3] = Math.abs(v - 0.5) * 2 * 255 * alpha; }
    g.putImageData(im, 0, 0); x.save(); x.fillStyle = x.createPattern(c, 'repeat')!; x.fillRect(0, 0, W, H); x.restore();
  }
  foil(y0: number, y1: number) { const g = this.x.createLinearGradient(0, y0, 0, y1); g.addColorStop(0, '#fbeab5'); g.addColorStop(0.35, '#e9c56f'); g.addColorStop(0.62, '#c2913a'); g.addColorStop(0.8, '#e6c06a'); g.addColorStop(1, '#f7e3a4'); return g; }
  foilAcross() { const g = this.x.createLinearGradient(0, 0, W, H); const stops = ['#b98a34', '#f6e2a0', '#c99a41', '#fbecb9', '#b3842f', '#f3dc97', '#c2913a']; stops.forEach((c, i) => g.addColorStop(i / (stops.length - 1), c)); return g; }
}

/** A closed rounded-rectangle path that can be walked by distance, with outward normals. */
function roundRect(x0: number, y0: number, w: number, h: number, r: number) {
  const sw = w - 2 * r, sh = h - 2 * r, q = Math.PI * r / 2, L = 2 * sw + 2 * sh + 4 * q;
  const at = (s: number): [number, number, number, number] => {
    s = ((s % L) + L) % L;
    if (s < sw) return [x0 + r + s, y0, 0, -1]; s -= sw;
    if (s < q) { const a = -Math.PI / 2 + s / r; return [x0 + w - r + Math.cos(a) * r, y0 + r + Math.sin(a) * r, Math.cos(a), Math.sin(a)]; } s -= q;
    if (s < sh) return [x0 + w, y0 + r + s, 1, 0]; s -= sh;
    if (s < q) { const a = s / r; return [x0 + w - r + Math.cos(a) * r, y0 + h - r + Math.sin(a) * r, Math.cos(a), Math.sin(a)]; } s -= q;
    if (s < sw) return [x0 + w - r - s, y0 + h, 0, 1]; s -= sw;
    if (s < q) { const a = Math.PI / 2 + s / r; return [x0 + r + Math.cos(a) * r, y0 + h - r + Math.sin(a) * r, Math.cos(a), Math.sin(a)]; } s -= q;
    if (s < sh) return [x0, y0 + h - r - s, -1, 0]; s -= sh;
    const a = Math.PI + s / r; return [x0 + r + Math.cos(a) * r, y0 + r + Math.sin(a) * r, Math.cos(a), Math.sin(a)];
  };
  return { L, at };
}
/** Banknote-style woven band along a rounded rectangle. */
function guilloche(x: Ctx, inset: number, radius: number, amp: number, waves: number, strands: number, color: string | CanvasGradient, lw: number, alpha = 1, second = 0) {
  const p = roundRect(inset, inset, W - 2 * inset, H - 2 * inset, radius), N = Math.ceil(p.L / 1.2);
  x.save(); x.strokeStyle = color; x.lineWidth = lw; x.globalAlpha = alpha;
  for (let j = 0; j < strands; j++) { const ph = j / strands * TAU; x.beginPath();
    for (let i = 0; i <= N; i++) { const a = TAU * waves * i / N + ph, off = amp * (Math.sin(a) * (1 - second) + Math.sin(a * 3 + ph) * second), [px, py, nx, ny] = p.at(i / N * p.L); if (i) x.lineTo(px + nx * off, py + ny * off); else x.moveTo(px + nx * off, py + ny * off); }
    x.stroke(); }
  x.restore();
}
function frame(x: Ctx, inset: number, radius: number, color: string | CanvasGradient, lw: number, alpha = 1) {
  x.save(); x.globalAlpha = alpha; x.strokeStyle = color; x.lineWidth = lw; x.beginPath(); x.roundRect(inset, inset, W - 2 * inset, H - 2 * inset, radius); x.stroke(); x.restore();
}
/** Spirograph rosette: `layers` phase-shifted rose curves. */
function rosette(x: Ctx, cx: number, cy: number, R: number, petals: number, layers: number, color: string | CanvasGradient, lw: number, alpha: number, inner = 0.5) {
  x.save(); x.strokeStyle = color; x.lineWidth = lw; x.globalAlpha = alpha;
  for (let k = 0; k < layers; k++) { x.beginPath(); for (let i = 0; i <= 720; i++) { const th = i / 720 * TAU, r = R * (inner + (1 - inner) * (0.5 + 0.5 * Math.cos(petals * th + k / layers * TAU))); if (i) x.lineTo(cx + Math.cos(th) * r, cy + Math.sin(th) * r); else x.moveTo(cx + Math.cos(th) * r, cy + Math.sin(th) * r); } x.stroke(); }
  x.restore();
}

// ---------------------------------------------------------------------------------------------------------------
// the sky chart

interface ChartTheme {
  bg: string | CanvasGradient | null; halo: string; hostLabel: string; star: string; glow: boolean; line: string; hostLine: string; grid: string; target: string; label: string; nameColor: string;
  lineW: number; hostW: number;
}
/** Stereographic projection centred on the chart: north up, east to the left, as the sky is seen. Returns chart units (1 = `radius` degrees). */
function projector(spec: ChartSpec) {
  const r0 = spec.ra * DEG, d0 = spec.dec * DEG, sd0 = Math.sin(d0), cd0 = Math.cos(d0), unit = 2 * Math.tan(spec.radius * DEG / 2);
  return (ra: number, dec: number): [number, number] | null => {
    const d = dec * DEG, da = ra * DEG - r0, sd = Math.sin(d), cd = Math.cos(d), cosc = sd0 * sd + cd0 * cd * Math.cos(da); if (cosc < -0.3) return null;
    const k = 2 / (1 + cosc); return [-k * cd * Math.sin(da) / unit, -k * (cd0 * sd - sd0 * cd * Math.cos(da)) / unit];
  };
}
/** Draws stars, constellation lines and the coordinate grid inside the current clip. (cx, cy) is the centre and R the size of `radius` degrees. */
function chartBody(pen: Pen, cat: Catalog, spec: ChartSpec, cx: number, cy: number, R: number, th: ChartTheme, inside: (px: number, py: number) => boolean, reach = 1.05, starScale = 1, labelCons = true) {
  const x = pen.x, halo = th.halo, proj = projector(spec), P = (ra: number, dec: number): [number, number] | null => { const p = proj(ra, dec); return p ? [cx + p[0] * R, cy + p[1] * R] : null; };
  const far = (p: [number, number]) => Math.abs(p[0] - cx) > R * reach * 2.2 || Math.abs(p[1] - cy) > R * reach * 2.2;
  // grid: hour circles every hour, parallels every 10°
  x.strokeStyle = th.grid; x.lineWidth = 0.7; x.setLineDash([]);
  const poly = (pts: ([number, number] | null)[]) => { x.beginPath(); let on = false; for (const p of pts) { if (!p || far(p)) { on = false; continue; } if (on) x.lineTo(p[0], p[1]); else x.moveTo(p[0], p[1]); on = true; } x.stroke(); };
  for (let ra = 0; ra < 360; ra += 15) poly(Array.from({ length: 81 }, (_, i) => P(ra, -80 + i * 2)));
  for (let dec = -80; dec <= 80; dec += 10) poly(Array.from({ length: 181 }, (_, i) => P(i * 2, dec)));
  // constellation lines
  for (const c of cat.constellations) { const host = c.id === spec.host; x.strokeStyle = host ? th.hostLine : th.line; x.lineWidth = host ? th.hostW : th.lineW;
    for (const l of c.lines) { const pts: ([number, number] | null)[] = []; for (let i = 0; i < l.length; i += 2) pts.push(P(l[i], l[i + 1])); poly(pts); } }
  // stars
  const u = R / 170 * starScale;
  for (let i = 0; i < cat.count; i++) { const m = cat.mag[i]; if (m > 6.3) continue; const p = P(cat.ra[i], cat.dec[i]); if (!p || Math.hypot(p[0] - cx, p[1] - cy) > R * reach * 1.6) continue;
    const r = (0.5 + Math.pow(Math.max(0, 6.3 - m), 1.22) * 0.36) * u; x.fillStyle = th.star;
    if (th.glow && m < 3.2) { x.save(); x.shadowColor = 'rgba(190,215,255,0.9)'; x.shadowBlur = r * 3.2 * pen.S; x.beginPath(); x.arc(p[0], p[1], r, 0, TAU); x.fill(); x.restore(); }
    else { x.globalAlpha = th.glow ? Math.min(1, 0.45 + (6.3 - m) * 0.14) : 1; x.beginPath(); x.arc(p[0], p[1], r, 0, TAU); x.fill(); x.globalAlpha = 1; } }
  // the marked object, then constellation names wherever they fit without touching it or each other
  type Box = [number, number, number, number]; const boxes: Box[] = [], hit = (q: Box) => boxes.some(o => q[0] < o[2] && q[2] > o[0] && q[1] < o[3] && q[3] > o[1]);
  if (spec.target) { const p = P(spec.target.ra, spec.target.dec)!, rt = 15 * u; x.strokeStyle = th.target; x.lineWidth = 1.8 * u; x.beginPath(); x.arc(p[0], p[1], rt, 0, TAU); x.stroke();
    for (let q = 0; q < 4; q++) { const a = q * Math.PI / 2; pen.line(p[0] + Math.cos(a) * rt * 1.35, p[1] + Math.sin(a) * rt * 1.35, p[0] + Math.cos(a) * rt * 2.1, p[1] + Math.sin(a) * rt * 2.1, th.target, 1.8 * u); }
    const side = pen.d.rtl ? -1 : 1, mkN = (z: number) => pen.f(600, z, pen.serif, true), fs = pen.fit(pen.d.name, mkN, Math.min(25 * u + 3, 40), 15, R * 0.8), fnt = mkN(fs), tw = Math.min(pen.width(pen.d.name, fnt), R * 0.8), tx = p[0] + side * rt * 2.5, ty = p[1] - rt * 1.25;
    x.save(); x.shadowColor = halo; x.shadowBlur = 5 * pen.S; for (let i = 0; i < 3; i++) pen.text(pen.d.name, tx, ty, fnt, th.nameColor, pen.d.rtl ? 'right' : 'left', R * 0.8); x.restore();
    boxes.push([p[0] - rt * 2.3, p[1] - rt * 2.3, p[0] + rt * 2.3, p[1] + rt * 2.3], [Math.min(tx, tx + side * tw) - 6, ty - fs, Math.max(tx, tx + side * tw) + 6, ty + fs * 0.35]); }
  if (labelCons) { const fs = Math.min(13 * u + 3, 19), gap = Math.min(3 * u, 4), fnt = pen.f(400, fs, pen.caps);
    const cons = cat.constellations.map(c => ({ c, p: P(c.c[0], c.c[1]) })).filter(o => o.p).sort((a, b) => (a.c.id === spec.host ? -1 : b.c.id === spec.host ? 1 : Math.hypot(a.p![0] - cx, a.p![1] - cy) - Math.hypot(b.p![0] - cx, b.p![1] - cy)));
    for (const { c, p } of cons) { const raw = (pen.d.lang === 'en' ? c.n.la : c.n[pen.d.lang] || c.n.la) ?? '', nm = pen.d.rtl ? raw : raw.toUpperCase(), w = pen.trackedWidth(nm, fnt, gap);
      for (const dy of [0, fs * 1.6, -fs * 1.6, fs * 3.2, -fs * 3.2]) { const q: Box = [p![0] - w / 2 - 8, p![1] + dy - fs, p![0] + w / 2 + 8, p![1] + dy + fs * 0.4];
        if (hit(q) || ![[q[0], q[1]], [q[2], q[1]], [q[0], q[3]], [q[2], q[3]]].every(([ax, ay]) => inside(ax, ay))) continue;
        x.save(); x.shadowColor = halo; x.shadowBlur = 4 * pen.S; for (let i = 0; i < 2; i++) pen.tracked(nm, p![0], p![1] + dy, fnt, c.id === spec.host ? th.hostLabel : th.label, gap); x.restore(); boxes.push(q); break; } } }
}
function roundChart(pen: Pen, cat: Catalog, cx: number, cy: number, R: number, th: ChartTheme, bezel: { color: string | CanvasGradient; ticks: boolean; cardinals: string | null; gap: number }) {
  const x = pen.x; x.save(); x.beginPath(); x.arc(cx, cy, R, 0, TAU); x.clip(); if (th.bg) { x.fillStyle = th.bg; x.fillRect(cx - R, cy - R, R * 2, R * 2); }
  chartBody(pen, cat, pen.d.chart, cx, cy, R, th, (ax, ay) => Math.hypot(ax - cx, ay - cy) < R * 0.94); x.restore();
  x.strokeStyle = bezel.color; x.lineWidth = 1.4; x.beginPath(); x.arc(cx, cy, R, 0, TAU); x.stroke();
  if (bezel.ticks) { const R2 = R + bezel.gap; x.lineWidth = 2.2; x.beginPath(); x.arc(cx, cy, R2, 0, TAU); x.stroke();
    for (let i = 0; i < 120; i++) { const a = i / 120 * TAU, len = i % 10 === 0 ? bezel.gap : i % 5 === 0 ? bezel.gap * 0.62 : bezel.gap * 0.36; pen.line(cx + Math.cos(a) * R, cy + Math.sin(a) * R, cx + Math.cos(a) * (R + len), cy + Math.sin(a) * (R + len), bezel.color, i % 10 === 0 ? 1.4 : 0.8); } }
  if (bezel.cardinals) { const R3 = R + bezel.gap + 20, c = pen.d.cardinals, pos: [string, number, number][] = [[c[0], 0, -1], [c[1], -1, 0], [c[2], 0, 1], [c[3], 1, 0]];
    for (const [s, dx, dy] of pos) { x.textBaseline = 'middle'; pen.text(s, cx + dx * R3, cy + dy * R3, pen.f(400, 17, pen.caps), bezel.cardinals, 'center'); x.textBaseline = 'alphabetic'; } }
}

// ---------------------------------------------------------------------------------------------------------------
// seals, ribbons, photo

function scallop(x: Ctx, cx: number, cy: number, R: number, n: number, depth: number) { x.beginPath(); for (let i = 0; i <= 720; i++) { const a = i / 720 * TAU, r = R * (1 - depth + depth * Math.abs(Math.cos(n * a / 2))); if (i) x.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); else x.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); } x.closePath(); }
function metal(x: Ctx, cx: number, cy: number, R: number, rot = 0): CanvasGradient {
  const cols = ['#f9e9b4', '#c7983f', '#f3dc98', '#a8792b', '#fbeebf', '#c2913a', '#efd58c', '#a8792b', '#f9e9b4'];
  try { const g = x.createConicGradient(rot - Math.PI * 0.75, cx, cy); cols.forEach((c, i) => g.addColorStop(i / (cols.length - 1), c)); return g; }
  catch { const g = x.createLinearGradient(cx - R, cy - R, cx + R, cy + R); cols.forEach((c, i) => g.addColorStop(i / (cols.length - 1), c)); return g; }
}
function foilSeal(pen: Pen, cx: number, cy: number, R: number, ribbon: string | null) {
  const x = pen.x, S = pen.S;
  if (ribbon) for (const sgn of [-1, 1]) { x.save(); x.translate(cx, cy); x.rotate(sgn * 0.3); const w = R * 0.62, l = R * 1.78; x.shadowColor = 'rgba(40,30,10,0.3)'; x.shadowBlur = 8 * S; x.shadowOffsetY = 3 * S;
    x.beginPath(); x.moveTo(-w / 2, 0); x.lineTo(w / 2, 0); x.lineTo(w / 2, l); x.lineTo(0, l - w * 0.42); x.lineTo(-w / 2, l); x.closePath(); const g = x.createLinearGradient(-w / 2, 0, w / 2, 0); g.addColorStop(0, ribbon); g.addColorStop(0.5, '#2c3f86'); g.addColorStop(1, ribbon); x.fillStyle = g; x.fill();
    x.shadowColor = 'transparent'; x.strokeStyle = 'rgba(230,196,110,0.85)'; x.lineWidth = 1.3; for (const e of [-1, 1]) { x.beginPath(); x.moveTo(e * (w / 2 - 6), 0); x.lineTo(e * (w / 2 - 6), l - 9); x.stroke(); } x.restore(); }
  x.save(); x.shadowColor = 'rgba(30,20,5,0.45)'; x.shadowBlur = 16 * S; x.shadowOffsetY = 5 * S; scallop(x, cx, cy, R, 40, 0.07); x.fillStyle = '#c2913a'; x.fill(); x.restore();
  scallop(x, cx, cy, R, 40, 0.07); x.fillStyle = metal(x, cx, cy, R); x.fill();
  const disc = (r: number, rot: number) => { x.beginPath(); x.arc(cx, cy, r, 0, TAU); x.fillStyle = metal(x, cx, cy, r, rot); x.fill(); x.strokeStyle = 'rgba(92,62,14,0.75)'; x.lineWidth = 1.2; x.stroke(); x.beginPath(); x.arc(cx, cy, r - 2.2, 0, TAU); x.strokeStyle = 'rgba(255,246,214,0.75)'; x.lineWidth = 1; x.stroke(); };
  disc(R * 0.87, Math.PI); disc(R * 0.6, 0.4);
  // fine rays inside the centre disc
  x.save(); x.beginPath(); x.arc(cx, cy, R * 0.57, 0, TAU); x.clip(); x.strokeStyle = 'rgba(110,76,20,0.35)'; x.lineWidth = 0.8; for (let i = 0; i < 72; i++) { const a = i / 72 * TAU; x.beginPath(); x.moveTo(cx + Math.cos(a) * R * 0.2, cy + Math.sin(a) * R * 0.2); x.lineTo(cx + Math.cos(a) * R * 0.6, cy + Math.sin(a) * R * 0.6); x.stroke(); } x.restore();
  // embossed star and lettering
  pen.starPath(cx + 1.2, cy + 1.4, R * 0.42); x.fillStyle = 'rgba(255,248,220,0.9)'; x.fill(); pen.starPath(cx, cy, R * 0.42); x.fillStyle = '#8a6420'; x.fill(); pen.starPath(cx - 0.8, cy - 0.8, R * 0.3, 0.14); x.fillStyle = 'rgba(240,214,140,0.55)'; x.fill();
  const ring = `STARLOOM • ${roman(pen.d.year)} • STARLOOM • ${roman(pen.d.year)} • `, fnt = `400 ${R * 0.148}px 'Marcellus', Georgia, serif`;
  x.textBaseline = 'middle'; pen.ringText(ring, cx + 0.9, cy + 1, R * 0.735, fnt, 'rgba(255,248,220,0.85)'); pen.ringText(ring, cx, cy, R * 0.735, fnt, '#6e4c14'); x.textBaseline = 'alphabetic';
}
function waxSeal(pen: Pen, cx: number, cy: number, R: number) {
  const x = pen.x, S = pen.S, blob = (k: number) => { x.beginPath(); for (let i = 0; i <= 360; i++) { const a = i / 360 * TAU, r = R * k * (1 + 0.045 * Math.sin(3 * a + 1) + 0.03 * Math.sin(5 * a + 2.2) + 0.022 * Math.sin(8 * a + 0.4)); if (i) x.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); else x.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); } x.closePath(); };
  x.save(); x.shadowColor = 'rgba(40,10,5,0.5)'; x.shadowBlur = 14 * S; x.shadowOffsetY = 5 * S; blob(1); const g = x.createRadialGradient(cx - R * 0.35, cy - R * 0.4, R * 0.05, cx, cy, R * 1.1); g.addColorStop(0, '#d0483a'); g.addColorStop(0.45, '#a3271c'); g.addColorStop(1, '#6d120c'); x.fillStyle = g; x.fill(); x.restore();
  // pressed centre
  x.beginPath(); x.arc(cx, cy, R * 0.72, 0, TAU); const g2 = x.createRadialGradient(cx + R * 0.2, cy + R * 0.25, R * 0.1, cx, cy, R * 0.75); g2.addColorStop(0, '#b53326'); g2.addColorStop(1, '#8a1a12'); x.fillStyle = g2; x.fill();
  x.lineWidth = 2.2; x.strokeStyle = 'rgba(70,8,4,0.7)'; x.beginPath(); x.arc(cx, cy, R * 0.72, Math.PI * 0.9, Math.PI * 1.9); x.stroke(); x.strokeStyle = 'rgba(255,170,150,0.55)'; x.beginPath(); x.arc(cx, cy, R * 0.72, -0.1 * Math.PI, 0.9 * Math.PI); x.stroke();
  x.lineWidth = 1; x.strokeStyle = 'rgba(70,8,4,0.55)'; x.beginPath(); x.arc(cx, cy, R * 0.6, 0, TAU); x.stroke();
  pen.starPath(cx + 1.4, cy + 1.6, R * 0.46); x.fillStyle = 'rgba(255,170,150,0.5)'; x.fill(); pen.starPath(cx - 1, cy - 1.2, R * 0.46); x.fillStyle = 'rgba(70,8,4,0.6)'; x.fill(); pen.starPath(cx, cy, R * 0.46); x.fillStyle = '#9c2217'; x.fill();
  const fnt = `400 ${R * 0.13}px 'Marcellus', Georgia, serif`, ring = `STARLOOM • ${roman(pen.d.year)} • `; x.textBaseline = 'middle'; pen.ringText(ring + ring, cx + 0.8, cy + 0.9, R * 0.66, fnt, 'rgba(255,170,150,0.45)'); pen.ringText(ring + ring, cx, cy, R * 0.66, fnt, 'rgba(70,8,4,0.75)'); x.textBaseline = 'alphabetic';
  // highlight
  x.save(); blob(1); x.clip(); const hl = x.createRadialGradient(cx - R * 0.5, cy - R * 0.6, 0, cx - R * 0.5, cy - R * 0.6, R * 0.7); hl.addColorStop(0, 'rgba(255,220,200,0.35)'); hl.addColorStop(1, 'rgba(255,220,200,0)'); x.fillStyle = hl; x.fillRect(cx - R * 1.2, cy - R * 1.2, R * 2.4, R * 2.4); x.restore();
}
async function medallion(pen: Pen, cx: number, cy: number, R: number, ring: string | CanvasGradient, mat: string) {
  const x = pen.x, src = pen.d.photo; if (!src) return;
  const img = new Image(); await new Promise<void>(r => { img.onload = () => r(); img.onerror = () => r(); img.src = src; }); if (!img.naturalWidth) return;
  x.save(); x.shadowColor = 'rgba(0,0,0,0.4)'; x.shadowBlur = 14 * pen.S; x.shadowOffsetY = 4 * pen.S; x.beginPath(); x.arc(cx, cy, R + 7, 0, TAU); x.fillStyle = mat; x.fill(); x.restore();
  x.save(); x.beginPath(); x.arc(cx, cy, R, 0, TAU); x.clip(); const k = Math.max(2 * R / img.naturalWidth, 2 * R / img.naturalHeight), dw = img.naturalWidth * k, dh = img.naturalHeight * k; x.drawImage(img, cx - dw / 2, cy - dh / 2, dw, dh); x.restore();
  x.strokeStyle = ring; x.lineWidth = 2.4; x.beginPath(); x.arc(cx, cy, R + 7, 0, TAU); x.stroke(); x.lineWidth = 1; x.beginPath(); x.arc(cx, cy, R + 1, 0, TAU); x.stroke();
}

// ---------------------------------------------------------------------------------------------------------------
// shared text blocks

/** "This certifies that the star / Sirius · α CMa / is now called, in the Starloom sky," then the name. Returns the y after the name. */
function citation(pen: Pen, cx: number, y: number, c: { soft: string; strong: string; name: string | CanvasGradient; nameMax: number; nameW: number; glow?: string; italicName?: boolean }, align: CanvasTextAlign = 'center') {
  pen.text(pen.d.pre, cx, y, pen.f(500, 28, pen.serif, true), c.soft, align, 860);
  pen.text(pen.d.real, cx, y + 44, pen.f(600, pen.fit(pen.d.real, s => pen.f(600, s), 34, 24, 820)), c.strong, align, 860);
  pen.text(pen.d.verb, cx, y + 86, pen.f(500, 28, pen.serif, true), c.soft, align, 860);
  const mk = (s: number) => pen.f(pen.d.rtl ? 700 : c.italicName ? 500 : 600, s, pen.serif, !!c.italicName), size = pen.fit(pen.d.name, mk, c.nameMax, 44, c.nameW), base = y + 86 + 36 + size * 0.78 * pen.k;
  const x = pen.x; x.save(); if (c.glow) { x.shadowColor = c.glow; x.shadowBlur = 22 * pen.S; } pen.text(pen.d.name, cx, base, mk(size), c.name, align); x.restore();
  return base;
}
/** Date and certificate number on signature-style lines either side of (cx). */
function signLines(pen: Pen, y: number, c: { value: string; label: string; rule: string }, xs: [number, number] = [232, 848], half = 128) {
  const cols: [number, string, string][] = [[pen.mx(xs[0]), pen.d.dateLabel, pen.d.date], [pen.mx(xs[1]), pen.d.noLabel, '⁦' + pen.d.no + '⁩']];
  for (const [cx, label, value] of cols) { pen.text(value, cx, y - 13, pen.val(27), c.value, 'center', half * 2); pen.line(cx - half, y, cx + half, y, c.rule, 1);
    pen.tracked(pen.d.rtl ? label : label.toUpperCase(), cx, y + 26, pen.f(500, 13.5, pen.sans), c.label, 2.4); }
}
/** Message (wrapped, shrunk until it fits between `top` and `bottom`) and "From …". Centred in the box, or top-aligned. */
function dedication(pen: Pen, cx: number, top: number, bottom: number, maxW: number, c: { msg: string; from: string }, align: CanvasTextAlign = 'center', size = 28, centre = true) {
  const d = pen.d, mk = (z: number) => pen.f(500, z, pen.serif, true); let rows: string[] = [], s = size, h = 0;
  for (;;) { rows = d.message ? pen.balanced(d.message, mk(s), maxW) : []; h = rows.length * s * 1.26 + (d.from ? (rows.length ? 30 : 16) : 0); if (h <= bottom - top || s <= 17) break; s -= 1; }
  const lh = s * 1.26; let y = (centre ? top + Math.max(0, (bottom - top - h) / 2) : top) + s * 0.82 * pen.k;
  rows.forEach((r, i) => pen.text((i === 0 ? '“' : '') + r + (i === rows.length - 1 ? '”' : ''), cx, y + i * lh, mk(s), c.msg, align)); y += (rows.length - 1) * lh;
  if (d.from) { y += rows.length ? 32 : 0; pen.tracked(d.rtl ? d.from : d.from.toUpperCase(), cx, y, pen.f(600, 15.5, pen.sans), c.from, 2.6, align === 'center' ? 'center' : align === 'left' ? 'left' : 'right'); }
}

// ---------------------------------------------------------------------------------------------------------------
// the four looks

/** Ivory paper, navy engraved border, gold seal with ribbons: a classic diploma. */
async function charter(pen: Pen, cat: Catalog) {
  const x = pen.x, d = pen.d, NAVY = '#17224d', INK = '#262b45', SOFT = '#5b6079';
  const bg = x.createRadialGradient(W / 2, H * 0.45, 100, W / 2, H / 2, H * 0.78); bg.addColorStop(0, '#fbf6e7'); bg.addColorStop(0.7, '#f4ecd6'); bg.addColorStop(1, '#e8dcbc'); x.fillStyle = bg; x.fillRect(0, 0, W, H); pen.noise(0.05, 11);
  rosette(x, W / 2, 648, 470, 24, 10, GOLD_INK, 0.8, 0.14, 0.62); rosette(x, W / 2, 648, 300, 16, 8, GOLD_INK, 0.8, 0.1, 0.55);
  frame(x, 24, 6, NAVY, 3); frame(x, 31, 4, NAVY, 1); guilloche(x, 47, 16, 11, 110, 6, NAVY, 0.9, 0.85); guilloche(x, 47, 16, 11, 22, 4, GOLD_INK, 1, 0.9, 0.25); frame(x, 63, 10, NAVY, 1); frame(x, 69, 9, GOLD_INK, 1.6);
  pen.mark(W / 2, 128, 34, GOLD_INK, 1.15, GOLD_INK); pen.tracked('STARLOOM', W / 2, 198, `400 19px 'Marcellus', serif`, NAVY, 9);
  pen.tracked(d.rtl ? d.title : d.title.toUpperCase(), W / 2, 262, pen.f(d.rtl ? 500 : 400, d.rtl ? 54 : 43, pen.caps), NAVY, 7); pen.ornament(W / 2, 290, 250, GOLD_INK);
  const base = citation(pen, W / 2, 340, { soft: SOFT, strong: NAVY, name: '#0f1736', nameMax: 112, nameW: 820 }); pen.ornament(W / 2, Math.max(base + 34, 566), 170, GOLD_INK, false);
  // chart on one side, facts and dedication on the other
  const ccx = pen.mx(304), ccy = 806, R = 172;
  roundChart(pen, cat, ccx, ccy, R, { bg: '#fdf9ec', halo: '#fdf9ec', hostLabel: 'rgba(23,34,77,0.7)', star: '#141c40', glow: false, line: 'rgba(23,34,77,0.28)', hostLine: 'rgba(23,34,77,0.75)', grid: 'rgba(23,34,77,0.11)', target: '#a3271c', label: 'rgba(23,34,77,0.42)', nameColor: '#a3271c', lineW: 0.7, hostW: 1.2 },
    { color: NAVY, ticks: true, cardinals: SOFT, gap: 11 });
  await medallion(pen, ccx + (d.rtl ? 1 : -1) * 136, ccy + 136, 50, GOLD_INK, '#fbf6e7');
  const colL = pen.mx(548), colR = pen.mx(968), colC = (colL + colR) / 2; let y = 672;
  for (const f of d.facts) { const lf = pen.f(600, 13.5, pen.sans), vf = pen.val(27), lw = pen.trackedWidth(d.rtl ? f.label : f.label.toUpperCase(), lf, 2.2), vw = pen.width(f.value, vf);
    pen.tracked(d.rtl ? f.label : f.label.toUpperCase(), colL, y, lf, SOFT, 2.2, d.rtl ? 'right' : 'left'); pen.text(f.value, colR, y, vf, NAVY, d.rtl ? 'left' : 'right');
    x.save(); x.setLineDash([1.5, 5]); const a = colL + (d.rtl ? -1 : 1) * (lw + 12), b = colR - (d.rtl ? -1 : 1) * (vw + 12); pen.line(a, y - 4, b, y - 4, 'rgba(23,34,77,0.45)', 1.2); x.restore(); y += 47; }
  dedication(pen, colC, y - 6, 1012, 400, { msg: INK, from: GOLD_INK }, 'center', 27);
  foilSeal(pen, W / 2, 1120, 72, '#17224d'); signLines(pen, 1146, { value: NAVY, label: SOFT, rule: 'rgba(23,34,77,0.6)' });
  pen.text(d.note, W / 2, 1262, pen.f(400, pen.fit(d.note, z => pen.f(400, z, pen.sans), 15, 10, 860), pen.sans), SOFT, 'center');
}

/** Deep blue with gold foil: the chart is the hero. */
async function midnight(pen: Pen, cat: Catalog) {
  const x = pen.x, d = pen.d, IVORY = '#f3f0e4', SOFT = '#b8c1e4', DIM = '#8792bd';
  const bg = x.createRadialGradient(W / 2, 430, 60, W / 2, 560, H * 0.9); bg.addColorStop(0, '#1b2a62'); bg.addColorStop(0.45, '#0f1840'); bg.addColorStop(1, '#060a1c'); x.fillStyle = bg; x.fillRect(0, 0, W, H);
  const rnd = seeded(31); for (let i = 0; i < 260; i++) { x.fillStyle = `rgba(214,226,255,${0.08 + rnd() * 0.3})`; x.beginPath(); x.arc(rnd() * W, rnd() * H, 0.4 + rnd() * 1.1, 0, TAU); x.fill(); } pen.noise(0.035, 5);
  const foil = pen.foilAcross(); frame(x, 24, 6, foil, 3); frame(x, 31, 4, foil, 1); guilloche(x, 47, 16, 11, 110, 6, foil, 0.9, 0.8); guilloche(x, 47, 16, 11, 22, 4, foil, 1.1, 1, 0.25); frame(x, 63, 10, foil, 1); frame(x, 69, 9, foil, 1.6, 0.7);
  pen.tracked('STARLOOM', W / 2, 128, `400 19px 'Marcellus', serif`, pen.foil(112, 130), 9);
  pen.tracked(d.rtl ? d.title : d.title.toUpperCase(), W / 2, 182, pen.f(d.rtl ? 500 : 400, d.rtl ? 48 : 38, pen.caps), IVORY, 7);
  const ccx = W / 2, ccy = 428, R = 196, cb = x.createRadialGradient(ccx, ccy - 40, 20, ccx, ccy, R); cb.addColorStop(0, '#16235a'); cb.addColorStop(1, '#070c26');
  x.save(); x.shadowColor = 'rgba(120,160,255,0.35)'; x.shadowBlur = 50 * pen.S; x.beginPath(); x.arc(ccx, ccy, R + 12, 0, TAU); x.fillStyle = '#0a1030'; x.fill(); x.restore();
  roundChart(pen, cat, ccx, ccy, R, { bg: cb, halo: '#0a1030', hostLabel: 'rgba(242,206,128,0.8)', star: '#f4f7ff', glow: true, line: 'rgba(160,180,240,0.28)', hostLine: 'rgba(242,206,128,0.85)', grid: 'rgba(160,180,240,0.1)', target: '#f6d696', label: 'rgba(170,186,236,0.5)', nameColor: '#fbe7b0', lineW: 0.8, hostW: 1.4 },
    { color: foil, ticks: true, cardinals: '#d9b866', gap: 12 });
  await medallion(pen, ccx + (d.rtl ? -1 : 1) * 162, ccy + 162, 56, foil, '#0a1030');
  const base = citation(pen, W / 2, 716, { soft: SOFT, strong: IVORY, name: pen.foil(830, 930), nameMax: 108, nameW: 840 });
  pen.ornament(W / 2, Math.max(base + 34, 944), 190, '#e9c56f');
  // facts in a row
  const n = d.facts.length, x0 = 150, x1 = W - 150, cw = (x1 - x0) / n, fy = 1000;
  d.facts.forEach((f, i) => { const cx = pen.mx(x0 + cw * (i + 0.5)); pen.tracked(d.rtl ? f.label : f.label.toUpperCase(), cx, fy - 14, pen.f(500, 12.5, pen.sans), DIM, 2); pen.text(f.value, cx, fy + 22, pen.val(27), IVORY, 'center', cw - 16);
    if (i) pen.line(x0 + cw * i, fy - 30, x0 + cw * i, fy + 30, 'rgba(233,197,111,0.35)', 1); });
  dedication(pen, W / 2, 1044, 1136, 800, { msg: IVORY, from: '#e9c56f' }, 'center', 27);
  foilSeal(pen, W / 2, 1196, 54, null); signLines(pen, 1214, { value: IVORY, label: DIM, rule: 'rgba(233,197,111,0.55)' });
  pen.text(d.note, W / 2, 1273, pen.f(400, pen.fit(d.note, z => pen.f(400, z, pen.sans), 14, 10, 840), pen.sans), DIM, 'center');
}

/** Aged paper and a wide chart plate with scales, like a page from a celestial atlas; red wax seal. */
async function atlas(pen: Pen, cat: Catalog) {
  const x = pen.x, d = pen.d, SEPIA = '#3a2a18', SOFT = '#6b5638', RED = '#a3271c';
  const bg = x.createRadialGradient(W / 2, H * 0.42, 120, W / 2, H / 2, H * 0.8); bg.addColorStop(0, '#f3e6c4'); bg.addColorStop(0.65, '#ead9b0'); bg.addColorStop(1, '#d3ba88'); x.fillStyle = bg; x.fillRect(0, 0, W, H);
  const rnd = seeded(77); for (let i = 0; i < 16; i++) { const cx = rnd() * W, cy = rnd() * H, r = 60 + rnd() * 220, g = x.createRadialGradient(cx, cy, 0, cx, cy, r); g.addColorStop(0, `rgba(150,110,50,${0.03 + rnd() * 0.05})`); g.addColorStop(1, 'rgba(150,110,50,0)'); x.fillStyle = g; x.fillRect(cx - r, cy - r, r * 2, r * 2); } pen.noise(0.07, 3);
  // border: rules with a hatched band and corner blocks
  const rect = (i: number, lw: number, a = 1) => { x.save(); x.globalAlpha = a; x.strokeStyle = SEPIA; x.lineWidth = lw; x.strokeRect(i, i, W - 2 * i, H - 2 * i); x.restore(); };
  rect(26, 3); rect(34, 1); rect(54, 1); rect(60, 2);
  x.save(); x.beginPath(); x.rect(34, 34, W - 68, H - 68); x.rect(54, 54, W - 108, H - 108); x.clip('evenodd'); x.strokeStyle = SEPIA; x.lineWidth = 0.8; x.globalAlpha = 0.75; for (let t = -H; t < W + H; t += 7) { x.beginPath(); x.moveTo(t, 0); x.lineTo(t + H, H); x.stroke(); } x.restore();
  for (const [cx, cy] of [[44, 44], [W - 44, 44], [44, H - 44], [W - 44, H - 44]]) { x.fillStyle = '#ead9b0'; x.fillRect(cx - 17, cy - 17, 34, 34); x.strokeStyle = SEPIA; x.lineWidth = 1.2; x.strokeRect(cx - 17, cy - 17, 34, 34); pen.starPath(cx, cy, 12); x.fillStyle = SEPIA; x.fill(); }
  pen.tracked('STARLOOM', W / 2, 118, `400 18px 'Marcellus', serif`, SOFT, 9);
  pen.tracked(d.rtl ? d.title : d.title.toUpperCase(), W / 2, 176, pen.f(d.rtl ? 500 : 400, d.rtl ? 54 : 44, pen.caps), SEPIA, 8);
  // the plate
  const px = 118, py = 214, pw = W - 236, ph = 388, ccx = px + pw / 2, ccy = py + ph / 2, R = pw / 2 * (d.chart.target ? 0.62 : 0.5);
  x.save(); x.beginPath(); x.rect(px, py, pw, ph); x.clip(); x.fillStyle = '#f6ecd0'; x.fillRect(px, py, pw, ph);
  chartBody(pen, cat, d.chart, ccx, ccy, R, { bg: '#f6ecd0', halo: '#f6ecd0', hostLabel: 'rgba(58,42,24,0.78)', star: '#2a1c0e', glow: false, line: 'rgba(58,42,24,0.32)', hostLine: 'rgba(58,42,24,0.8)', grid: 'rgba(58,42,24,0.16)', target: RED, label: 'rgba(58,42,24,0.5)', nameColor: RED, lineW: 0.8, hostW: 1.3 }, (ax, ay) => ax > px + 14 && ax < px + pw - 14 && ay > py + 10 && ay < py + ph - 10, 1.7, 1.05); x.restore();
  // scale bars around the plate: alternating blocks, as on engraved maps
  const bar = 9; x.strokeStyle = SEPIA; x.lineWidth = 1.2; x.strokeRect(px, py, pw, ph); x.lineWidth = 2; x.strokeRect(px - bar - 4, py - bar - 4, pw + 2 * bar + 8, ph + 2 * bar + 8);
  x.fillStyle = SEPIA; const seg = 21.5; for (let i = 0; i * seg < pw; i++) if (i % 2 === 0) { const w = Math.min(seg, pw - i * seg); x.fillRect(px + i * seg, py - bar - 1, w, bar - 2); x.fillRect(px + i * seg, py + ph + 3, w, bar - 2); }
  for (let i = 0; i * seg < ph; i++) if (i % 2 === 0) { const h = Math.min(seg, ph - i * seg); x.fillRect(px - bar - 1, py + i * seg, bar - 2, h); x.fillRect(px + pw + 3, py + i * seg, bar - 2, h); }
  await medallion(pen, pen.mx(px + 78), py + ph - 20, 52, SEPIA, '#f3e6c4');
  const base = citation(pen, W / 2, 668, { soft: SOFT, strong: SEPIA, name: '#22160a', nameMax: 112, nameW: 820, italicName: true });
  pen.ornament(W / 2, Math.max(base + 36, 900), 200, SEPIA);
  // facts as a ruled table
  const n = d.facts.length, x0 = 130, x1 = W - 130, cw = (x1 - x0) / n, fy = 962; pen.line(x0, fy - 36, x1, fy - 36, SEPIA, 1.4); pen.line(x0, fy + 38, x1, fy + 38, SEPIA, 1.4); pen.line(x0, fy - 32, x1, fy - 32, SEPIA, 0.6); pen.line(x0, fy + 34, x1, fy + 34, SEPIA, 0.6);
  d.facts.forEach((f, i) => { const cx = pen.mx(x0 + cw * (i + 0.5)); pen.tracked(d.rtl ? f.label : f.label.toUpperCase(), cx, fy - 10, pen.f(500, 12.5, pen.sans), SOFT, 2); pen.text(f.value, cx, fy + 22, pen.val(27), SEPIA, 'center', cw - 16);
    if (i) pen.line(x0 + cw * i, fy - 32, x0 + cw * i, fy + 34, 'rgba(58,42,24,0.5)', 0.8); });
  dedication(pen, W / 2, 1010, 1112, 800, { msg: SEPIA, from: RED }, 'center', 27);
  waxSeal(pen, W / 2, 1180, 60); signLines(pen, 1202, { value: SEPIA, label: SOFT, rule: 'rgba(58,42,24,0.65)' });
  pen.text(d.note, W / 2, 1268, pen.f(400, pen.fit(d.note, z => pen.f(400, z, pen.sans), 14, 10, 840), pen.sans), SOFT, 'center');
}

/** White, quiet and typographic: a gallery print. */
async function modern(pen: Pen, cat: Catalog) {
  const x = pen.x, d = pen.d, INK = '#14151a', SOFT = '#6d6f78', GOLD = '#a67c2e', L = 84, start: CanvasTextAlign = d.rtl ? 'right' : 'left', tl = d.rtl ? 'right' : 'left';
  x.fillStyle = '#f8f6f1'; x.fillRect(0, 0, W, H); pen.noise(0.025, 13); x.strokeStyle = INK; x.lineWidth = 1; x.strokeRect(40, 40, W - 80, H - 80);
  pen.starPath(pen.mx(L + 14), 116, 16); x.fillStyle = INK; x.fill(); pen.tracked('STARLOOM', pen.mx(L + 44), 123, `600 15px 'Inter', sans-serif`, INK, 6, tl);
  pen.text('⁦' + d.noLabel + '  ' + d.no + '⁩', pen.mx(W - L), 123, pen.f(500, 15, pen.sans), SOFT, d.rtl ? 'left' : 'right');
  pen.line(L, 152, W - L, 152, INK, 1);
  pen.tracked(d.rtl ? d.title : d.title.toUpperCase(), pen.mx(L), 212, pen.f(600, 15, pen.sans), GOLD, 5, tl);
  pen.text(d.pre, pen.mx(L), 272, pen.f(500, 30, pen.serif, true), SOFT, start); pen.text(d.real, pen.mx(L), 316, pen.f(600, 34), INK, start, 900); pen.text(d.verb, pen.mx(L), 358, pen.f(500, 30, pen.serif, true), SOFT, start);
  const mk = (s: number) => pen.f(d.rtl ? 700 : 500, s), size = pen.fit(d.name, mk, 168, 60, W - 2 * L); pen.text(d.name, pen.mx(L - 4), 382 + size * 0.8 * pen.k, mk(size), INK, start);
  // big hairline chart, bleeding towards the corner
  const ccx = pen.mx(716), ccy = 878, R = 292;
  roundChart(pen, cat, ccx, ccy, R, { bg: '#fdfcf9', halo: '#fdfcf9', hostLabel: 'rgba(20,21,26,0.72)', star: INK, glow: false, line: 'rgba(20,21,26,0.25)', hostLine: 'rgba(20,21,26,0.8)', grid: 'rgba(20,21,26,0.08)', target: GOLD, label: 'rgba(20,21,26,0.4)', nameColor: GOLD, lineW: 0.7, hostW: 1.1 },
    { color: INK, ticks: false, cardinals: null, gap: 0 });
  x.strokeStyle = INK; x.lineWidth = 1; x.beginPath(); x.arc(ccx, ccy, R + 9, 0, TAU); x.stroke();
  foilSeal(pen, ccx + (d.rtl ? 1 : -1) * 213, ccy - 213, 46, null); await medallion(pen, ccx + (d.rtl ? 1 : -1) * 213, ccy + 213, 54, INK, '#f8f6f1');
  // facts column
  let y = 636; for (const f of d.facts) { pen.tracked(d.rtl ? f.label : f.label.toUpperCase(), pen.mx(L), y, pen.f(600, 12.5, pen.sans), SOFT, 2.4, tl); pen.text(f.value, pen.mx(L), y + 34, pen.val(30), INK, start); y += 82; }
  dedication(pen, pen.mx(L), y - 6, 1190, 320, { msg: INK, from: GOLD }, tl, 25, false);
  pen.line(L, 1212, W - L, 1212, INK, 1);
  pen.tracked(d.rtl ? d.dateLabel : d.dateLabel.toUpperCase(), pen.mx(L), 1244, pen.f(600, 12.5, pen.sans), SOFT, 2.4, tl); pen.text(d.date, pen.mx(L), 1276, pen.val(27), INK, start);
  const rows = pen.wrap(d.note, pen.f(400, 14, pen.sans), 420); rows.forEach((r, i) => pen.text(r, pen.mx(W - L), 1244 + i * 20, pen.f(400, 14, pen.sans), SOFT, d.rtl ? 'left' : 'right'));
}

/** Renders the certificate. `scale` multiplies the 1080×1350 design size (1.5 gives a sharp 1620×2025 picture). */
export async function drawCertificate(style: CertStyle, d: CertData, cat: Catalog, scale = 1.5): Promise<HTMLCanvasElement> {
  await loadCertFonts(d.name + d.title + d.message);
  const c = document.createElement('canvas'); c.width = Math.round(W * scale); c.height = Math.round(H * scale); const x = c.getContext('2d')!; x.scale(scale, scale); x.textBaseline = 'alphabetic';
  const pen = new Pen(x, d, scale);
  await ({ charter, midnight, atlas, modern })[style](pen, cat);
  return c;
}
