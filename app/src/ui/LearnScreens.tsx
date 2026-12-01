// The Learn tab, a single lesson, and the famous-stars gallery.
import { useEffect, useState } from 'react';
import { getLessons, type Lesson } from '../core/content';
import { getObj, nameOf } from '../core/catalog';
import { pop, push, useApp } from '../core/store';
import { fmtNum, isRtl, useT } from '../core/i18n';
import type { StringKey } from '../core/i18n/en';
import type { ObjId, SkyObj } from '../core/types';
import { BackButton, Chevron, fmtAlt, objInfo, orbStyle, showInSky, useTick } from './common';
import { Icon } from './icons';

type Filter = Lesson['cat'] | 'all';
const FILTERS: Filter[] = ['all', 'basics', 'stars', 'constellations', 'planets', 'myths'];
const FAMOUS: ObjId[] = ['star:27989', 'star:32349', 'star:11767', 'star:24436'];
const GALLERY: ObjId[] = ['star:27989', 'star:32349', 'star:11767', 'star:91262', 'star:80763', 'star:24436', 'star:21421', 'star:69673', 'star:24608', 'star:102098'];

const loaded = new Map<string, Lesson[]>();
/** Lessons in a language: null until they have been read, an empty list when there are none (yet). */
function useLessons(lang: string): Lesson[] | null {
  const [, bump] = useState(0);
  useEffect(() => {
    if (loaded.has(lang)) return;
    let live = true;
    void getLessons(lang).then(ls => (Array.isArray(ls) ? ls : []), () => [] as Lesson[]).then(ls => { loaded.set(lang, ls); if (live) bump(n => n + 1); });
    return () => { live = false; };
  }, [lang]);
  return loaded.get(lang) ?? null;
}

const Paras = ({ text }: { text: string }) => <>{text.split(/\n\s*\n/).filter(p => p.trim()).map((p, i) => <p key={i}>{p.trim()}</p>)}</>;

// Decorative strip on the featured lesson: the Big Dipper, with its two pointer stars leading to the North Star.
const DIPPER = [[79, 25, 2.4], [108, 41, 2.3], [116, 60, 2.5], [129, 83, 1.7], [120, 103, 2.2], [151, 126, 2.2], [170, 109, 2.5]];
const DUST = [[22, 38, 1], [44, 104, 0.8], [60, 70, 0.7], [96, 132, 0.7], [188, 20, 0.7], [205, 62, 0.8], [232, 118, 1], [252, 78, 0.6], [300, 92, 0.9], [316, 14, 0.6], [326, 46, 0.8], [338, 128, 0.7], [30, 134, 0.6]];
const Band = () => (
  <svg className="band" viewBox="0 0 358 150" aria-hidden="true">
    <g className="dust">{DUST.map(([x, y, r], i) => <circle key={i} cx={x} cy={y} r={r} />)}</g>
    <path className="fig" d="M79 25L108 41L116 60L129 83L120 103L151 126L170 109L129 83" />
    <path className="ptr" d="M175.5 104.7L271 30.2" />
    <g className="st">{DIPPER.map(([x, y, r], i) => <circle key={i} cx={x} cy={y} r={r} />)}</g>
    <circle className="halo" cx={279} cy={24} r={17} />
    <path className="pole" d="M279 11l2.8 10.2l10.2 2.8l-10.2 2.8l-2.8 10.2l-2.8-10.2l-10.2-2.8l10.2-2.8z" />
  </svg>
);

/** The Learn tab: lessons by category, then a row of famous stars. The dock sits on top, so there is no back button. */
export function LearnScreen() {
  const tt = useT(), lang = useApp(s => s.lang), cat = useApp(s => s.catalog), lessons = useLessons(lang);
  const [filter, setFilter] = useState<Filter>('all');
  const shown = (lessons ?? []).filter(l => filter === 'all' || l.cat === filter), first = shown[0];
  const stars = cat ? FAMOUS.map(id => getObj(cat, id)).filter((o): o is SkyObj => !!o) : [];
  const open = (id: string) => push({ name: 'lesson', id });
  const mins = (l: Lesson) => <bdi className="num nb">{tt('learn.minutes', { n: fmtNum(l.minutes) })}</bdi>;
  return (
    <div className="screen">
      <div className="screen-in">
        <div className="titles inset"><div className="eyebrow">{tt('learn.eyebrow')}</div><h1>{tt('learn.title')}</h1></div>
        {!!lessons?.length && <>
          <div className="chips scroll">
            {FILTERS.map(c => <button key={c} className={'chip ' + (c === filter ? 'on' : 'plain')} aria-pressed={c === filter} onClick={() => setFilter(c)}>{tt(`learn.cat.${c}` as StringKey)}</button>)}
          </div>
          {first && (
            <button className="featured" onClick={() => open(first.id)}>
              <Band />
              <span className="foot">
                <span className="in"><span className="display">{first.title}</span><span className="muted">{mins(first)} · {first.subtitle}</span></span>
                <span className="go"><Icon name="fwd" size={18} flip={isRtl()} /></span>
              </span>
            </button>
          )}
          {shown.length > 1 && <div className="card list">{shown.slice(1).map(l => (
            <button className="item" key={l.id} onClick={() => open(l.id)}>
              <span className="grow"><span className="t">{l.title}</span><span className="s">{l.subtitle} · {mins(l)}</span></span><Chevron />
            </button>))}</div>}
        </>}
        {lessons && stars.length > 0 && <>
          <div className="label-row">
            <div className="label">{tt('learn.famous')}</div>
            <button aria-label={`${tt('common.seeAll')}: ${tt('learn.famous')}`} onClick={() => push({ name: 'gallery' })}>{tt('common.seeAll')}</button>
          </div>
          <div className="portraits">{stars.map(o => (
            <button key={o.id} onClick={() => push({ name: 'object', id: o.id })}><span className="orb" style={orbStyle(o.bv ?? 0.6)} />{nameOf(o, lang)}</button>))}</div>
        </>}
      </div>
    </div>
  );
}

/** One lesson: short intro, numbered steps, a few sections, a tip, and a button that shows the subject in the sky. */
export function LessonPage({ id }: { id: string }) {
  const tt = useT(), lang = useApp(s => s.lang), cat = useApp(s => s.catalog), l = useLessons(lang)?.find(x => x.id === id);
  const related = l && cat ? l.related.map(r => getObj(cat, r)).filter((o): o is SkyObj => !!o) : [], target = l?.target;
  return (
    <div className="screen solid">
      <div className="screen-in tight">
        <div className="head"><BackButton onClick={pop} /></div>
        {l && <>
          <div className="titles inset">
            <div className="eyebrow">{tt(`learn.cat.${l.cat}` as StringKey)} · <bdi className="num nb">{tt('learn.minutes', { n: fmtNum(l.minutes) })}</bdi></div>
            <h1>{l.title}</h1>
          </div>
          <div className="prose inset"><Paras text={l.intro} /></div>
          {l.steps.length > 0 && <ol className="steps inset">{l.steps.map((s, i) => (
            <li className="step" key={i}><span className="n num" aria-hidden="true">{fmtNum(i + 1)}</span><div className="txt"><b>{s.title}</b><Paras text={s.text} /></div></li>))}</ol>}
          {l.body.map((s, i) => <section className="lesson-sec inset" key={i}><h2>{s.h}</h2><div className="prose"><Paras text={s.text} /></div></section>)}
          {l.tip && <div className="note"><b className="tag">{tt('learn.tip')}</b><Paras text={l.tip} /></div>}
          {related.length > 0 && <>
            <div className="label">{tt('learn.related')}</div>
            <div className="chips">{related.map(o => <button className="chip plain" key={o.id} onClick={() => push({ name: 'object', id: o.id })}>{nameOf(o, lang)}</button>)}</div>
          </>}
          {target && <div className="bar"><button className="primary" onClick={() => showInSky(target)}><Icon name="go" size={18} />{tt('learn.try')}</button></div>}
        </>}
      </div>
    </div>
  );
}

/** Portraits of the best-known stars, each tinted by its measured colour, with where it is right now. */
export function GalleryScreen() {
  const tt = useT(); useTick(5000); useApp(s => s.catalog);
  return (
    <div className="screen solid">
      <div className="screen-in tight">
        <div className="head"><BackButton onClick={pop} /><div className="titles"><h1>{tt('learn.galleryTitle')}</h1><div className="sub">{tt('learn.gallerySub')}</div></div></div>
        <div className="grid2">{GALLERY.map(id => { const info = objInfo(id); return info && (
          <button className="starcard" key={id} onClick={() => push({ name: 'object', id })}>
            <span className="orb" style={orbStyle(info.obj.bv ?? 0.6)} />
            <span className="cap"><b>{info.name}</b><span className="muted">{info.kindLine}{info.up && <> · <bdi className="num nb">{tt('obj.altitude')} {fmtAlt(info.alt)}</bdi></>}</span></span>
          </button>); })}</div>
      </div>
    </div>
  );
}
