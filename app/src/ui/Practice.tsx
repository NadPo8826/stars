import { useEffect, useMemo, useState } from 'react';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { altAzOf, equToVec, skyMatrix, mul, sunAltitude } from '../core/astro';
import { getObj, nameOf, type Catalog } from '../core/catalog';
import { compassName, fmtNum, fmtTime, fmtDate, useT } from '../core/i18n';
import { pop, useApp } from '../core/store';
import type { Lesson } from '../core/content';
import { can, openPaywall, useEntitlements } from '../core/entitlements';
import { BackButton, showInSky, useTick } from './common';
import { Icon } from './icons';
import { ObjPicture } from './Pictures';

const constellations = 'Ori UMa Sco Cas Leo Cyg UMi Tau Gem CMa Lyr Cru Sgr Peg And Aql Boo Vir Per Cen Aur Her CrB Dra'
  .split(' ')
  .map((c) => 'con:' + c);
const bright = [
  32349, 91262, 27989, 24436, 21421, 80763, 69673, 24608, 37279, 97649, 102098, 65474, 49669, 37826, 30438, 71683, 11767,
].map((n) => 'star:' + n);
const DAYS = 14;
interface Practice {
  /** The constellation of each practice day that has been started. */
  plan: Record<number, string>;
  checks: Record<string, number>;
  history: Record<string, string>;
}
const practice = create<Practice>()(
  persist<Practice>(() => ({ plan: {}, checks: {}, history: {} }), { name: 'starloom.practice' }),
);
function check(key: string, n: number) {
  practice.setState((s) => ({ checks: { ...s.checks, [key]: n } }));
}

function stepsFor(l: Lesson, tt: ReturnType<typeof useT>) {
  return l.steps.length ? l.steps.map((s) => s.title) : [l.tip || l.subtitle, tt('study.recall')];
}

function Checklist({ code, steps, onCheck }: { code: string; steps: string[]; onCheck?: () => void }) {
  const n = practice((s) => s.checks[code] ?? 0),
    tt = useT();
  return (
    <div className="field">
      <progress max={steps.length} value={n} aria-label={tt('study.task')} />
      {steps.map((text, i) => (
        <button key={i} aria-pressed={i < n} disabled={i > n} onClick={() => {
            onCheck?.();
            check(code, i < n ? i : i + 1);
          }}>
          <b>{i < n ? '✓' : i + 1}</b>
          {text}
        </button>
      ))}
      {n === steps.length && <strong>{tt('course.finished')} ✓</strong>}
    </div>
  );
}

export function FieldTask({ lesson: l }: { lesson: Lesson }) {
  const tt = useT();
  return (
    <details className="card padded practice">
      <summary>{tt('study.task')}</summary>
      <Checklist code={'lesson/' + l.id} steps={stepsFor(l, tt)} />
    </details>
  );
}

function weekStart(now: Date) {
  const d = new Date(now);
  d.setDate(d.getDate() - d.getDay());
  d.setHours(0, 0, 0, 0);
  return d;
}
// Anchor a recommendation to the local civil week. Ignore the time-travel clock.
export function rankSky(cat: Catalog, lat: number, lon: number, start: Date, advanced: boolean, onlyCons = false) {
  const candidates = (onlyCons ? constellations : advanced ? [...bright, ...constellations, 'dso:M45', 'dso:M42'] : bright)
    .map((id) => getObj(cat, id))
    .filter((o) => o !== null);
  const best = new Map<string, { id: string; at: Date; score: number; alt: number; az: number }>();
  for (let h = 0; h < 24; h++) {
    const at = new Date(start);
    at.setHours(12 + h, 0, 0, 0);
    if (sunAltitude(at, lat, lon) > -9) continue;
    const mat = skyMatrix(at, lat, lon);
    for (const o of candidates) {
      const { alt, az } = altAzOf(mul(mat, equToVec(o.ra, o.dec)));
      if (alt < 22) continue;
      const score = alt - 6 * Math.abs(h - 9) - o.mag * 4;
      if ((best.get(o.id)?.score ?? -Infinity) < score) best.set(o.id, { id: o.id, at, score, alt, az });
    }
  }
  return [...best.values()].sort((a, b) => b.score - a.score);
}

/** This week's challenge: an object that is well placed, and not one of the last few weeks'. */
export function useWeekly() {
  const { lat, lon } = useApp((s) => s.location),
    cat = useApp((s) => s.catalog),
    advanced = useApp((s) => !!s.layers.advanced);
  const { history, checks } = practice();
  useTick(30000);
  const start = weekStart(new Date()),
    key = String(+start),
    code = 'week/' + key;
  const ranked = useMemo(() => (cat ? rankSky(cat, lat, lon, start, advanced) : []), [cat, lat, lon, key, advanced]);
  const recent = Object.entries(history)
    .filter(([k]) => +k < +start && +start - Number(k) < 35 * 86400000)
    .map(([, v]) => v);
  const pick = ranked.find((o) => o.id === history[key]) ?? ranked.find((o) => !recent.includes(o.id)) ?? ranked[0];
  useEffect(() => {
    if (pick && pick.id !== history[key]) practice.setState({ history: { ...history, [key]: pick.id } });
  }, [key, pick, history]);
  return { cat, pick, start, code, checks };
}
export function Weekly() {
  const tt = useT(), lang = useApp((s) => s.lang), { cat, pick, start, code, checks } = useWeekly();
  if (!cat || !pick) return null;
  const end = new Date(start);
  end.setDate(end.getDate() + 6);
  return (
    <div className="card padded practice challenge">
      <span className="eyebrow">
        {tt('study.week')} {fmtDate(end)}
      </span>
      <h2>{nameOf(getObj(cat, pick.id), lang)}</h2>
      <p>
        {tt('study.look')} {fmtTime(pick.at)} · {compassName(pick.az)} · <bdi>{Math.round(pick.alt)}°</bdi>
      </p>
      <div className="chips">
        <button className="chip plain" onClick={() => showInSky(pick.id)}>
          {tt('learn.try')}
        </button>
        <button className="chip on" aria-pressed={!!checks[code]} onClick={() => check(code, checks[code] ? 0 : 1)}>
          {checks[code] ? '✓ ' + tt('course.finished') : tt('study.found')}
        </button>
      </div>
    </div>
  );
}

/** Fourteen days of finding constellations, one a day, best placed first. A day keeps its constellation from its first
 *  ticked step on; the days still ahead follow the sky of the current season. */
export function PracticeScreen() {
  const tt = useT(),
    { checks, plan } = practice(),
    locked = !can('lessons', useEntitlements((s) => s.tier)),
    lang = useApp((s) => s.lang),
    cat = useApp((s) => s.catalog),
    { lat, lon } = useApp((s) => s.location);
  const [picked, setPicked] = useState<number | null>(null);
  const [today] = useState(() => new Date().toDateString());
  const ranked = useMemo(
    () => (cat ? rankSky(cat, lat, lon, new Date(), true, true).map((p) => p.id) : []),
    [cat, lat, lon, today],
  );
  const kept = Object.values(plan),
    fresh = [...new Set([...ranked, ...constellations])].filter((id) => !kept.includes(id));
  const days = Array.from({ length: DAYS }, (_, i) => plan[i] ?? fresh.shift()!);
  const stepsOf = (i: number) => [
    tt('study.shape'),
    tt(i % 2 ? 'study.direction' : 'study.trace'),
    tt(i % 2 ? 'study.compare' : 'study.draw'),
  ];
  const finished = (i: number) => checks['14/' + i] === stepsOf(i).length;
  const count = days.filter((_, i) => finished(i)).length;
  const i =
      picked ??
      Math.max(
        0,
        days.findIndex((_, d) => !finished(d)),
      ),
    id = days[i];
  const name = (o: string) => (cat ? nameOf(getObj(cat, o), lang) : '');
  return (
    <div className="screen solid">
      <div className="screen-in tight">
        <div className="head">
          <BackButton onClick={pop} />
          <div className="titles">
            <h1>{tt('study.title')}</h1>
            <div className="sub">{tt('study.sub')}</div>
          </div>
        </div>
        {locked ? (
          <div className="promise">
            <b>
              <Icon name="lock" size={18} />
              {tt('study.locked')}
            </b>
            <small>{tt('study.lockedSub')}</small>
            <button className="primary" onClick={() => openPaywall('lessons')}>
              {tt('pay.see')}
            </button>
          </div>
        ) : (
          cat && (
            <div className="card padded practice">
              <div className="muted">{tt('study.count', { n: fmtNum(count), max: fmtNum(DAYS) })}</div>
              <select
                className="lang"
                value={i}
                aria-label={tt('study.title')}
                onChange={(e) => setPicked(+e.target.value)}
              >
                {days.map((o, d) => (
                  <option key={d} value={d}>
                    {finished(d) ? '✓ ' : ''}
                    {d + 1} · {name(o)}
                  </option>
                ))}
              </select>
              <span className="pic practice-art">
                <ObjPicture id={id} w={326} h={150} />
              </span>
              <h2>{name(id)}</h2>
              <Checklist
                code={'14/' + i}
                steps={stepsOf(i)}
                onCheck={() => {
                  setPicked(i);
                  if (!plan[i]) practice.setState((s) => ({ plan: { ...s.plan, [i]: id } }));
                }}
              />
              <button className="primary" onClick={() => showInSky(id)}>
                <Icon name="go" size={18} />
                {tt('learn.try')}
              </button>
              {count < DAYS && finished(i) && (
                <button className="secondary" onClick={() => setPicked(days.findIndex((_, d) => !finished(d)))}>
                  {tt('study.next')}
                </button>
              )}
            </div>
          )
        )}
      </div>
    </div>
  );
}
