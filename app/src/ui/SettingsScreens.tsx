import {modes,widgetMode,setWidget} from "../core/widgets";
import {PilotReport} from './Sighting';
// Sky settings (layers, night vision, language, location, credits) and the location picker.
import { useEffect, useRef, useState } from 'react';
import { ConFigure } from './Pictures';
import type { City } from '../core/catalog';
import { pop, push, setLocation, startIntro, toast, useApp } from '../core/store';
import { LANGS, fmtNum, langDef, setLanguage, t, useT } from '../core/i18n';
import type { StringKey } from '../core/i18n/en';
import { locate, setDeclinationFor } from '../core/sensors';
import { forgetLocalTier, openPaywall, purchases, useEntitlements, withFeature } from '../core/entitlements';
import type { GeoLocation, Layers } from '../core/types';
import { BackButton, Chevron, legalUrl } from './common';
import { isNative, storePage, supportLink } from '../core/native';
import { setAlert, toastNotificationsOff, type AlertKind } from '../core/alerts';
import { Icon } from './icons';
import { landPreview, type LandKind } from '../sky/landscape';

const LAYER_KEYS: (keyof Layers)[] = ['lines', 'art', 'labels', 'ground', 'milkyway', 'planets', 'dsos', 'satellites', 'paths'];
const MAX_ROWS = 80;

/** What to call the observing place: the default and a GPS fix have no name of their own. */
const locName = (l: GeoLocation) => l.source === 'default' ? t('loc.default') : l.source === 'gps' ? t('loc.current') : l.name;
const half = (v: number, pos: StringKey, neg: StringKey) => `${fmtNum(Math.abs(v), 1)}° ${t(v >= 0 ? pos : neg)}`;
/** "31.8° N, 35.2° E". Each half is isolated so the number stays with its letter in right-to-left text. */
const Coords = ({ lat, lon }: { lat: number; lon: number }) => <><bdi>{half(lat, 'dir.N', 'dir.S')}</bdi>, <bdi>{half(lon, 'dir.E', 'dir.W')}</bdi></>;

function Toggle({ on, label, hint, onChange }: { on: boolean; label: string; hint?: string; onChange: (on: boolean) => void }) {
  return (
    <button className={'toggle' + (on ? ' on' : '')} role="switch" aria-checked={on} onClick={() => onChange(!on)}>
      {hint ? <span className="txt">{label}<small>{hint}</small></span> : label}<span className="switch" />
    </button>
  );
}

/** One coordinate grid at a time, or none: the sky stays readable. */
function LayerControls({ layers, change }: { layers: Layers; change: (layers: Layers) => void }) {
  const tt = useT(), cur = layers.gridAlt ? 'alt' : layers.gridEq ? 'eq' : 'off';
  const pick = (v: 'off' | 'alt' | 'eq') => change({ ...layers, gridAlt: v === 'alt', gridEq: v === 'eq' });
  return <>
    <div className="label">{tt('settings.layers')}</div>
    <div className="card" style={{ padding: '2px 16px' }}>
      {LAYER_KEYS.map(k => <Toggle key={k} on={!!layers[k]} label={tt(`layer.${k}` as StringKey)} onChange={v => change({ ...layers, [k]: v })} />)}
    </div>
    <div className="label">{tt('grid.title')}</div>
    <div className="seg grid-seg" role="group" aria-label={tt('grid.title')}>
      {(['off', 'alt', 'eq'] as const).map(v => <button key={v} className={cur === v ? 'on' : ''} aria-pressed={cur === v} onClick={() => pick(v)}>{tt(`grid.${v}` as StringKey)}</button>)}
    </div>
  </>;
}

/** Choice of the painted landscape on the ground, each with a small picture of it. */
function LandPicker() {
  const tt = useT(), land = useApp(s => s.land);
  const opts = ['auto', 'country', 'lake', 'flat'] as const;
  return <>
    <div className="label">{tt('land.title')}</div>
    <div className="land-row">
      {opts.map(o => <button key={o} className={'land-card' + (land === o ? ' on' : '')} aria-pressed={land === o} onClick={() => useApp.setState({ land: o })}>
        <LandThumb kind={o} />
        <span>{tt(`land.${o}` as StringKey)}</span>
      </button>)}
    </div>
  </>;
}
function LandThumb({ kind }: { kind: 'auto' | LandKind }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current; if (!c) return;
    const id = window.setTimeout(() => {
      if (kind !== 'auto') { landPreview(kind, false, c); return; }
      // half countryside, half lake, split on the diagonal
      const a = document.createElement('canvas'), b = document.createElement('canvas'); a.width = b.width = c.width; a.height = b.height = c.height;
      landPreview('country', false, a); landPreview('lake', false, b);
      const g = c.getContext('2d')!; g.drawImage(a, 0, 0); g.save(); g.beginPath(); g.moveTo(c.width * 0.62, 0); g.lineTo(c.width, 0); g.lineTo(c.width, c.height); g.lineTo(c.width * 0.38, c.height); g.closePath(); g.clip(); g.drawImage(b, 0, 0); g.restore();
    }, 60);
    return () => clearTimeout(id);
  }, [kind]);
  return <canvas ref={ref} width={240} height={150} />;
}

export function SettingsScreen() {
  const tt = useT(), layers = useApp(s => s.layers), night = useApp(s => s.night), lang = useApp(s => s.lang), loc = useApp(s => s.location);
  // Switching night vision on goes through the same entitlement check as the button on the sky; off is always allowed.
  const tier = useEntitlements(s => s.tier);
  // The language follows the phone. The picker is offered only where there is a choice to make: on a phone that has
  // Hebrew among its languages, or when the app is already in Hebrew or a language was picked here before.
  const chosen = useApp(st => st.langChosen), showLang = lang === 'he' || chosen || (typeof navigator !== 'undefined' && (navigator.languages ?? [navigator.language]).some(l => /^(he|iw)\b/i.test(l)));
  const [widget,changeWidget]=useState(widgetMode);
  const cloud=useApp(s=>s.cloudLimit), alerts = useApp(st => st.alerts), rate = storePage(), mail = supportLink(lang);
  const flipAlert = (k: AlertKind, v: boolean) => { const go = () => void setAlert(k, v).then(ok => { if (!ok) toastNotificationsOff(tt('alert.denied')); }); if (v) withFeature('alerts', go); else go(); };
  const setNight = (v: boolean) => { const go = () => useApp.setState({ night: v }); if (v) withFeature('nightVision', go); else go(); };
  return (
    <div className="screen solid">
      <div className="screen-in tight">
        <div className="head"><BackButton onClick={pop} /><h1>{tt('settings.title')}</h1></div>
        <PilotReport/>
        <button className="card profile-link" onClick={() => push({ name: 'profile' })}><Icon name="layers" />{tt('profile.title')}<Chevron /></button>
        {tier === 'plus' ? <div className="card padded plus-on">
          <b><Icon name="check" size={18} />{tt('plus.active')}</b>
          {!purchases().real && !purchases().appOnly && <button className="secondary" onClick={() => void forgetLocalTier()}>{tt('plus.testReset')}</button>}
        </div> : <button className="promise" onClick={() => openPaywall('plus')}>
          <b><Icon name="sky" size={18} />{tt('pay.title')}</b>
          <span>{tt('plus.pitch')}</span>
        </button>}
        <LayerControls layers={layers} change={next => useApp.setState({ layers: next })} />
        {layers.ground && <LandPicker />}
        <div className="card" style={{ padding: '2px 16px' }}>
          <Toggle on={night} label={tt('settings.night')} hint={tt('settings.nightHint')} onChange={setNight} />
        </div>
        {showLang && <>
          <label className="label" htmlFor="settings-lang">{tt('settings.language')}</label>
          <select id="settings-lang" className="lang" value={langDef(lang).code} onChange={e => { useApp.setState({ langChosen: true }); void setLanguage(e.target.value); }}>
            {Object.values(LANGS).map(l => <option key={l.code} value={l.code}>{l.name}</option>)}
          </select>
        </>}
        <div className="label">{tt('settings.location')}</div>
        <div className="card list">
          <button className="item" onClick={() => push({ name: 'location' })}>
            <span className="gold" style={{ display: 'inline-flex' }}><Icon name="pin" size={20} /></span>
            <span className="grow"><span className="t">{locName(loc)}</span><span className="s num"><Coords lat={loc.lat} lon={loc.lon} /></span></span><Chevron />
          </button>
          <button className="item" onClick={() => push({ name: 'calibrate' })}>
            <span className="gold" style={{ display: 'inline-flex' }}><Icon name="compass" size={20} /></span>
            <span className="grow"><span className="t">{tt('cal.title')}</span><span className="s">{tt('cal.rowHint')}</span></span><Chevron />
          </button>
          <button className="item" onClick={startIntro}>
            <span className="gold" style={{ display: 'inline-flex' }}><Icon name="sky" size={20} /></span>
            <span className="grow"><span className="t">{tt('intro.name')}</span><span className="s">{tt('intro.rowHint')}</span></span><Chevron />
          </button>
        </div>
        {isNative && <>
          <div className="label">{tt("widget.title")}</div>
          <div className="card list">{modes.map(m=><button key={m} className="item" onClick={()=>{if(m!=="pick"&&tier!=="plus")return openPaywall("plus");setWidget(m);changeWidget(m)}}>{tt(`widget.${m}`)} {(tier==="plus"?widget:"pick")===m?"✓":m!=="pick"&&tier!=="plus"?"· Plus":""}</button>)}</div>
          <div className="label">{tt('settings.alerts')}</div>
          <div className="card" style={{ padding: '2px 16px' }}>
            {(['iss', 'showers', 'events', 'clear'] as AlertKind[]).map(k => <Toggle key={k} on={alerts[k] && tier === 'plus'} label={tt(`alert.${k}` as StringKey)} hint={tt(`alert.${k}Hint` as StringKey)} onChange={v => flipAlert(k, v)} />)}
            {alerts.clear && tier==='plus' && <label>{tt('alert.cloud')} · {cloud}%
              <input style={{width:'100%'}} type="range" value={cloud} onChange={e=>useApp.setState({cloudLimit:+e.currentTarget.value})}/>
            </label>}
          </div>
        </>}
        {(mail || rate) && <>
          <div className="label">{tt('settings.help')}</div>
          <div className="card list">
            {mail && <a className="item" href={mail}><span className="gold" style={{ display: 'inline-flex' }}><Icon name="info" size={20} /></span><span className="grow"><span className="t">{tt('settings.contact')}</span><span className="s">{tt('settings.contactHint')}</span></span><Chevron /></a>}
            {rate && <a className="item" href={rate} target="_blank" rel="noopener"><span className="gold" style={{ display: 'inline-flex' }}><Icon name="heart" size={20} /></span><span className="grow"><span className="t">{tt('settings.rate')}</span></span><Chevron /></a>}
          </div>
        </>}
        <div className="label">{tt('legal.title')}</div>
        <div className="card list">
          <a className="item" href={legalUrl('terms')} target="_blank" rel="noopener"><span className="grow"><span className="t">{tt('legal.terms')}</span></span><Chevron /></a>
          <a className="item" href={legalUrl('privacy')} target="_blank" rel="noopener"><span className="grow"><span className="t">{tt('legal.privacy')}</span></span><Chevron /></a>
        </div>
        <div className="card list" style={{ marginTop: 10 }}>
          <button className="item" onClick={() => push({ name: 'about' })}><span className="gold" style={{ display: 'inline-flex' }}><Icon name="info" size={20} /></span><span className="grow"><span className="t">{tt('about.title')}</span><span className="s">{tt('about.hint')}</span></span><Chevron /></button>
        </div>
      </div>
    </div>
  );
}

/** Where the sky is drawn for: a GPS fix or a city from the bundled list. */
export function LocationScreen() {
  const tt = useT(), lang = useApp(s => s.lang), loc = useApp(s => s.location), cities: City[] = useApp(s => s.catalog?.cities) ?? [];
  const [q, setQ] = useState(''), [busy, setBusy] = useState(false), alive = useRef(true), input = useRef<HTMLInputElement>(null);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const choose = (l: GeoLocation) => { setLocation(l); setDeclinationFor(l.lat, l.lon); pop(); };
  // The fix can take seconds: if the person has left this screen by then, drop it rather than close some other screen.
  const fromGps = async () => {
    if (busy) return; setBusy(true);
    try { const l = await locate(); if (alive.current) choose(l); }
    catch { if (alive.current) { setBusy(false); toast(t('loc.gpsDenied')); } }
  };
  const needle = q.trim().toLowerCase(), has = (s: string | undefined) => !!s && s.toLowerCase().includes(needle);
  const far = (c: City) => { const dl = ((c.lon - loc.lon + 540) % 360 - 180) * Math.cos(loc.lat * Math.PI / 180); return dl * dl + (c.lat - loc.lat) ** 2; };
  // Without a search the nearest places come first, so the list makes sense anywhere in the world.
  const hits = needle ? cities.filter(c => has(c.n[lang]) || has(c.n.en)) : [...cities].sort((a, b) => far(a) - far(b));
  // A GPS fix is not a city; the default place is one, so it is ticked like a chosen city.
  const isSel = (c: City) => loc.source !== 'gps' && c.lat === loc.lat && c.lon === loc.lon;
  return (
    <div className="screen solid">
      <div className="screen-in tight">
        <div className="head">
          <BackButton onClick={pop} />
          <div className="titles"><h1>{tt('loc.title')}</h1><div className="sub num"><bdi>{locName(loc)}</bdi> · <Coords lat={loc.lat} lon={loc.lon} /></div></div>
        </div>
        <div className="actions">
          <button className="primary" aria-busy={busy} onClick={() => void fromGps()}><Icon name="pin" size={18} />{busy ? tt('loc.gpsWorking') : tt('loc.useGps')}</button>
        </div>
        <div className="search glass city-search">
          <span className="muted" style={{ display: 'inline-flex' }}><Icon name="find" size={18} /></span>
          <label htmlFor="city-q" className="vh">{tt('loc.search')}</label>
          <input id="city-q" ref={input} type="text" inputMode="search" enterKeyHint="search" autoComplete="off" autoCorrect="off" spellCheck={false} placeholder={tt('loc.search')}
            value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
          {q && <button type="button" className="round" aria-label={tt('common.cancel')} onClick={() => { setQ(''); input.current?.focus(); }}><Icon name="close" size={16} /></button>}
        </div>
        {hits.length > 0 && <div className="card list">{hits.slice(0, MAX_ROWS).map(c => { const name = c.n[lang] || c.n.en, sel = isSel(c); return (
          <button className="item" key={c.id} aria-current={sel || undefined} onClick={() => choose({ lat: c.lat, lon: c.lon, name, source: 'manual' })}>
            <span className="grow"><span className="t">{name}</span><span className="s num"><bdi>{c.cc}</bdi> · <Coords lat={c.lat} lon={c.lon} /></span></span>
            {sel && <span className="gold" style={{ display: 'inline-flex' }}><Icon name="check" size={20} /></span>}
          </button>); })}</div>}
        {!!needle && hits.length === 0 && <p className="muted inset">{tt('find.empty')}</p>}
        <p className="muted fine inset">{tt('loc.timeNote')}</p>
      </div>
    </div>
  );
}

export function ProfileScreen() {
  const tt = useT(), layers = useApp(s => s.layers);
  const [draft, setDraft] = useState(layers);
  const preset = (advanced: boolean) => setDraft({ ...draft, advanced, labels: true, lines: true, art: !advanced, gridEq: advanced, gridAlt: false });
  return <div className="screen solid"><div className="screen-in tight">
    <div className="head"><BackButton onClick={pop} /><h1>{tt('profile.title')}</h1></div>
    <div className="presets">{[false, true].map(advanced =>
      <button key={String(advanced)} className="card" aria-pressed={!!draft.advanced === advanced && draft.labels && draft.lines && draft.art !== advanced && draft.gridEq === advanced && !draft.gridAlt} onClick={() => preset(advanced)}>
        <Icon name={advanced ? 'compass' : 'sky'} size={34} />{tt(advanced ? 'profile.pro' : 'profile.easy')}
      </button>)}</div>
    <div className="profile-preview card">
      <p className="muted">{tt(draft.advanced?'profile.detail':'profile.simple')}</p>
      <ConFigure id="con:Ori" w={350} h={190} preview={draft} />
      <span>{tt('profile.preview')}</span>
    </div>
    <LayerControls layers={draft} change={setDraft} />
    <button className="primary" onClick={() => { useApp.setState({ layers: draft }); pop(); }}>{tt('profile.save')}</button>
  </div></div>;
}
