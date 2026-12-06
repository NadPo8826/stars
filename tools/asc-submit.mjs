// Gets Starloom's version 1.0 ready for "Add for Review" through Apple's API: price Free, sold in every country,
// App Review contact and notes (from store/listing.md section 9), the newest processed build, manual release.
// It does not submit. Safe to run again. Runs in GitHub Actions (workflow "App Store submit prep") with the key in
// ASC_KEY / ASC_KEY_ID / ASC_ISSUER_ID and the review contact phone in REVIEW_PHONE.
import crypto from 'node:crypto';
import fs from 'node:fs';

const BUNDLE = 'app.starloom.skymap';
const CONTACT = { contactFirstName: 'Nadav', contactLastName: 'Potasman', contactEmail: 'starloomapp.support@gmail.com' };
const src = fs.readFileSync('store/listing.md', 'utf8');
const notes = src.slice(src.indexOf('## 9.')).match(/```text\n([\s\S]*?)\n```/)[1];

function token() {
  const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url'), now = Math.floor(Date.now() / 1000);
  const head = b64({ alg: 'ES256', kid: process.env.ASC_KEY_ID, typ: 'JWT' }), body = b64({ iss: process.env.ASC_ISSUER_ID, iat: now, exp: now + 1100, aud: 'appstoreconnect-v1' });
  const sig = crypto.sign('sha256', Buffer.from(head + '.' + body), { key: process.env.ASC_KEY, dsaEncoding: 'ieee-p1363' }).toString('base64url');
  return `${head}.${body}.${sig}`;
}
const jwt = token(); let problems = 0;
async function api(method, p, data) {
  const res = await fetch('https://api.appstoreconnect.apple.com' + p, { method, headers: { Authorization: 'Bearer ' + jwt, 'Content-Type': 'application/json' }, body: data ? JSON.stringify(data) : undefined });
  const t = await res.text(), json = t ? JSON.parse(t) : {};
  if (!res.ok) { const e = new Error(`${method} ${p.split('?')[0]} → ${res.status}: ${(json.errors || []).map(x => x.detail || x.title).join(' | ')}`); e.status = res.status; throw e; }
  return json;
}
async function all(p) { const out = []; let next = p; while (next) { const j = await api('GET', next); out.push(...(j.data || [])); next = j.links?.next ? j.links.next.replace('https://api.appstoreconnect.apple.com', '') : null; } return out; }
async function step(label, fn) { try { const r = await fn(); console.log('✓', label, r ?? ''); } catch (e) { problems++; console.log('✗', label, '—', e.message); } }
const rel = (type, id) => ({ data: { type, id } });

const app = (await api('GET', `/v1/apps?filter[bundleId]=${BUNDLE}`)).data[0];
const version = (await all(`/v1/apps/${app.id}/appStoreVersions?filter[platform]=IOS`)).find(v => v.attributes.appStoreState === 'PREPARE_FOR_SUBMISSION');
if (!version) throw new Error('no version waiting for submission');
console.log('App', app.id, 'version', version.attributes.versionString);

await step('price: Free', async () => {
  const points = await all(`/v1/apps/${app.id}/appPricePoints?filter[territory]=USA&limit=200`);
  const free = points.find(p => Number(p.attributes.customerPrice) === 0); if (!free) throw new Error('no free price point');
  await api('POST', '/v1/appPriceSchedules', { data: { type: 'appPriceSchedules', relationships: { app: rel('apps', app.id), baseTerritory: rel('territories', 'USA'), manualPrices: { data: [{ type: 'appPrices', id: '${p0}' }] } } },
    included: [{ type: 'appPrices', id: '${p0}', attributes: { startDate: null }, relationships: { appPricePoint: rel('appPricePoints', free.id) } }] });
});

// China mainland needs a government app filing (ICP) and security and AI declarations, so Starloom is not offered there.
await step('available in every country but China mainland', async () => {
  const territories = (await all('/v1/territories?limit=200')).filter(t => t.id !== 'CHN');
  let have = []; try { have = await all(`/v2/appAvailabilities/${app.id}/territoryAvailabilities?include=territory&limit=200`); } catch (e) { if (e.status !== 404) throw e; }
  if (have.length) {   // already set: switch single countries on or off
    for (const ta of have) { const want = ta.relationships?.territory?.data?.id !== 'CHN';
      if (ta.attributes.available !== want) await api('PATCH', `/v1/territoryAvailabilities/${ta.id}`, { data: { type: 'territoryAvailabilities', id: ta.id, attributes: { available: want } } }); }
  } else await api('POST', '/v2/appAvailabilities', { data: { type: 'appAvailabilities', attributes: { availableInNewTerritories: true }, relationships: { app: rel('apps', app.id), territoryAvailabilities: { data: territories.map((t, i) => ({ type: 'territoryAvailabilities', id: '${t' + i + '}' })) } } },
    included: territories.map((t, i) => ({ type: 'territoryAvailabilities', id: '${t' + i + '}', attributes: { available: true }, relationships: { territory: rel('territories', t.id) } })) });
  return `${territories.length} countries`;
});

await step('App Review information', async () => {
  if (!process.env.REVIEW_PHONE) throw new Error('add the GitHub secret REVIEW_PHONE (the phone Apple may call, e.g. +972501234567)');
  const attributes = { ...CONTACT, contactPhone: process.env.REVIEW_PHONE, demoAccountRequired: false, notes };
  let have = null; try { have = (await api('GET', `/v1/appStoreVersions/${version.id}/appStoreReviewDetail`)).data; } catch (e) { if (e.status !== 404) throw e; }
  if (have) await api('PATCH', `/v1/appStoreReviewDetails/${have.id}`, { data: { type: 'appStoreReviewDetails', id: have.id, attributes } });
  else await api('POST', '/v1/appStoreReviewDetails', { data: { type: 'appStoreReviewDetails', attributes, relationships: { appStoreVersion: rel('appStoreVersions', version.id) } } });
});

await step('newest build attached', async () => {
  const builds = await all(`/v1/builds?filter[app]=${app.id}&filter[processingState]=VALID&filter[expired]=false&sort=-uploadedDate&limit=5`);
  if (!builds.length) throw new Error('no processed build');
  await api('PATCH', `/v1/appStoreVersions/${version.id}/relationships/build`, { data: { type: 'builds', id: builds[0].id } });
  return 'build ' + builds[0].attributes.version;
});

await step('manual release', () => api('PATCH', `/v1/appStoreVersions/${version.id}`, { data: { type: 'appStoreVersions', id: version.id, attributes: { releaseType: 'MANUAL' } } }));

console.log(problems ? `\nFinished with ${problems} problem(s).` : '\nAll done. Left for you: tick the products on the version page, then Add for Review.');
if (problems) process.exitCode = 1;
