// The 3D close-up as a screen: the object in the middle, its name above, three numbers and a lighting switch below.
// It grows out of the object's place in the sky (or its picture on a page) and shrinks back into it.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Stage3D, type Spot } from '../sky/Stage3D';
import { bodySpec, satSpec, starRadius, starSpec, starType, tempFromBv, type SatModel, type Spec3D } from '../core/model3d';
import { starFacts, type StarFacts } from '../core/content';
import { getObj } from '../core/catalog';
import { satInfo, satName, satPeriodMin } from '../core/satellites';
import { close3d, open3d, push, simNow, toast, useApp } from '../core/store';
import { fmtNum, fmtSmart, t, useT } from '../core/i18n';
import type { StringKey } from '../core/i18n/en';
import { PLANETS, SUN } from '../data/planets';
import type { ObjId } from '../core/types';
import { Fit, fmtMag, skyPause, skyRef, useObjInfo } from './common';
import { Icon } from './icons';

const stillMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const hours = (h: number) => h < 100 ? t('u.hours', { n: fmtSmart(h) }) : t('u.days', { n: fmtSmart(h / 24) });
const mkm = (m: number) => m < 1 ? t('u.km', { n: fmtNum(Math.round(m * 1e6 / 100) * 100) }) : m < 1000 ? t('u.mkm', { n: fmtSmart(m) }) : t('u.bkm', { n: fmtNum(m / 1000, 2) });
const celsius = (k: number) => t('u.c', { n: fmtNum(Math.round((k - 273) / 100) * 100) });
type Tile = { v: string; k: string };

/** "Orange giant", "Blue supergiant", "Yellow dwarf". */
export function starTypeName(tempK: number, f: StarFacts | null) {
  const ty = starType(tempK, f); return t(`d3.size.${ty.size}` as StringKey, { c: t(`d3.col.${ty.colour}` as StringKey) });
}

function tilesFor(id: ObjId, facts: StarFacts | null): Tile[] {
  const s = useApp.getState(), b = s.bodies.find(x => x.id === id), distMkm = b ? b.distAu * 149.5978707 : 0;
  const widthVsEarth = (km: number) => { const x = km / 12756; return x < 1 ? t('d3.diameterPct', { n: fmtNum(x * 100) }) : t('d3.diameterX', { n: fmtSmart(x) }); };
  if (id === 'sun') return [{ v: mkm(SUN.diameterKm / 1e6), k: widthVsEarth(SUN.diameterKm) }, { v: celsius(SUN.tempK), k: t('f.temp') }, { v: mkm(distMkm), k: t('d3.distNow') }];
  if (id === 'moon') return [{ v: `${Math.round((b?.phase ?? 0) * 100)}%`, k: t('d3.lit') }, { v: t('u.km', { n: fmtNum(PLANETS.moon.body.diameterKm) }), k: widthVsEarth(PLANETS.moon.body.diameterKm) }, { v: mkm(distMkm), k: t('d3.distNow') }];
  const p = PLANETS[id];
  if (p) return [{ v: t('u.km', { n: fmtNum(p.body.diameterKm) }), k: widthVsEarth(p.body.diameterKm) }, { v: hours(p.body.dayHours), k: t('d3.day') }, { v: mkm(distMkm), k: t('d3.distNow') }];
  if (id.startsWith('star:')) {
    const o = s.catalog ? getObj(s.catalog, id) : null, q = starRadius(facts), temp = facts?.tempK;
    return [
      q ? { v: t('d3.times', { n: fmtSmart(q) }), k: t('d3.sizeVsSun') } : { v: t(`d3.col.${starType(temp ?? tempFromBv(o?.bv ?? 0.6), facts).colour}` as StringKey), k: t('f.colour') },
      temp ? { v: celsius(temp), k: t('f.temp') } : { v: celsius(tempFromBv(o?.bv ?? 0.6)), k: t('d3.tempAbout') },
      facts?.distLy ? { v: fmtSmart(facts.distLy), k: t('d3.lyAway') } : { v: fmtMag(o?.mag ?? 0), k: t('obj.magnitude') },
    ];
  }
  const l = satInfo(id, new Date(simNow()), s.location.lat, s.location.lon), per = satPeriodMin(id);
  return [
    { v: l ? t('u.km', { n: fmtNum(Math.round(l.heightKm)) }) : '–', k: t('sat.height') },
    { v: l ? t('d3.kmh', { n: fmtNum(Math.round(l.speedKms * 36) * 100) }) : '–', k: t('sat.speed') },
    { v: per ? t('u.min', { n: fmtNum(per) }) : '–', k: t('d3.orbit') },
  ];
}

async function specFor(id: ObjId): Promise<{ spec: Spec3D | null; facts: StarFacts | null }> {
  const s = useApp.getState();
  if (id.startsWith('star:')) { const facts = await starFacts(id).catch(() => null), o = s.catalog ? getObj(s.catalog, id) : null; return { spec: starSpec(id, o?.bv, facts), facts }; }
  if (id.startsWith('sat:')) return { spec: satSpec(id, satName(id)), facts: null };
  return { spec: bodySpec(id, new Date(simNow()), s.location.lat, s.location.lon), facts: null };
}

/** Mounted once in the app: shows the close-up while one is open. */
export function Object3DView() {
  const v = useApp(s => s.view3d);
  return v ? <Viewer key={v.id} id={v.id} from={v.from} closing={!!v.closing} /> : null;
}

function Viewer({ id, from, closing }: { id: ObjId; from: Spot | null; closing: boolean }) {
  const tt = useT(), info = useObjInfo(id), onPage = useApp(s => s.stack.length > 0), lang = useApp(s => s.lang);
  const box = useRef<HTMLDivElement>(null), cv = useRef<HTMLCanvasElement>(null), head = useRef<HTMLDivElement>(null), foot = useRef<HTMLDivElement>(null), tag = useRef<HTMLDivElement>(null);
  const stage = useRef<Stage3D | null>(null), leaving = useRef(false);
  const [on, setOn] = useState(false), [spec, setSpec] = useState<Spec3D | null>(null), [facts, setFacts] = useState<StarFacts | null>(null), [full, setFull] = useState(false), [touched, setTouched] = useState(false), [tiny, setTiny] = useState(false);

  const leave = () => {
    if (leaving.current) return; leaving.current = true; skyPause.on = false; setOn(false);
    // Back into the sky: to where the object is now. Back onto a page: to the picture it came from.
    const st = useApp.getState(), now = !st.stack.length && from ? skyRef.current?.screenOf(id) : null, to = now ? { ...now, r: from!.r } : st.stack.length ? from : null;
    const done = () => useApp.setState(s => s.view3d?.id === id ? { view3d: null } : s);
    if (stage.current) void stage.current.close(to).then(done); else done();
  };
  useEffect(() => { if (closing) leave(); }, [closing]);
  useEffect(() => { const key = (e: KeyboardEvent) => { if (e.key === 'Escape') close3d(); }; window.addEventListener('keydown', key); return () => window.removeEventListener('keydown', key); }, []);

  useEffect(() => {
    let live = true, ro: ResizeObserver | null = null;
    const frame = requestAnimationFrame(() => setOn(true));
    const fail = () => { if (!live) return; toast(t('d3.failed')); skyPause.on = false; useApp.setState({ view3d: null }); };
    void specFor(id).then(({ spec: sp, facts: f }) => {
      if (!live) return; if (!sp || !cv.current || !box.current) return fail();
      let st: Stage3D; try { st = new Stage3D(cv.current, sp, { still: stillMotion() }); } catch { return fail(); }
      stage.current = st; setSpec(sp); setFacts(f);
      const fit = () => {
        const el = box.current; if (!el) return; const w = el.clientWidth, h = el.clientHeight, r0 = el.getBoundingClientRect();
        const top = (head.current?.getBoundingClientRect().bottom ?? 150) - r0.top, bottom = (foot.current?.getBoundingClientRect().top ?? h - 200) - r0.top;
        const r = Math.max(40, Math.min(w * 0.38, (bottom - top) / 2 - 16, 210));
        st.resize(w, h); st.layout({ x: w / 2, y: (top + bottom) / 2, r }, bottom);
        const q = sp.kind === 'star' ? sp.radiusSun : null; setTiny(!!q && st.ballRadius(r) / q < 1.3);
      };
      st.onLabel = (x, y, show) => { const el = tag.current; if (el) { const half = el.offsetWidth / 2 + 6, w = box.current?.clientWidth ?? 400; el.style.transform = `translate(${Math.max(half, Math.min(w - half, x))}px, ${y + 5}px) translateX(-50%)`; el.style.opacity = show ? '1' : '0'; } };
      st.onTouch = () => setTouched(true); st.onPinchClose = () => close3d();
      // The numbers under the object are in the page by the next frame: measure then.
      requestAnimationFrame(() => { if (!live) return; fit(); ro = new ResizeObserver(fit); ro.observe(box.current!); if (foot.current) ro.observe(foot.current); });
      st.ready.then(() => { if (!live) return; requestAnimationFrame(() => { fit(); void st.open(from).then(() => { if (live && !leaving.current) skyPause.on = true; }); }); }, fail);
    });
    return () => { live = false; cancelAnimationFrame(frame); ro?.disconnect(); skyPause.on = false; stage.current?.dispose(); stage.current = null; };
  }, [id]);
  useEffect(() => { stage.current?.setFullLight(full); }, [full, spec]);

  const tiles = spec ? tilesFor(id, facts) : [], model: SatModel | null = spec?.kind === 'sat' ? spec.model : null;
  const starKind = spec?.kind === 'star' ? starTypeName(spec.tempK, facts) : '';
  const kind = spec?.kind === 'star' ? (starType(spec.tempK, facts).size === 'star' ? starKind : `${tt('kind.star')} · ${starKind}`) : info?.kindLine ?? '';
  const hasPage = !id.startsWith('sat:'), lit = spec?.kind === 'body' && !!spec.light;
  const details = () => { const st = useApp.getState().stack, top = st[st.length - 1]; skyPause.on = false; useApp.setState({ view3d: null }); if (!(top?.name === 'object' && top.id === id)) push({ name: 'object', id }); };
  return (
    <div className={'d3' + (on ? ' on' : '') + (from ? '' : ' fade')} ref={box} role="dialog" aria-label={`${tt('d3.open')}: ${info?.name ?? ''}`} lang={lang}>
      <div className="d3-veil" />
      <canvas ref={cv} />
      <div className="d3-ui">
        <button className="round glass d3-close" aria-label={tt('common.close')} onClick={close3d}><Icon name="close" size={18} /></button>
        {hasPage && <button className="round glass d3-info" aria-label={tt('obj.details')} onClick={details}><Icon name="info" size={20} /></button>}
        <div className="d3-head" ref={head}><div className="eyebrow plain">{kind}</div><h1 className="display" style={(info?.name.length ?? 0) > 13 ? { fontSize: (info?.name.length ?? 0) > 20 ? 24 : 29 } : undefined}>{info?.name}</h1></div>
        {spec?.kind === 'star' && spec.radiusSun != null && <div className="d3-tag" ref={tag}><i />{tt(tiny ? 'd3.sunDot' : 'd3.ourSun')}</div>}
        <div className="d3-foot" ref={foot}>
          <div className={'d3-hint' + (touched ? ' off' : '')}><Icon name="turn" size={17} />{tt(onPage ? 'd3.hintPage' : 'd3.hintSky')}</div>
          <div className="d3-sheet glass">
            <div className="tiles three">{tiles.map((x, i) => <div className="tile" key={i}><Fit>{x.v}</Fit><span>{x.k}</span></div>)}</div>
            {lit && <div className="d3-seg" role="group">
              <button className={full ? '' : 'on'} aria-pressed={!full} onClick={() => setFull(false)}>{tt('d3.lightNow')}</button>
              <button className={full ? 'on' : ''} aria-pressed={full} onClick={() => setFull(true)}>{tt('d3.lightFull')}</button>
            </div>}
            {model && <p className="d3-fact">{tt(`d3.fact.${model}` as StringKey)}</p>}
          </div>
        </div>
      </div>
    </div>
  );
}

/** The round "3D" button on the object card over the sky. */
export function Open3DButton({ id }: { id: ObjId }) {
  const tt = useT();
  const go = () => { const p = skyRef.current?.screenOf(id); open3d(id, p ? { ...p, r: 3 } : null); };
  return <button className="secondary d3-btn" aria-label={tt('d3.open')} onClick={go}>3D</button>;
}
/** The "3D" chip on the picture at the top of an object's page. */
export function Open3DChip({ id }: { id: ObjId }) {
  const tt = useT();
  return <button className="chip glass d3-chip" aria-label={tt('d3.open')} onClick={() => open3d(id, null)}><Icon name="cube" size={16} />3D</button>;
}

/** The picture at the top of an object's page when it has a 3D model: the object itself, slowly turning. A star shows in
 *  its real colour and bigger for a giant than for a dwarf. A tap opens the close-up, which grows out of it.
 *  Without 3D graphics the page falls back to `fallback` (and is told, so it can credit a photo it then shows). */
export function Hero3D({ id, fallback, onFail }: { id: ObjId; fallback: ReactNode; onFail?: () => void }) {
  const tt = useT(), cv = useRef<HTMLCanvasElement>(null), spot = useRef<Spot | null>(null), stage = useRef<Stage3D | null>(null), [failed, setFailed] = useState(false);
  const covered = useApp(s => !!s.view3d);
  useEffect(() => {
    let live = true, ro: ResizeObserver | null = null;
    const fail = () => { if (live) { setFailed(true); onFail?.(); } };
    void specFor(id).then(({ spec, facts: f }) => {
      const el = cv.current; if (!live || !el) return; if (!spec) return fail();
      let st: Stage3D; try { st = new Stage3D(el, spec, { hero: true, still: stillMotion() }); } catch { return fail(); }
      // On the card the whole face is lit, whatever the phase is now. The close-up shows the real light.
      stage.current = st; st.ready.then(() => { if (live && spec.kind === 'body') st.setFullLight(true); }, fail);
      const q = starRadius(f), fit = () => {
        const w = el.clientWidth, h = el.clientHeight; if (!w || !h) return;
        const r = spec.kind === 'star' ? Math.min(q ? Math.max(30, 54 + 36 * Math.log10(q)) : 58, h * 0.33, w * 0.4) : spec.kind === 'sat' ? Math.min(h * 0.23, w * 0.3) : id === 'planet:saturn' ? Math.min(h * 0.4, w * 0.43) : Math.min(h * 0.3, w * 0.34), s = { x: w / 2, y: h * (spec.kind === 'star' ? 0.43 : spec.kind === 'sat' ? 0.34 : 0.4), r };
        st.resize(w, h); st.layout(s); st.show(); spot.current = s;
      };
      fit(); ro = new ResizeObserver(fit); ro.observe(el);
    });
    return () => { live = false; ro?.disconnect(); stage.current?.dispose(); stage.current = null; };
  }, [id]);
  useEffect(() => { stage.current?.setPaused(covered); }, [covered]);
  if (failed) return <>{fallback}</>;
  const go = () => { const el = cv.current, s = spot.current, b = el?.getBoundingClientRect(); open3d(id, s && b ? { x: b.left + s.x, y: b.top + s.y, r: s.r } : null); };
  return <canvas className="orb d3-hero" ref={cv} role="button" tabIndex={0} aria-label={tt('d3.open')} onClick={go} onKeyDown={e => { if (e.key === 'Enter') go(); }} />;
}
