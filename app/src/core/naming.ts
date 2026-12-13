// "Buy a star": a private, in-app name for a star or constellation, with a certificate picture and a link to share.
//
// Nothing here needs a server: the name lives on the buyer's device, and the share link carries the name and message
// inside the link itself. (That also means a link is not proof of payment; when the store apps exist, a small signing
// service can close that gap.) Photos stay on the device and on the certificate picture only.
import type { ObjId, SkyObj, StarGift } from './types';
import { publicBase } from './native';

export type PriceTier = 'faint' | 'bright' | 'famous' | 'constellation' | 'planet' | 'moon';
/** Store product per tier. Prices here are placeholders shown until the store reports real, localized prices. */
export const NAMING: Record<PriceTier, { product: string; price: string }> = {
  faint: { product: 'starloom_star_faint', price: '$4.99' },
  bright: { product: 'starloom_star_bright', price: '$9.99' },
  famous: { product: 'starloom_star_famous', price: '$19.99' },
  constellation: { product: 'starloom_constellation', price: '$24.99' },
  planet: { product: 'starloom_planet', price: '$29.99' },
  moon: { product: 'starloom_moon', price: '$39.99' },
};
/** Stars, constellations, the seven planets and the Moon can be bought. The Sun cannot: a name is something to go and find in the sky,
 *  and the app must never lead anyone to look for the Sun. */
export const canBuy = (o: SkyObj) => o.kind === 'star' || o.kind === 'constellation' || o.kind === 'planet' || o.kind === 'moon';
/** The wording of the "buy this" button for an object. */
export const buyEntryKey = (o: SkyObj): 'buy.entryCon' | 'buy.entryPlanet' | 'buy.entryMoon' | 'buy.entry' => (o.kind === 'constellation' ? 'buy.entryCon' : o.kind === 'planet' ? 'buy.entryPlanet' : o.kind === 'moon' ? 'buy.entryMoon' : 'buy.entry');
/** The stars almost everyone has heard of: the only ones at the top star price. Other named bright stars (Mirzam, Alioth…) are 'bright'. */
// Sirius, Canopus, Arcturus, Alpha Centauri, Vega, Capella, Rigel, Procyon, Betelgeuse, Altair, Aldebaran, Spica, Antares, Pollux,
// Fomalhaut, Deneb, Regulus, Polaris. (Castor, Algol, Mizar and Acrux were moved down to 'bright'.)
const FAMOUS = new Set([32349, 30438, 69673, 71683, 91262, 24608, 24436, 37279, 27989, 97649, 21421, 65474, 80763, 37826, 113368, 102098, 49669, 11767]);
/** Popularity estimate from what we know offline: whether the star is one of the famous few, has a traditional name, and how bright it is. */
export function tierOf(o: SkyObj): PriceTier {
  if (o.kind === 'constellation') return 'constellation';
  if (o.kind === 'planet') return 'planet';
  if (o.kind === 'moon') return 'moon';
  const named = !!o.names.en && !/^(HIP |\S+ [A-Z][A-Za-z]{2}$)/.test(o.names.en) && !o.names.en.startsWith(o.bayer ?? '\u0000');
  if (FAMOUS.has(+o.id.slice(5))) return 'famous';
  return named || o.mag < 4 ? 'bright' : 'faint';
}

const b64 = (s: string) => btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = (s: string) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)));
export const giftCode = (g: StarGift) => b64(JSON.stringify([g.obj, g.name, g.from, g.message, g.at, ...(g.style && g.style !== 'midnight' ? [g.style] : [])]));
export function decodeGift(code: string): StarGift | null {
  try {
    const [obj, name, from, message, at, style] = JSON.parse(unb64(code));
    if (typeof obj !== 'string' || typeof name !== 'string' || !/^(star:\d+|con:[A-Za-z]{3}|planet:[a-z]+|moon)$/.test(obj)) return null;
    return { gid: 'r' + code.slice(0, 24), obj, name: name.slice(0, 40), from: String(from ?? '').slice(0, 40), message: String(message ?? '').slice(0, 140), at: +at || Date.now(), received: true, ...(style === 'charter' || style === 'atlas' ? { style } : {}) };
  } catch { return null; }
}
export const giftLink = (g: StarGift) => `${publicBase()}#gift=${giftCode(g)}`;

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

/** Stable certificate number, e.g. SL-7K2M-9QXD. It is derived from what the share link carries (object and time),
 *  so the buyer and the person who receives the link see the same number. */
export function certNumber(g: StarGift): string {
  let h = 2166136261; for (const ch of g.obj + '|' + g.at) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
  const abc = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'; let out = ''; let v = h >>> 0;
  for (let i = 0; i < 8; i++) { out += abc[v % 32]; v = Math.floor(v / 32) + (i === 3 ? (g.at % 1048576) : 0); }
  return `SL-${out.slice(0, 4)}-${out.slice(4)}`;
}
