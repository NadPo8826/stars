// Upcoming sky events, all computed on the device (Astronomy Engine) plus a small table of annual meteor showers.
import * as A from 'astronomy-engine';
import { fmtNum, fmtTime, t } from './i18n';
import type { StringKey } from './i18n/en';
import type { ObjId } from './types';

export interface SkyEvent { key: string; at: Date; kind: 'solar' | 'lunar' | 'shower' | 'planet' | 'moon'; title: string; detail: string; target: ObjId | null; }

/** A major annual meteor shower: peak night, best-case meteors per hour under a dark sky, the radiant (the point the
 *  meteors seem to come from: its constellation and J2000 position), and how many days before and after the peak the
 *  radiant is marked on the map. */
export interface Shower { id: string; month: number; day: number; zhr: number; con: string; ra: number; dec: number; before: number; after: number; }
export const SHOWERS: Shower[] = [
  { id: 'qua', month: 1, day: 3, zhr: 110, con: 'Boo', ra: 230, dec: 49, before: 5, after: 3 }, { id: 'lyr', month: 4, day: 22, zhr: 18, con: 'Lyr', ra: 271, dec: 34, before: 6, after: 4 },
  { id: 'eta', month: 5, day: 6, zhr: 50, con: 'Aqr', ra: 338, dec: -1, before: 10, after: 10 }, { id: 'sda', month: 7, day: 30, zhr: 25, con: 'Aqr', ra: 340, dec: -16, before: 12, after: 10 },
  { id: 'per', month: 8, day: 12, zhr: 100, con: 'Per', ra: 48, dec: 58, before: 14, after: 6 }, { id: 'ori', month: 10, day: 21, zhr: 20, con: 'Ori', ra: 95, dec: 16, before: 10, after: 8 },
  { id: 'leo', month: 11, day: 17, zhr: 15, con: 'Leo', ra: 152, dec: 22, before: 6, after: 5 }, { id: 'gem', month: 12, day: 14, zhr: 150, con: 'Gem', ra: 112, dec: 33, before: 8, after: 3 },
  { id: 'urs', month: 12, day: 22, zhr: 10, con: 'UMi', ra: 217, dec: 76, before: 4, after: 3 },
];
export const showerById = (id: string) => SHOWERS.find(s => s.id === id) ?? null;
/** Showers active on a date, with the peak they belong to. */
export function activeShowers(date: Date): { s: Shower; peak: Date }[] {
  const out: { s: Shower; peak: Date }[] = [], now = date.getTime();
  for (const s of SHOWERS) for (const y of [date.getFullYear() - 1, date.getFullYear(), date.getFullYear() + 1]) {
    const peak = new Date(y, s.month - 1, s.day, 23, 0); if (now >= peak.getTime() - s.before * 86400e3 && now <= peak.getTime() + s.after * 86400e3) out.push({ s, peak }); }
  return out;
}
/** The peak nearest to a date (for describing a shower whenever it is looked at). */
export function nearestPeak(s: Shower, date: Date): Date {
  return [date.getFullYear() - 1, date.getFullYear(), date.getFullYear() + 1].map(y => new Date(y, s.month - 1, s.day, 23, 0)).sort((a, b) => Math.abs(a.getTime() - date.getTime()) - Math.abs(b.getTime() - date.getTime()))[0];
}
const DAY = 86400e3;
const safe = <T,>(f: () => T): T | null => { try { return f(); } catch { return null; } };

export function upcomingEvents(from: Date, lat: number, lon: number, months = 12): SkyEvent[] {
  const obs = new A.Observer(lat, lon, 0), start = A.MakeTime(from), end = from.getTime() + months * 30.44 * DAY, out: SkyEvent[] = [];
  const within = (d: Date) => d.getTime() >= from.getTime() - DAY / 2 && d.getTime() <= end;

  // Solar eclipses seen from here (rare for any one place, so the next one is listed even if it is years away).
  let se = safe(() => A.SearchLocalSolarEclipse(start, obs));
  for (let i = 0; se && i < 6; i++) {
    if (se.peak.altitude > 0) {
      out.push({ key: 'solar' + se.peak.time.ut, at: se.peak.time.date, kind: 'solar', target: 'sun', title: t(`ev.solar.${se.kind}` as StringKey),
        detail: t('ev.solarDetail', { pct: Math.round(se.obscuration * 100), time: fmtTime(se.peak.time.date) }) });
      break;
    }
    const prev = se.peak.time; se = safe(() => A.NextLocalSolarEclipse(prev, obs));
  }
  // Lunar eclipses with the Moon above this horizon at the deepest moment (penumbral ones are too subtle to list).
  let le = safe(() => A.SearchLunarEclipse(start));
  for (let i = 0; le && i < 5 && le.peak.date.getTime() <= end; i++) {
    const peak = le.peak, kind = le.kind as string;
    if (kind !== 'penumbral') {
      const eq = A.Equator(A.Body.Moon, peak, obs, true, true), alt = A.Horizon(peak, obs, eq.ra, eq.dec, 'normal').altitude;
      if (alt > 0) out.push({ key: 'lunar' + peak.ut, at: peak.date, kind: 'lunar', target: 'moon', title: t(`ev.lunar.${kind}` as StringKey), detail: t('ev.lunarDetail', { time: fmtTime(peak.date) }) });
    }
    le = safe(() => A.NextLunarEclipse(peak));
  }
  // Meteor showers
  for (const year of [from.getFullYear(), from.getFullYear() + 1]) for (const { id, month: m, day: d, zhr: rate } of SHOWERS) {
    const at = new Date(year, m - 1, d, 23, 0); if (!within(at)) continue;
    const lit = safe(() => A.Illumination(A.Body.Moon, A.MakeTime(at)).phase_fraction) ?? 0;
    out.push({ key: id + year, at, kind: 'shower', target: 'shower:' + id, title: t('ev.shower', { name: t(`shower.${id}` as StringKey) }), detail: t('ev.showerDetail', { n: fmtNum(rate), pct: Math.round(lit * 100) }) });
  }
  // Outer planets at opposition: closest, brightest, up all night.
  for (const [id, body] of [['planet:mars', A.Body.Mars], ['planet:jupiter', A.Body.Jupiter], ['planet:saturn', A.Body.Saturn]] as [ObjId, A.Body][]) {
    const tm = safe(() => A.SearchRelativeLongitude(body, 0, start)); if (!tm || !within(tm.date)) continue;
    out.push({ key: 'opp' + id, at: tm.date, kind: 'planet', target: id, title: t('ev.opposition', { name: t(`planetName.${id.slice(7)}` as StringKey) }), detail: t('ev.oppositionDetail') });
  }
  // Next full and new Moon
  const full = safe(() => A.SearchMoonPhase(180, start, 40)), neu = safe(() => A.SearchMoonPhase(0, start, 40));
  if (full) out.push({ key: 'full', at: full.date, kind: 'moon', target: 'moon', title: t('ev.fullMoon'), detail: t('ev.fullMoonDetail') });
  if (neu) out.push({ key: 'new', at: neu.date, kind: 'moon', target: null, title: t('ev.newMoon'), detail: t('ev.newMoonDetail') });
  return out.sort((a, b) => a.at.getTime() - b.at.getTime());
}

/** Unlike the upcoming list, include both occurrences of a repeated moon phase. */
export function monthEvents(month: Date, lat: number, lon: number) {
  const end = new Date(month.getFullYear(), month.getMonth() + 1, 1);
  const events = upcomingEvents(month, lat, lon, 2).filter(e => e.at >= month && e.at < end);
  for (const phase of events.filter(e => e.kind === 'moon' && e.at.getDate() <= 3)) {
    const next = safe(() => A.SearchMoonPhase(phase.key === 'full' ? 180 : 0, new Date(phase.at.getTime() + 25 * DAY), 8));
    if (next && next.date < end) events.push({ ...phase, key: phase.key + '2', at: next.date });
  }
  return events.sort((a, b) => a.at.getTime() - b.at.getTime());
}
