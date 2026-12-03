// Runs the Android test build on an emulator (on GitHub) and photographs it: opening, first-launch screens, sky,
// an object's card, the back button, Settings, a notification and the share sheet. Usage: node android-smoke.mjs <apk> <outdir> [locale]
// It talks to the page inside the app over the WebView's debugging socket, which test builds leave open.
import { execSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';

const [apk, out, locale = ''] = process.argv.slice(2), PKG = 'app.starloom.skymap';
mkdirSync(out, { recursive: true });
const sh = (c, o = {}) => execSync(c, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64e6, ...o });
const adb = c => { try { return sh('adb ' + c).trim(); } catch (e) { return 'ERR ' + String(e.stderr || e.message).slice(0, 200); } };
const wait = ms => new Promise(r => setTimeout(r, ms));
const log = [], say = (...a) => { const s = a.map(x => typeof x === 'string' ? x : JSON.stringify(x)).join(' '); console.log(s); log.push(s); };
let n = 0; const shot = name => { const f = `${out}/${String(++n).padStart(2, '0')}-${name}.png`; try { execSync(`adb exec-out screencap -p > "${f}"`, { shell: '/bin/bash' }); } catch { say('shot failed', name); } };

adb(`install -r "${apk}"`);
for (const p of ['ACCESS_FINE_LOCATION', 'ACCESS_COARSE_LOCATION', 'CAMERA', 'POST_NOTIFICATIONS']) adb(`shell pm grant ${PKG} android.permission.${p}`);
if (locale) say('locale', adb(`shell cmd locale set-app-locales ${PKG} --locales ${locale}`));
adb('logcat -c');
say('start', adb(`shell am start -n ${PKG}/.MainActivity`));
await wait(4000); shot('launch');

// Find the WebView's debugging socket and connect to the page.
let sock = '';
for (let i = 0; i < 30 && !sock; i++) { sock = (adb('shell cat /proc/net/unix').match(/@(webview_devtools_remote_\d+)/) || [])[1] || ''; if (!sock) await wait(2000); }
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
say(await press('Explore by dragging', 'גרירה', 'לגרור')); await wait(6000); shot('sky');
say('buttons', await ev(`return [...document.querySelectorAll('button')].filter(b => b.offsetParent).map(b => (b.getAttribute('aria-label') || b.textContent).trim().slice(0, 24));`));

// Tap in the sky, then use the back button.
const size = (adb('shell wm size').match(/(\d+)x(\d+)/) || [0, 1080, 2400]).slice(1).map(Number);
adb(`shell input tap ${Math.round(size[0] / 2)} ${Math.round(size[1] * 0.42)}`); await wait(2500); shot('tapped');
say('selected card', await ev(`return document.querySelector('.sheet, .ov-sheet, [class*=sheet]')?.textContent.trim().slice(0, 120) ?? 'no card';`));
adb('shell input keyevent 4'); await wait(1200); shot('after-back');
say(await press('Tonight', 'הלילה')); await wait(3000); shot('tonight');
adb('shell input keyevent 4'); await wait(1200);
say('after back from Tonight, screens open:', await ev(`return document.querySelectorAll('.screen').length;`));
say(await press('Learn', 'ללמוד', 'למידה')); await wait(3000); shot('learn');
adb('shell input keyevent 4'); await wait(1000);
say(await press('Settings', 'הגדרות')); await wait(2000); shot('settings');
say('settings text', await ev(`const s = document.querySelector('.screen'); s?.scrollTo?.(0, 1e5); document.querySelector('.screen-in')?.parentElement?.scrollTo(0, 1e5); return [...document.querySelectorAll('.screen .label')].map(x => x.textContent);`));
await wait(800); shot('settings-end');

// A notification through the same plugin the alerts use.
say('notification', await ev(`const LN = Capacitor.Plugins.LocalNotifications; const p = await LN.checkPermissions(); await LN.createChannel({ id: 'sky', name: 'Sky alerts', importance: 3 }); await LN.schedule({ notifications: [{ id: 7, title: 'The Space Station passes over at 18:42', body: 'Visible for about 5 min, peaking 62° up in the north-west.', channelId: 'sky', smallIcon: 'ic_stat_star', iconColor: '#F2C879', schedule: { at: new Date(Date.now() + 4000), allowWhileIdle: true }, extra: { obj: 'moon' } }] }); return { permission: p.display, waiting: (await LN.getPending()).notifications.length };`));
await wait(9000); adb('shell cmd statusbar expand-notifications'); await wait(2500); shot('notification'); adb('shell cmd statusbar collapse'); await wait(1000);

// The share sheet.
void ev(`Capacitor.Plugins.Share.share({ text: 'A star named for you', url: 'https://nadpo8826.github.io/stars/#gift=test' }); return 1;`);
await wait(4000); shot('share'); adb('shell input keyevent 4'); await wait(1500);
adb('shell input keyevent 4'); await wait(800); adb('shell input keyevent 4'); await wait(1500); shot('after-last-back');
say('app still in front:', adb('shell dumpsys activity activities').includes('ResumedActivity') ? (adb('shell dumpsys activity activities').match(/ResumedActivity[^\n]*/g) || []).join(' | ').slice(0, 200) : '?');

say('page errors', errors.slice(0, 20));
const cat = adb('logcat -d -v brief');
writeFileSync(`${out}/logcat-app.txt`, cat.split('\n').filter(l => /Capacitor|AndroidRuntime|FATAL|chromium|starloom/i.test(l)).slice(-400).join('\n'));
say('crashes', (cat.match(/FATAL EXCEPTION[^\n]*/g) || []).slice(0, 5));
writeFileSync(`${out}/report.txt`, log.join('\n'));
process.exit(0);
