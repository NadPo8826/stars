// "Buy a star": the purchase form and the certificate screen.
import { useEffect, useState } from 'react';
import { buyEntryKey, giftLink, NAMING, shrinkPhoto, tierOf } from '../core/naming';
import { drawCertificate, type CertStyle } from '../core/certificate';
import { buildCertData } from './certData';
import { priceLabel, purchases } from '../core/entitlements';
import { addGift, pop, removeGift, replaceTop, syncPublicNames, toast, updateGift, useApp } from '../core/store';
import { canBuyPublic, nameRegistry, PUBLIC_NAMING, publicNamesOn, publicTier } from '../core/registry';
import { isRtl, t, useT } from '../core/i18n';
import type { StringKey } from '../core/i18n/en';
import type { ObjId, StarGift } from '../core/types';
import { BackButton, LegalAgree, objInfo, orbStyle, showInSky, type ObjInfo } from './common';
import { APP_STORE_URL, goodMoment, nativeShareImage, nativeShareLink } from '../core/native';
import { Icon } from './icons';
import { Logo } from './Splash';

/** Longest text each part of the certificate takes while still looking right. */
const LIMITS = { name: 24, from: 28, message: 120 };
/** A text input with its limit and a running count. */
function TextField({ label, max, value, onChange, area }: { label: string; max: number; value: string; onChange: (v: string) => void; area?: boolean }) {
  const set = (v: string) => onChange([...v].slice(0, max).join('')), n = [...value].length;
  return <label className="field"><span className="row"><span>{label}</span><bdi className={'count num' + (n >= max ? ' full' : '')}>{n}/{max}</bdi></span>
    {area ? <textarea rows={3} maxLength={max * 2} value={value} onChange={e => set(e.target.value)} /> : <input type="text" maxLength={max * 2} value={value} onChange={e => set(e.target.value)} />}</label>;
}
const STYLES: CertStyle[] = ['midnight', 'charter', 'atlas'];
/** The three certificate designs as a row of choices. */
function StylePicker({ value, onChange }: { value: CertStyle; onChange: (s: CertStyle) => void }) {
  const tt = useT();
  return <div className="field"><span>{tt('cert.design')}</span><div className="chips">{STYLES.map(st => (
    <button key={st} type="button" className={'chip ' + (st === value ? 'on' : 'plain')} aria-pressed={st === value} onClick={() => onChange(st)}><i className={'swatch ' + st} />{tt(`cert.style.${st}` as StringKey)}</button>))}</div></div>;
}

/** The certificate as it will come out, redrawn a moment after the buyer stops typing or picks another design. */
function CertPreview({ g, info, style }: { g: StarGift; info: ObjInfo; style: CertStyle }) {
  const tt = useT(), cat = useApp(s => s.catalog), lang = useApp(s => s.lang), [picture, setPicture] = useState('');
  const key = JSON.stringify([g.obj, g.name, g.from, g.message, g.photo?.length ?? 0, style, lang, !!cat]);
  useEffect(() => {
    if (!cat) return; let live = true;
    const id = window.setTimeout(() => {
      void drawCertificate(style, buildCertData(g, info, cat), cat, 1)
        .then(c => new Promise<Blob | null>(res => c.toBlob(res, 'image/jpeg', 0.86)))
        .then(b => { if (live && b) setPicture(old => { if (old) URL.revokeObjectURL(old); return URL.createObjectURL(b); }); }, () => undefined);
    }, picture ? 350 : 0);
    return () => { live = false; window.clearTimeout(id); };
  }, [key]);
  useEffect(() => () => setPicture(old => { if (old) URL.revokeObjectURL(old); return ''; }), []);
  return picture ? <img className="certpic" src={picture} alt={tt('cert.design')} /> : <div className="cert making"><Logo size={96} /><span className="muted">{tt('cert.making')}</span></div>;
}

export function BuyStarScreen({ id }: { id: ObjId }) {
  const tt = useT(), info = objInfo(id);
  const [name, setName] = useState(''), [from, setFrom] = useState(''), [message, setMessage] = useState(''), [photo, setPhoto] = useState<string | undefined>(), [busy, setBusy] = useState(false);
  // The design is part of what is bought: it is chosen here, with the certificate in front of the buyer, and stays as it is.
  const [style, setStyle] = useState<CertStyle>('midnight'), [at] = useState(() => Date.now());
  const [prices, setPrices] = useState<Record<string, string>>({});
  useEffect(() => { void purchases().prices().then(setPrices).catch(() => undefined); }, []);
  // Public names (switched off: see core/registry.ts). While they are off there is no choice to make and `scope` stays private.
  const [scope, setScope] = useState<'private' | 'public'>('private'), held = useApp(s => s.publicNames[id]);
  if (!info) return null;
  const tier = tierOf(info.obj), pubTier = publicNamesOn() && canBuyPublic(info.obj) ? publicTier(tier) : null;
  const priceOf = (p: { product: string; price: string }) => priceLabel(prices, p.product, p.price);
  const product = scope === 'public' && pubTier ? PUBLIC_NAMING[pubTier] : NAMING[tier], price = priceOf(product);
  const pick = async (f?: File) => { if (f) { try { setPhoto(await shrinkPhoto(f)); } catch { /* unreadable picture: ignore */ } } };
  const buy = async () => {
    setBusy(true);
    // A public name is held for this buyer before any money moves, so two people cannot pay for the same star.
    let hold: string | undefined;
    if (scope === 'public') {
      const h = await nameRegistry().reserve(id).catch(() => undefined);
      if (!h) { setBusy(false); if (h === null) { setScope('private'); void syncPublicNames(); } toast(tt(h === null ? 'pub.lost' : 'pub.offline'), 6000); return; }
      hold = h.hold;
    }
    const ok = await purchases().buy(product.product).catch(() => false);
    if (!ok) { setBusy(false); toast(tt('buy.failed')); return; }
    const g: StarGift = { gid: 'g' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), obj: id, name: name.trim(), from: from.trim(), message: message.trim(), at: Date.now(), photo, ...(style === 'charter' || style === 'atlas' ? { style } : {}) };
    if (hold) {
      const r = await nameRegistry().claim(hold, g).catch(() => null);
      if (!r) Object.assign(g, { scope: 'public', status: 'pending', unsent: hold });   // paid, not confirmed yet: finished the next time the app opens
      else if (r.state === 'taken') toast(tt('pub.lostPaid'), 10000);
      else Object.assign(g, { scope: 'public', status: r.state, key: r.key });
    }
    setBusy(false); addGift(g); replaceTop({ name: 'gift', gid: g.gid });
    if (hold) void syncPublicNames();
  };
  return (
    <div className="screen solid">
      <div className="screen-in">
        <div className="head"><BackButton onClick={pop} /><h1>{tt(info.obj.kind === 'star' ? 'buy.title' : buyEntryKey(info.obj))}</h1></div>
        <div className="card padded" style={{ flexDirection: 'row', alignItems: 'center' }}>
          <span className="orb" style={{ ...orbStyle(info.obj.bv ?? 0.5), width: 52, height: 52, borderRadius: 26, flex: 'none' }} />
          <div style={{ flex: 1, minWidth: 0 }}><div style={{ fontSize: 17, fontWeight: 600 }}>{info.realName}</div><div className="muted" style={{ fontSize: 12 }}>{info.kindLine}</div></div>
          <span className="pricetag num">{tt(`tier.${tier}` as StringKey)} · {price}</span>
        </div>
        {pubTier && <div className="scope-pick" role="radiogroup">
          {(['private', 'public'] as const).map(sc => { const gone = sc === 'public' && !!held; return (
            <button key={sc} type="button" role="radio" aria-checked={scope === sc} disabled={gone} className={'scope' + (scope === sc ? ' on' : '')} onClick={() => setScope(sc)}>
              <span className="row"><b>{tt(`pub.${sc}` as StringKey)}</b>{!gone && <span className="num">{priceOf(sc === 'public' ? PUBLIC_NAMING[pubTier] : NAMING[tier])}</span>}</span>
              <small>{gone ? tt('pub.taken', { name: held.name }) : tt(`pub.${sc}Sub` as StringKey)}</small>
            </button>); })}
        </div>}
        <div className="promise">
          <b><Icon name="sky" size={18} />{tt('buy.promise')}</b>
          <ul>{((scope === 'public' ? ['pub.get1', 'buy.get2', 'buy.get3', 'pub.get4'] : ['buy.get1', 'buy.get2', 'buy.get3']) as StringKey[]).map(k => <li key={k}><Icon name="check" size={15} />{tt(k)}</li>)}</ul>
          <small>{tt('buy.disclaimer')} <LegalAgree part="naming" /></small>
        </div>
        <TextField label={tt(info.obj.kind === 'moon' ? 'buy.nameMoon' : 'buy.name')} max={LIMITS.name} value={name} onChange={setName} />
        <TextField label={tt('buy.from')} max={LIMITS.from} value={from} onChange={setFrom} />
        <TextField label={tt('buy.message')} max={LIMITS.message} value={message} onChange={setMessage} area />
        <div className="field">
          <div className="photo-pick">
            {photo && <img src={photo} alt="" />}
            <label className="secondary" style={{ cursor: 'pointer' }}><Icon name="camera" size={18} />{tt('buy.photo')}<input type="file" accept="image/*" hidden onChange={e => void pick(e.target.files?.[0])} /></label>
          </div>
          <span>{tt('buy.photoNote')}</span>
        </div>
        <StylePicker value={style} onChange={setStyle} />
        <CertPreview info={info} style={style} g={{ gid: 'preview', obj: id, name: name.trim() || tt('cert.sample'), from: from.trim(), message: message.trim(), at, photo }} />
        {purchases().appOnly ? <div className="card padded"><AppOnlyNaming /></div> : <>
        {!purchases().real && <p className="credit">{tt('buy.testMode')}</p>}
        <div className="bar"><button className="primary" disabled={busy || !name.trim()} onClick={() => void buy()} style={name.trim() ? undefined : { opacity: 0.6 }}>{tt('buy.cta', { price })}</button></div>
        </>}
      </div>
    </div>
  );
}

/** Certificate screen for a bought or received star. The outer component only resolves the gift, so the inner one
 *  can use hooks unconditionally (the gift disappears from the store when the user removes it). */
export function GiftScreen({ gid }: { gid: string }) {
  const g = useApp(s => s.gifts.find(x => x.gid === gid)), info = g ? objInfo(g.obj) : null;
  useApp(s => s.lang);
  if (!g || !info) return <div className="screen solid"><div className="screen-in"><div className="head"><BackButton onClick={pop} /></div></div></div>;
  return <GiftView g={g} info={info} />;
}
function GiftView({ g, info }: { g: StarGift; info: ObjInfo }) {
  const tt = useT();
  const [editing, setEditing] = useState(false), [asking, setAsking] = useState(false);
  const [name, setName] = useState(g.name), [from, setFrom] = useState(g.from), [message, setMessage] = useState(g.message);
  const [picture, setPicture] = useState('');
  // A public name of our own (switched off: see core/registry.ts): its state is shown, and changes go through the server.
  const pub = g.scope === 'public' && !g.received && publicNamesOn();
  const saveChanges = async () => {
    const patch: Partial<StarGift> = { name: name.trim(), from: from.trim(), message: message.trim() };
    if (pub && g.key && patch.name !== g.name) { try { patch.status = await nameRegistry().rename(g.obj, g.key, patch.name!); } catch { toast(tt('pub.offline')); return; } }
    updateGift(g.gid, patch); setEditing(false); if (pub) void syncPublicNames();
  };
  const remove = async () => {
    if (pub && g.key) { try { await nameRegistry().release(g.obj, g.key); } catch { toast(tt('pub.offline')); return; } }
    removeGift(g.gid); pop(); if (pub) void syncPublicNames();
  };
  const cat = useApp(st => st.catalog), lang = useApp(st => st.lang), style: CertStyle = g.style ?? 'midnight';
  // Redraw when anything printed on the certificate changes (the photo is long, so only its presence and size are keyed).
  const key = JSON.stringify([g.obj, g.name, g.from, g.message, g.at, g.photo?.length ?? 0, style, lang, !!cat, g.scope, g.status]);
  const render = async () => { const c = await drawCertificate(style, buildCertData(g, info, cat!), cat!); return new Promise<Blob>((res, rej) => c.toBlob(b => b ? res(b) : rej(new Error('picture')), 'image/jpeg', 0.93)); };
  useEffect(() => { if (!cat) return; let live = true, url = ''; setPicture(''); void render().then(b => { if (live) { url = URL.createObjectURL(b); setPicture(url); } }, () => undefined); return () => { live = false; if (url) URL.revokeObjectURL(url); }; }, [key]);
  const share = async () => {
    const url = giftLink(g), text = tt('gift.shareText', { name: g.name });
    if (await nativeShareLink(text, url)) return;
    try { if (navigator.share) { await navigator.share({ text, url }); return; } } catch { return; }
    try { await navigator.clipboard.writeText(url); toast(tt('gift.copied')); } catch { toast(url, 8000); }
  };
  const save = async () => {
    if (!cat) return; const blob = await render();
    const file = new File([blob], 'starloom-certificate.jpg', { type: 'image/jpeg' });
    try { if (await nativeShareImage(blob, file.name)) { goodMoment(); return; } } catch { toast(tt('gift.saveFailed')); return; }
    try { if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file] }); return; } } catch { return; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  };
  return (
    <div className="screen solid">
      <div className="screen-in">
        <div className="head"><BackButton onClick={pop} /></div>
        {picture ? <img className="certpic" src={picture} alt={`${tt('cert.title')}: ${g.name}`} /> : <div className="cert making"><Logo size={96} /><h2>{g.name}</h2><span className="muted">{tt('cert.making')}</span></div>}
        <button className="primary" style={{ flex: 'none' }} onClick={() => showInSky(g.obj)}><Icon name="go" size={18} />{tt('obj.show')}</button>
        <div className="actions">
          <button className="secondary" style={{ flex: 1 }} onClick={() => void share()}><Icon name="arrow" size={18} flip={isRtl()} />{tt('gift.share')}</button>
          <button className="secondary" style={{ flex: 1 }} onClick={() => void save()}><Icon name="check" size={18} />{tt('gift.save')}</button>
        </div>
        {pub && <div className="note">{tt(`pub.${g.status ?? 'pending'}` as StringKey)}</div>}
        <p className="credit" style={{ textAlign: 'center' }}>{t('gift.note')}</p>
        {editing && <>
          <div className="promise">
          <b><Icon name="sky" size={18} />{tt('buy.promise')}</b>
          <ul>{(['buy.get1', 'buy.get2', 'buy.get3'] as StringKey[]).map(k => <li key={k}><Icon name="check" size={15} />{tt(k)}</li>)}</ul>
          <small>{tt('buy.disclaimer')}</small>
        </div>
        <TextField label={tt(info.obj.kind === 'moon' ? 'buy.nameMoon' : 'buy.name')} max={LIMITS.name} value={name} onChange={setName} />
          <TextField label={tt('buy.from')} max={LIMITS.from} value={from} onChange={setFrom} />
          <TextField label={tt('buy.message')} max={LIMITS.message} value={message} onChange={setMessage} area />
          <p className="credit">{tt('gift.linkNote')}{pub ? ' ' + tt('pub.editNote') : ''}</p>
          <div className="actions">
            <button className="primary" disabled={!name.trim()} onClick={() => void saveChanges()}>{tt('gift.saveChanges')}</button>
            <button className="secondary" onClick={() => { setName(g.name); setFrom(g.from); setMessage(g.message); setEditing(false); }}>{tt('common.cancel')}</button>
          </div>
        </>}
        {asking && <div className="note" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <span>{tt(pub ? 'pub.removeAsk' : 'gift.removeAsk')}</span>
          <div className="actions">
            <button className="secondary danger" style={{ flex: 1 }} onClick={() => void remove()}>{tt('gift.remove')}</button>
            <button className="secondary" style={{ flex: 1 }} onClick={() => setAsking(false)}>{tt('common.cancel')}</button>
          </div>
        </div>}
        {!editing && !asking && <div className="actions" style={{ justifyContent: 'center' }}>
          {!g.received && <button className="link" onClick={() => setEditing(true)}>{tt('gift.edit')}</button>}
          <button className="link" onClick={() => setAsking(true)}>{tt('gift.remove')}</button>
        </div>}
      </div>
    </div>
  );
}

/** On the website names are not sold: a way to the app instead of the buy button. */
function AppOnlyNaming() {
  const tt = useT();
  return (<>
    <p className="soft">{tt('buy.appOnly')}</p>
    <a className="primary" href={APP_STORE_URL} target="_blank" rel="noopener noreferrer">{tt('pay.getApp')}</a>
  </>);
}
