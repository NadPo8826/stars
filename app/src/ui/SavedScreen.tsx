// "Saved" tab: objects the user marked with a heart, and the pages opened most recently.
import { openTab, push, useApp } from '../core/store';
import { compassShort, t, useT } from '../core/i18n';
import type { ObjId } from '../core/types';
import { Chevron, hiddenHint, objInfo, orbStyle, useTick, type ObjInfo } from './common';
import { Icon } from './icons';

function Rows({ ids }: { ids: ObjId[] }) {
  const infos = ids.map(id => objInfo(id)).filter((x): x is ObjInfo => !!x);
  return (
    <div className="card list">
      {infos.map(info => (
        <button className={'item' + (info.up ? '' : ' below')} key={info.obj.id} onClick={() => push({ name: 'object', id: info.obj.id })}>
          <span className="orb" style={{ ...orbStyle(info.obj.kind === 'star' ? info.obj.bv ?? 0.6 : 0.5), width: 36, height: 36, borderRadius: 18, flex: 'none' }} />
          <span className="grow"><span className="t">{info.name}</span><span className="s">{info.kindLine}</span></span>
          <span className="end num">{info.up ? <>{compassShort(info.az)}<br />{t('sky.up', { alt: Math.round(info.alt) })}</> : hiddenHint(info)}</span>
          <Chevron />
        </button>
      ))}
    </div>
  );
}

export function SavedScreen() {
  const tt = useT(), favs = useApp(s => s.favs), gifts = useApp(s => s.gifts), recent = useApp(s => s.recent).filter(id => !favs.includes(id)).slice(0, 8);
  useTick(5000);
  return (
    <div className="screen">
      <div className="screen-in">
        <h1 style={{ marginInline: 6 }}>{tt('saved.title')}</h1>
        <button className="secondary buy" onClick={() => openTab('find')}><Icon name="sky" size={18} />{tt('buy.title')}<span className="muted" style={{ fontWeight: 400 }}>· {tt('buy.only')}</span></button>
        {gifts.length > 0 && <>
          <div className="label">{tt('gift.mine')}</div>
          <div className="card list">{gifts.map(g => (
            <button className="item" key={g.gid} onClick={() => push({ name: 'gift', gid: g.gid })}>
              <span className="gold" style={{ display: 'inline-flex', width: 36, justifyContent: 'center' }}><Icon name="sky" size={24} /></span>
              <span className="grow"><span className="t">{g.name}</span><span className="s">{objInfo(g.obj)?.realName}{g.received ? ' · ' + tt('gift.received') : ''}{g.scope === 'public' && !g.received ? ' · ' + tt('pub.badge') : ''}</span></span>
              <Chevron />
            </button>))}</div>
        </>}
        {favs.length ? <Rows ids={favs} /> : (
          <div className="card padded" style={{ alignItems: 'center', textAlign: 'center', padding: 28 }}>
            <span className="gold"><Icon name="heart" size={30} /></span>
            <p className="soft">{tt('saved.empty')}</p>
          </div>
        )}
        {recent.length > 0 && <><div className="label">{tt('saved.recent')}</div><Rows ids={recent} /></>}
      </div>
    </div>
  );
}
