import { registerPlugin } from '@capacitor/core';
import { isNative } from './native';
import { useApp, push, openTab } from './store';
import { assetUrl, getObj, nameOf } from './catalog';
import { altAzOf, bodyStates, equToVec, mul, skyMatrix, sunAltitude } from './astro';
import { t, compassName, fmtTime, fmtDate } from './i18n';
import { upcomingEvents } from './events';
import { useEntitlements } from './entitlements';
import { getForecast } from './weather';
import { clearNights } from './alerts';

const widget = registerPlugin<{ publish(options: { data: string }): Promise<void> }>('SkyWidget');
export const modes = ['pick', 'event', 'conditions'] as const;
export type WidgetMode = (typeof modes)[number];
export function widgetMode(): WidgetMode {
  try {
    return modes.find((k) => k === localStorage.getItem('starloom.widget')) ?? 'pick';
  } catch {
    return 'pick';
  }
}
export function setWidget(mode: WidgetMode) {
  try {
    localStorage.setItem('starloom.widget', mode);
  } catch {
    return;
  }
  schedule();
}
interface Entry {
  start: number;
  end: number;
  label: string;
  title: string;
  detail: string;
  id: string;
  image: string;
}
const hour = 3600000;
const stars = [32349, 91262, 27989, 24436, 21421, 80763, 69673, 24608, 37279, 97649, 102098, 65474, 49669, 37826, 30438, 71683];
export function pickForNight(start: number, end: number, avoid: string) {
  const {
    catalog,
    location: { lat, lon },
    lang,
  } = useApp.getState();
  if (!catalog) return;
  const candidates = stars.map((n) => getObj(catalog, 'star:' + n)).filter((o) => o !== null);
  const planets = bodyStates(new Date((start + end) / 2), lat, lon).filter((b) => b.id.startsWith('planet:') && b.mag < 2);
  let score = -Infinity,
    best: Entry | undefined;
  for (let ms = start; ms < end; ms += hour / 2) {
    const d = new Date(ms);
    if (sunAltitude(d, lat, lon) > -9) continue;
    const mat = skyMatrix(d, lat, lon);
    for (const o of [...planets, ...candidates]) {
      const { alt, az } = altAzOf(mul(mat, equToVec(o.ra, o.dec)));
      if (alt < 20) continue;
      const rank =
        alt -
        o.mag * 5 -
        (o.id === avoid ? 36 : 0) -
        Math.abs(((d.getHours() + 12) % 24) - 9) * 6 +
        (o.id.startsWith('planet:') ? 24 : 0);
      if (rank <= score) continue;
      score = rank;
      best = {
        start,
        end,
        label: t('widget.pick'),
        id: o.id,
        title: nameOf(getObj(catalog, o.id), lang),
        image: '',
        detail: fmtDate(d) + ' · ' + fmtTime(d) + ' · ' + compassName(az) + ' · ' + Math.round(alt) + '°',
      };
    }
  }
  return best;
}
async function portrait(id: string) {
  if (id.startsWith('star:')) {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d')!,
      glow = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    glow.addColorStop(0, '#fff');
    glow.addColorStop(0.1, '#feefc8');
    glow.addColorStop(0.23, '#ffcc8688');
    glow.addColorStop(1, '#679aff00');
    g.fillStyle = glow;
    g.fillRect(0, 0, 128, 128);
    return c.toDataURL().split(',')[1];
  }
  if (!id.startsWith('planet:')) return '';
  const img = new Image();
  img.src = assetUrl('data/3d/' + id.slice(7) + '.jpg');
  await img.decode();
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.beginPath();
  g.arc(64, 64, 63, 0, 2 * Math.PI);
  g.clip();
  g.drawImage(img, -64, 0, 256, 128);
  const shade = g.createRadialGradient(40, 34, 16, 62, 62, 67);
  shade.addColorStop(0, 'transparent');
  shade.addColorStop(0.65, '#01062233');
  shade.addColorStop(1, '#010622ee');
  g.fillStyle = shade;
  g.fillRect(0, 0, 128, 128);
  return c.toDataURL().split(',')[1];
}
export async function entries(mode: WidgetMode, now = new Date()) {
  const {
    location: { lat, lon },
    cloudLimit,
  } = useApp.getState();
  const list: Entry[] = [];
  let start = +now;
  if (mode === 'event') {
    for (const e of upcomingEvents(now, lat, lon, 3)
      .filter((e) => +e.at > start)
      .slice(0, 6)) {
      list.push({
        start,
        end: +e.at,
        label: t('widget.event'),
        title: e.title,
        detail: fmtDate(e.at) + ' · ' + fmtTime(e.at),
        id: e.target ?? '',
        image: '',
      });
      start = +e.at;
    }
  } else if (mode === 'conditions') {
    const f = await getForecast(lat, lon);
    if (f && f.expires > +now) {
      for (const a of clearNights(f, lat, lon, cloudLimit, +now)) {
        list.push({
          start,
          end: a.when,
          label: t('widget.conditions'),
          title: fmtDate(new Date(a.when)),
          detail: a.body + ' · MET Norway',
          id: '',
          image: '',
        });
        start = a.when;
      }
      if (!list.length)
        list.push({
          start,
          end: f.expires,
          label: t('widget.conditions'),
          title: t('widget.none'),
          detail: 'MET Norway',
          id: '',
          image: '',
        });
    }
  } else {
    const noon = new Date(now);
    noon.setHours(12, 0, 0, 0);
    if (+noon <= start) noon.setDate(noon.getDate() + 1);
    let last = '';
    for (let i = 0; i < 8 && list.length < 7; i++) {
      const pick = pickForNight(start, +noon, last);
      if (pick) {
        last = pick.id;
        pick.image = await portrait(last).catch(() => '');
        list.push(pick);
      }
      if (list.length) start = +noon;
      noon.setDate(noon.getDate() + 1);
    }
  }
  return { list, rtl: useApp.getState().lang === 'he', empty: t('widget.refresh') };
}
let timer = 0,
  revision = 0;
function schedule() {
  if (!isNative) return;
  const version = ++revision;
  clearTimeout(timer);
  timer = window.setTimeout(async () => {
    if (document.hidden) return;
    const mode = useEntitlements.getState().tier === 'plus' ? widgetMode() : 'pick';
    try {
      const data = await entries(mode);
      if (version === revision) await widget.publish({ data: JSON.stringify(data) });
    } catch {
      /* Older app shells may not have a widget extension. */
    }
  }, 1200);
}
export async function initWidgets() {
  if (!isNative) return;
  useApp.subscribe((s, p) => {
    if (s.lang !== p.lang || s.location !== p.location || s.cloudLimit !== p.cloudLimit) schedule();
  });
  useEntitlements.subscribe((s, p) => {
    if (s.tier !== p.tier) schedule();
  });
  document.addEventListener('visibilitychange', schedule);
  schedule();
  const { App } = await import('@capacitor/app');
  const route = ({ url }: { url: string }) => {
    if (!url.startsWith('starloom://sky')) return;
    const id = new URL(url).searchParams.get('id') ?? '',
      cat = useApp.getState().catalog;
    if (cat && /^(planet:[a-z]+|star:\d+|moon)$/.test(id) && getObj(cat, id)) push({ name: 'object', id });
    else openTab('tonight');
  };
  await App.addListener('appUrlOpen', route);
  const launch = await App.getLaunchUrl();
  if (launch) route(launch);
}
