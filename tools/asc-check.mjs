import crypto from 'node:crypto';
// ---- API access (as in asc-products.mjs)
function token() {
  const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url'), now = Math.floor(Date.now() / 1000);
  const head = b64({ alg: 'ES256', kid: process.env.ASC_KEY_ID, typ: 'JWT' }), body = b64({ iss: process.env.ASC_ISSUER_ID, iat: now, exp: now + 1100, aud: 'appstoreconnect-v1' });
  const sig = crypto.sign('sha256', Buffer.from(head + '.' + body), { key: process.env.ASC_KEY, dsaEncoding: 'ieee-p1363' }).toString('base64url');
  return `${head}.${body}.${sig}`;
}
let jwt = token(), jwtAt = Date.now(), problems = 0;
async function api(method, p, data) {
  if (Date.now() - jwtAt > 15 * 60e3) { jwt = token(); jwtAt = Date.now(); }
  const res = await fetch('https://api.appstoreconnect.apple.com' + p, { method, headers: { Authorization: 'Bearer ' + jwt, 'Content-Type': 'application/json' }, body: data ? JSON.stringify(data) : undefined });
  const t = await res.text(), json = t ? JSON.parse(t) : {};
  if (!res.ok) { const e = new Error(`${method} ${p.split('?')[0]} → ${res.status}: ${(json.errors || []).map(x => x.detail || x.title).join(' | ')}`); e.status = res.status; throw e; }
  return json;
}
async function all(p) { const out = []; let next = p; while (next) { const j = await api('GET', next); out.push(...(j.data || [])); next = j.links?.next ? j.links.next.replace('https://api.appstoreconnect.apple.com', '') : null; } return out; }
async function step(label, fn) { try { const r = await fn(); console.log('✓', label, r ?? ''); } catch (e) { problems++; console.log('✗', label, '—', e.message); } }
const rel = (type, id) => ({ data: { type, id } });


// Reads what App Store Connect holds for Starloom and prints what is still missing before Submit for Review.
const BUNDLE = 'app.starloom.skymap';
const missing = [], ok = m => console.log('✓', m), miss = m => { missing.push(m); console.log('✗', m); };
const app = (await api('GET', `/v1/apps?filter[bundleId]=${BUNDLE}`)).data[0];
const v = (await all(`/v1/apps/${app.id}/appStoreVersions?filter[platform]=IOS`))[0];
console.log('Version', v.attributes.versionString, v.attributes.appStoreState, 'release:', v.attributes.releaseType, 'copyright:', v.attributes.copyright);
try { const b = await api('GET', `/v1/appStoreVersions/${v.id}/build`); b.data ? ok('build attached: ' + b.data.attributes.version) : miss('no build attached to version'); } catch (e) { miss('build: ' + e.message); }
try { const r = await api('GET', `/v1/appStoreVersions/${v.id}/appStoreReviewDetail`); const a = r.data?.attributes;
  a ? (a.contactEmail && a.contactPhone && a.contactLastName ? ok('review contact set') : miss('review contact incomplete')) : miss('no App Review information yet');
  a && (a.notes ? ok('review notes set') : miss('review notes empty')); } catch (e) { miss('App Review information not filled in yet'); }
for (const l of await all(`/v1/appStoreVersions/${v.id}/appStoreVersionLocalizations`)) {
  const at = l.attributes, sets = await all(`/v1/appStoreVersionLocalizations/${l.id}/appScreenshotSets`);
  let n = 0; for (const s of sets) n += (await all(`/v1/appScreenshotSets/${s.id}/appScreenshots`)).length;
  const gaps = ['description', 'keywords', 'supportUrl'].filter(k => !at[k]);
  gaps.length || !n ? miss(`${at.locale}: missing ${gaps.join(', ')}${n ? '' : ' screenshots'}`) : ok(`${at.locale}: texts and ${n} screenshots`);
}
const info = (await all(`/v1/apps/${app.id}/appInfos`))[0];
for (const l of await all(`/v1/appInfos/${info.id}/appInfoLocalizations`)) l.attributes.privacyPolicyUrl ? ok(`${l.attributes.locale}: name "${l.attributes.name}", privacy link`) : miss(`${l.attributes.locale}: no privacy policy link`);
try { const ar = await api('GET', `/v1/appInfos/${info.id}/ageRatingDeclaration`); ar.data ? ok('age rating declared') : miss('age rating'); } catch (e) { miss('age rating: ' + e.message); }
console.log('Content rights:', app.attributes.contentRightsDeclaration ?? 'not set'); if (!app.attributes.contentRightsDeclaration) missing.push('content rights');
try { const ps = await api('GET', `/v1/apps/${app.id}/appPriceSchedule?include=manualPrices`); ps.data ? ok('app price set') : miss('app price (Free) not set'); } catch (e) { miss('app price (Free) not set'); }
try { const av = await all(`/v2/appAvailabilities/${app.id}/territoryAvailabilities?limit=200`); const on = av.filter(t => t.attributes.available).length; on ? ok(`available in ${on} countries`) : miss('no countries chosen'); } catch (e) { miss('availability: ' + e.message.slice(0, 120)); }
for (const s of await all(`/v1/apps/${app.id}/subscriptionGroups`)) for (const x of await all(`/v1/subscriptionGroups/${s.id}/subscriptions`)) console.log('  subscription', x.attributes.productId, x.attributes.state);
for (const x of await all(`/v1/apps/${app.id}/inAppPurchasesV2?limit=50`)) console.log('  purchase', x.attributes.productId, x.attributes.state);
const builds = await all(`/v1/builds?filter[app]=${app.id}&sort=-uploadedDate&limit=3`);
for (const b of builds) console.log('  build', b.attributes.version, b.attributes.processingState, b.attributes.expired ? 'expired' : '');
// Uploads that Apple refused or is still working on never show up as builds: print the newest ones with Apple's reasons.
try {
  const ups = (await all(`/v1/apps/${app.id}/buildUploads?limit=200`)).sort((a, b) => b.attributes.cfBundleVersion - a.attributes.cfBundleVersion);
  for (const u of ups.slice(0, 3)) {
    const a = u.attributes, st = a.state ?? {};
    console.log('  upload', a.cfBundleShortVersionString, a.cfBundleVersion, st.state ?? JSON.stringify(st), a.uploadedDate ?? '');
    for (const m of [...(st.errors ?? []), ...(st.warnings ?? [])]) console.log('    ', m.code ?? '', m.description ?? m.message ?? JSON.stringify(m));
  }
} catch (e) { console.log('  uploads:', e.message); }
// Signing: the app and its home screen widget each need an App ID with App Groups switched on. Apple's API does not show
// which group is assigned, only that the capability is on.
for (const id of [BUNDLE, BUNDLE + '.Night']) {
  try {
    const b = (await all(`/v1/bundleIds?filter[identifier]=${id}&limit=200`)).find(x => x.attributes.identifier === id);
    if (!b) { miss(`App ID ${id} does not exist`); continue; }
    const caps = (await all(`/v1/bundleIds/${b.id}/bundleIdCapabilities`)).map(c => c.attributes.capabilityType);
    console.log(`  App ID ${id} (${b.attributes.platform}) capabilities: ${caps.join(', ') || 'none'}`);
    caps.includes('APP_GROUPS') ? ok(`${id}: App Groups on`) : miss(`${id}: App Groups off`);
  } catch (e) { miss(`App ID ${id}: ${e.message}`); }
}
console.log(missing.length ? `\nStill missing (${missing.length}): ${missing.join(' ; ')}` : '\nNothing missing.');

// Prices in one country (default Israel), read only. PRICE_TERRITORY=USA node tools/asc-check.mjs for another.
const TER = process.env.PRICE_TERRITORY || 'ISR';
console.log(`\nPrices in ${TER}:`);
for (const s of await all(`/v1/apps/${app.id}/subscriptionGroups`)) for (const x of await all(`/v1/subscriptionGroups/${s.id}/subscriptions`)) {
  try { const r = await api('GET', `/v1/subscriptions/${x.id}/prices?filter[territory]=${TER}&include=subscriptionPricePoint&limit=10`);
    const p = (r.included || []).filter(i => i.type === 'subscriptionPricePoints').map(i => i.attributes.customerPrice);
    console.log('  ', x.attributes.productId, p.length ? p.join(' / ') : '(none)'); } catch (e) { console.log('  ', x.attributes.productId, '—', e.message); }
}
for (const x of await all(`/v1/apps/${app.id}/inAppPurchasesV2?limit=50`)) {
  let price = null;
  for (const kind of ['automaticPrices', 'manualPrices']) {
    if (price) break;
    try { const r = await api('GET', `/v1/inAppPurchasePriceSchedules/${x.id}/${kind}?filter[territory]=${TER}&include=inAppPurchasePricePoint&limit=10`);
      const p = (r.included || []).filter(i => i.type === 'inAppPurchasePricePoints').map(i => i.attributes.customerPrice); if (p.length) price = p.join(' / '); } catch (e) { price = price || null; }
  }
  console.log('  ', x.attributes.productId, price ?? '(not found)');
}
