// Sends Starloom to App Review again with the newest processed build, instead of the build that was approved earlier.
// Steps: find the version that can be edited (or make version <build's version> if none), give it the build's
// version number, attach the newest processed build, keep the release manual, then submit it for review.
// With SUBMIT unset it only reports what it would do. Runs in GitHub Actions ("App Store submit prep", job resubmit).
//
// Apple's API cannot cancel a version that is approved and waiting for a manual release (Pending Developer Release).
// If one is found and no new version can be made, the job stops and says to press "Cancel this release" on the
// version page in App Store Connect first.
import crypto from 'node:crypto';

const BUNDLE = 'app.starloom.skymap', SUBMIT = process.env.SUBMIT === 'true';
const EDITABLE = ['PREPARE_FOR_SUBMISSION', 'DEVELOPER_REJECTED', 'REJECTED', 'METADATA_REJECTED', 'INVALID_BINARY'];

function token() {
  const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url'), now = Math.floor(Date.now() / 1000);
  const head = b64({ alg: 'ES256', kid: process.env.ASC_KEY_ID, typ: 'JWT' }), body = b64({ iss: process.env.ASC_ISSUER_ID, iat: now, exp: now + 1100, aud: 'appstoreconnect-v1' });
  const sig = crypto.sign('sha256', Buffer.from(head + '.' + body), { key: process.env.ASC_KEY, dsaEncoding: 'ieee-p1363' }).toString('base64url');
  return `${head}.${body}.${sig}`;
}
const jwt = token();
async function api(method, p, data) {
  const res = await fetch('https://api.appstoreconnect.apple.com' + p, { method, headers: { Authorization: 'Bearer ' + jwt, 'Content-Type': 'application/json' }, body: data ? JSON.stringify(data) : undefined });
  const t = await res.text(), json = t ? JSON.parse(t) : {};
  if (!res.ok) { const e = new Error(`${method} ${p.split('?')[0]} → ${res.status}: ${(json.errors || []).map(x => x.detail || x.title).join(' | ')}`); e.status = res.status; throw e; }
  return json;
}
async function all(p) { const out = []; let next = p; while (next) { const j = await api('GET', next); out.push(...(j.data || [])); next = j.links?.next ? j.links.next.replace('https://api.appstoreconnect.apple.com', '') : null; } return out; }
const rel = (type, id) => ({ data: { type, id } });
const stop = m => { console.log('\n✗ ' + m); process.exit(1); };

const app = (await api('GET', `/v1/apps?filter[bundleId]=${BUNDLE}`)).data[0];
const versions = await all(`/v1/apps/${app.id}/appStoreVersions?filter[platform]=IOS`);
for (const v of versions) console.log('Version', v.attributes.versionString, v.attributes.appStoreState);

const builds = await all(`/v1/builds?filter[app]=${app.id}&filter[processingState]=VALID&filter[expired]=false&sort=-uploadedDate&limit=1&include=preReleaseVersion`);
if (!builds.length) stop('no processed build');
const build = builds[0];
const pre = (await api('GET', `/v1/builds/${build.id}/preReleaseVersion`)).data;
const want = pre.attributes.version;
console.log(`Newest build: ${build.attributes.version} (version ${want})`);

let version = versions.find(v => EDITABLE.includes(v.attributes.appStoreState));
const waiting = versions.find(v => v.attributes.appStoreState === 'PENDING_DEVELOPER_RELEASE');
if (!version) {
  if (!SUBMIT) {
    console.log(waiting ? `Would try to make version ${want} next to the approved ${waiting.attributes.versionString}.` : `Would make version ${want}.`);
    process.exit(0);
  }
  try {
    version = (await api('POST', '/v1/appStoreVersions', { data: { type: 'appStoreVersions', attributes: { platform: 'IOS', versionString: want, releaseType: 'MANUAL' }, relationships: { app: rel('apps', app.id) } } })).data;
    console.log('✓ made version', want);
  } catch (e) {
    stop(`could not make version ${want}: ${e.message}` + (waiting ? `\nVersion ${waiting.attributes.versionString} is approved and waiting for release. In App Store Connect open it and press "Cancel this release" (Apple's API cannot do this), then run this job again.` : ''));
  }
}
console.log('Working on version', version.attributes.versionString, version.attributes.appStoreState);
if (!SUBMIT) { console.log(`Would set version number ${want}, attach build ${build.attributes.version}, keep release manual, and submit for review.`); process.exit(0); }

if (version.attributes.versionString !== want) {
  await api('PATCH', `/v1/appStoreVersions/${version.id}`, { data: { type: 'appStoreVersions', id: version.id, attributes: { versionString: want } } });
  console.log('✓ version number', want);
}
await api('PATCH', `/v1/appStoreVersions/${version.id}/relationships/build`, { data: { type: 'builds', id: build.id } });
console.log('✓ build attached', build.attributes.version);
await api('PATCH', `/v1/appStoreVersions/${version.id}`, { data: { type: 'appStoreVersions', id: version.id, attributes: { releaseType: 'MANUAL' } } });
console.log('✓ manual release');

// A version made from scratch has no review contact yet: copy it from the version approved before.
let detail = null; try { detail = (await api('GET', `/v1/appStoreVersions/${version.id}/appStoreReviewDetail`)).data; } catch (e) { if (e.status !== 404) throw e; }
if (!detail && waiting) {
  const old = (await api('GET', `/v1/appStoreVersions/${waiting.id}/appStoreReviewDetail`)).data.attributes;
  const keep = ['contactFirstName', 'contactLastName', 'contactPhone', 'contactEmail', 'demoAccountRequired', 'notes'];
  await api('POST', '/v1/appStoreReviewDetails', { data: { type: 'appStoreReviewDetails', attributes: Object.fromEntries(keep.map(k => [k, old[k]])), relationships: { appStoreVersion: rel('appStoreVersions', version.id) } } });
  console.log('✓ review contact copied');
}

// Submit: reuse an open submission if there is one.
const open = (await all(`/v1/reviewSubmissions?filter[app]=${app.id}&filter[platform]=IOS`)).find(s => ['READY_FOR_REVIEW', 'UNRESOLVED_ISSUES'].includes(s.attributes.state));
const sub = open ?? (await api('POST', '/v1/reviewSubmissions', { data: { type: 'reviewSubmissions', attributes: { platform: 'IOS' }, relationships: { app: rel('apps', app.id) } } })).data;
const items = await all(`/v1/reviewSubmissions/${sub.id}/items`);
if (!items.length) await api('POST', '/v1/reviewSubmissionItems', { data: { type: 'reviewSubmissionItems', relationships: { reviewSubmission: rel('reviewSubmissions', sub.id), appStoreVersion: rel('appStoreVersions', version.id) } } });
await api('PATCH', `/v1/reviewSubmissions/${sub.id}`, { data: { type: 'reviewSubmissions', id: sub.id, attributes: { submitted: true } } });
console.log(`\n✓ Version ${want} with build ${build.attributes.version} is submitted for review. Release stays manual.`);
