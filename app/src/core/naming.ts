// "Buy a star": a private, in-app name for a star or constellation, with a certificate picture and a link to share.
//
// Nothing here needs a server: the name lives on the buyer's device, and the share link carries the name and message
// inside the link itself. (That also means a link is not proof of payment; when the store apps exist, a small signing
// service can close that gap.) Photos stay on the device and on the certificate picture only.
import type { ObjId, SkyObj, StarGift } from './types';

export type PriceTier = 'faint' | 'bright' | 'famous' | 'constellation' | 'planet';
/** Store product per tier. Prices here are placeholders shown until the store reports real, localized prices. */
export const NAMING: Record<PriceTier, { product: string; price: string }> = {
  faint: { product: 'starloom_star_faint', price: '$2.99' },
  bright: { product: 'starloom_star_bright', price: '$5.99' },
  famous: { product: 'starloom_star_famous', price: '$12.99' },
  constellation: { product: 'starloom_constellation', price: '$19.99' },
  planet: { product: 'starloom_planet', price: '$24.99' },
};
/** Stars, constellations and the seven planets can be bought; the Sun and Moon cannot. */
export const canBuy = (o: SkyObj) => o.kind === 'star' || o.kind === 'constellation' || o.kind === 'planet';
/** Popularity estimate from what we know offline: whether the star has a traditional name and how bright it is. */
export function tierOf(o: SkyObj): PriceTier {
  if (o.kind === 'constellation') return 'constellation';
  if (o.kind === 'planet') return 'planet';
  const named = !!o.names.en && !/^(HIP |\S+ [A-Z][A-Za-z]{2}$)/.test(o.names.en) && !o.names.en.startsWith(o.bayer ?? '\u0000');
  if (named && o.mag < 2.6) return 'famous';
  return named || o.mag < 4 ? 'bright' : 'faint';
}

const b64 = (s: string) => btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = (s: string) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)));
export const giftCode = (g: StarGift) => b64(JSON.stringify([g.obj, g.name, g.from, g.message, g.at]));
export function decodeGift(code: string): StarGift | null {
  try {
    const [obj, name, from, message, at] = JSON.parse(unb64(code));
    if (typeof obj !== 'string' || typeof name !== 'string' || !/^(star:\d+|con:[A-Za-z]{3}|planet:[a-z]+)$/.test(obj)) return null;
    return { gid: 'r' + code.slice(0, 24), obj, name: name.slice(0, 40), from: String(from ?? '').slice(0, 40), message: String(message ?? '').slice(0, 140), at: +at || Date.now(), received: true };
  } catch { return null; }
}
export const giftLink = (g: StarGift) => `${location.origin}${location.pathname}#gift=${giftCode(g)}`;

/** Downscales a chosen photo so it is cheap to keep on the device. */
export function shrinkPhoto(file: File, size = 420): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => {
      const s = Math.min(img.width, img.height), c = document.createElement('canvas'); c.width = c.height = size;
      c.getContext('2d')!.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, size, size);
      URL.revokeObjectURL(url); resolve(c.toDataURL('image/jpeg', 0.82));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('photo')); };
    img.src = url;
  });
}

export interface CertText {
  title: string; heading: string; real: string; coords: string; from: string; note: string;
  dateLabel: string; date: string; noLabel: string; display: string; body: string; rtl: boolean;
}
/** Stable certificate number derived from the purchase, e.g. SL-7K2M-9QXD. */
export function certNumber(g: StarGift): string {
  let h = 2166136261; for (const ch of g.gid + g.at) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
  const abc = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'; let out = ''; let v = h >>> 0;
  for (let i = 0; i < 8; i++) { out += abc[v % 32]; v = Math.floor(v / 32) + (i === 3 ? (g.at % 1048576) : 0); }
  return `SL-${out.slice(0, 4)}-${out.slice(4)}`;
}

/** Draws the certificate as a 1080×1350 picture: framed, with the Starloom seal, the sky position and a number. */
export async function certificateBlob(g: StarGift, tx: CertText): Promise<Blob> {
  const W = 1080, H = 1350, c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d')!;
  const GOLD = '#F2C879', SOFT = '#F6D696';
  const bg = x.createRadialGradient(W / 2, H * 0.36, 0, W / 2, H / 2, H * 0.85); bg.addColorStop(0, '#1a2858'); bg.addColorStop(0.55, '#0b1230'); bg.addColorStop(1, '#050816'); x.fillStyle = bg; x.fillRect(0, 0, W, H);
  let seed = 9; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 300; i++) { x.fillStyle = `rgba(220,230,255,${0.12 + rnd() * 0.5})`; x.beginPath(); x.arc(rnd() * W, rnd() * H, 0.5 + rnd() * 1.6, 0, 7); x.fill(); }
  // frame: a heavy and a fine gold rule, with woven thread fans in the corners (the Starloom motif)
  x.strokeStyle = GOLD; x.lineWidth = 4; x.strokeRect(38, 38, W - 76, H - 76);
  x.lineWidth = 1.2; x.globalAlpha = 0.7; x.strokeRect(56, 56, W - 112, H - 112); x.globalAlpha = 1;
  const fan = (ox: number, oy: number, sx: number, sy: number) => { x.lineWidth = 1; x.globalAlpha = 0.5; const L = 150, N = 12;
    for (let k = 0; k <= N; k++) { const t = k / N; x.beginPath(); x.moveTo(ox + sx * L * t, oy); x.lineTo(ox, oy + sy * L * (1 - t)); x.stroke(); } x.globalAlpha = 1; };
  fan(56, 56, 1, 1); fan(W - 56, 56, -1, 1); fan(56, H - 56, 1, -1); fan(W - 56, H - 56, -1, -1);
  const mark = (cx: number, cy: number, R: number, lw: number) => { const K = 13; x.strokeStyle = GOLD; x.lineWidth = lw;
    for (let q = 0; q < 4; q++) { const a0 = q * Math.PI / 2 - Math.PI / 2, a1 = a0 + Math.PI / 2; for (let k = 1; k < K; k++) { const t = k / K; x.beginPath(); x.moveTo(cx + Math.cos(a0) * R * t, cy + Math.sin(a0) * R * t); x.lineTo(cx + Math.cos(a1) * R * (1 - t), cy + Math.sin(a1) * R * (1 - t)); x.stroke(); } }
    x.fillStyle = '#FFF6DC'; for (let q = 0; q < 4; q++) { x.beginPath(); x.arc(cx + Math.cos(q * Math.PI / 2) * R, cy + Math.sin(q * Math.PI / 2) * R, R * 0.045, 0, 7); x.fill(); } };
  x.textAlign = 'center'; x.direction = tx.rtl ? 'rtl' : 'ltr';
  const line = (s: string, y: number, font: string, color: string, maxW = W - 220) => { x.font = font; x.fillStyle = color; x.fillText(s, W / 2, y, maxW); };
  const spaced = (s: string, y: number, font: string, color: string, gap: string) => { try { (x as unknown as { letterSpacing: string }).letterSpacing = tx.rtl ? '0px' : gap; } catch { /* no tracking */ } line(s, y, font, color); try { (x as unknown as { letterSpacing: string }).letterSpacing = '0px'; } catch { /* ignore */ } };
  const rule = (y: number, half: number) => { const gr = x.createLinearGradient(W / 2 - half, 0, W / 2 + half, 0); gr.addColorStop(0, 'rgba(242,200,121,0)'); gr.addColorStop(0.5, GOLD); gr.addColorStop(1, 'rgba(242,200,121,0)'); x.strokeStyle = gr; x.lineWidth = 1.5; x.beginPath(); x.moveTo(W / 2 - half, y); x.lineTo(W / 2 + half, y); x.stroke(); };
  mark(W / 2, 168, 64, 1.3);
  x.direction = 'ltr'; try { (x as unknown as { letterSpacing: string }).letterSpacing = '10px'; } catch { /* no tracking */ } line('STARLOOM', 282, `400 26px 'Marcellus', serif`, SOFT); try { (x as unknown as { letterSpacing: string }).letterSpacing = '0px'; } catch { /* ignore */ } x.direction = tx.rtl ? 'rtl' : 'ltr';
  spaced(tx.rtl ? tx.title : tx.title.toUpperCase(), 356, `400 44px ${tx.display}`, '#EEF2FF', '6px');
  rule(388, 300);
  line(tx.heading, 452, `400 30px ${tx.body}`, '#C6CEEA');
  let size = 118; x.font = `500 ${size}px ${tx.display}`; while (x.measureText(g.name).width > W - 240 && size > 50) { size -= 6; x.font = `500 ${size}px ${tx.display}`; }
  x.shadowColor = 'rgba(242,200,121,0.55)'; x.shadowBlur = 26; line(g.name, 584, `500 ${size}px ${tx.display}`, SOFT); x.shadowBlur = 0;
  rule(626, 220);
  line(tx.real, 682, `400 28px ${tx.body}`, '#C6CEEA');
  if (tx.coords) line(tx.coords, 724, `400 24px ${tx.body}`, '#A9B4D6');
  // middle block (photo, message, from): measured first, then centred in the space above the seal so nothing collides
  const top = tx.coords ? 760 : 726, bottom = H - 300, fromH = tx.from ? 50 : 0;
  let mf = 34, rows: string[] = [];
  const wrap = () => { x.font = `italic 400 ${mf}px ${tx.body}`; rows = []; let row = '';
    for (const w of g.message.trim().split(/\s+/).filter(Boolean)) { if (row && x.measureText(row + ' ' + w).width > W - 260) { rows.push(row); row = w; } else row = row ? row + ' ' + w : w; }
    if (row) rows.push(row); };
  wrap(); while (rows.length > (g.photo ? 2 : 4) && mf > 22) { mf -= 2; wrap(); }
  const lh = Math.round(mf * 1.38), textH = rows.length * lh + (rows.length ? 10 : 0) + fromH;
  const R = g.photo ? Math.max(56, Math.min(96, (bottom - top - textH - 34) / 2)) : 0, blockH = (R ? R * 2 + 34 : 0) + textH;
  let y = top + Math.max(0, (bottom - top - blockH) / 2);
  if (g.photo) {
    const img = new Image(); await new Promise<void>(r => { img.onload = () => r(); img.onerror = () => r(); img.src = g.photo!; });
    const cy = y + R; x.save(); x.beginPath(); x.arc(W / 2, cy, R, 0, 7); x.clip();
    if (img.naturalWidth) { const k = Math.max(2 * R / img.naturalWidth, 2 * R / img.naturalHeight), dw = img.naturalWidth * k, dh = img.naturalHeight * k; x.drawImage(img, W / 2 - dw / 2, cy - dh / 2, dw, dh); }
    x.restore();
    x.strokeStyle = GOLD; x.lineWidth = 3; x.beginPath(); x.arc(W / 2, cy, R, 0, 7); x.stroke(); x.lineWidth = 1; x.globalAlpha = 0.6; x.beginPath(); x.arc(W / 2, cy, R + 10, 0, 7); x.stroke(); x.globalAlpha = 1;
    y += R * 2 + 34;
  }
  x.textBaseline = 'top';
  if (rows.length) { x.font = `italic 400 ${mf}px ${tx.body}`; x.fillStyle = '#EEF2FF'; for (const r of rows) { x.fillText(r, W / 2, y, W - 220); y += lh; } y += 10; }
  if (tx.from) line(tx.from, y + 6, `600 32px ${tx.body}`, GOLD);
  x.textBaseline = 'alphabetic';
  // seal: rayed gold ring with the mark inside
  const sy = H - 196, sx = W / 2; x.strokeStyle = GOLD;
  for (let k = 0; k < 48; k++) { const a = k * Math.PI / 24, r0 = 62, r1 = k % 2 ? 74 : 82; x.lineWidth = 1.4; x.globalAlpha = 0.85; x.beginPath(); x.moveTo(sx + Math.cos(a) * r0, sy + Math.sin(a) * r0); x.lineTo(sx + Math.cos(a) * r1, sy + Math.sin(a) * r1); x.stroke(); }
  x.globalAlpha = 1; x.lineWidth = 2.5; x.beginPath(); x.arc(sx, sy, 60, 0, 7); x.stroke(); x.lineWidth = 1; x.beginPath(); x.arc(sx, sy, 52, 0, 7); x.stroke();
  x.fillStyle = '#0b1230'; x.beginPath(); x.arc(sx, sy, 51, 0, 7); x.fill(); mark(sx, sy, 40, 1);
  // date and number either side of the seal
  const col = (cx: number, label: string, value: string) => { x.font = `400 21px ${tx.body}`; x.fillStyle = '#8B98C2'; x.fillText(label, cx, sy - 12, 300); x.font = `500 27px ${tx.body}`; x.fillStyle = '#EEF2FF'; x.fillText(value, cx, sy + 26, 300);
    x.strokeStyle = 'rgba(242,200,121,0.5)'; x.lineWidth = 1; x.beginPath(); x.moveTo(cx - 130, sy + 44); x.lineTo(cx + 130, sy + 44); x.stroke(); };
  col(tx.rtl ? W - 250 : 250, tx.dateLabel, tx.date); col(tx.rtl ? 250 : W - 250, tx.noLabel, '\u2066' + certNumber(g) + '\u2069');
  line(tx.note, H - 82, `400 21px ${tx.body}`, '#8B98C2');
  return new Promise(res => c.toBlob(b => res(b!), 'image/png'));
}
