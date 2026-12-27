// Paid tiers.
//
// Every feature that can be sold is named here and checked through `can(feature)` / `withFeature`.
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
  | 'alerts'           // local sky alerts
  | 'tour'             // themed tours after the two free stops
  | 'forecast';

export type Tier = 'free' | 'plus';

/** Features each tier unlocks. A higher tier includes everything below it. */
export const TIER_FEATURES: Record<Tier, Feature[]> = {
  free: ['guide', 'deepSky', 'nightVision'],
  plus: ['ar', 'timeTravel', 'satellites', 'fullArticles', 'lessons', 'alerts', 'tour', 'forecast'],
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

export const FREE_LESSONS = 7;
/** True when at least one feature is paid, i.e. the app should show upgrade entry points at all. */
export const hasPaidFeatures = () => ALL.some(f => tierFor(f) !== 'free');
