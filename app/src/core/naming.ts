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

export interface CertText { heading: string; real: string; from: string; note: string; date: string; display: string; body: string; rtl: boolean; }
/** Draws the certificate as a 1080×1350 picture. */
export async function certificateBlob(g: StarGift, tx: CertText): Promise<Blob> {
  const W = 1080, H = 1350, c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d')!;
  const bg = x.createRadialGradient(W / 2, H * 0.32, 0, W / 2, H / 2, H * 0.8); bg.addColorStop(0, '#17234f'); bg.addColorStop(1, '#060918'); x.fillStyle = bg; x.fillRect(0, 0, W, H);
  let seed = 9; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 260; i++) { x.fillStyle = `rgba(220,230,255,${0.15 + rnd() * 0.6})`; x.beginPath(); x.arc(rnd() * W, rnd() * H, 0.6 + rnd() * 1.8, 0, 7); x.fill(); }
  x.strokeStyle = 'rgba(242,200,121,0.45)'; x.lineWidth = 2; x.strokeRect(36, 36, W - 72, H - 72);
  // the Starloom mark
  const cx = W / 2, cy = 190, R = 96, K = 13; x.strokeStyle = '#F2C879'; x.lineWidth = 1.6;
  for (let q = 0; q < 4; q++) { const a0 = q * Math.PI / 2 - Math.PI / 2, a1 = a0 + Math.PI / 2; for (let k = 1; k < K; k++) { const t = k / K; x.beginPath(); x.moveTo(cx + Math.cos(a0) * R * t, cy + Math.sin(a0) * R * t); x.lineTo(cx + Math.cos(a1) * R * (1 - t), cy + Math.sin(a1) * R * (1 - t)); x.stroke(); } }
  x.textAlign = 'center'; x.direction = tx.rtl ? 'rtl' : 'ltr';
  const line = (s: string, y: number, font: string, color: string, maxW = W - 180) => { x.font = font; x.fillStyle = color; x.fillText(s, W / 2, y, maxW); };
  line('STARLOOM', 342, `400 30px 'Marcellus', serif`, '#F6D696');
  line(tx.heading, 450, `400 34px ${tx.body}`, '#C6CEEA');
  let size = 110; x.font = `500 ${size}px ${tx.display}`; while (x.measureText(g.name).width > W - 200 && size > 48) { size -= 6; x.font = `500 ${size}px ${tx.display}`; }
  line(g.name, 590, `500 ${size}px ${tx.display}`, '#F6D696');
  line(tx.real, 670, `400 30px ${tx.body}`, '#A9B4D6');
  let y = 760;
  if (g.photo) {
    const img = new Image(); await new Promise<void>(r => { img.onload = () => r(); img.onerror = () => r(); img.src = g.photo!; });
    x.save(); x.beginPath(); x.arc(W / 2, y + 130, 130, 0, 7); x.clip(); x.drawImage(img, W / 2 - 130, y, 260, 260); x.restore();
    x.strokeStyle = '#F2C879'; x.lineWidth = 3; x.beginPath(); x.arc(W / 2, y + 130, 130, 0, 7); x.stroke(); y += 320;
  } else y += 40;
  if (g.message) { x.font = `400 36px ${tx.body}`; x.fillStyle = '#EEF2FF'; const words = g.message.split(/\s+/); let row = '';
    for (const w of words) { if (x.measureText(row + ' ' + w).width > W - 220 && row) { x.fillText(row, W / 2, y); y += 50; row = w; } else row = row ? row + ' ' + w : w; }
    if (row) { x.fillText(row, W / 2, y); y += 70; } }
  if (tx.from) line(tx.from, y, `600 34px ${tx.body}`, '#F2C879');
  line(tx.date, H - 150, `400 26px ${tx.body}`, '#A9B4D6');
  line(tx.note, H - 96, `400 22px ${tx.body}`, '#8B98C2');
  return new Promise(res => c.toBlob(b => res(b!), 'image/png'));
}
