// Paid tiers, ready but switched off.
//
// Every feature that could ever be sold is named here and checked through `can(feature)` / <Gate>.
// Today every feature is in the free tier, so nothing is locked and no paywall can appear.
// To start selling:
//   1. Move feature names from FREE to PLUS below (or add another tier).
//   2. Implement a PurchaseProvider for the stores (for example RevenueCat's Capacitor plugin, or
//      StoreKit / Play Billing directly) and pass it to `setPurchaseProvider` in main.tsx.
//   3. Fill in product ids and prices in PRODUCTS. The paywall screen (ui/Paywall.tsx) already exists.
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
  | 'alerts';       // notifications (not built yet)

export type Tier = 'free' | 'plus';

const ALL: Feature[] = ['ar', 'timeTravel', 'guide', 'fullArticles', 'lessons', 'satellites', 'deepSky', 'nightVision', 'alerts'];
/** Features each tier unlocks. A higher tier includes everything below it. */
export const TIER_FEATURES: Record<Tier, Feature[]> = {
  free: ALL,     // <- move names from here …
  plus: [],      // <- … to here to make them paid.
};
const ORDER: Tier[] = ['free', 'plus'];

export interface Product { id: string; tier: Tier; period: 'once' | 'year' | 'month'; }
/** Store product ids (must match App Store Connect / Play Console once created). */
export const PRODUCTS: Product[] = [
  { id: 'starloom_plus_lifetime', tier: 'plus', period: 'once' },
  { id: 'starloom_plus_yearly', tier: 'plus', period: 'year' },
];

/** Bridge to the real stores. The default implementation only remembers a tier on this device (for development). */
export interface PurchaseProvider {
  /** Tier the signed-in store account currently owns. */
  currentTier(): Promise<Tier>;
  /** Localized price labels keyed by product id, or {} when the store is unreachable. */
  prices(): Promise<Record<string, string>>;
  purchase(productId: string): Promise<Tier>;
  restore(): Promise<Tier>;
  /** One-off purchase that can be repeated (a star name). Resolves true when paid. */
  buy(productId: string): Promise<boolean>;
  /** False for the built-in stand-in, which takes no payment. */
  readonly real: boolean;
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

let provider: PurchaseProvider = localProvider;
export function setPurchaseProvider(p: PurchaseProvider) { provider = p; void refreshTier(); }
export const purchases = () => provider;

interface EntState { tier: Tier; paywallFor: Feature | null; }
export const useEntitlements = create<EntState>(() => ({ tier: 'free', paywallFor: null }));

export async function refreshTier() { useEntitlements.setState({ tier: await provider.currentTier() }); }

/** Lowest tier that unlocks a feature. */
export function tierFor(f: Feature): Tier { return ORDER.find(t => TIER_FEATURES[t].includes(f)) ?? 'free'; }
export function can(f: Feature, tier: Tier = useEntitlements.getState().tier): boolean {
  return ORDER.indexOf(tier) >= ORDER.indexOf(tierFor(f));
}
/** Runs `action` if the feature is unlocked, otherwise opens the paywall for it. */
export function withFeature(f: Feature, action: () => void) {
  if (can(f)) action(); else useEntitlements.setState({ paywallFor: f });
}
export const closePaywall = () => useEntitlements.setState({ paywallFor: null });
/** True when at least one feature is paid, i.e. the app should show upgrade entry points at all. */
export const hasPaidFeatures = () => ALL.some(f => tierFor(f) !== 'free');
