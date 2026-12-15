// Shared hooks and helpers for the screens.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { create } from 'zustand';
import type { SkyRenderer, Hud } from '../sky/SkyRenderer';
import { assetUrl, designationOf, getObj, nameOf } from '../core/catalog';
import { altAzOf, bvToClass, bvToRgb, nextSeen, riseTransitSet, sunAltitude, type NextSeen, type RiseSet, type Vec3 } from '../core/astro';
import { celebrateArrival, goSky, select, simNow, startGuide, toast, useApp } from '../core/store';
import { compassName, compassShort, fmtNum, fmtTime, isRtl, loc, t, useT } from '../core/i18n';
import { dsoForm, NAMED_FORMS } from '../core/dsoForms';
import type { StringKey } from '../core/i18n/en';
import type { ObjId, SkyObj } from '../core/types';
import { nextVisiblePass, satInfo, satName, ISS_ID } from '../core/satellites';
import { nearestPeak, showerById } from '../core/events';
import { isSmallBody, smallInfo } from '../core/smallbodies';
import { can, withQuota } from '../core/entitlements';
import { isNative, PUBLIC_SITE } from '../core/native';
import { Icon } from './icons';

/** The live renderer, for components that need to steer the view or ask where something is. */
export const skyRef: { current: SkyRenderer | null } = { current: null };
/** Set while something covers the whole sky (the 3D close-up): the sky is not redrawn behind it. */
export const skyPause = { on: false };
export const useHud = create<Hud>(() => ({ az: 180, alt: 35, fov: 65, focus: null, guide: null }));

/** A tile's number, made smaller until it fits its box: "395,000 km" in a narrow tile stays inside it. */
export function Fit({ children }: { children: string }) {
  const ref = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const el = ref.current, box = el?.parentElement; if (!el || !box) return;
    const fit = () => {
      el.style.fontSize = ''; el.style.whiteSpace = ''; el.style.lineHeight = '';
      const cs = getComputedStyle(box), room = box.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight); let size = parseFloat(getComputedStyle(el).fontSize);
      while (el.offsetWidth > room && size > 11.5) { size -= 0.5; el.style.fontSize = size + 'px'; }
      if (el.offsetWidth > room) { el.style.whiteSpace = 'normal'; el.style.lineHeight = '1.15'; }
    };
    fit(); void document.fonts?.ready.then(fit);
    const ro = new ResizeObserver(fit); ro.observe(box); return () => ro.disconnect();
  }, [children]);
  return <b className="num" ref={ref}>{children}</b>;
}

/** Re-renders the caller every `ms`. */
export function useTick(ms: number) { const [n, set] = useState(0); useEffect(() => { const id = window.setInterval(() => set(x => x + 1), ms); return () => window.clearInterval(id); }, [ms]); return n; }

const SAT_NAMES: Record<string, StringKey> = { [ISS_ID]: 'sat.iss', 'sat:20580': 'sat.hubble', 'sat:48274': 'sat.tiangong' };
export function satLabel(id: ObjId, raw = satName(id)) { return SAT_NAMES[id] ? t(SAT_NAMES[id]) : raw.replace(/\s*\(.*\)$/, ''); }

/** `name` is what the UI shows as the title: the name the user bought for the object if there is one, otherwise its
 *  real name. `realName` is always the real one, and with a bought name it also leads `kindLine`. */
export interface ObjInfo { obj: SkyObj; name: string; realName: string; kindLine: string; alt: number; az: number; up: boolean; }
/** Names to look an object up by, besides its real ones: other people's public names first, the user's own on top. */
export const givenNames = (): Record<string, string> => { const s = useApp.getState(); return { ...Object.fromEntries(Object.values(s.publicNames).map(p => [p.obj, p.name])), ...Object.fromEntries(s.gifts.map(g => [g.obj, g.name])) }; };
/** Everything the UI shows about an object right now (name in the current language, where it is in the sky). */
export function objInfo(id: ObjId): ObjInfo | null {
  const s = useApp.getState(), cat = s.catalog; if (!cat) return null;
  const now = new Date(simNow());
  if (id.startsWith('sat:')) {
    const l = satInfo(id, now, s.location.lat, s.location.lon); if (!l) return null;
    return { obj: { id, kind: 'satellite', ra: 0, dec: 0, mag: 0, names: { en: satLabel(id) } }, name: satLabel(id), realName: satLabel(id), kindLine: t('kind.satellite'), alt: l.alt, az: l.az, up: l.alt > 0 };
  }
  if (isSmallBody(id)) {
    const m = smallInfo(id, now), dd = skyRef.current?.dirOf(id); if (!m || !dd) return null;
    const a2 = altAzOf([dd.x, dd.y, dd.z] as Vec3), kind = m.comet ? 'comet' : 'asteroid';
    return { obj: { id, kind, ra: m.ra, dec: m.dec, mag: m.mag, names: { en: m.name } }, name: m.name, realName: m.name, kindLine: t(`kind.${kind}` as StringKey), alt: a2.alt, az: a2.az, up: a2.alt > 0 };
  }
  if (id.startsWith('shower:')) {
    const sh = showerById(id.slice(7)), dd = skyRef.current?.dirOf(id); if (!sh || !dd) return null;
    const a2 = altAzOf([dd.x, dd.y, dd.z] as Vec3), name = t('ev.shower', { name: t(`shower.${sh.id}` as StringKey) }), date = new Intl.DateTimeFormat(s.lang, { day: 'numeric', month: 'long' }).format(nearestPeak(sh, now));
    return { obj: { id, kind: 'shower', ra: sh.ra, dec: sh.dec, mag: 0, names: { en: name }, con: sh.con }, name, realName: name, kindLine: t('shower.radiant', { date, n: fmtNum(sh.zhr) }), alt: a2.alt, az: a2.az, up: a2.alt > 0 };
  }
  const obj = getObj(cat, id, s.bodies); if (!obj) return null;
  const d = skyRef.current?.dirOf(id), aa = d ? altAzOf([d.x, d.y, d.z] as Vec3) : { alt: 0, az: 0 };
  const des = designationOf(cat, obj, s.lang), conName = obj.con && obj.kind !== 'constellation' ? nameOf(getObj(cat, 'con:' + obj.con), s.lang) : '';
  let kind = '';
  if (obj.kind === 'star') kind = t(`star.class.${bvToClass(obj.bv ?? 0.6)}` as StringKey);
  else if (obj.kind === 'dso') { const f = dsoForm(id); kind = t((f && NAMED_FORMS.has(f) ? `form.${f}` : `kind.${obj.dsoKind}`) as StringKey); }
  else kind = id === 'planet:pluto' ? t('kind.dwarf') : t(`kind.${obj.kind}` as StringKey);
  const kindLine = [kind, des, conName && obj.kind === 'star' ? t('obj.inCon', { con: conName }) : ''].filter(Boolean).join(' · ');
  const realName = nameOf(obj, s.lang), given = s.gifts.find(g => g.obj === id)?.name;
  return { obj, name: given ?? realName, realName, kindLine: given ? `${realName} · ${kindLine}` : kindLine, alt: aa.alt, az: aa.az, up: aa.alt > 0 };
}
/** objInfo that refreshes once a second and when language or selection data change. */
export function useObjInfo(id: ObjId | null) { useTick(1000); useApp(s => s.lang); useApp(s => s.bodies); useApp(s => s.gifts); return id ? objInfo(id) : null; }

export function useRiseSet(obj: SkyObj | null): RiseSet | null {
  const loc = useApp(s => s.location);
  const day = Math.floor(simNow() / 3600e3);   // recompute at most hourly
  return useMemo(() => {
    if (!obj || obj.kind === 'satellite') return null;
    const target = obj.kind === 'star' || obj.kind === 'dso' || obj.kind === 'constellation' || obj.kind === 'asterism' || obj.kind === 'shower' || obj.kind === 'comet' || obj.kind === 'asteroid' ? { ra: obj.ra, dec: obj.dec } : obj.id;
    try { return riseTransitSet(target, new Date(simNow()), loc.lat, loc.lon); } catch { return null; }
  }, [obj?.id, loc.lat, loc.lon, day]);
}

/** "High in the south now" plus the next rise or set. */
export function statusText(info: ObjInfo, rs: RiseSet | null): { main: string; sub: string } {
  const dir = compassName(info.az);
  const main = !info.up ? t('obj.status.below') : info.alt > 55 ? t('obj.status.high', { dir }) : info.alt < 20 ? t('obj.status.low', { dir }) : t('obj.status.mid', { dir });
  let sub = '';
  if (rs?.alwaysUp) sub = t('obj.alwaysUp'); else if (rs?.neverUp) sub = t('obj.neverUp');
  else if (info.up && rs?.set) sub = t('obj.status.setsAt', { time: fmtTime(rs.set) }); else if (!info.up && rs?.rise) sub = t('obj.status.risesAt', { time: fmtTime(rs.rise) });
  return { main, sub };
}
export const fmtMag = (m: number) => fmtNum(m, 1).replace('-', '−');
export const fmtAlt = (alt: number) => `${fmtNum(Math.round(alt)).replace('-', '−')}°`;
export const fmtDir = (az: number) => `${compassShort(az)} ${Math.round(az)}°`;

const seenCache = new Map<string, NextSeen | null>();
/** Why an object cannot be pointed at right now, or null when it is above the horizon. For something that will come up,
 *  it says when it can next really be seen: above the horizon with the sky dark, not just risen in daylight.
 *  ("Visible from 21:40", "Visible from Thu 05:10", "Visible again from 20 December, before dawn".) */
export function hiddenHint(info: ObjInfo, rs?: RiseSet | null): string | null {
  if (info.up) return null;
  const o = info.obj, s = useApp.getState(), now = new Date(simNow());
  if (o.kind === 'satellite') { if (!can('satellites') && o.id !== ISS_ID) return t('sat.plus'); const p = nextVisiblePass(o.id, now, s.location.lat, s.location.lon); if (!p) return t('sat.noPass');
    const sameDay = p.start.toDateString() === now.toDateString(); return t('sat.nextPass', { time: (sameDay ? '' : new Intl.DateTimeFormat(s.lang, { weekday: 'short' }).format(p.start) + ' ') + fmtTime(p.start) }); }
  if (rs?.neverUp) return t('obj.neverUp');
  // The Sun and the Moon need no dark sky.
  if (o.id === 'sun' || o.id === 'moon') { if (rs === undefined) { try { rs = riseTransitSet(o.id, now, s.location.lat, s.location.lon); } catch { rs = null; } } return rs?.rise ? t('obj.visibleFrom', { time: fmtTime(rs.rise) }) : t('obj.belowNow'); }
  return seenText(info);
}
/** When something can next really be seen: above the horizon with the sky dark. Also right for an object that is up now, in daylight. */
function seenText(info: ObjInfo): string {
  const o = info.obj, s = useApp.getState(), now = new Date(simNow());
  const fixed = o.kind === 'star' || o.kind === 'dso' || o.kind === 'constellation' || o.kind === 'asterism' || o.kind === 'shower' || o.kind === 'comet' || o.kind === 'asteroid';
  // Planets and the brightest stars show in twilight. Everything else waits for a properly dark sky.
  const depth = o.kind === 'planet' || (o.kind === 'star' && o.mag <= 1.5) ? 6 : 12;
  const key = `${o.id}|${Math.floor(now.getTime() / 6e5)}|${s.location.lat}|${s.location.lon}`;
  if (!seenCache.has(key)) {
    if (seenCache.size > 400) seenCache.clear();
    let r: NextSeen | null = null;
    try { r = nextSeen(fixed ? { ra: o.ra, dec: o.dec } : o.id, now, s.location.lat, s.location.lon, depth); } catch { /* leave null */ }
    seenCache.set(key, r);
  }
  const n = seenCache.get(key);
  if (!n) return fixed && Math.abs(s.location.lat - o.dec) >= 90 ? t('obj.neverUp') : t('obj.belowNow');
  const ahead = n.at.getTime() - now.getTime();
  if (ahead < 22 * 3600e3) return t('obj.visibleFrom', { time: fmtTime(n.at) });
  if (ahead < 6 * 864e5) return t('obj.visibleDay', { day: new Intl.DateTimeFormat(loc(), { weekday: 'short' }).format(n.at), time: fmtTime(n.at) });
  return t('obj.visibleDate', { date: new Intl.DateTimeFormat(loc(), { day: 'numeric', month: 'long' }).format(n.at), part: t(n.evening ? 'obj.partEvening' : 'obj.partDawn') });
}

/** Address of the terms or privacy page (plain pages shipped with the app), in the app's language. */
export const legalUrl = (page: 'terms' | 'privacy', part?: string) => `${isNative ? PUBLIC_SITE + page + '.html' : assetUrl(page + '.html')}?lang=${useApp.getState().lang === 'he' ? 'he' : 'en'}${part ? '#' + part : ''}`;
/** The line shown beside a buy button: buying means accepting the terms and the privacy policy, each a link to its page.
 *  `part` opens the terms at one section (the naming screen points at the naming terms). */
export function LegalAgree({ part }: { part?: string }) {
  const tt = useT();
  return <>{tt('legal.agree').split(/(\{terms\}|\{privacy\})/).map((w, i) => w === '{terms}' ? <a key={i} href={legalUrl('terms', part)} target="_blank" rel="noopener">{tt('legal.agreeTerms')}</a>
    : w === '{privacy}' ? <a key={i} href={legalUrl('privacy')} target="_blank" rel="noopener">{tt('legal.agreePrivacy')}</a> : w)}</>;
}

/** How far above the middle of the screen a target is placed when the object card is open, as a share of the view's height. */
const CARD_LIFT = 0.15;

/** Brings an object into view: flies there when dragging, or starts the guiding arrow when the phone is the pointer. */
export function showInSky(id: ObjId) {
  const s = useApp.getState();
  // Something below the horizon can still be pointed at (it is under your feet): go there, and say that it cannot be seen now and when it will be.
  const say = () => { const info = objInfo(id), hint = info ? hiddenHint(info) : null, below = t('obj.belowNow'); if (info && hint) toast(`${info.name}: ${hint === below ? below : `${below} · ${hint}`}`, 5200); };
  // Guiding with the arrow counts against the free tier's daily allowance.
  if (s.mode === 'sensor') withQuota('guide', () => { say(); startGuide(id); });
  else {
    // Dragging: the view glides to the object and frames it, a little above the middle so the card below does not cover it.
    // Pressed again once there, the object pulses instead. From another screen, the glide waits until the sky is showing again.
    const fromScreen = s.stack.length > 0;
    say(); select(id); goSky(); useApp.setState({ timePanel: false });
    window.setTimeout(() => skyRef.current?.flyTo(id, undefined, CARD_LIFT), fromScreen ? 160 : 0); window.setTimeout(() => celebrateArrival(id), 1150);
  }
}

/** For an object that is above the horizon while the Sun is up: when it can next be seen. Null when the sky is dark enough
 *  already, when the object is below the horizon (see hiddenHint), and for the Sun, the Moon and satellites. */
export function daylightHint(info: ObjInfo): string | null {
  const o = info.obj; if (!info.up || o.kind === 'satellite' || o.kind === 'sun' || o.kind === 'moon' || o.kind === 'shower') return null;
  const s = useApp.getState(); if (sunAltitude(new Date(simNow()), s.location.lat, s.location.lon) < -6) return null;
  return seenText(info);
}

/** CSS variables for a star "portrait" tinted by its colour index. */
export function orbStyle(bv: number): React.CSSProperties {
  const [r, g, b] = bvToRgb(bv), c = (k: number) => `rgb(${Math.round(r * 255 * k)},${Math.round(g * 255 * k)},${Math.round(b * 255 * k)})`;
  return { ['--c1' as string]: '#fff', ['--c2' as string]: c(1), ['--c3' as string]: c(0.55) };
}

export function BackButton({ onClick, label }: { onClick: () => void; label?: string }) {
  return <button className="round glass" aria-label={label ?? t('common.back')} onClick={onClick}><Icon name="back" size={18} flip={isRtl()} /></button>;
}
export const Chevron = () => <span className="muted" style={{ display: 'inline-flex' }}><Icon name="fwd" size={18} flip={isRtl()} /></span>;

/** A card over the sky that can be pulled down to just its title (and pulled up again), so the sky stays in view.
 *  Put <DrawerGrip> first inside the card and add `drawerClass(d)` to its class: when folded, only the grip, the
 *  first row after it and anything marked `drawer-keep` stay. */
export function useDrawer(start = false) {
  const [folded, setFolded] = useState(start);
  return { folded, setFolded };
}
export const drawerClass = (d: { folded: boolean }) => ' drawer' + (d.folded ? ' folded' : '');
export function DrawerGrip({ d }: { d: ReturnType<typeof useDrawer> }) {
  const tt = useT(), start = useRef<number | null>(null);
  return (
    <button className="drawer-grip" aria-label={tt(d.folded ? 'drawer.open' : 'drawer.fold')} aria-expanded={!d.folded}
      onPointerDown={e => { start.current = e.clientY; (e.target as HTMLElement).setPointerCapture?.(e.pointerId); }}
      onPointerUp={e => { const s = start.current; start.current = null; if (s === null) return; const dy = e.clientY - s;
        if (dy > 24) d.setFolded(true); else if (dy < -24) d.setFolded(false); else d.setFolded(!d.folded); }}>
      <i />
    </button>
  );
}
