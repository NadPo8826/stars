import { useEffect, useRef, useState } from 'react';
import { HelioVector } from 'astronomy-engine';
import { bodies, day, diameters, orbits, periods } from '../sky/Orbits';
import { assetUrl, getObj, nameOf } from '../core/catalog';
import { pop, push, useApp } from '../core/store';
import { fmtDate, fmtTime, useT } from '../core/i18n';
import { useEntitlements, openPaywall } from '../core/entitlements';
import { BackButton, showInSky } from './common';

function id(i: number) {
  return (i < 8 ? 'planet:' : '') + bodies[i].toLowerCase();
}
function Ball({ i, size }: { i: number; size: number }) {
  return (
    <span
      className={i === 5 ? 'planet-ball ringed' : 'planet-ball'}
      style={{ width: size + '%', backgroundImage: 'url(' + assetUrl('data/3d/' + bodies[i].toLowerCase() + '.jpg') + ')' }}
    />
  );
}
export function PlanetLab({ compare }: { compare: boolean }) {
  const tt = useT(),
    cat = useApp((s) => s.catalog)!,
    lang = useApp((s) => s.lang);
  const name = (i: number) => (i === 2 ? tt('fly.earth') : nameOf(getObj(cat, id(i)), lang));
  const [one, a] = useState(2),
    [two, b] = useState(4);
  const pick = (n: number, set: (i: number) => void, first: boolean) => (
    <select
      className="lang"
      aria-label={tt(first ? 'orbit.left' : 'orbit.right')}
      value={n}
      onChange={(e) => set(+e.target.value)}
    >
      {bodies.map((v, i) => (
        <option key={v} value={i}>
          {name(i)}
        </option>
      ))}
    </select>
  );
  const small = Math.min(diameters[one], diameters[two]),
    large = Math.max(diameters[one], diameters[two]);
  const scale = Math.min(56 / large, 88 / (large + small));
  return (
    <div className="screen solid">
      <div className="screen-in tight lab">
        <div className="head">
          <BackButton onClick={pop} />
          <h1>{tt(compare ? 'orbit.compare' : 'orbit.title')}</h1>
        </div>
        {compare ? (
          <>
            <div className="lab-pair">
              {pick(one, a, true)}
              {pick(two, b, false)}
            </div>
            <div className="lab-balls">
              {[one, two].map((i, k) => (
                <Ball key={k} i={i} size={scale * diameters[i]} />
              ))}
            </div>
            <div className="card padded practice">
              <h2>
                {tt('orbit.ratio')} · <bdi>×{(large / small).toFixed(2)}</bdi>
              </h2>
              {[one, two].map((i, k) => (
                <div key={k}>
                  {name(i)} · {tt('u.km', { n: diameters[i].toLocaleString(lang) })}
                </div>
              ))}
            </div>
          </>
        ) : (
          <Solar name={name} />
        )}
        <button
          className="secondary"
          onClick={() => useApp.setState((s) => ({ stack: [...s.stack.slice(0, -1), { name: 'lab', compare: !compare }] }))}
        >
          {tt(compare ? 'orbit.title' : 'orbit.compare')}
        </button>
      </div>
    </div>
  );
}

function Solar({ name }: { name: (i: number) => string }) {
  const tt = useT(),
    cat = useApp((s) => s.catalog)!,
    lang = useApp((s) => s.lang),
    plus = useEntitlements((s) => s.tier === 'plus'),
    canvas = useRef<HTMLCanvasElement>(null),
    view = useRef<ReturnType<typeof orbits>>();
  const [selected, choose] = useState(5),
    [angle, tilt] = useState(58),
    [offset, set] = useState(0),
    [playing, play] = useState(false),
    [failed, fail] = useState(false);
  const [now] = useState(Date.now),
    date = new Date(now + (plus ? offset : 0) * day);
  useEffect(() => {
    try {
      view.current = orbits(canvas.current!, choose, tilt);
      view.current.angle(58);
    } catch {
      fail(true);
    }
    return () => view.current?.dispose();
  }, []);
  useEffect(() => {
    view.current?.update(date, selected);
  }, [offset, selected, plus]);
  useEffect(() => {
    if (!plus || !playing) return;
    const timer = setInterval(() => set((d) => (d >= 365 ? -365 : d + 0.5)), 50);
    return () => clearInterval(timer);
  }, [plus, playing]);
  const chips = useRef<HTMLDivElement>(null);
  useEffect(() => void chips.current?.children[selected].scrollIntoView({ inline: 'center', block: 'nearest' }), [selected]);
  return (
    <>
      {failed ? <p>{tt('fly.failed')}</p> : <canvas ref={canvas} aria-label={tt('orbit.title')} className="orbits" />}
      <div className="chips scroll" ref={chips}>
        {bodies.slice(0, 9).map((n, i) => (
          <button key={n} className={'chip ' + (i === selected ? 'on' : 'plain')} onClick={() => choose(i)}>
            {name(i)}
          </button>
        ))}
      </div>
      <div className="card padded lab-info">
        <Ball i={selected} size={18} />
        <div>
          <h2>{name(selected)}</h2>
          <div>
            {tt('orbit.diameter')} · {tt('u.km', { n: diameters[selected].toLocaleString() })}
          </div>
          {selected !== 8 && (
            <>
              <div>
                {tt('orbit.distance')} ·{' '}
                {tt('u.mkm', { n: (HelioVector(bodies[selected], date).Length() * 149.59787).toFixed(1) })}
              </div>
              <div>
                {tt('orbit.year')} · {tt('u.days', { n: Math.round(periods[selected]) })}
              </div>
            </>
          )}
        </div>
      </div>
      <label>
        {tt('orbit.angle')} · {angle}°
        <input type="range" min={6} max={89} value={angle} onInput={(e) => view.current?.angle(+e.currentTarget.value)} />
      </label>
      {plus ? (
        <>
          <label>
            {fmtDate(date)} · {fmtTime(date)}
            <input
              dir="ltr"
              type="range"
              min={-365}
              max={365}
              step={0.25}
              value={offset}
              onInput={(e) => {
                play(false);
                set(+e.currentTarget.value);
              }}
            />
          </label>
          <div className="chips">
            <button className="chip on" onClick={() => play(!playing)}>
              {tt(playing ? 'orbit.pause' : 'orbit.play')}
            </button>
            <button
              className="chip plain"
              onClick={() => {
                play(false);
                set(0);
              }}
            >
              {tt('orbit.today')}
            </button>
          </div>
        </>
      ) : (
        <button className="secondary" onClick={() => openPaywall('timeTravel')}>
          {tt('orbit.time')} · Plus
        </button>
      )}
      {selected !== 2 && (
        <div className="chips">
          <button className="chip plain" onClick={() => push({ name: 'object', id: id(selected) })}>
            {tt('obj.details')}
          </button>
          {selected !== 8 && (
            <button className="chip on" onClick={() => showInSky(id(selected))}>
              {tt('learn.try')}
            </button>
          )}
        </div>
      )}
      <div className="lab-pair">
        {['sun', 'moon'].map((o) => (
          <button key={o} className="card" onClick={() => push({ name: 'object', id: o })}>
            {nameOf(getObj(cat, o), lang)}
          </button>
        ))}
      </div>
      <p className="muted">{tt('orbit.scale')}</p>
    </>
  );
}
