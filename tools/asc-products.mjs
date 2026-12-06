// Fills in Starloom's in-app products in App Store Connect through Apple's API: the subscription group's name,
// the two subscriptions and the one-time purchases (Plus in one payment, names for stars), with their names, descriptions, prices, countries,
// the free week on the yearly plan and the review screenshot. Safe to run again: it only adds what is missing.
// Runs in GitHub Actions (workflow "App Store products") with the key in ASC_KEY / ASC_KEY_ID / ASC_ISSUER_ID.
import crypto from 'node:crypto';
import fs from 'node:fs';

const BUNDLE = 'app.starloom.skymap', GROUP = 'Starloom Plus', SHOT = 'store/review-paywall.png';
const SUBS = [
  { productId: 'starloom_plus_yearly', name: 'Plus Yearly', period: 'ONE_YEAR', level: 1, usd: '7.99', trial: true,
    he: ['Plus לשנה', 'כל מה שיש ב־Starloom Plus, לשנה שלמה'], en: ['Plus for a year', 'Everything in Starloom Plus, for a full year'] },
  { productId: 'starloom_plus_monthly', name: 'Plus Monthly', period: 'ONE_MONTH', level: 2, usd: '1.99', trial: false,
    he: ['Plus לחודש', 'כל מה שיש ב־Starloom Plus, מחודש לחודש'], en: ['Plus for a month', 'Everything in Starloom Plus, month by month'] },
];
const STAR_SHOT = 'store/review-naming.png';
const IAPS = [
  { productId: 'starloom_plus_lifetime', name: 'Plus One Payment', usd: '19.99', type: 'NON_CONSUMABLE', shot: SHOT,
    he: ['Plus בקנייה חד־פעמית', 'כל מה שיש ב־Starloom Plus, בתשלום אחד'], en: ['Plus, one-time purchase', 'Everything in Starloom Plus, paid once'] },
  { productId: 'starloom_star_faint', name: 'Name a star', usd: '4.99', type: 'CONSUMABLE', shot: STAR_SHOT,
    he: ['שם לכוכב', 'שם משלכם לכוכב, בתוך Starloom'], en: ['Name a star', 'Your own name for a star, inside Starloom'] },
  { productId: 'starloom_star_bright', name: 'Name a bright star', usd: '9.99', type: 'CONSUMABLE', shot: STAR_SHOT,
    he: ['שם לכוכב בהיר', 'שם משלכם לכוכב בהיר, בתוך Starloom'], en: ['Name a bright star', 'Your own name for a bright star, in Starloom'] },
  { productId: 'starloom_star_famous', name: 'Name a famous star', usd: '19.99', type: 'CONSUMABLE', shot: STAR_SHOT,
    he: ['שם לכוכב מפורסם', 'שם משלכם לכוכב מפורסם, בתוך Starloom'], en: ['Name a famous star', 'Your own name for a famous star, in Starloom'] },
  { productId: 'starloom_constellation', name: 'Name a constellation', usd: '24.99', type: 'CONSUMABLE', shot: STAR_SHOT,
    he: ['שם לקבוצת כוכבים', 'שם משלכם לקבוצת כוכבים, בתוך Starloom'], en: ['Name a constellation', 'Your own name for a constellation in Starloom'] },
  { productId: 'starloom_planet', name: 'Name a planet', usd: '29.99', type: 'CONSUMABLE', shot: STAR_SHOT,
    he: ['שם לכוכב לכת', 'שם משלכם לכוכב לכת, בתוך Starloom'], en: ['Name a planet', 'Your own name for a planet, inside Starloom'] },
  { productId: 'starloom_moon', name: 'Name the Moon', usd: '39.99', type: 'CONSUMABLE', shot: STAR_SHOT,
    he: ['שם לירח', 'שם משלכם לירח, בתוך Starloom'], en: ['Name the Moon', 'Your own name for the Moon, inside Starloom'] },
];
const LOCALES = [['he', 'he'], ['en-US', 'en']];

// ---- API access
function token() {
  const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url'), now = Math.floor(Date.now() / 1000);
  const head = b64({ alg: 'ES256', kid: process.env.ASC_KEY_ID, typ: 'JWT' }), body = b64({ iss: process.env.ASC_ISSUER_ID, iat: now, exp: now + 1100, aud: 'appstoreconnect-v1' });
  const sig = crypto.sign('sha256', Buffer.from(head + '.' + body), { key: process.env.ASC_KEY, dsaEncoding: 'ieee-p1363' }).toString('base64url');
  return `${head}.${body}.${sig}`;
}
let jwt = token(), jwtAt = Date.now(), problems = 0;
async function api(method, path, data) {
  if (Date.now() - jwtAt > 15 * 60e3) { jwt = token(); jwtAt = Date.now(); }
  const res = await fetch('https://api.appstoreconnect.apple.com' + path, { method, headers: { Authorization: 'Bearer ' + jwt, 'Content-Type': 'application/json' }, body: data ? JSON.stringify(data) : undefined });
  const text = await res.text(), json = text ? JSON.parse(text) : {};
  if (!res.ok) { const e = new Error(`${method} ${path.split('?')[0]} → ${res.status}: ${(json.errors || []).map(x => x.detail || x.title).join(' | ')}`); e.status = res.status; throw e; }
  return json;
}
async function all(path) { const out = []; let next = path; while (next) { const j = await api('GET', next); out.push(...(j.data || [])); next = j.links?.next ? j.links.next.replace('https://api.appstoreconnect.apple.com', '') : null; } return out; }
async function step(label, fn) { try { const r = await fn(); console.log('✓', label, r ?? ''); } catch (e) { problems++; console.log('✗', label, '—', e.message); } }
const rel = (type, id) => ({ data: { type, id } });

// ---- shared
const app = (await api('GET', `/v1/apps?filter[bundleId]=${BUNDLE}`)).data[0];
if (!app) throw new Error('App not found: ' + BUNDLE);
console.log('App', app.attributes.name, app.id);
const territories = (await all('/v1/territories?limit=200')).map(t => t.id);
console.log('Territories', territories.length);
const shots = {};
const pngOf = f => (shots[f] ??= fs.readFileSync(f));

async function uploadShot(createPath, relName, relType, ownerId, file = SHOT) {
  const png = pngOf(file);
  const res = await api('POST', createPath, { data: { type: createPath.split('/').pop(), attributes: { fileName: 'paywall.png', fileSize: png.length }, relationships: { [relName]: rel(relType, ownerId) } } });
  for (const op of res.data.attributes.uploadOperations) {
    const headers = Object.fromEntries((op.requestHeaders || []).map(h => [h.name, h.value]));
    const r = await fetch(op.url, { method: op.method, headers, body: png.subarray(op.offset, op.offset + op.length) });
    if (!r.ok) throw new Error('upload part failed ' + r.status);
  }
  await api('PATCH', `${createPath}/${res.data.id}`, { data: { type: res.data.type, id: res.data.id, attributes: { uploaded: true, sourceFileChecksum: crypto.createHash('md5').update(png).digest('hex') } } });
  return 'uploaded';
}

// ---- subscription group
let group = (await all(`/v1/apps/${app.id}/subscriptionGroups?limit=50`)).find(g => g.attributes.referenceName === GROUP);
if (!group) group = (await api('POST', '/v1/subscriptionGroups', { data: { type: 'subscriptionGroups', attributes: { referenceName: GROUP }, relationships: { app: rel('apps', app.id) } } })).data;
console.log('Group', group.id);
const groupLocs = await all(`/v1/subscriptionGroups/${group.id}/subscriptionGroupLocalizations?limit=50`);
for (const [locale] of LOCALES) {
  if (groupLocs.some(l => l.attributes.locale === locale)) { console.log('= group name', locale); continue; }
  await step('group name ' + locale, () => api('POST', '/v1/subscriptionGroupLocalizations', { data: { type: 'subscriptionGroupLocalizations', attributes: { locale, name: 'Starloom Plus' }, relationships: { subscriptionGroup: rel('subscriptionGroups', group.id) } } }));
}

// ---- subscriptions
const existing = await all(`/v1/subscriptionGroups/${group.id}/subscriptions?limit=50`);
for (const s of SUBS) {
  console.log('\n==', s.productId);
  let sub = existing.find(x => x.attributes.productId === s.productId);
  if (!sub) {
    try { sub = (await api('POST', '/v1/subscriptions', { data: { type: 'subscriptions', attributes: { name: s.name, productId: s.productId, subscriptionPeriod: s.period, familySharable: false }, relationships: { group: rel('subscriptionGroups', group.id) } } })).data; console.log('✓ created'); }
    catch (e) { problems++; console.log('✗ create —', e.message); continue; }
  }
  const id = sub.id;
  await step('level ' + s.level, () => api('PATCH', `/v1/subscriptions/${id}`, { data: { type: 'subscriptions', id, attributes: { groupLevel: s.level } } }));

  const locs = await all(`/v1/subscriptions/${id}/subscriptionLocalizations?limit=50`);
  for (const [locale, k] of LOCALES) {
    const [name, description] = s[k], have = locs.find(l => l.attributes.locale === locale);
    if (have) await step('text ' + locale + ' (update)', () => api('PATCH', `/v1/subscriptionLocalizations/${have.id}`, { data: { type: 'subscriptionLocalizations', id: have.id, attributes: { name, description } } }));
    else await step('text ' + locale, () => api('POST', '/v1/subscriptionLocalizations', { data: { type: 'subscriptionLocalizations', attributes: { locale, name, description }, relationships: { subscription: rel('subscriptions', id) } } }));
  }

  await step('countries', async () => {
    try { const a = await api('GET', `/v1/subscriptions/${id}/subscriptionAvailability`); if (a.data) return 'already set'; } catch (e) { if (e.status !== 404) throw e; }
    await api('POST', '/v1/subscriptionAvailabilities', { data: { type: 'subscriptionAvailabilities', attributes: { availableInNewTerritories: true }, relationships: { subscription: rel('subscriptions', id), availableTerritories: { data: territories.map(t => ({ type: 'territories', id: t })) } } } });
    return territories.length;
  });

  await step('prices', async () => {
    const priced = await api('GET', `/v1/subscriptions/${id}/prices?include=territory,subscriptionPricePoint&filter[territory]=USA&limit=10`);
    const usNow = (priced.included || []).find(x => x.type === 'subscriptionPricePoints')?.attributes?.customerPrice;
    if (usNow) console.log('   US price now:', usNow);
    const have = new Set((await all(`/v1/subscriptions/${id}/prices?include=territory&limit=200`)).map(p => p.relationships?.territory?.data?.id).filter(Boolean));
    const base = (await all(`/v1/subscriptions/${id}/pricePoints?filter[territory]=USA&limit=200`)).find(p => p.attributes.customerPrice === s.usd);
    if (!base) throw new Error('no US price point ' + s.usd);
    const eq = await all(`/v1/subscriptionPricePoints/${base.id}/equalizations?include=territory&limit=200`);
    const points = [['USA', base.id], ...eq.map(p => [p.relationships.territory.data.id, p.id])].filter(([t]) => !have.has(t));
    let done = 0, failed = [];
    for (const [t, pp] of points) {
      try { await api('POST', '/v1/subscriptionPrices', { data: { type: 'subscriptionPrices', attributes: { preserveCurrentPrice: false }, relationships: { subscription: rel('subscriptions', id), subscriptionPricePoint: rel('subscriptionPricePoints', pp), territory: rel('territories', t) } } }); done++; }
      catch (e) { failed.push(t + ': ' + e.message.split('→ ')[1]); }
    }
    if (failed.length) { console.log('   some prices failed:', failed.slice(0, 5).join(' ; '), failed.length > 5 ? `(+${failed.length - 5})` : ''); problems++; }
    return `${done} added, ${have.size} were there`;
  });

  if (s.trial) await step('free week', async () => {
    const have = new Set((await all(`/v1/subscriptions/${id}/introductoryOffers?include=territory&limit=200`)).map(o => o.relationships?.territory?.data?.id).filter(Boolean));
    let done = 0, failed = [];
    for (const t of territories.filter(t => !have.has(t))) {
      try { await api('POST', '/v1/subscriptionIntroductoryOffers', { data: { type: 'subscriptionIntroductoryOffers', attributes: { duration: 'ONE_WEEK', offerMode: 'FREE_TRIAL', numberOfPeriods: 1 }, relationships: { subscription: rel('subscriptions', id), territory: rel('territories', t) } } }); done++; }
      catch (e) { failed.push(t + ': ' + e.message.split('→ ')[1]); }
    }
    if (failed.length) { console.log('   some offers failed:', failed.slice(0, 5).join(' ; '), failed.length > 5 ? `(+${failed.length - 5})` : ''); problems++; }
    return `${done} added, ${have.size} were there`;
  });

  await step('review screenshot', async () => {
    try { const r = await api('GET', `/v1/subscriptions/${id}/appStoreReviewScreenshot`); if (r.data) return 'already there'; } catch (e) { if (e.status !== 404) throw e; }
    return uploadShot('/v1/subscriptionAppStoreReviewScreenshots', 'subscription', 'subscriptions', id);
  });
}

// ---- one-time purchases: Plus in one payment, and the names for stars
for (const ONCE of IAPS) {
console.log('\n==', ONCE.productId);
let iap = (await all(`/v1/apps/${app.id}/inAppPurchasesV2?filter[productId]=${ONCE.productId}&limit=50`))[0];
if (!iap) {
  try { iap = (await api('POST', '/v2/inAppPurchases', { data: { type: 'inAppPurchases', attributes: { name: ONCE.name, productId: ONCE.productId, inAppPurchaseType: ONCE.type, familySharable: false }, relationships: { app: rel('apps', app.id) } } })).data; console.log('✓ created'); }
  catch (e) { problems++; console.log('✗ create —', e.message); }
}
if (iap) {
  const id = iap.id;
  const locs = await all(`/v2/inAppPurchases/${id}/inAppPurchaseLocalizations?limit=50`);
  for (const [locale, k] of LOCALES) {
    const [name, description] = ONCE[k], have = locs.find(l => l.attributes.locale === locale);
    if (have) await step('text ' + locale + ' (update)', () => api('PATCH', `/v1/inAppPurchaseLocalizations/${have.id}`, { data: { type: 'inAppPurchaseLocalizations', id: have.id, attributes: { name, description } } }));
    else await step('text ' + locale, () => api('POST', '/v1/inAppPurchaseLocalizations', { data: { type: 'inAppPurchaseLocalizations', attributes: { locale, name, description }, relationships: { inAppPurchaseV2: rel('inAppPurchases', id) } } }));
  }
  await step('countries', async () => {
    try { const a = await api('GET', `/v2/inAppPurchases/${id}/inAppPurchaseAvailability`); if (a.data) return 'already set'; } catch (e) { if (e.status !== 404) throw e; }
    await api('POST', '/v1/inAppPurchaseAvailabilities', { data: { type: 'inAppPurchaseAvailabilities', attributes: { availableInNewTerritories: true }, relationships: { inAppPurchase: rel('inAppPurchases', id), availableTerritories: { data: territories.map(t => ({ type: 'territories', id: t })) } } } });
    return territories.length;
  });
  await step('price', async () => {
    // A new purchase answers with an empty schedule, so look for actual prices in it.
    try {
      const r = await api('GET', `/v2/inAppPurchases/${id}/iapPriceSchedule`);
      if (r.data) { const m = await api('GET', `/v1/inAppPurchasePriceSchedules/${r.data.id}/manualPrices?include=inAppPurchasePricePoint,territory&limit=50`);
        const us = (m.included || []).find(x => x.type === 'inAppPurchasePricePoints'); if (m.data?.length) return 'already set: ' + (us?.attributes?.customerPrice ?? '?') + ' (base)'; }
    } catch (e) { if (e.status !== 404) throw e; }
    const pp = (await all(`/v2/inAppPurchases/${id}/pricePoints?filter[territory]=USA&limit=200`)).find(p => p.attributes.customerPrice === ONCE.usd);
    if (!pp) throw new Error('no US price point ' + ONCE.usd);
    await api('POST', '/v1/inAppPurchasePriceSchedules', { data: { type: 'inAppPurchasePriceSchedules', relationships: { inAppPurchase: rel('inAppPurchases', id), baseTerritory: rel('territories', 'USA'), manualPrices: { data: [{ type: 'inAppPurchasePrices', id: '${price}' }] } } },
      included: [{ type: 'inAppPurchasePrices', id: '${price}', attributes: { startDate: null }, relationships: { inAppPurchaseV2: rel('inAppPurchases', id), inAppPurchasePricePoint: rel('inAppPurchasePricePoints', pp.id) } }] });
    return ONCE.usd;
  });
  await step('review screenshot', async () => {
    try { const r = await api('GET', `/v2/inAppPurchases/${id}/appStoreReviewScreenshot`); if (r.data) return 'already there'; } catch (e) { if (e.status !== 404) throw e; }
    return uploadShot('/v1/inAppPurchaseAppStoreReviewScreenshots', 'inAppPurchaseV2', 'inAppPurchases', id, ONCE.shot);
  });
}
}

console.log(problems ? `\nFinished with ${problems} problem(s).` : '\nAll done.');
if (problems) process.exitCode = 1;
