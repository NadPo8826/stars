// "Buy a star": the purchase form and the certificate screen.
import { useEffect, useState } from 'react';
import { certificateBlob, giftLink, NAMING, shrinkPhoto, tierOf, type CertText } from '../core/naming';
import { purchases } from '../core/entitlements';
import { addGift, pop, removeGift, replaceTop, toast, updateGift, useApp } from '../core/store';
import { currentLang, isRtl, langDef, t, useT } from '../core/i18n';
import type { StringKey } from '../core/i18n/en';
import type { ObjId, StarGift } from '../core/types';
import { BackButton, objInfo, orbStyle, showInSky, type ObjInfo } from './common';
import { Icon } from './icons';
import { Logo } from './Splash';

const fmtDay = (ms: number) => new Intl.DateTimeFormat(currentLang() === 'he' ? 'he-IL' : currentLang(), { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(ms));

export function BuyStarScreen({ id }: { id: ObjId }) {
  const tt = useT(), info = objInfo(id);
  const [name, setName] = useState(''), [from, setFrom] = useState(''), [message, setMessage] = useState(''), [photo, setPhoto] = useState<string | undefined>(), [busy, setBusy] = useState(false);
  const [prices, setPrices] = useState<Record<string, string>>({});
  useEffect(() => { void purchases().prices().then(setPrices).catch(() => undefined); }, []);
  if (!info) return null;
  const tier = tierOf(info.obj), price = prices[NAMING[tier].product] ?? NAMING[tier].price, isCon = info.obj.kind === 'constellation';
  const pick = async (f?: File) => { if (f) { try { setPhoto(await shrinkPhoto(f)); } catch { /* unreadable picture: ignore */ } } };
  const buy = async () => {
    setBusy(true);
    const ok = await purchases().buy(NAMING[tier].product).catch(() => false);
    setBusy(false);
    if (!ok) { toast(tt('buy.failed')); return; }
    const g: StarGift = { gid: 'g' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), obj: id, name: name.trim(), from: from.trim(), message: message.trim(), at: Date.now(), photo };
    addGift(g); replaceTop({ name: 'gift', gid: g.gid });
  };
  return (
    <div className="screen solid">
      <div className="screen-in">
        <div className="head"><BackButton onClick={pop} /><h1>{tt(isCon ? 'buy.entryCon' : info.obj.kind === 'planet' ? 'buy.entryPlanet' : 'buy.title')}</h1></div>
        <div className="card padded" style={{ flexDirection: 'row', alignItems: 'center' }}>
          <span className="orb" style={{ ...orbStyle(info.obj.bv ?? 0.5), width: 52, height: 52, borderRadius: 26, flex: 'none' }} />
          <div style={{ flex: 1, minWidth: 0 }}><div style={{ fontSize: 17, fontWeight: 600 }}>{info.realName}</div><div className="muted" style={{ fontSize: 12 }}>{info.kindLine}</div></div>
          <span className="pricetag num">{tt(`tier.${tier}` as StringKey)} · {price}</span>
        </div>
        <label className="field"><span>{tt('buy.name')}</span><input type="text" maxLength={40} value={name} onChange={e => setName(e.target.value)} /></label>
        <label className="field"><span>{tt('buy.from')}</span><input type="text" maxLength={40} value={from} onChange={e => setFrom(e.target.value)} /></label>
        <label className="field"><span>{tt('buy.message')}</span><textarea rows={3} maxLength={140} value={message} onChange={e => setMessage(e.target.value)} /></label>
        <div className="field">
          <div className="photo-pick">
            {photo && <img src={photo} alt="" />}
            <label className="secondary" style={{ cursor: 'pointer' }}><Icon name="camera" size={18} />{tt('buy.photo')}<input type="file" accept="image/*" hidden onChange={e => void pick(e.target.files?.[0])} /></label>
          </div>
          <span>{tt('buy.photoNote')}</span>
        </div>
        <div className="note"><b style={{ display: 'block', fontSize: 15, color: 'var(--text)' }}>{tt('buy.only')}</b><span style={{ fontSize: 12.5 }}>{tt('buy.disclaimer')}</span></div>
        {!purchases().real && <p className="credit">{tt('buy.testMode')}</p>}
        <div className="bar"><button className="primary" disabled={busy || !name.trim()} onClick={() => void buy()} style={name.trim() ? undefined : { opacity: 0.6 }}>{tt('buy.cta', { price })}</button></div>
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
  const kind = info.obj.kind, isCon = kind === 'constellation', certKey: StringKey = isCon ? 'gift.certCon' : kind === 'planet' ? 'gift.certPlanet' : 'gift.cert';
  // kindLine here is "real name · kind · designation · constellation"; the certificate quotes the real name and catalogue details.
  const real = tt('gift.realName', { name: [info.realName, ...(kind === 'star' ? info.kindLine.split(' · ').slice(2) : [])].join(' · ') });
  const hm = (deg: number) => { const h = deg / 15, H = Math.floor(h), M = Math.round((h - H) * 60); return `${M === 60 ? H + 1 : H}h ${String(M === 60 ? 0 : M).padStart(2, '0')}m`; };
  const dm = (deg: number) => { const a = Math.abs(deg), D = Math.floor(a), M = Math.round((a - D) * 60); return `${deg < 0 ? '\u2212' : '+'}${M === 60 ? D + 1 : D}\u00b0 ${String(M === 60 ? 0 : M).padStart(2, '0')}\u2032`; };
  const d = langDef(currentLang());
  const certText: CertText = {
    title: tt(isCon ? 'cert.titleCon' : kind === 'planet' ? 'cert.titlePlanet' : 'cert.title'), heading: tt(certKey), real,
    coords: kind === 'star' ? tt('cert.coords', { ra: hm(info.obj.ra), dec: dm(info.obj.dec) }) : '',
    from: g.from ? tt('gift.from', { name: g.from }) : '', note: tt('gift.note'), dateLabel: tt('cert.date'), date: fmtDay(g.at), noLabel: tt('cert.no'), display: d.display, body: d.body, rtl: isRtl(),
  };
  const certKeyStr = JSON.stringify([g, certText]);
  useEffect(() => { let live = true, url = ''; void document.fonts.ready.then(() => certificateBlob(g, certText)).then(b => { if (live) { url = URL.createObjectURL(b); setPicture(url); } }); return () => { live = false; if (url) URL.revokeObjectURL(url); }; }, [certKeyStr]);
  const share = async () => {
    const url = giftLink(g), text = tt('gift.shareText', { name: g.name });
    try { if (navigator.share) { await navigator.share({ text, url }); return; } } catch { return; }
    try { await navigator.clipboard.writeText(url); toast(tt('gift.copied')); } catch { toast(url, 8000); }
  };
  const save = async () => {
    const blob = await certificateBlob(g, certText);
    const file = new File([blob], 'starloom-star.png', { type: 'image/png' });
    try { if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file] }); return; } } catch { return; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  };
  return (
    <div className="screen solid">
      <div className="screen-in">
        <div className="head"><BackButton onClick={pop} /></div>
        {picture ? <img className="certpic" src={picture} alt={`${certText.title}: ${g.name}`} /> : <div className="cert"><Logo size={96} /><h2>{g.name}</h2></div>}
        <button className="primary" style={{ flex: 'none' }} onClick={() => showInSky(g.obj)}><Icon name="go" size={18} />{tt('obj.show')}</button>
        <div className="actions">
          <button className="secondary" style={{ flex: 1 }} onClick={() => void share()}><Icon name="arrow" size={18} flip={isRtl()} />{tt('gift.share')}</button>
          <button className="secondary" style={{ flex: 1 }} onClick={() => void save()}><Icon name="check" size={18} />{tt('gift.save')}</button>
        </div>
        <p className="credit" style={{ textAlign: 'center' }}>{t('gift.note')}</p>
        {editing && <>
          <label className="field"><span>{tt('buy.name')}</span><input type="text" maxLength={40} value={name} onChange={e => setName(e.target.value)} /></label>
          <label className="field"><span>{tt('buy.from')}</span><input type="text" maxLength={40} value={from} onChange={e => setFrom(e.target.value)} /></label>
          <label className="field"><span>{tt('buy.message')}</span><textarea rows={3} maxLength={140} value={message} onChange={e => setMessage(e.target.value)} /></label>
          <p className="credit">{tt('gift.linkNote')}</p>
          <div className="actions">
            <button className="primary" disabled={!name.trim()} onClick={() => { updateGift(g.gid, { name: name.trim(), from: from.trim(), message: message.trim() }); setEditing(false); }}>{tt('gift.saveChanges')}</button>
            <button className="secondary" onClick={() => { setName(g.name); setFrom(g.from); setMessage(g.message); setEditing(false); }}>{tt('common.cancel')}</button>
          </div>
        </>}
        {asking && <div className="note" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <span>{tt('gift.removeAsk')}</span>
          <div className="actions">
            <button className="secondary danger" style={{ flex: 1 }} onClick={() => { removeGift(g.gid); pop(); }}>{tt('gift.remove')}</button>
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
