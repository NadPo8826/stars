// Fills in Starloom's App Store product page through Apple's API, from store/listing.md and store/screenshots/apple:
// name, subtitle and privacy link (both languages), categories, version 1.0 with copyright, description, keywords,
// promotional text, support and marketing links, and the screenshots. Safe to run again: texts are overwritten
// with the current ones, screenshots are uploaded only where a language has none yet (or REPLACE_SHOTS=1).
// Runs in GitHub Actions (workflow "App Store page") with the key in ASC_KEY / ASC_KEY_ID / ASC_ISSUER_ID.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const BUNDLE = 'app.starloom.skymap', VERSION = '1.2', SHOT_TYPE = 'APP_IPHONE_67';
const src = fs.readFileSync('store/listing.md', 'utf8');
const basics = Object.fromEntries([...src.matchAll(/^\| ([^|]+?) \| ([^|]+?) \|$/gm)].map(m => [m[1].trim(), m[2].trim()]));
/** The text block under a label inside one section of listing.md. */
function text(section, label) {
  const s = src.indexOf(section), e = src.indexOf('\n## ', s + 5), part = src.slice(s, e < 0 ? undefined : e);
  const at = part.indexOf('\n' + label); if (at < 0) throw new Error(`no "${label}" in ${section}`);
  const m = part.slice(at).match(/```text[^\n]*\n([\s\S]*?)\n```/); return m[1];
}
const LANGS = [
  { locale: 'en-US', section: '## 2. Texts – English', shots: 'store/screenshots/apple/en' },
  { locale: 'he', section: '## 3. Texts – Hebrew', shots: 'store/screenshots/apple/he' },
].map(l => ({ ...l, name: text(l.section, 'App name'), subtitle: text(l.section, 'Subtitle'), promo: text(l.section, 'Promotional text'),
  keywords: text(l.section, 'Keywords'), description: text(l.section, 'Description') }));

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

const app = (await api('GET', `/v1/apps?filter[bundleId]=${BUNDLE}`)).data[0];
console.log('App', app.id, 'primary locale', app.attributes.primaryLocale);

// ---- app information: name, subtitle, privacy link, categories
const infos = await all(`/v1/apps/${app.id}/appInfos`);
const info = infos.find(i => !['READY_FOR_SALE', 'REPLACED_WITH_NEW_INFO'].includes(i.attributes.appStoreState ?? i.attributes.state)) ?? infos[0];
console.log('App info', info.id, info.attributes.appStoreState ?? info.attributes.state);
await step('categories', () => api('PATCH', `/v1/appInfos/${info.id}`, { data: { type: 'appInfos', id: info.id, relationships: { primaryCategory: rel('appCategories', 'EDUCATION'), secondaryCategory: rel('appCategories', 'REFERENCE') } } }));
const infoLocs = await all(`/v1/appInfos/${info.id}/appInfoLocalizations`);
for (const l of LANGS) {
  const attributes = { name: l.name, subtitle: l.subtitle, privacyPolicyUrl: basics['Privacy policy URL'] }, have = infoLocs.find(x => x.attributes.locale === l.locale);
  await step(`name and subtitle ${l.locale}`, () => have
    ? api('PATCH', `/v1/appInfoLocalizations/${have.id}`, { data: { type: 'appInfoLocalizations', id: have.id, attributes } })
    : api('POST', '/v1/appInfoLocalizations', { data: { type: 'appInfoLocalizations', attributes: { locale: l.locale, ...attributes }, relationships: { appInfo: rel('appInfos', info.id) } } }));
}

// ---- the version being prepared
let version = (await all(`/v1/apps/${app.id}/appStoreVersions?filter[platform]=IOS`)).find(v => ['PREPARE_FOR_SUBMISSION', 'DEVELOPER_REJECTED', 'REJECTED', 'METADATA_REJECTED'].includes(v.attributes.appStoreState));
if (!version) version = (await api('POST', '/v1/appStoreVersions', { data: { type: 'appStoreVersions', attributes: { platform: 'IOS', versionString: VERSION }, relationships: { app: rel('apps', app.id) } } })).data;
console.log('Version', version.attributes.versionString, version.attributes.appStoreState);
await step('copyright', () => api('PATCH', `/v1/appStoreVersions/${version.id}`, { data: { type: 'appStoreVersions', id: version.id, attributes: { copyright: basics['Copyright'] } } }));

const verLocs = await all(`/v1/appStoreVersions/${version.id}/appStoreVersionLocalizations`);
for (const l of LANGS) {
  console.log('\n==', l.locale);
  const attributes = { description: l.description, keywords: l.keywords, promotionalText: l.promo, supportUrl: basics['Support URL'], marketingUrl: basics['Marketing URL (optional)'] };
  let loc = verLocs.find(x => x.attributes.locale === l.locale);
  await step('texts', async () => {
    if (loc) await api('PATCH', `/v1/appStoreVersionLocalizations/${loc.id}`, { data: { type: 'appStoreVersionLocalizations', id: loc.id, attributes } });
    else loc = (await api('POST', '/v1/appStoreVersionLocalizations', { data: { type: 'appStoreVersionLocalizations', attributes: { locale: l.locale, ...attributes }, relationships: { appStoreVersion: rel('appStoreVersions', version.id) } } })).data;
  });
  if (!loc) continue;

  await step('screenshots', async () => {
    const sets = await all(`/v1/appStoreVersionLocalizations/${loc.id}/appScreenshotSets`);
    let set = sets.find(s => s.attributes.screenshotDisplayType === SHOT_TYPE);
    if (!set) set = (await api('POST', '/v1/appScreenshotSets', { data: { type: 'appScreenshotSets', attributes: { screenshotDisplayType: SHOT_TYPE }, relationships: { appStoreVersionLocalization: rel('appStoreVersionLocalizations', loc.id) } } })).data;
    const old = await all(`/v1/appScreenshotSets/${set.id}/appScreenshots`);
    if (old.length && process.env.REPLACE_SHOTS !== '1') return `already ${old.length}`;
    for (const o of old) await api('DELETE', `/v1/appScreenshots/${o.id}`);
    const files = fs.readdirSync(l.shots).filter(f => /\.(png|jpe?g)$/i.test(f)).sort();
    for (const f of files) {
      const buf = fs.readFileSync(path.join(l.shots, f));
      const r = (await api('POST', '/v1/appScreenshots', { data: { type: 'appScreenshots', attributes: { fileName: f, fileSize: buf.length }, relationships: { appScreenshotSet: rel('appScreenshotSets', set.id) } } })).data;
      for (const op of r.attributes.uploadOperations) {
        const headers = Object.fromEntries((op.requestHeaders || []).map(h => [h.name, h.value]));
        const u = await fetch(op.url, { method: op.method, headers, body: buf.subarray(op.offset, op.offset + op.length) });
        if (!u.ok) throw new Error(`upload of ${f} failed: ${u.status}`);
      }
      await api('PATCH', `/v1/appScreenshots/${r.id}`, { data: { type: 'appScreenshots', id: r.id, attributes: { uploaded: true, sourceFileChecksum: crypto.createHash('md5').update(buf).digest('hex') } } });
    }
    return `${files.length} uploaded`;
  });
}

console.log(problems ? `\nFinished with ${problems} problem(s).` : '\nAll done.');
if (problems) process.exitCode = 1;
