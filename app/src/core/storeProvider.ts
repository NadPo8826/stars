// Real payments in the phone apps, through RevenueCat, which talks to the App Store and Google Play.
// The keys are RevenueCat's public app keys (they ship inside the app anyway). They come from the build:
// VITE_RC_IOS_KEY / VITE_RC_ANDROID_KEY, set from GitHub secrets in the build workflows.
// Without a key, or on the web, the app keeps the stand-in provider.
import { isNative, platform } from './native';
import { NAMING } from './naming';
import { PRODUCTS, keepPrices, setPurchaseProvider, useEntitlements, type PurchaseProvider, type Tier } from './entitlements';


export async function connectStore() {
  if (!isNative) return;
  const key = platform === 'ios' ? import.meta.env.VITE_RC_IOS_KEY : import.meta.env.VITE_RC_ANDROID_KEY;
  if (!key) return;
  const { Purchases, PRODUCT_CATEGORY } = await import('@revenuecat/purchases-capacitor');
  await Purchases.configure({ apiKey: key });

  type Info = Awaited<ReturnType<typeof Purchases.getCustomerInfo>>['customerInfo'];
  // The project has one entitlement (Starloom Plus), so any active one means Plus, whatever its identifier.
  const tierOf = (info: Info): Tier => (Object.keys(info.entitlements.active).length ? 'plus' : 'free');
  type StoreProduct = Awaited<ReturnType<typeof Purchases.getProducts>>['products'][number];
  let cache: Map<string, StoreProduct> | null = null;
  const products = async () => {
    if (cache) return cache;
    const subs = PRODUCTS.filter(p => p.period !== 'once').map(p => p.id), once = [...PRODUCTS.filter(p => p.period === 'once').map(p => p.id), ...Object.values(NAMING).map(n => n.product)];
    const [a, b] = await Promise.all([
      Purchases.getProducts({ productIdentifiers: subs, type: PRODUCT_CATEGORY.SUBSCRIPTION }),
      Purchases.getProducts({ productIdentifiers: once, type: PRODUCT_CATEGORY.NON_SUBSCRIPTION }),
    ]);
    const m = new Map<string, StoreProduct>();
    for (const p of [...a.products, ...b.products]) m.set(p.identifier.split(':')[0], p);   // Google adds ":base-plan" to subscription ids
    if (m.size) cache = m;
    return m;
  };

  const provider: PurchaseProvider = {
    real: true,
    async currentTier() { return tierOf((await Purchases.getCustomerInfo()).customerInfo); },
    async trialDays() {
      const out: Record<string, number> = {}, unit: Record<string, number> = { DAY: 1, WEEK: 7, MONTH: 30, YEAR: 365 };
      for (const [id, p] of await products()) if (p.introPrice && p.introPrice.price === 0) out[id] = p.introPrice.periodNumberOfUnits * (unit[p.introPrice.periodUnit] ?? 0);
      // Someone who already had the free week does not get it again: on iPhone the store can say so in advance.
      if (platform === 'ios' && Object.keys(out).length) {
        try { const el = await Purchases.checkTrialOrIntroductoryPriceEligibility({ productIdentifiers: Object.keys(out) });
          for (const id of Object.keys(out)) if (el[id]?.status === 1) delete out[id]; } catch { /* keep the offer: the store decides at purchase anyway */ }
      }
      for (const id of Object.keys(out)) if (!out[id]) delete out[id];
      return out;
    },
    async prices() { const out: Record<string, string> = {}; for (const [id, p] of await products()) out[id] = p.priceString; keepPrices(out); return out; },
    async purchase(id) {
      const product = (await products()).get(id); if (!product) throw new Error('product not found: ' + id);
      return tierOf((await Purchases.purchaseStoreProduct({ product })).customerInfo);
    },
    async restore() { return tierOf((await Purchases.restorePurchases()).customerInfo); },
    // A name for a star: a consumable, bought again for each name. Cancelling is not an error, just no name.
    async buy(id) {
      const product = (await products()).get(id); if (!product) return false;
      try { await Purchases.purchaseStoreProduct({ product }); return true; }
      catch (e) { if ((e as { userCancelled?: boolean }).userCancelled) return false; throw e; }
    },
  };
  setPurchaseProvider(provider);
  // Ask the store for prices early, so the price list opens already in the local currency.
  window.setTimeout(() => void provider.prices().catch(() => undefined), 2500);
  // A renewal, a refund or a purchase on another device changes the tier while the app is open.
  void Purchases.addCustomerInfoUpdateListener(info => useEntitlements.setState({ tier: tierOf(info) }));
}
