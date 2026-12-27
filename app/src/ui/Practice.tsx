import { useEffect, useMemo, useState } from 'react';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { altAzOf, equToVec, skyMatrix, mul, sunAltitude } from '../core/astro';
import { getObj, nameOf, type Catalog } from '../core/catalog';
import { compassName, fmtTime, fmtDate, useT } from '../core/i18n';
import { push, useApp } from '../core/store';
import type { Lesson } from '../core/content';
import { openPaywall, useEntitlements } from '../core/entitlements';
import { showInSky, useTick } from './common';

const constellations = 'Ori UMa Sco Cas Leo Cyg UMi Tau Gem CMa Lyr Cru Sgr Peg And Aql Boo Vir Per Cen Aur Her CrB Dra'
  .split(' ')
  .map((c) => 'con:' + c);
const bright = [
  32349, 91262, 27989, 24436, 21421, 80763, 69673, 24608, 37279, 97649, 102098, 65474, 49669, 37826, 30438, 71683, 11767,
].map((n) => 'star:' + n);
type Path = 7 | 14 | 30;
interface Practice {
  path: Path;
  checks: Record<string, number>;
  history: Record<string, string>;
}
const practice = create<Practice>()(
  persist<Practice>(() => ({ path: 7, checks: {}, history: {} }), { name: 'starloom.practice' }),
);
function check(key: string, n: number) {
  practice.setState((s) => ({ checks: { ...s.checks, [key]: n } }));
}

function stepsFor(l: Lesson, tt: ReturnType<typeof useT>) {
  return l.steps.length ? l.steps.map((s) => s.title) : [l.tip || l.subtitle, tt('study.recall')];
}

function Checklist({ code, steps }: { code: string; steps: string[] }) {
  const n = practice((s) => s.checks[code] ?? 0),
    tt = useT();
  return (
    <div className="field">
      <progress max={steps.length} value={n} aria-label={tt('study.task')} />
      {steps.map((text, i) => (
        <button key={i} aria-pressed={i < n} disabled={i > n} onClick={() => check(code, i < n ? i : i + 1)}>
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

export function Weekly() {
  const tt = useT(),
    { lat, lon } = useApp((s) => s.location),
    cat = useApp((s) => s.catalog),
    lang = useApp((s) => s.lang),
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

export function Study({ lessons, done }: { lessons: Lesson[]; done: string[] }) {
  const tt = useT(),
    { path, checks } = practice(),
    plus = useEntitlements((s) => s.tier === 'plus');
  const lang = useApp((s) => s.lang),
    cat = useApp((s) => s.catalog),
    { lat, lon } = useApp((s) => s.location);
  const [review, setReview] = useState<number | null>(null);
  const [today] = useState(() => new Date().toDateString());
  const cons = useMemo(
    () => (cat ? rankSky(cat, lat, lon, new Date(), true, true).map((p) => p.id) : []),
    [cat, lat, lon, today],
  );
  if (!lessons.length) return null;
  const pool = path === 14 ? lessons.filter((l) => l.cat === 'constellations' || l.id === 'big-dipper-when') : lessons;
  if (!pool.length) return null;
  const days = Array.from({ length: path }, (_, i) => {
    const l = pool[i % pool.length],
      exercise = path === 14 || i >= pool.length;
    const code = exercise ? path + '/' + i : 'lesson/' + l.id;
    const steps = exercise
      ? [tt('study.shape'), tt(i % 2 ? 'study.direction' : 'study.trace'), tt(i % 2 ? 'study.compare' : 'study.draw')]
      : stepsFor(l, tt);
    return { l, code, exercise, steps, finished: done.includes(l.id) && checks[code] === steps.length };
  });
  const count = days.filter((d) => d.finished).length;
  const i =
      review ??
      Math.max(
        0,
        days.findIndex((d) => !d.finished),
      ),
    { l, code, steps } = days[i];
  const targets = [...new Set([...cons, ...constellations])];
  const id = path === 14 ? targets[i] : i >= pool.length ? targets[i - pool.length] : l.target;
  const name = id && cat ? nameOf(getObj(cat, id), lang) : '';
  const locked = path !== 7 && !plus;
  return (
    <div className="card padded practice">
      <div className="chips">
        {([7, 14, 30] as const).map((d) => (
          <button
            key={d}
            aria-pressed={path === d}
            className={'chip ' + (path === d ? 'on' : 'plain')}
            onClick={() => {
              practice.setState({ path: d });
              setReview(null);
            }}
          >
            {tt('u.days', { n: d })}
          </button>
        ))}
      </div>
      <h2>{tt(`study.path${path}`)}</h2>
      <div className="muted">
        {path === 7 ? tt('study.free') : 'Plus'} ·{' '}
        <bdi>
          {count} / {path}
        </bdi>{' '}
        · {tt('learn.minutes', { n: l.minutes })}
      </div>
      {locked ? (
        <button className="primary" onClick={() => openPaywall('lessons')}>
          {tt('pay.see')}
        </button>
      ) : (
        <>
          <select className="lang" value={i} aria-label={tt('course.tracks')} onChange={(e) => setReview(+e.target.value)}>
            {days.map((d, j) => (
              <option key={j} value={j}>
                {d.finished ? '✓ ' : ''}
                {j + 1} · {d.exercise && cat ? nameOf(getObj(cat, targets[path === 14 ? j : j - pool.length]), lang) : d.l.title}
              </option>
            ))}
          </select>
          <button className="secondary" onClick={() => push({ name: 'lesson', id: l.id })}>
            {done.includes(l.id) ? '✓ ' + tt('course.review') : tt('course.start')}
          </button>
          <strong>
            {tt('study.task')}
            {name ? ' · ' + name : ''}
          </strong>
          <Checklist code={code} steps={steps} />
          {id && (
            <button className="chip plain" onClick={() => showInSky(id)}>
              {tt('learn.try')}
            </button>
          )}
          {review !== null && (
            <button className="chip plain" onClick={() => setReview(null)}>
              {tt('study.next')}
            </button>
          )}
        </>
      )}
    </div>
  );
}
