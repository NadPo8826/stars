// Public names: a second kind of star name, seen by every Starloom user, one per star.
//
// PREPARED, AND SWITCHED OFF. Today the app sells private names only (see naming.ts). Everything a public name needs
// inside the app is here and in the screens, behind PUBLIC_NAMES. Before the switch is turned on, these must exist:
//   1. The naming server, with the calls of NameRegistry below (setNameRegistry in main.tsx plugs it in).
//   2. The three store products in PUBLIC_NAMING, created in App Store Connect and Google Play.
//   3. Someone approving names: a public name is shown to others only after it has been checked.
//   4. The public-names section of the terms, and the stores' "user-generated content" answers changed to yes
//      (both stores then require what is built here: a check before a name appears, and a way to report one).
// store/public-names.md has the full list.
//
// How the two kinds live together:
//   - A star can have any number of private names and at most one public name. Someone else holding the public name
//     does not stop anyone from giving the same star a private name and sharing it.
//   - On a person's own map their own name comes first (bought or received), then the public name, then nothing.
//   - A public name never replaces the real name: it is shown beside it, marked as a Starloom name.
//   - Only stars take public names. Constellations, planets and the Moon stay private.
//   - Only the name itself is public. The dedication, the sender and the photo stay on the certificate and the link.
//
// What the server keeps for a public name: the star, the name, the date, its state (waiting, shown, refused) and a
// secret key. The key is handed to the buyer's app when the name is claimed and is what lets that app, and no other,
// change or release the name later: there are no accounts.
import type { ObjId, PublicName, SkyObj, StarGift } from './types';
import type { PriceTier } from './naming';

/** The switch. While it is false nothing about public names is shown, loaded or sent anywhere. */
export const PUBLIC_NAMES = false;
const DEV_KEY = 'starloom.publicNames.dev';
/** True when public names are on. In a development build they can also be tried by setting the storage entry
 *  `starloom.publicNames.dev` to 1; that path does not exist in the published app. */
export function publicNamesOn(): boolean {
  if (PUBLIC_NAMES) return true;
  if (!import.meta.env.DEV) return false;
  try { return localStorage.getItem(DEV_KEY) === '1'; } catch { return false; }
}

/** Store product per tier. Prices are placeholders, about three times the private name for the same star. */
export const PUBLIC_NAMING: Record<'faint' | 'bright' | 'famous', { product: string; price: string }> = {
  faint: { product: 'starloom_public_faint', price: '$14.99' },
  bright: { product: 'starloom_public_bright', price: '$29.99' },
  famous: { product: 'starloom_public_famous', price: '$59.99' },
};
export const canBuyPublic = (o: SkyObj) => o.kind === 'star';
export const publicTier = (t: PriceTier) => (t === 'faint' || t === 'bright' || t === 'famous' ? t : null);

export type ClaimResult =
  | { state: 'pending' | 'live' | 'refused'; key: string }   // the star is ours: the name waits for its check, is shown, or must be changed
  | { state: 'taken' };                                      // someone else got there first
/** The naming server, as the app sees it. */
export interface NameRegistry {
  /** Every public name that is shown to everyone. The list is small (one entry per sold name) and is kept on the
   *  device between visits, so the sky has its names without a connection. */
  all(): Promise<PublicName[]>;
  /** Holds the star for a few minutes while the buyer pays, so two people cannot pay for the same star.
   *  Null when the star already has a public name or is being held for someone else. */
  reserve(obj: ObjId): Promise<{ hold: string } | null>;
  /** Called after payment, with the hold and the store's proof of purchase. */
  claim(hold: string, g: StarGift, receipt?: string): Promise<ClaimResult>;
  /** Where a name we own stands now (asked when the app opens, while a name is waiting). */
  status(obj: ObjId, key: string): Promise<'pending' | 'live' | 'refused' | 'gone'>;
  /** Changes a name we own. It is checked again before it is shown. */
  rename(obj: ObjId, key: string, name: string): Promise<'pending' | 'live' | 'refused'>;
  /** Gives the public name up, for good. */
  release(obj: ObjId, key: string): Promise<void>;
  /** Anyone can flag a public name as not fit to be shown. */
  report(obj: ObjId): Promise<void>;
  /** False for the built-in stand-in, which keeps everything on this device. */
  readonly real: boolean;
}

// ---- the stand-in used until the server exists: "public" names that only this device knows
const LOCAL_KEY = 'starloom.publicNames.local';
type LocalRow = PublicName & { key: string };
const readLocal = (): LocalRow[] => { try { return JSON.parse(localStorage.getItem(LOCAL_KEY) || '[]'); } catch { return []; } };
const writeLocal = (rows: LocalRow[]) => { try { localStorage.setItem(LOCAL_KEY, JSON.stringify(rows)); } catch { /* storage blocked */ } };
export const localRegistry: NameRegistry = {
  async all() { return readLocal().map(({ obj, name, at }) => ({ obj, name, at })); },
  async reserve(obj) { return readLocal().some(r => r.obj === obj) ? null : { hold: 'local:' + obj }; },
  async claim(_hold, g) {
    const rows = readLocal(); if (rows.some(r => r.obj === g.obj)) return { state: 'taken' };
    const key = 'k' + Math.random().toString(36).slice(2); writeLocal([...rows, { obj: g.obj, name: g.name, at: g.at, key }]); return { state: 'live', key };
  },
  async status(obj, key) { return readLocal().some(r => r.obj === obj && r.key === key) ? 'live' : 'gone'; },
  async rename(obj, key, name) { writeLocal(readLocal().map(r => (r.obj === obj && r.key === key ? { ...r, name } : r))); return 'live'; },
  async release(obj, key) { writeLocal(readLocal().filter(r => !(r.obj === obj && r.key === key))); },
  async report() { /* nothing to tell: the stand-in has no one to report to */ },
  real: false,
};

let registry: NameRegistry = localRegistry;
export function setNameRegistry(r: NameRegistry) { registry = r; }
export const nameRegistry = () => registry;
