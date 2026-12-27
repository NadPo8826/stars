// What exists only inside the store apps (built with Capacitor): the Android back button, the system share sheet,
// the status bar and the store's rating request. On the web every call here does nothing.
// The plugins are loaded on first use, so the web build does not carry them.
import { Capacitor } from '@capacitor/core';

export const isNative = Capacitor.isNativePlatform();
export const platform = Capacitor.getPlatform() as 'web' | 'android' | 'ios';

/** The public site. Inside the apps the page's own address is a private one, so every link that leaves the app is built on this.
 *  Change it in one place when the site moves to its own domain. */
export const PUBLIC_SITE = 'https://starloomapp.com/';
/** The address other people can open: the page itself on the web, the public site inside the apps. */
export const publicBase = () => isNative ? PUBLIC_SITE : `${location.origin}${location.pathname}`;

/** The public address people write to for help. While it is empty, "Contact us" is not shown. */
export const SUPPORT_EMAIL = 'starloomapp.support@gmail.com';
/** A ready-to-send email to support, with the build and device line that makes a problem easier to trace. */
export function supportLink(lang: string): string | null {
  if (!SUPPORT_EMAIL) return null;
  const about = `Starloom ${__BUILD__} · ${platform} · ${lang} · ${navigator.userAgent.replace(/^.*?\((.*?)\).*$/, '$1')}`;
  return `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent('Starloom')}&body=${encodeURIComponent('\n\n\n— ' + about)}`;
}

/** The app's page in each store, for the "Rate Starloom" row in Settings. */
const STORE_PAGE: Record<string, string> = { android: 'https://play.google.com/store/apps/details?id=app.starloom.skymap', ios: 'https://apps.apple.com/app/id6843472591?action=write-review' };
export const storePage = () => STORE_PAGE[platform] || null;
/** Where the website sends people to get the app (and with it Plus and star names). */
export const APP_STORE_URL = 'https://apps.apple.com/app/id6843472591';

/** Android's back button: `handle` closes whatever is open and returns true, or returns false when only the sky is left, which sends the app to the background. */
export async function onNativeBack(handle: () => boolean) {
  if (platform !== 'android') return;
  const { App } = await import('@capacitor/app');
  await App.addListener('backButton', () => { if (!handle()) void App.minimizeApp(); });
}

/** Light status-bar icons over the night sky. */
export async function darkStatusBar() {
  if (!isNative) return;
  try { const { StatusBar, Style } = await import('@capacitor/status-bar'); await StatusBar.setStyle({ style: Style.Dark }); } catch { /* the theme already asks for this */ }
}

const base64 = (b: Blob) => new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] ?? ''); r.onerror = () => rej(r.error); r.readAsDataURL(b); });

/** The system share sheet with a line of text and a link. Resolves false when there is no native sheet (the caller then uses the browser's). */
export async function nativeShareLink(text: string, url: string): Promise<boolean> {
  if (!isNative) return false;
  const { Share } = await import('@capacitor/share');
  try { await Share.share({ text, url }); } catch { /* closed without sharing */ }
  return true;
}

export { nativeShareFile as nativeShareImage };

/** Share a cached file through the system sheet. */
export async function nativeShareFile(blob: Blob, name: string): Promise<boolean> {
  if (!isNative) return false;
  const [{ Share }, { Filesystem, Directory }] = await Promise.all([import('@capacitor/share'), import('@capacitor/filesystem')]);
  const { uri } = await Filesystem.writeFile({ path: name, data: await base64(blob), directory: Directory.Cache });
  try { await Share.share({ files: [uri] }); } catch { /* closed without sharing */ }
  return true;
}

// ── The store's rating request ──────────────────────────────────────────────────────────────────────────────────────
// Only the system's own pop-up is used, and the system decides whether to show it at all. We ask for it rarely and only
// at a good moment: after a finished tour or a saved certificate, from the third day of use, and at most once in four months.
const RKEY = 'starloom.rating', ASK_GAP = 120 * 86400e3, DAYS_BEFORE = 3;
interface Rating { days: string[]; asked: number; }
const readRating = (): Rating => { try { const r = JSON.parse(localStorage.getItem(RKEY) || '{}'); return { days: Array.isArray(r.days) ? r.days : [], asked: Number(r.asked) || 0 }; } catch { return { days: [], asked: 0 }; } };
const writeRating = (r: Rating) => { try { localStorage.setItem(RKEY, JSON.stringify(r)); } catch { /* storage blocked */ } };

/** Called once as the app opens: counts the days the app was used on. */
export function noteDayOfUse() {
  const r = readRating(), today = new Date().toISOString().slice(0, 10);
  if (!r.days.includes(today) && r.days.length < DAYS_BEFORE) { r.days.push(today); writeRating(r); }
}

/** Called after something went well. Asks the store for its rating pop-up when the time is right. */
export function goodMoment() {
  if (!isNative) return;
  const r = readRating();
  if (r.days.length < DAYS_BEFORE || Date.now() - r.asked < ASK_GAP) return;
  writeRating({ ...r, asked: Date.now() });
  window.setTimeout(() => { void import('@capacitor-community/in-app-review').then(m => m.InAppReview.requestReview()).catch(() => undefined); }, 1600);
}
