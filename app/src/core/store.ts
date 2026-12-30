// App state (zustand). Small persisted preferences live in localStorage; everything else is in memory.
import { create } from 'zustand';
import type { Catalog } from './catalog';
import type { BodyState } from './astro';
import type { GeoLocation, Layers, ObjId, PublicName, StarGift } from './types';
import { nameRegistry, publicNamesOn } from './registry';

/** The lesson topics of the Learn tab. */
export type Topic = 'basics' | 'stars' | 'constellations';

export type Screen =
  | { name:'lab'; compare:boolean } | { name: 'find' } | { name: 'tonight' } | { name: 'night'; part: 'hours' | 'week' | 'tours'; off: number } | { name: 'learn' } | { name: 'lesson'; id: string } | { name: 'lessons'; topic: Topic } | { name: 'practice' }
  | { name: 'object'; id: ObjId } | { name: 'settings' } | { name: 'profile' } | { name: 'calendar'; at: number } | { name: 'about' } | { name: 'location' } | { name: 'calibrate' } | { name: 'gallery'; kind?: 'stars' | 'constellations' | 'deepsky' | 'myths' } | { name: 'myth'; id: string } | { name: 'saved' }
  | { name: 'buy'; id: ObjId } | { name: 'gift'; gid: string } | { name: 'when'; id: ObjId };

interface Clock { real: number; sim: number; rate: number; }

/** Something in the sky the user marked with the bell, to find again under Saved and (in the store apps) to be reminded of.
 *  A pass of a satellite, the hours an object can be seen on one night, the day an object comes back into view, or a dated
 *  event such as an eclipse. Texts are made when shown, except for events, which keep theirs. */
export interface Mark {
  kind: 'pass' | 'window' | 'back' | 'event'; obj: ObjId | null;
  /** When it starts, and for a pass or a window when it ends (ms). */
  at: number; end?: number;
  /** Pass: highest point and how light the sky is. Back: evening or morning sky. */
  alt?: number; sky?: 'dark' | 'dusk' | 'dawn' | 'day'; evening?: boolean;
  /** Event: its key in the list of coming events, what kind it is, and its texts as they were when marked. */
  key?: string; evKind?: string; title?: string; detail?: string;
  /** When to be reminded, if the user picked it (see core/alerts.ts). Missing means the usual time for its kind. */
  remind?: RemindChoice;
}
export type RemindChoice = 'm15' | 'm30' | 'h1' | 'eve' | 'day' | 'off';
/** How far apart two readings of the same thing may be: orbits and searches give slightly different times from day to day. */
const MARK_SLACK: Record<Mark['kind'], number> = { pass: 4 * 60e3, window: 6 * 3600e3, back: 3 * 86400e3, event: 2 * 86400e3 };
export const markOf = (marks: Mark[], m: Mark) => marks.find(x => x.kind === m.kind && x.obj === m.obj && x.key === m.key && Math.abs(x.at - m.at) < MARK_SLACK[m.kind]) ?? null;

export interface AppState {
  catalog: Catalog | null;
  lang: string;
  /** True once the user has picked a language in Settings. Until then the app follows the phone's language each time it opens. */
  langChosen: boolean;
  /** Which sky alerts the person switched on (store apps only). */
  alerts: AlertPrefs; cloudLimit: number;
  location: GeoLocation;
  clock: Clock;
  mode: 'touch' | 'sensor';
  sensor: 'unknown' | 'granted' | 'denied' | 'unavailable';
  ar: boolean;
  arMix: number;            // 0 camera only … 1 star map only
  night: boolean;
  layers: Layers;
  selected: ObjId | null;
  guide: ObjId | null;
  /** The compass-alignment mode: the sky is dragged sideways, or the phone is pointed at a known object, until the map matches the real sky. */
  align: boolean;
  /** The first tour of the sky screen's buttons is showing. */
  intro: boolean;
  /** Degrees added to the phone's compass direction: the user's own correction from the alignment mode. Kept between visits. */
  compassTrim: number;
  timePanel: boolean;
  stack: Screen[];
  bodies: BodyState[];
  toast: string | null;
  /** A button on the toast, when there is something to do about it. */
  toastAction: { label: string; run: () => void } | null;
  /** Bought star whose "you found it" celebration is playing now. */
  celebrate: string | null;
  /** Objects the user marked with a heart, newest first, and the last few object pages opened. */
  favs: ObjId[];
  /** Bought or received star names. Kept in their own storage entry because they can hold a photo. */
  gifts: StarGift[];
  /** Public names by star, as last heard from the naming server. Empty while public names are switched off. */
  publicNames: Record<string, PublicName>;
  recent: ObjId[];
  /** What the user marked with the bell, soonest first. */
  marks: Mark[];
  /** The object shown in the 3D close-up, the spot on the screen it grew out of (CSS pixels), and whether it is on its way out. */
  view3d: { id: ObjId; from: { x: number; y: number; r: number } | null; closing?: boolean } | null;
  /** The flight to the stars, while it is open: the star it set off for (null: free flight from Earth). */
  flight: { target: ObjId | null } | null;
  /** Bumped when satellite data arrives so views re-read it. */
  satVersion: number;
  /** Look of the ground: changes with the place, or always the countryside or the lake. */
  land: 'auto' | 'country' | 'lake' | 'flat';
}

const DEFAULT_LOCATION: GeoLocation = { lat: 31.78, lon: 35.22, name: '', source: 'default' };
const DEFAULT_LAYERS: Layers = { lines: true, art: true, labels: true, ground: true, milkyway: true, planets: true, dsos: true, satellites: true, paths: true, gridAlt: false, gridEq: false };

const PKEY = 'starloom.prefs';
export interface AlertPrefs { clear:boolean; iss: boolean; showers: boolean; events: boolean; }
type Prefs = Pick<AppState, 'lang' | 'langChosen' | 'alerts' | 'cloudLimit' | 'location' | 'night' | 'land' | 'layers' | 'favs' | 'recent' | 'marks' | 'compassTrim'>;
function loadPrefs(): Partial<Prefs> { try { return JSON.parse(localStorage.getItem(PKEY) || '{}'); } catch { return {}; } }
function savePrefs(s: AppState) { try { localStorage.setItem(PKEY, JSON.stringify({ lang: s.lang, langChosen: s.langChosen, alerts: s.alerts, cloudLimit:s.cloudLimit, location: s.location, night: s.night, land: s.land, layers: s.layers, favs: s.favs, recent: s.recent, marks: s.marks, compassTrim: s.compassTrim } satisfies Prefs)); } catch { /* storage may be blocked */ } }

const GKEY = 'starloom.gifts';
function loadGifts(): StarGift[] { try { return JSON.parse(localStorage.getItem(GKEY) || '[]'); } catch { return []; } }
const prefs = loadPrefs();
const browserLang = () => (typeof navigator !== 'undefined' ? navigator.language : 'en').slice(0, 2).toLowerCase().replace('iw', 'he');

export const useApp = create<AppState>(() => ({
  catalog: null,
  lang: prefs.langChosen && prefs.lang ? prefs.lang : browserLang(), langChosen: !!prefs.langChosen,
  cloudLimit:prefs.cloudLimit??20, alerts: { clear:false, iss: false, showers: false, events: false, ...(prefs.alerts || {}) },
  location: prefs.location || DEFAULT_LOCATION,
  clock: { real: Date.now(), sim: Date.now(), rate: 1 },
  mode: 'touch', sensor: 'unknown', ar: false, arMix: 0.6,
  night: !!prefs.night,
  land: prefs.land === 'country' || prefs.land === 'lake' || prefs.land === 'flat' ? prefs.land : 'auto',
  layers: { ...DEFAULT_LAYERS, ...(prefs.layers || {}) },
  selected: null, guide: null, align: false, intro: false, compassTrim: Number.isFinite(prefs.compassTrim) ? prefs.compassTrim! : 0, timePanel: false, stack: [], bodies: [], toast: null, toastAction: null, celebrate: null, satVersion: 0, view3d: null, flight: null,
  favs: prefs.favs || [], recent: prefs.recent || [], gifts: loadGifts(), publicNames: {},
  // Marks whose moment has passed are dropped when the app opens.
  marks: (prefs.marks || []).filter(m => (m.end ?? m.at) > Date.now() - 2 * 3600e3),
}));
useApp.subscribe(savePrefs);
useApp.subscribe((s, prev) => { if (s.gifts !== prev.gifts) { try { localStorage.setItem(GKEY, JSON.stringify(s.gifts)); } catch { /* storage full or blocked */ } } });

const set = useApp.setState, get = useApp.getState;

// ---- simulated time -------------------------------------------------------
/** Current simulated time in ms. Runs at `rate` × real time from the last anchor. */
export function simNow(): number { const c = get().clock; return c.sim + (Date.now() - c.real) * c.rate; }
export function setSimTime(ms: number) { set(s => ({ clock: { real: Date.now(), sim: ms, rate: s.clock.rate } })); }
export function setRate(rate: number) { set({ clock: { real: Date.now(), sim: simNow(), rate } }); }
export function resetTime() { set({ clock: { real: Date.now(), sim: Date.now(), rate: 1 } }); }
export function isLive(): boolean { const c = get().clock; return c.rate === 1 && Math.abs(simNow() - Date.now()) < 5000; }

// ---- navigation -----------------------------------------------------------
export const push = (sc: Screen) => set(s => ({ stack: [...s.stack, sc] }));
export const pop = () => set(s => ({ stack: s.stack.slice(0, -1) }));
export const replaceTop = (sc: Screen) => set(s => ({ stack: [...s.stack.slice(0, -1), sc] }));
export const goSky = () => set({ stack: [] });
export const openTab = (name: 'find' | 'tonight' | 'learn' | 'saved') => set({ stack: [{ name }] });
/** Marks something, or takes the mark off. Returns true when it is marked afterwards. */
export function toggleMark(m: Mark): boolean {
  const hit = markOf(get().marks, m);
  set(s => ({ marks: hit ? s.marks.filter(x => x !== hit) : [...s.marks, m].sort((a, b) => a.at - b.at) }));
  return !hit;
}
/** Sets when one marked thing is reminded. */
export function setMarkRemind(m: Mark, remind: RemindChoice | undefined) {
  const hit = markOf(get().marks, m); if (!hit) return;
  set(s => ({ marks: s.marks.map(x => x === hit ? { ...x, remind } : x) }));
}
export const toggleFav = (id: ObjId) => set(s => ({ favs: s.favs.includes(id) ? s.favs.filter(x => x !== id) : [id, ...s.favs] }));
export const addGift = (g: StarGift) => set(s => ({ gifts: [g, ...s.gifts.filter(x => x.gid !== g.gid)] }));
export const updateGift = (gid: string, patch: Partial<StarGift>) => set(s => ({ gifts: s.gifts.map(g => g.gid === gid ? { ...g, ...patch } : g) }));
export const removeGift = (gid: string) => set(s => ({ gifts: s.gifts.filter(g => g.gid !== gid) }));

// ---- public names (switched off: see core/registry.ts)
const PNKEY = 'starloom.publicNames';
/** Brings the public names up to date: first the list kept from the last visit, then the server's, then any of this
 *  device's own public names that were still waiting. Does nothing while public names are switched off. */
export async function syncPublicNames() {
  if (!publicNamesOn()) return;
  const index = (rows: PublicName[]) => Object.fromEntries(rows.map(r => [r.obj, r]));
  if (!Object.keys(get().publicNames).length) { try { set({ publicNames: index(JSON.parse(localStorage.getItem(PNKEY) || '[]')) }); } catch { /* nothing kept */ } }
  const reg = nameRegistry();
  for (const g of get().gifts) {
    if (g.scope !== 'public' || g.received) continue;
    try {
      if (g.unsent) {   // paid for, but the server never confirmed: finish the claim
        const r = await reg.claim(g.unsent, g);
        updateGift(g.gid, r.state === 'taken' ? { scope: undefined, status: undefined, unsent: undefined } : { status: r.state, key: r.key, unsent: undefined });
      } else if (g.key && g.status === 'pending') {
        const st = await reg.status(g.obj, g.key);
        if (st === 'gone') updateGift(g.gid, { scope: undefined, status: undefined, key: undefined }); else if (st !== 'pending') updateGift(g.gid, { status: st });
      }
    } catch { /* no connection: try again next time the app opens */ }
  }
  try { const rows = await reg.all(); set({ publicNames: index(rows) }); localStorage.setItem(PNKEY, JSON.stringify(rows)); } catch { /* no connection: keep the list we have */ }
}
/** Plays the one-time celebration for a bought star the first time its owner reaches it. */
export function celebrateArrival(id: ObjId) {
  const g = get().gifts.find(x => x.obj === id && !x.celebrated); if (!g) return;
  set(s => ({ celebrate: g.gid, gifts: s.gifts.map(x => x.gid === g.gid ? { ...x, celebrated: true } : x) }));
  window.setTimeout(() => set({ celebrate: null }), 4200);
}
export const addRecent = (id: ObjId) => set(s => s.recent[0] === id ? s : { recent: [id, ...s.recent.filter(x => x !== id)].slice(0, 12) });

/** Opens the 3D close-up. `from` is where the object is on the screen now, so it can grow out of that spot. */
export const open3d = (id: ObjId, from: { x: number; y: number; r: number } | null = null) => set({ view3d: { id, from } });
/** Asks the close-up to leave: it plays its way out and then clears itself. */
export const close3d = () => set(s => s.view3d && !s.view3d.closing ? { view3d: { ...s.view3d, closing: true } } : s);

/** Opens the flight to the stars, setting off for `target` straight away when one is given. */
export const openFlight = (target: ObjId | null = null) => set({ flight: { target }, view3d: null, guide: null, align: false, timePanel: false });
export const closeFlight = () => set({ flight: null });

// ---- misc actions ---------------------------------------------------------
export const select = (id: ObjId | null) => set({ selected: id });
export const setLayer = (k: keyof Layers, v: boolean) => set(s => ({ layers: { ...s.layers, [k]: v } }));
export const setLocation = (location: GeoLocation) => set({ location });
let toastTimer = 0;
export function toast(msg: string, ms = 3200, action: AppState['toastAction'] = null) { set({ toast: msg, toastAction: action }); window.clearTimeout(toastTimer); toastTimer = window.setTimeout(() => set({ toast: null, toastAction: null }), ms); }
/** Start guiding to an object: closes screens and shows the arrow overlay. */
export function startGuide(id: ObjId) { set({ guide: id, selected: id, stack: [], timePanel: false }); }
export const stopGuide = () => set({ guide: null });
/** Sets the user's compass correction, in degrees (positive turns the view to the right). */
export const setTrim = (deg: number) => set({ compassTrim: Math.round((((deg % 360) + 540) % 360 - 180) * 10) / 10 });
export const stopAlign = () => set({ align: false, guide: null });
/** The tour of the sky screen's buttons: shown once to a new user, and again from Settings. */
export const startIntro = () => set({ intro: true, stack: [], selected: null, guide: null, align: false, timePanel: false, toast: null });
export const stopIntro = () => set({ intro: false });
