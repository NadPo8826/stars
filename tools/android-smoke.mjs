// Runs the Android test build on an emulator (on GitHub) and photographs it: opening, first-launch screens, sky,
// an object's card, the back button, Settings, a notification and the share sheet. Usage: node android-smoke.mjs <apk> <outdir> [locale]
// It talks to the page inside the app over the WebView's debugging socket, which test builds leave open.
import { execSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';

const [apk, out, locale = ''] = process.argv.slice(2), PKG = 'app.starloom.skymap';
mkdirSync(out, { recursive: true });
setTimeout(() => { console.log('gave up after 6 minutes'); process.exit(0); }, 360000).unref();
const sh = (c, o = {}) => execSync(c, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64e6, timeout: 40000, killSignal: 'SIGKILL', ...o });
const adb = c => { try { return sh('adb ' + c).trim(); } catch (e) { return 'ERR ' + String(e.stderr || e.message).slice(0, 200); } };
const wait = ms => new Promise(r => setTimeout(r, ms));
const log = [], say = (...a) => { const s = a.map(x => typeof x === 'string' ? x : JSON.stringify(x)).join(' '); console.log(s); log.push(s); };
let n = 0; const shot = name => { const f = `${out}/${String(++n).padStart(2, '0')}-${name}.png`; try { execSync(`adb exec-out screencap -p > "${f}"`, { shell: '/bin/bash', timeout: 30000, killSignal: 'SIGKILL' }); } catch { say('shot failed', name); } };

adb(`install -r "${apk}"`);
for (const p of ['ACCESS_FINE_LOCATION', 'ACCESS_COARSE_LOCATION', 'CAMERA', 'POST_NOTIFICATIONS']) adb(`shell pm grant ${PKG} android.permission.${p}`);
if (locale) say('locale', adb(`shell cmd locale set-app-locales ${PKG} --locales ${locale}`));
adb('forward --remove-all'); adb(`shell am force-stop ${PKG}`);
adb('logcat -c');
say('start', adb(`shell am start -n ${PKG}/.MainActivity`));
await wait(4000); shot('launch');

// Find the WebView's debugging socket and connect to the page.
let sock = '';
for (let i = 0; i < 30 && !sock; i++) { const pid = adb(`shell pidof ${PKG}`).split(/\s+/)[0]; if (/^\d+$/.test(pid) && adb('shell cat /proc/net/unix').includes(`webview_devtools_remote_${pid}`)) sock = `webview_devtools_remote_${pid}`; else await wait(2000); }
say('socket', sock || 'none');
let ws = null, id = 0; const waiting = new Map(), errors = [];
if (sock) {
  adb(`forward tcp:9333 localabstract:${sock}`);
  let pages = [];
  for (let i = 0; i < 20 && !pages.length; i++) { try { pages = (await (await fetch('http://127.0.0.1:9333/json')).json()).filter(p => p.type === 'page'); } catch { /* not ready */ } if (!pages.length) await wait(1500); }
  say('pages', pages.map(p => p.url));
  if (pages[0]) {
    ws = new WebSocket(pages[0].webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error('socket')); });
    ws.onmessage = m => { const d = JSON.parse(m.data);
      if (d.id && waiting.has(d.id)) { waiting.get(d.id)(d); waiting.delete(d.id); }
      else if (d.method === 'Runtime.exceptionThrown') errors.push('exception: ' + (d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text).slice(0, 300));
      else if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') errors.push('console: ' + d.params.args.map(a => a.value ?? a.description ?? '').join(' ').slice(0, 300));
      else if (d.method === 'Log.entryAdded' && d.params.entry.level === 'error') errors.push('log: ' + `${d.params.entry.text} ${d.params.entry.url || ''}`.slice(0, 300)); };
  }
}
const cdp = (method, params = {}) => new Promise(res => { const i = ++id; waiting.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); setTimeout(() => { if (waiting.has(i)) { waiting.delete(i); res({ error: 'timeout' }); } }, 20000); });
const ev = async expr => { if (!ws) return 'no page'; const r = await cdp('Runtime.evaluate', { expression: `(async () => { ${expr} })()`, awaitPromise: true, returnByValue: true }); return r.error ? 'ERR ' + JSON.stringify(r.error) : r.result?.exceptionDetails ? 'THROW ' + (r.result.exceptionDetails.exception?.description || '').slice(0, 300) : r.result?.result?.value; };
/** Presses the first visible button or link whose text or label contains one of the given words. */
const press = (...words) => ev(`const w = ${JSON.stringify(words)}; const el = [...document.querySelectorAll('button, a, [role=switch]')].find(b => b.offsetParent && w.some(x => ((b.getAttribute('aria-label') || '') + ' ' + b.textContent).includes(x))); if (!el) return 'not found: ' + w[0]; el.click(); return 'pressed: ' + (el.getAttribute('aria-label') || el.textContent).trim().slice(0, 40);`);
if (ws) { await cdp('Runtime.enable'); await cdp('Log.enable'); }

await wait(9000); shot('opening');
say('page', await ev(`const c = document.querySelector('canvas'), gl = c && (c.getContext('webgl2') || c.getContext('webgl')); return { platform: Capacitor.getPlatform(), native: Capacitor.isNativePlatform(), plugins: Object.keys(Capacitor.Plugins || {}), lang: navigator.language, dir: document.documentElement.dir, size: [innerWidth, innerHeight, devicePixelRatio], canvas: !!c, ua: navigator.userAgent.replace(/.*(Chrome\\/[\\d.]+).*/, '$1'), secure: isSecureContext, speech: 'speechSynthesis' in window, share: 'share' in navigator, safeTop: getComputedStyle(document.documentElement).getPropertyValue('padding-top') };`));
say(await press('Get started', 'מתחילים')); await wait(1500); shot('first-place');
say(await press('Not now', 'לא עכשיו', 'אחר כך')); await wait(1500); shot('first-point');
say(await press('Explore by dragging', 'או גררו')); await wait(6000); shot('sky');
say('buttons', await ev(`return [...document.querySelectorAll('button')].filter(b => b.offsetParent).map(b => (b.getAttribute('aria-label') || b.textContent).trim().slice(0, 24));`));
const screens = () => ev(`return document.querySelectorAll('.screen').length;`), back = async () => { adb('shell input keyevent 4'); await wait(1300); };
const front = () => (adb('shell dumpsys activity activities').match(/ResumedActivity[^\n]*/) || ['?'])[0].includes(PKG);

// Find, then the back button.
const until = async (f, want, ms = 7000) => { let v; for (const t0 = Date.now(); Date.now() - t0 < ms;) { v = await f(); if (v === want) break; await wait(500); } return v; };
const toFront = async () => { if (!front()) { adb(`shell am start -n ${PKG}/.MainActivity`); await wait(2500); } };
say(await press('Find', 'חיפוש')); await wait(2500); shot('find'); say('screens with Find open:', await screens());
adb('shell input keyevent 4'); say('screens after back (0 expected):', await until(screens, 0), '| app in front:', front());
// Settings: the alerts section is at the end. Switching an alert on without Plus must open the offer.
say(await press('Sky settings', 'הגדרות שמיים')); await wait(2000); shot('settings');
say('settings sections', await ev(`return [...document.querySelectorAll('.screen .label')].map(x => x.textContent);`));
say(await ev(`const t = [...document.querySelectorAll('.screen [role=switch]')].find(b => /Space Station|תחנת החלל/.test(b.textContent)); if (!t) return 'no alert switch'; t.scrollIntoView({ block: 'center' }); return 'alert switch found, on: ' + t.getAttribute('aria-checked');`)); await wait(800); shot('settings-alerts');
say(await press('Space Station passes', 'מעברים של תחנת החלל')); await wait(1800); shot('alert-offer');
say('offer open:', await ev(`return !!document.querySelector('.ov-pay');`));
// Test mode: unlock Plus from the offer, then switch all three alerts on and see what the phone was handed.
say('offer buttons', await ev(`return [...document.querySelectorAll('.ov-pay button')].map(b => b.textContent.trim().slice(0, 40));`));
say(await ev(`const b = document.querySelector('.ov-pay button.primary'); if (!b) return 'no buy button'; b.click(); return 'pressed: ' + b.textContent.trim().slice(0, 40);`)); await wait(3500); shot('after-unlock');
if (await ev(`return !!document.querySelector('.ov-pay');`)) { await back(); say('offer closed by back:', !(await ev(`return !!document.querySelector('.ov-pay');`))); }
for (const w of [['Space Station passes', 'מעברים של תחנת החלל'], ['Meteor showers', 'מטרי מטאורים'], ['Eclipses and planets', 'ליקויים וכוכבי לכת']]) { say(await press(...w)); await wait(1200); }
await wait(5000); shot('alerts-on');
say('alerts waiting on the phone', await ev(`const r = await Capacitor.Plugins.LocalNotifications.getPending(); return r.notifications.map(n => new Date(n.schedule.at).toLocaleString() + ' | ' + n.title + ' | ' + n.body).slice(0, 12);`));
say('switches', await ev(`return [...document.querySelectorAll('.screen [role=switch]')].slice(-3).map(b => b.textContent.trim().slice(0, 24) + ': ' + b.getAttribute('aria-checked'));`));

// A notification through the same plugin the alerts use.
say('notification', await ev(`const LN = Capacitor.Plugins.LocalNotifications; const p = await LN.checkPermissions(); await LN.createChannel({ id: 'sky', name: 'Sky alerts', importance: 3 }); await LN.schedule({ notifications: [{ id: 7, largeBody: 'Visible for about 5 min, peaking 62° up in the north-west.', title: 'The Space Station passes over at 18:42', body: 'Visible for about 5 min, peaking 62° up in the north-west.', channelId: 'sky', smallIcon: 'ic_stat_star', iconColor: '#F2C879', schedule: { at: new Date(Date.now() + 4000), allowWhileIdle: true }, extra: { obj: 'moon' } }] }); return { permission: p.display, waiting: (await LN.getPending()).notifications.length };`));
await wait(9000); adb('shell cmd statusbar expand-notifications'); await wait(2500); shot('notification'); adb('shell cmd statusbar collapse'); await wait(1000);

// The share sheet.
void ev(`Capacitor.Plugins.Share.share({ text: 'A star named for you', url: 'https://nadpo8826.github.io/stars/#gift=test' }); return 1;`);
await wait(4000); shot('share'); adb('shell input keyevent 4'); await wait(1500); await toFront();
adb('shell input keyevent 4'); say('back on Settings -> screens (0 expected):', await until(screens, 0));
adb('shell input keyevent 4'); await wait(2000); shot('after-last-back'); say('last back sends the app to the background:', !front());

// Tonight, an object from its list, and Learn last (the emulator's software graphics have died there before).
await toFront(); say('screens before Tonight:', await until(screens, 0, 3000));
say(await press('Tonight', 'הלילה')); await wait(3500); shot('tonight');
say('opened', await ev(`const b = document.querySelector('.screen button.item'); if (!b) return 'no rows'; b.click(); return b.textContent.trim().slice(0, 60);`)); await wait(4000); shot('object');
adb('shell input keyevent 4'); await wait(1500); shot('object-back'); say('app in front after one back:', front());
await toFront(); say(await press('Learn', 'לומדים')); await wait(3000); shot('learn');

say('page errors', errors.slice(0, 20));
const cat = adb('logcat -d -v brief');
writeFileSync(`${out}/logcat-app.txt`, cat.split('\n').filter(l => /Capacitor|AndroidRuntime|FATAL|chromium|starloom/i.test(l)).slice(-400).join('\n'));
say('crashes', (cat.match(/FATAL EXCEPTION[^\n]*/g) || []).slice(0, 5));
writeFileSync(`${out}/report.txt`, log.join('\n'));
process.exit(0);
