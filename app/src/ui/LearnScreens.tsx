import { recordStep } from '../core/pilot';
import { Study, FieldTask } from './Practice';
// The Learn tab, a single lesson, the galleries (stars, constellations, deep sky, myths) and a myth's page.
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { useEffect, useState } from 'react';
import { getLessons, getMyths, type Lesson, type Myth } from '../core/content';
import { assetUrl, getObj, nameOf } from '../core/catalog';
import { pop, push, useApp } from '../core/store';
import { fmtNum, useT } from '../core/i18n';
import { FREE_LESSONS, can, openPaywall, useEntitlements } from '../core/entitlements';
import type { StringKey } from '../core/i18n/en';
import type { ObjId, SkyObj } from '../core/types';
import { BackButton, Chevron, fmtAlt, objInfo, showInSky, useTick } from './common';
import { Icon } from './icons';
import { ObjPicture } from './Pictures';

// Lesson IDs are shared across translations. Never count a preview as a completed lesson.
interface Progress { last: string; done: string[] }
const useProgress = create<Progress>()(persist(() => ({ last: '', done: [] as string[] }), { name: 'starloom.lessons' }));

type Filter = Lesson['cat'] | 'all';
const FILTERS: Filter[] = ['all', 'basics', 'stars', 'constellations', 'planets', 'myths'];
const SOLAR: ObjId[] = ['sun', 'moon', 'planet:mercury', 'planet:venus', 'planet:mars', 'planet:jupiter', 'planet:saturn', 'planet:uranus', 'planet:neptune', 'planet:pluto'];
/** Best-known stars, roughly by fame. The first four show on the Learn tab. */
const STARS: ObjId[] = [27989, 32349, 11767, 91262, 24436, 21421, 80763, 69673, 24608, 37279, 97649, 102098, 65474, 49669, 37826, 36850, 113368, 30438, 71683, 7588, 65378, 14576, 10826, 95947, 25336, 26311, 17702, 54061, 60718, 68702].map(h => 'star:' + h);
const CONS: ObjId[] = ['Ori', 'UMa', 'Sco', 'Cas', 'Leo', 'Cyg', 'UMi', 'Tau', 'Gem', 'CMa', 'Lyr', 'Cru', 'Sgr', 'Peg', 'And', 'Aql', 'Boo', 'Vir', 'Per', 'Cen', 'Aur', 'Her', 'CrB', 'Dra'].map(c => 'con:' + c);
const DEEP: ObjId[] = ['M45', 'M42', 'M31', 'M13', 'M44', 'M8', 'M57', 'M51', 'M27', 'M1', 'M104', 'M16', 'M20', 'M81', 'M17', 'M33', 'LMC', 'SMC', 'NGC5139', 'NGC104', 'NGC3372', 'NGC869', 'Mel25', 'NGC7293'].map(m => 'dso:' + m);
/** Picture for a lesson when its subject alone would repeat another card ('dipper' is the pointer-stars drawing). */
const LESSON_ART: Record<string, ObjId | 'dipper'> = {
  'find-north-star': 'dipper', 'star-or-planet': 'planet:venus', 'why-stars-twinkle': 'star:32349', magnitude: 'star:91262', 'light-year': 'dso:M31', 'dark-adaptation': 'dso:M45',
  'star-colors': 'star:24436', 'what-is-constellation': 'con:Cas', 'summer-triangle': 'con:Cyg', 'spot-planets': 'planet:saturn', 'red-giant': 'star:27989',
};
const artOf = (l: Lesson): ObjId | 'dipper' => LESSON_ART[l.id] ?? l.target ?? l.related[0] ?? 'con:UMa';

function useLoaded<T>(cache: Map<string, T[]>, lang: string, load: (lang: string) => Promise<T[]>): T[] | null {
  const [, bump] = useState(0);
  useEffect(() => {
    if (cache.has(lang)) return;
    let live = true;
    void load(lang).then(ls => (Array.isArray(ls) ? ls : []), () => [] as T[]).then(ls => { cache.set(lang, ls); if (live) bump(n => n + 1); });
    return () => { live = false; };
  }, [lang]);
  return cache.get(lang) ?? null;
}
const lessonCache = new Map<string, Lesson[]>(), mythCache = new Map<string, Myth[]>();
/** Lessons in a language: null until they have been read, an empty list when there are none (yet). */
const useLessons = (lang: string) => useLoaded(lessonCache, lang, getLessons);
/** True when a lesson needs Plus: the first few lessons in the list are free. */
function useLessonLock(lessons: Lesson[] | null): (id: string) => boolean {
  const tier = useEntitlements(s => s.tier);
  if (can('lessons', tier) || !lessons) return () => false;
  const free = new Set(lessons.filter(l => l.cat !== 'myths').slice(0, FREE_LESSONS).map(l => l.id));
  return id => !free.has(id);
}
export const useMyths = (lang: string) => useLoaded(mythCache, lang, getMyths);
/** Stories for an object: its own first, then the story of the constellation it belongs to (Betelgeuse gets Orion's). */
export function mythsFor(all: Myth[] | null | undefined, id: string | null, con?: string): { m: Myth; via: boolean }[] {
  if (!all || !id) return [];
  const own = all.filter(m => m.obj === id || m.also.includes(id)).sort((x, y) => +(y.obj === id) - +(x.obj === id));
  const cid = 'con:' + con, home = con && !id.startsWith('con:') ? all.filter(m => (m.obj === cid || m.also.includes(cid)) && !own.includes(m)).sort((x, y) => +(y.obj === cid) - +(x.obj === cid)) : [];
  return [...own.map(m => ({ m, via: false })), ...home.map(m => ({ m, via: true }))];
}

const Paras = ({ text }: { text: string }) => <>{text.split(/\n\s*\n/).filter(p => p.trim()).map((p, i) => <p key={i}>{p.trim()}</p>)}</>;

// The Big Dipper with its two pointer stars leading to the North Star (for the "find north" lesson only).
const DIPPER = [[79, 25, 2.4], [108, 41, 2.3], [116, 60, 2.5], [129, 83, 1.7], [120, 103, 2.2], [151, 126, 2.2], [170, 109, 2.5]];
const DUST = [[22, 38, 1], [44, 104, 0.8], [60, 70, 0.7], [96, 132, 0.7], [188, 20, 0.7], [205, 62, 0.8], [232, 118, 1], [252, 78, 0.6], [300, 92, 0.9], [316, 14, 0.6], [326, 46, 0.8], [338, 128, 0.7], [30, 134, 0.6]];
const Band = () => (
  <svg className="band" viewBox="0 0 358 150" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
    <g className="dust">{DUST.map(([x, y, r], i) => <circle key={i} cx={x} cy={y} r={r} />)}</g>
    <path className="fig" d="M79 25L108 41L116 60L129 83L120 103L151 126L170 109L129 83" />
    <path className="ptr" d="M175.5 104.7L271 30.2" />
    <g className="st">{DIPPER.map(([x, y, r], i) => <circle key={i} cx={x} cy={y} r={r} />)}</g>
    <circle className="halo" cx={279} cy={24} r={17} />
    <path className="pole" d="M279 11l2.8 10.2l10.2 2.8l-10.2 2.8l-2.8 10.2l-2.8-10.2l-10.2-2.8l10.2-2.8z" />
  </svg>
);
/** A lesson's own picture: its subject in the sky. */
const LessonArt = ({ l, wide }: { l: Lesson; wide?: boolean }) => { const a = artOf(l); return <span className={'pic ' + (wide ? 'wide' : 'thumb')}>{a === 'dipper' ? <Band /> : <ObjPicture id={a} w={wide ? 358 : 200} h={wide ? 150 : 200} />}</span>; };

const Section = ({ title, kind, children }: { title: string; kind?: 'stars' | 'constellations' | 'deepsky' | 'myths'; children: React.ReactNode }) => {
  const tt = useT();
  return <>
    <div className="label-row"><div className="label">{title}</div>{kind && <button aria-label={`${tt('common.seeAll')}: ${title}`} onClick={() => push({ name: 'gallery', kind })}>{tt('common.seeAll')}</button>}</div>
    {children}
  </>;
};
/** Horizontal strip of picture cards for a list of objects. */
function Strip({ ids, round }: { ids: ObjId[]; round?: boolean }) {
  const lang = useApp(s => s.lang), cat = useApp(s => s.catalog), bodies = useApp(s => s.bodies);
  const objs = cat ? ids.map(id => getObj(cat, id, bodies)).filter((o): o is SkyObj => !!o) : [];
  return <div className={'strip' + (round ? ' discs' : '')}>{objs.map(o => (
    <button key={o.id} onClick={() => push({ name: 'object', id: o.id })}><span className="pic"><ObjPicture id={o.id} w={round ? 200 : 220} h={round ? 200 : 160} /></span><span className="nm">{nameOf(o, lang)}</span></button>))}</div>;
}
const MythItem = ({ m }: { m: Myth }) => (
  <button className="item tall" onClick={() => push({ name: 'myth', id: m.id })}>
    <span className="pic thumb"><ObjPicture id={m.obj} /></span>
    <span className="grow"><span className="t">{m.title}</span><span className="s">{m.teaser}</span></span><Chevron />
  </button>
);

/** The Learn tab: lessons by category, then the Solar System, famous stars and constellations, deep sky and myths. */
export function LearnScreen() {
  const tt = useT(), lang = useApp(s => s.lang), lessons = useLessons(lang), myths = useMyths(lang);
  const [filter, setFilter] = useState<Filter>('all'), [allLessons, setAllLessons] = useState(false), locked = useLessonLock(lessons);
  // Myths have their own section, so the lesson list leaves them out once the stories have loaded.
  const pool = (lessons ?? []).filter(l => !(myths?.length && l.cat === 'myths'));
  const shown = pool.filter(l => filter === 'all' || l.cat === filter), first = shown[0], on = (f: Filter) => filter === 'all' || filter === f;
  const { last, done } = useProgress();
  const next = shown.find(l => l.id === last && !done.includes(l.id) && !locked(l.id))
    ?? shown.find(l => !done.includes(l.id) && !locked(l.id)) ?? shown.find(l => !done.includes(l.id)) ?? first;
  const count = shown.filter(l => done.includes(l.id)).length;
  const open = (id: string) => push({ name: 'lesson', id });
  const mins = (l: Lesson) => <bdi className="num nb">{tt('learn.minutes', { n: fmtNum(l.minutes) })}</bdi>;
  return (
    <div className="screen">
      <div className="screen-in">
        <div className="titles inset"><div className="eyebrow">{tt('learn.eyebrow')}</div><h1>{tt('learn.title')}</h1></div>
        <div className="chips scroll">
          {FILTERS.map(c => <button key={c} className={'chip ' + (c === filter ? 'on' : 'plain')} aria-pressed={c === filter} onClick={() => setFilter(c)}>{tt(`learn.cat.${c}` as StringKey)}</button>)}
        </div>
        {on("planets") && <div className="lab-pair">{[false,true].map(compare=><button key={String(compare)} className="card" onClick={()=>push({name:"lab",compare})}>{tt(compare?"orbit.compare":"orbit.title")}</button>)}</div>}
        {next && <button className="course-card card" onClick={() => open(next.id)}>
          <span className="course-art"><LessonArt l={next} /></span>
          <span className="course-text">
            <strong>{filter === 'all' ? tt('course.title') : tt(`learn.cat.${filter}`)}</strong>
            <span>{next.title}</span>
            <bdi>{count} / {shown.length}</bdi>
            <progress value={count} max={shown.length} aria-label={tt('course.title')} />
            <span className="course-action">{locked(next.id) && <Icon name="lock" size={15} />}
              {tt(count === shown.length ? 'course.review' : count || last ? 'course.resume' : 'course.start')}</span>
          </span>
        </button>}
        {filter === 'all' && pool.length > 0 && <>
          <h2>{tt('course.tracks')}</h2>
          <Study lessons={pool.filter(l=>l.cat!=="myths")} done={done} />
          <div className="paths">{(['planets','basics','stars','constellations'] as const).map(k => {
            const track = pool.filter(l => l.cat === k);
            return track.length > 0 && <button key={k} className="card" onClick={() => setFilter(k)}>
              <LessonArt l={track[0]} /><b>{tt(`learn.cat.${k}`)}</b>
              <bdi>{track.filter(l => done.includes(l.id)).length} / {track.length}</bdi>
            </button>;
          })}</div>
        </>}
        {shown.length > 0 && <div className="card list">{shown.slice(0, filter === 'all' && !allLessons ? 5 : undefined).map(l => (
          <button className="item tall" key={l.id} onClick={() => open(l.id)}>
            <LessonArt l={l} />
            <span className="grow"><span className="t">{l.title}</span><span className="s">{l.subtitle} · {mins(l)}</span></span>{done.includes(l.id) && <Icon name="check" size={18} />}{locked(l.id) ? <span className="lockmark"><Icon name="lock" size={16} /><span className="vh">{tt('pay.title')}</span></span> : <Chevron />}
          </button>))}</div>}
        {filter === 'all' && !allLessons && shown.length > 5 && <button className="more" onClick={() => setAllLessons(true)}>{tt('learn.allLessons', { n: fmtNum(shown.length) })}</button>}
        {on('planets') && <Section title={tt('learn.solar')}><Strip ids={SOLAR} round /></Section>}
        {on('stars') && <Section title={tt('learn.famous')} kind="stars"><Strip ids={STARS.slice(0, 10)} round /></Section>}
        {on('constellations') && <Section title={tt('learn.cons')} kind="constellations"><Strip ids={CONS.slice(0, 10)} /></Section>}
        {on('stars') && <Section title={tt('learn.deepsky')} kind="deepsky"><Strip ids={DEEP.slice(0, 10)} /></Section>}
        {on('myths') && !!myths?.length && <Section title={tt('learn.myths')} kind={filter === 'myths' ? undefined : 'myths'}>
          <div className="card list">{(filter === 'myths' ? myths : myths.slice(0, 4)).map(m => <MythItem m={m} key={m.id} />)}</div>
        </Section>}
      </div>
    </div>
  );
}

/** One lesson: short intro, numbered steps, a few sections, a tip, and a button that shows the subject in the sky. */
export function LessonPage({ id }: { id: string }) {
  const tt = useT(), lang = useApp(s => s.lang), cat = useApp(s => s.catalog), all = useLessons(lang), l = all?.find(x => x.id === id), locked = useLessonLock(all)(id);
  const complete = useProgress(s => s.done.includes(id));
  useEffect(() => { if (l && !locked) useProgress.setState({ last: id }); }, [l, locked, id]);
  const related = l && cat ? l.related.map(r => getObj(cat, r)).filter((o): o is SkyObj => !!o) : [], target = l?.target;
  return (
    <div className="screen solid">
      <div className="screen-in tight">
        <div className="head"><BackButton onClick={pop} /></div>
        {l && <>
          <div className="lesson-art"><LessonArt l={l} wide /></div>
          <div className="titles inset">
            <div className="eyebrow">{tt(`learn.cat.${l.cat}` as StringKey)} · <bdi className="num nb">{tt('learn.minutes', { n: fmtNum(l.minutes) })}</bdi></div>
            <h1>{l.title}</h1>
          </div>
          <div className="prose inset"><Paras text={l.intro} /></div>
          {locked && <div className="promise">
            <b><Icon name="lock" size={18} />{tt('learn.locked')}</b>
            <small>{tt('learn.lockedSub', { n: fmtNum(FREE_LESSONS) })}</small>
            <button className="primary" onClick={() => openPaywall('lessons')}>{tt('pay.see')}</button>
          </div>}
          {!locked && <>
          {l.steps.length > 0 && <ol className="steps inset">{l.steps.map((s, i) => (
            <li className="step" key={i}><span className="n num" aria-hidden="true">{fmtNum(i + 1)}</span><div className="txt"><b>{s.title}</b><Paras text={s.text} /></div></li>))}</ol>}
          {l.body.map((s, i) => <section className="lesson-sec inset" key={i}><h2>{s.h}</h2><div className="prose"><Paras text={s.text} /></div></section>)}
          {l.tip && <div className="note"><b className="tag">{tt('learn.tip')}</b><Paras text={l.tip} /></div>}
          {related.length > 0 && <>
            <div className="label">{tt('learn.related')}</div>
            <div className="chips">{related.map(o => <button className="chip plain" key={o.id} onClick={() => push({ name: 'object', id: o.id })}>{nameOf(o, lang)}</button>)}</div>
          </>}
          <FieldTask lesson={l}/>
          <button className="secondary" disabled={complete} onClick={() => {
            recordStep('lesson_completed');
            useProgress.setState(s => ({ done: [...new Set([...s.done, id])] }));
            pop();
          }}><Icon name="check" size={18} />{tt(complete ? 'course.finished' : 'course.done')}</button>
          {target && <div className="bar"><button className="primary" onClick={() => showInSky(target)}><Icon name="go" size={18} />{tt('learn.try')}</button></div>}
          </>}
        </>}
      </div>
    </div>
  );
}

const GALLERIES = {
  stars: { ids: STARS, title: 'learn.galleryTitle', sub: 'learn.gallerySub' }, constellations: { ids: CONS, title: 'learn.cons', sub: 'learn.consSub' },
  deepsky: { ids: DEEP, title: 'learn.deepsky', sub: 'learn.deepSub' }, myths: { ids: [] as ObjId[], title: 'learn.myths', sub: 'learn.mythsSub' },
} as const;
/** A gallery: the best-known stars, constellations or deep-sky objects with where each is right now, or all the myths. */
export function GalleryScreen({ kind }: { kind: keyof typeof GALLERIES }) {
  const tt = useT(), lang = useApp(s => s.lang), myths = useMyths(lang), g = GALLERIES[kind]; useTick(5000); useApp(s => s.catalog);
  return (
    <div className="screen solid">
      <div className="screen-in tight">
        <div className="head"><BackButton onClick={pop} /><div className="titles"><h1>{tt(g.title)}</h1><div className="sub">{tt(g.sub)}</div></div></div>
        {kind === 'myths' ? <div className="card list">{(myths ?? []).map(m => <MythItem m={m} key={m.id} />)}</div>
          : <div className="grid2">{g.ids.map(id => { const info = objInfo(id); return info && (
            <button className="starcard" key={id} onClick={() => push({ name: 'object', id })}>
              <span className="pic"><ObjPicture id={id} w={220} h={150} /></span>
              <span className="cap"><b>{info.name}</b><span className="muted">{info.kindLine}{info.up && <> · <bdi className="num nb">{tt('obj.altitude')} {fmtAlt(info.alt)}</bdi></>}</span></span>
            </button>); })}</div>}
      </div>
    </div>
  );
}

/** A myth: the figure it is about, the story, and the way to the real thing in the sky. */
export function MythPage({ id }: { id: string }) {
  const tt = useT(), lang = useApp(s => s.lang), cat = useApp(s => s.catalog), m = useMyths(lang)?.find(x => x.id === id);
  const fig = m?.obj.startsWith('con:') ? cat?.conById.get(m.obj.slice(4))?.art?.f : null, obj = m && cat ? getObj(cat, m.obj) : null;
  const also = m && cat ? m.also.map(r => getObj(cat, r)).filter((o): o is SkyObj => !!o) : [];
  return (
    <div className="screen solid">
      <div className="screen-in flush">
        <div className="hero myth">
          {m && (fig ? <img src={assetUrl(fig)} alt="" className="figure" /> : <span className="pic under"><ObjPicture id={m.obj} w={390} h={360} /></span>)}
          <div className="back"><BackButton onClick={pop} /></div>
          {m && <div className="title"><div className="eyebrow plain">{m.origin}</div><h1 className="display">{m.title}</h1></div>}
        </div>
        {m && <div className="pad" style={{ flex: 1, paddingBottom: 'calc(16px + var(--sb))' }}>
          <div className="prose story"><Paras text={m.text} /></div>
          {(obj || also.length > 0) && <>
            <div className="label">{tt('learn.related')}</div>
            <div className="chips">{[obj, ...also].filter((o): o is SkyObj => !!o).map(o => <button className="chip plain" key={o.id} onClick={() => push({ name: 'object', id: o.id })}>{nameOf(o, lang)}</button>)}</div>
          </>}
          <div className="bar"><button className="primary" onClick={() => showInSky(m.obj)}><Icon name="go" size={18} />{tt('obj.show')}</button></div>
        </div>}
      </div>
    </div>
  );
}
