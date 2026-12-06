// Paid tiers.
//
// Every feature that can be sold is named here and checked through `can(feature)` / `withFeature`.
// The free tier also has two daily allowances (name searches and guided finds), checked through `withQuota`,
// and a few free lessons (`FREE_LESSONS`).
// Still to do before real selling: implement a PurchaseProvider for the stores (for example RevenueCat's
// Capacitor plugin) and pass it to `setPurchaseProvider` in main.tsx. Until then the built-in stand-in
// unlocks Plus on this device without taking payment, and the paywall says so.
import { create } from 'zustand';

export type Feature =
  | 'ar'            // camera overlay
  | 'timeTravel'    // move the sky through time
  | 'guide'         // "guide me there" arrow
  | 'fullArticles'  // long encyclopedia text on object pages
  | 'lessons'       // Learn section
  | 'satellites'    // satellite tracking and pass predictions
  | 'deepSky'       // galaxies / nebulae layer
  | 'nightVision'   // red mode
  | 'alerts'           // notifications (not built yet)
  | 'tour'             // the whole of tonight's sky tour (the first stops are free)
  | 'forecast'         // hour-by-hour stargazing forecast (the verdict itself is free)
  | 'unlimitedSearch'  // name searches beyond the free daily allowance
  | 'unlimitedGuide';  // guided finds beyond the free daily allowance

export type Tier = 'free' | 'plus';

/** Features each tier unlocks. A higher tier includes everything below it. */
export const TIER_FEATURES: Record<Tier, Feature[]> = {
  free: ['guide', 'deepSky', 'nightVision'],
  plus: ['ar', 'timeTravel', 'satellites', 'fullArticles', 'lessons', 'alerts', 'tour', 'forecast', 'unlimitedSearch', 'unlimitedGuide'],
};
const ALL: Feature[] = [...TIER_FEATURES.free, ...TIER_FEATURES.plus];
const ORDER: Tier[] = ['free', 'plus'];

export interface Product { id: string; tier: Tier; period: 'once' | 'year' | 'month'; price: string; }
/** Store products (ids must match App Store Connect / Play Console once created). Prices are placeholders shown until the store reports real, localized ones. */
export const PRODUCTS: Product[] = [
  { id: 'starloom_plus_monthly', tier: 'plus', period: 'month', price: '$1.99' },
  { id: 'starloom_plus_yearly', tier: 'plus', period: 'year', price: '$7.99' },
  { id: 'starloom_plus_lifetime', tier: 'plus', period: 'once', price: '$19.99' },
];

/** Bridge to the real stores. The default implementation only remembers a tier on this device (for development). */
export interface PurchaseProvider {
  /** Tier the signed-in store account currently owns. */
  currentTier(): Promise<Tier>;
  /** Localized price labels keyed by product id, or {} when the store is unreachable. */
  prices(): Promise<Record<string, string>>;
  /** Days of free trial this person can still get, keyed by product id (only products that have one). */
  trialDays?(): Promise<Record<string, number>>;
  purchase(productId: string): Promise<Tier>;
  restore(): Promise<Tier>;
  /** One-off purchase that can be repeated (a star name). Resolves true when paid. */
  buy(productId: string): Promise<boolean>;
  /** False for the built-in stand-in, which takes no payment. */
  readonly real: boolean;
  /** True on the public website: nothing can be bought there, the paywall points to the app instead. */
  readonly appOnly?: boolean;
}

const KEY = 'starloom.tier';
export const localProvider: PurchaseProvider = {
  async currentTier() { try { return (localStorage.getItem(KEY) as Tier) || 'free'; } catch { return 'free'; } },
  async prices() { return {}; },
  async purchase(productId) { const t = PRODUCTS.find(p => p.id === productId)?.tier ?? 'free'; try { localStorage.setItem(KEY, t); } catch { /* ignore */ } return t; },
  async restore() { return this.currentTier(); },
  async buy() { return true; },
  real: false,
};

/** The public website sells nothing and unlocks nothing: Plus and names are bought in the apps.
 *  It ignores any tier left in this browser's storage, so editing storage does not unlock anything. */
export const webProvider: PurchaseProvider = {
  async currentTier() { return 'free'; },
  async prices() { return {}; },
  async purchase() { throw new Error('purchases are made in the app'); },
  async restore() { return 'free'; },
  async buy() { return false; },
  real: false,
  appOnly: true,
};

// The stand-in that unlocks without payment exists only on the development server.
let provider: PurchaseProvider = import.meta.env.DEV ? localProvider : webProvider;
export function setPurchaseProvider(p: PurchaseProvider) { provider = p; void refreshTier(); }
export const purchases = () => provider;
/** Store prices last seen on this device (in the shopper's own currency), so a price shows at once and never in the wrong currency first. */
const PRICES_KEY = 'starloom.prices';
export function cachedPrices(): Record<string, string> { try { return JSON.parse(localStorage.getItem(PRICES_KEY) || '{}'); } catch { return {}; } }
export function keepPrices(p: Record<string, string>) { if (Object.keys(p).length) try { localStorage.setItem(PRICES_KEY, JSON.stringify(p)); } catch { /* not kept */ } }
/** The label for a price: the store's, else the one seen last time, else (only where nothing is sold through a store) the list price. */
export function priceLabel(prices: Record<string, string>, id: string, fallback: string): string { return prices[id] || cachedPrices()[id] || (provider.real ? '…' : fallback); }

/** What the paywall was opened for: a locked feature, or 'plus' for the general offer. */
export type PaywallReason = Feature | 'plus';
interface EntState { tier: Tier; paywallFor: PaywallReason | null; }
export const useEntitlements = create<EntState>(() => ({ tier: 'free', paywallFor: null }));

export async function refreshTier() { useEntitlements.setState({ tier: await provider.currentTier() }); }

/** Lowest tier that unlocks a feature. */
export function tierFor(f: PaywallReason): Tier { return f === 'plus' ? 'plus' : ORDER.find(t => TIER_FEATURES[t].includes(f)) ?? 'free'; }
export function can(f: Feature, tier: Tier = useEntitlements.getState().tier): boolean {
  return ORDER.indexOf(tier) >= ORDER.indexOf(tierFor(f));
}
/** Runs `action` if the feature is unlocked, otherwise opens the paywall for it. */
export function withFeature(f: Feature, action: () => void) {
  if (can(f)) action(); else useEntitlements.setState({ paywallFor: f });
}
export const openPaywall = (why: PaywallReason = 'plus') => useEntitlements.setState({ paywallFor: why });
export const closePaywall = () => useEntitlements.setState({ paywallFor: null });
/** Development only: drops the tier the stand-in provider remembered. Does nothing once a real store is connected. */
export async function forgetLocalTier() { if (provider.real) return; try { localStorage.removeItem(KEY); } catch { /* ignore */ } await refreshTier(); }

// ---- free daily allowances
export type Quota = 'search' | 'guide';
/** How many name searches, and how many guided finds, the free tier gets each day. */
export const DAILY_FREE = 10;
/** Lessons at the start of the list that are free. */
export const FREE_LESSONS = 3;
const QKEY = 'starloom.quota', UNLIMITED: Record<Quota, Feature> = { search: 'unlimitedSearch', guide: 'unlimitedGuide' };
interface Used { day: string; search: number; guide: number; }
const today = () => { const d = new Date(); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };
let mem: Used | null = null;   // the count also lives here, so it still works where storage is blocked
function readUsed(): Used {
  if (mem && mem.day === today()) return { ...mem };
  try { const u = JSON.parse(localStorage.getItem(QKEY) || 'null') as Used | null; if (u && u.day === today()) return mem = { day: u.day, search: +u.search || 0, guide: +u.guide || 0 }; } catch { /* ignore */ }
  return { day: today(), search: 0, guide: 0 };
}
export const useQuota = create<Used>(() => readUsed());
/** Uses left today, or null when the tier has no limit. */
export function quotaLeft(k: Quota, used: Used = useQuota.getState(), tier: Tier = useEntitlements.getState().tier): number | null {
  if (can(UNLIMITED[k], tier)) return null;
  return Math.max(0, DAILY_FREE - (used.day === today() ? used[k] : 0));
}
/** Runs `action` and counts it against today's allowance; when the allowance is used up, opens the paywall instead. */
export function withQuota(k: Quota, action: () => void) {
  const left = quotaLeft(k, readUsed());
  if (left === null) { action(); return; }
  if (left <= 0) { useQuota.setState(readUsed()); openPaywall(UNLIMITED[k]); return; }
  const u = readUsed(); u[k] += 1; mem = { ...u };
  try { localStorage.setItem(QKEY, JSON.stringify(u)); } catch { /* private mode: the count lasts until the app is closed */ }
  useQuota.setState(u); action();
}
/** True when at least one feature is paid, i.e. the app should show upgrade entry points at all. */
export const hasPaidFeatures = () => ALL.some(f => tierFor(f) !== 'free');
