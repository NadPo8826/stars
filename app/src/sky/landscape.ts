// Painted 360° landscape for the ground: hills fading into the haze, trees, a farmhouse, or a lake in a pine forest.
// Painted once per place on a canvas (a night and a day version) and wrapped around the viewer as a texture.
// Canvas layout: x = azimuth 0…360°, y = altitude TOP_DEG (top) … TOP_DEG − SPAN_DEG (bottom), the same scale both ways.

export const TOP_DEG = 14;
export const SPAN_DEG = 56;
const PX_W = 4096, PX_H = Math.round(PX_W * SPAN_DEG / 360);
const U = 0.14;                       // degrees per drawing unit
const W = 360 / U, H = SPAN_DEG / U, HZ = TOP_DEG / U;

let seed = 1;
const R = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const hex = (c: string) => [1, 3, 5].map(i => parseInt(c.substr(i, 2), 16));
const mixc = (a: string, b: string, t: number) => { const A = hex(a), B = hex(b); return `rgb(${A.map((v, i) => Math.round(lerp(v, B[i], t))).join(',')})`; };
const rgba = (c: string, a: number) => { const A = hex(c); return `rgba(${A[0]},${A[1]},${A[2]},${a})`; };
type G = CanvasRenderingContext2D;

/** A wrapping ridge (midpoint displacement), as a function of x in drawing units. */
function ridge(n: number, rough: number) {
  const a = R(); let pts = [a]; for (let i = 0; i < 14; i++) pts.push(Math.pow(R(), 1.6)); pts.push(a);
  for (let l = 0; l < n; l++) {
    const np: number[] = [], amp = Math.pow(rough, l + 1) * 0.9;
    for (let i = 0; i < pts.length - 1; i++) np.push(pts[i], (pts[i] + pts[i + 1]) / 2 + (R() - 0.5) * amp);
    np.push(pts[pts.length - 1]); pts = np;
  }
  return (x: number) => { const t = (((x / W) % 1 + 1) % 1) * (pts.length - 1), i = Math.floor(t), f = t - i; return lerp(pts[i], pts[Math.min(i + 1, pts.length - 1)], f); };
}
/** Draws something at x, and again across the seam when it is near an edge. */
const wrap = (x: number, m: number, f: (x: number) => void) => { f(x); if (x < m) f(x + W); if (x > W - m) f(x - W); };

function layer(g: G, o: { base: number; amp: number; rough?: number; top: string; bottom: string; fog?: number; fogTo?: string; rim?: string }) {
  const f = ridge(9, o.rough ?? 0.55), y = (x: number) => o.base - o.amp * f(x);
  g.beginPath(); g.moveTo(0, H); for (let x = 0; x <= W; x += 1) g.lineTo(x, y(x)); g.lineTo(W, H); g.closePath();
  const gr = g.createLinearGradient(0, o.base - o.amp, 0, o.base + 60); gr.addColorStop(0, o.top); gr.addColorStop(1, o.bottom); g.fillStyle = gr; g.fill();
  if (o.rim) { g.save(); g.clip(); g.strokeStyle = o.rim; g.lineWidth = 1.2; g.beginPath(); for (let x = 0; x <= W; x += 1) g.lineTo(x, y(x) + 0.6); g.stroke(); g.restore(); }
  if (o.fog && o.fogTo) { const fg = g.createLinearGradient(0, o.base - o.amp * 0.4, 0, o.base + 18); fg.addColorStop(0, rgba(o.fogTo, 0)); fg.addColorStop(1, rgba(o.fogTo, o.fog)); g.fillStyle = fg; g.fillRect(0, o.base - o.amp, W, o.amp + 30); }
  return y;
}
function blobTree(g: G, x: number, y: number, s: number, dark: string, light: string, night: boolean) {
  g.fillStyle = night ? dark : '#2e261d'; g.fillRect(x - 1.2 * s, y - 7 * s, 2.4 * s, 7 * s);
  const rx = 8 * s, ry = 9 * s, cy = y - 15 * s;
  for (let i = 0; i < 70; i++) {
    const a = R() * 6.28, r = Math.sqrt(R()), px = x + Math.cos(a) * rx * r, py = cy + Math.sin(a) * ry * r;
    const shade = night ? R() * 0.25 : Math.max(0, Math.min(1, 0.5 - (px - x) / (rx * 2) * 0.6 - (py - cy) / (ry * 2) * 0.9 + (R() - 0.5) * 0.4));
    g.fillStyle = mixc(dark, light, shade); g.beginPath(); g.arc(px, py, (1.6 + R() * 2.2) * s, 0, 7); g.fill();
  }
}
function cypress(g: G, x: number, y: number, s: number, dark: string, light: string, night: boolean) {
  for (let i = 0; i < 60; i++) {
    const t = R(), h = t * 30 * s, w = (1 - t) * (1 - t * 0.2) * 4.5 * s * Math.sin(Math.PI * Math.min(1, t * 1.15 + 0.05));
    const px = x + (R() - 0.5) * 2 * w, py = y - h;
    const shade = night ? R() * 0.2 : Math.max(0, 0.6 - (px - x) / (w + 0.1) * 0.35 - t * 0.1 + (R() - 0.5) * 0.3);
    g.fillStyle = mixc(dark, light, shade); g.beginPath(); g.ellipse(px, py, 1.6 * s, 2.6 * s, 0, 0, 7); g.fill();
  }
}
function pine(g: G, x: number, y: number, s: number, dark: string, light: string, night: boolean) {
  g.fillStyle = dark; g.fillRect(x - 0.8 * s, y - 5 * s, 1.6 * s, 5 * s);
  for (let k = 0; k < 7; k++) {
    const ty = y - 4 * s - k * 3.6 * s, w = (7 - k) * 1.4 * s + 1;
    g.fillStyle = night ? mixc(dark, light, 0.1 * R()) : mixc(dark, light, 0.15 + 0.25 * R());
    g.beginPath(); g.moveTo(x - w, ty); for (let j = 0; j < 6; j++) g.lineTo(x - w + j * w / 3, ty + (j % 2 ? -1 : 1) * 1.2 * s);
    g.lineTo(x + w, ty); g.lineTo(x, ty - 5 * s); g.closePath(); g.fill();
  }
}
function house(g: G, x: number, y: number, s: number, c: string, night: boolean) {
  g.fillStyle = c; g.beginPath(); g.moveTo(x, y); g.lineTo(x, y - 9 * s); g.lineTo(x + 9 * s, y - 15 * s); g.lineTo(x + 18 * s, y - 9 * s); g.lineTo(x + 18 * s, y); g.fill();
  g.fillRect(x + 13 * s, y - 17 * s, 2 * s, 5 * s);
  if (night) {
    const gl = g.createRadialGradient(x + 9 * s, y - 5 * s, 0, x + 9 * s, y - 5 * s, 16 * s); gl.addColorStop(0, 'rgba(255,200,110,.35)'); gl.addColorStop(1, 'rgba(255,200,110,0)');
    g.fillStyle = gl; g.fillRect(x - 10 * s, y - 22 * s, 40 * s, 32 * s); g.fillStyle = '#ffd38a';
  } else {
    g.fillStyle = '#e8e0cf'; g.fillRect(x, y - 9 * s, 18 * s, 9 * s); g.fillStyle = '#9b4a35';
    g.beginPath(); g.moveTo(x - s, y - 9 * s); g.lineTo(x + 9 * s, y - 15.5 * s); g.lineTo(x + 19 * s, y - 9 * s); g.fill(); g.fillStyle = '#5b6470';
  }
  g.fillRect(x + 4.5 * s, y - 6.5 * s, 3 * s, 3 * s); g.fillRect(x + 11 * s, y - 6.5 * s, 3 * s, 3 * s);
}
/** Grass seen in perspective: short strokes near the skyline, longer ones toward the feet, then an even tone straight down. */
function grass(g: G, y0: number, c1: string, c2: string, night: boolean) {
  const y1 = H * 0.8;
  for (let i = 0; i < 26000; i++) {
    const y = lerp(y0, y1, Math.pow(R(), 0.8)), x = R() * W, d = (y - y0) / 170, h = 1 + d * 7;
    g.strokeStyle = mixc(c1, c2, R() * (night ? 0.3 : 1)); g.globalAlpha = Math.min(1, 0.35 + 0.5 * d); g.lineWidth = 0.4 + d * 0.8;
    g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + (R() - 0.5) * 3, y - h * 0.6, x + (R() - 0.5) * 4, y - h); g.stroke();
  }
  g.globalAlpha = 1;
  const f = g.createLinearGradient(0, H * 0.62, 0, H); f.addColorStop(0, rgba(c1, 0)); f.addColorStop(0.5, c1); f.addColorStop(1, c1);
  g.fillStyle = f; g.fillRect(0, H * 0.62, W, H * 0.38);
}

export type LandKind = 'country' | 'lake' | 'flat';
/** The user's choice in Settings: a view that changes from place to place, or always the same kind. */
export type LandPref = 'auto' | LandKind;

function paint(kind: LandKind, night: boolean, s: number, pxW = PX_W): HTMLCanvasElement {
  const pxH = Math.round(pxW * SPAN_DEG / 360), c = document.createElement('canvas'); c.width = pxW; c.height = pxH;
  const g = c.getContext('2d')!; g.scale(pxW / W, pxH / H); seed = s;
  const skyLow = night ? '#1d2a55' : '#a9c0dc';
  if (kind === 'flat') {
    // No scenery: plain, even ground from the true horizon down, so nothing hides the lowest stars.
    const fg = g.createLinearGradient(0, HZ, 0, H); fg.addColorStop(0, night ? '#141c3a' : '#6f8a62'); fg.addColorStop(0.25, night ? '#0b1026' : '#55704a'); fg.addColorStop(1, night ? '#060914' : '#3c5434');
    g.fillStyle = fg; g.fillRect(0, HZ, W, H - HZ);
  } else if (kind === 'country') {
    const P = night ? { far: ['#33407a', '#26315e'], mid: ['#1c2650', '#151d3e'], near: ['#0f1630', '#090e20'], tree: ['#060914', '#141d38'] }
      : { far: ['#9fb2c9', '#a9bccc'], mid: ['#7d9a7a', '#6c8a60'], near: ['#5c7d45', '#3e5a2e'], tree: ['#1f3518', '#6e9a4c'] };
    layer(g, { base: HZ + 2, amp: 70, top: night ? '#3d4a86' : '#b4c2d6', bottom: night ? '#2e3a6c' : '#bccad9', fog: 0.6, fogTo: skyLow });
    layer(g, { base: HZ + 8, amp: 42, top: P.far[0], bottom: P.far[1], fog: 0.5, fogTo: skyLow, rim: night ? '#5a6aa8' : undefined });
    const m = layer(g, { base: HZ + 16, amp: 22, top: P.mid[0], bottom: P.mid[1], fog: 0.35, fogTo: skyLow });
    for (let i = 0; i < 110; i++) { const x = R() * W, cyp = R() < 0.35, sc = 0.55 + R() * 0.2; wrap(x, 20, x => (cyp ? cypress : blobTree)(g, x, m(x) + 4, sc, night ? P.tree[0] : '#4a6440', night ? mixc(P.tree[0], P.tree[1], 0.6) : '#93ad80', night)); }
    for (let k = 0; k < 3; k++) { const x = (k + R() * 0.6) * W / 3; house(g, x, m(x + 7) + 6, 0.8, P.tree[0], night); }
    const n = layer(g, { base: HZ + 44, amp: 14, top: P.near[0], bottom: P.near[1] });
    grass(g, HZ + 38, night ? '#070b18' : '#3c5a2a', night ? '#121a32' : '#8fb562', night);
    for (let i = 0; i < 26; i++) { const x = R() * W, cyp = R() < 0.3, sc = 1.3 + R() * 0.5; wrap(x, 40, x => (cyp ? cypress : blobTree)(g, x, n(x) + 6, sc, P.tree[0], P.tree[1], night)); }
  } else {
    const P = night ? { far: ['#2a3666', '#1f2a52'], tree: ['#05080f', '#18213c'], water: ['#0f1838', '#060a1a'] } : { far: ['#8ea6c2', '#a1b6cb'], tree: ['#173020', '#4f7a52'], water: ['#5d8fc0', '#2f5f8c'] };
    layer(g, { base: HZ + 4, amp: 80, top: night ? '#34417a' : '#a9b9cf', bottom: night ? '#2a356a' : '#b3c2d4', fog: 0.6, fogTo: skyLow });
    const f = layer(g, { base: HZ + 9, amp: 46, top: P.far[0], bottom: P.far[1], fog: 0.5, fogTo: skyLow, rim: night ? '#4c5c98' : undefined });
    const shore = HZ + 10;
    for (let i = 0; i < 700; i++) { const x = R() * W, sc = 0.45 + R() * 0.25; wrap(x, 12, x => pine(g, x, shore, sc, P.tree[0], P.tree[1], night)); }
    const wg = g.createLinearGradient(0, shore, 0, shore + 90); wg.addColorStop(0, P.water[0]); wg.addColorStop(1, P.water[1]); g.fillStyle = wg; g.fillRect(0, shore, W, 92);
    g.save(); g.globalAlpha = 0.25; g.translate(0, 2 * shore + 4); g.scale(1, -1); g.fillStyle = P.far[0];
    g.beginPath(); g.moveTo(0, shore); for (let x = 0; x <= W; x++) g.lineTo(x, Math.min(f(x), shore)); g.lineTo(W, shore); g.fill(); g.restore();
    for (let i = 0; i < (night ? 900 : 600); i++) { const y = shore + 4 + Math.pow(R(), 1.5) * 84; g.fillStyle = night ? `rgba(200,215,255,${0.08 + R() * 0.25})` : `rgba(255,255,255,${0.2 + R() * 0.4})`; g.fillRect(R() * W, y, 4 + R() * 20 * (y - HZ) / 60, 0.8); }
    const n = layer(g, { base: HZ + 100, amp: 14, top: night ? '#080c1a' : '#2f4c2c', bottom: night ? '#05070f' : '#22381f' });
    grass(g, HZ + 96, night ? '#05070f' : '#2c4a26', night ? '#121a30' : '#6f9a50', night);
    for (let i = 0; i < 60; i++) { const x = R() * W, sc = 1.4 + R() * 0.6; wrap(x, 20, x => pine(g, x, n(x) + 8, sc, P.tree[0], P.tree[1], night)); }
  }
  return c;
}

/** Night and day canvases for a place. The kind and the shapes follow the seed, so each place keeps its own view. */
export function paintLandscape(s: number, pref: LandPref = 'auto'): { night: HTMLCanvasElement; day: HTMLCanvasElement; kind: LandKind } {
  const n = Math.floor(Math.abs(s) * 1000) + 7;
  const kind: LandKind = pref !== 'auto' ? pref : n % 3 === 0 ? 'lake' : 'country';
  return { night: paint(kind, true, n), day: paint(kind, false, n), kind };
}

/** A small picture of a kind of view, for Settings: a slice of the day painting around the horizon. */
export function landPreview(kind: LandKind, night: boolean, out: HTMLCanvasElement) {
  const src = paint(kind, night, kind === 'lake' ? 3108 : 3107, 1600), g = out.getContext('2d')!;
  const top = Math.round(src.height * 0.0), h = Math.round(src.height * 0.55), w = h * out.width / out.height;
  g.fillStyle = night ? '#0b1126' : '#8fb0d8'; g.fillRect(0, 0, out.width, out.height);
  const sk = g.createLinearGradient(0, 0, 0, out.height); sk.addColorStop(0, night ? '#03050f' : '#3f73bd'); sk.addColorStop(0.5, night ? '#16224a' : '#a9c0dc'); g.fillStyle = sk; g.fillRect(0, 0, out.width, out.height);
  g.drawImage(src, 0, top, w, h, 0, 0, out.width, out.height);
}
