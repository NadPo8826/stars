// About Starloom: every credit and licence of the app in one place. The sources of the data, the maps and models,
// the texts, each photo with its author and licence, and the software the app is built with.
import { useEffect, useState } from 'react';
import { getObj, nameOf } from '../core/catalog';
import { useT } from '../core/i18n';
import type { StringKey } from '../core/i18n/en';
import { pop, useApp } from '../core/store';
import { BackButton } from './common';
import { useGallery } from './Gallery';
import { allPhotoCredits, loadPhotos, type PhotoCredit } from './Pictures';

const SECTIONS: { title: StringKey; lines: StringKey[] }[] = [
  { title: 'about.data', lines: ['about.stars', 'about.space', 'about.calc', 'about.sats', 'about.small', 'about.weather'] },
  { title: 'about.art', lines: ['about.maps', 'about.milky', 'about.figures', 'about.models'] },
  { title: 'about.text', lines: ['about.own', 'about.wiki'] },
];

export function AboutScreen() {
  const tt = useT(), lang = useApp(s => s.lang), cat = useApp(s => s.catalog), [rows, setRows] = useState<PhotoCredit[]>(allPhotoCredits()), gallery = useGallery();
  useEffect(() => { let live = true; void loadPhotos().then(() => live && setRows(allPhotoCredits())); return () => { live = false; }; }, []);
  const title = (id: string) => (cat ? nameOf(getObj(cat, id), lang) : '') || id;
  return (
    <div className="screen solid">
      <div className="screen-in tight">
        <div className="head"><BackButton onClick={pop} /><h1>{tt('about.title')}</h1></div>
        <p className="muted" style={{ marginInline: 6, lineHeight: 1.5 }}>{tt('about.intro')}</p>
        {SECTIONS.map(s => (
          <div key={s.title}>
            <div className="label" role="heading" aria-level={2}>{tt(s.title)}</div>
            <div className="card about">{s.lines.map(k => <p key={k}>{tt(k)}</p>)}</div>
          </div>
        ))}
        <div className="label" role="heading" aria-level={2}>{tt('about.photos')}</div>
        <div className="card about">
          <p>{tt('about.photosNote')}</p>
          {rows.map(r => (
            <p key={r.id} className="ph">
              <b>{title(r.id)}</b>
              <span dir="auto">{[r.artist, r.license].filter(Boolean).join(' · ')}</span>
              {r.source && <a href={r.source} target="_blank" rel="noreferrer">{tt('about.source')}</a>}
            </p>
          ))}
        </div>
        {Object.keys(gallery).length > 0 && <>
          <div className="label" role="heading" aria-level={2}>{tt('about.gallery')}</div>
          <div className="card about">
            <p>{tt('about.galleryNote')}</p>
            {Object.entries(gallery).map(([id, photos]) => (
              <p key={id} className="ph">
                <b>{title(id)}</b>
                {photos.map((p, i) => <span key={p.f} dir="auto">{i + 1}. {p.credit} · {p.license} <a href={p.source} target="_blank" rel="noreferrer">{tt('about.source')}</a></span>)}
              </p>
            ))}
          </div>
        </>}
        <div className="label" role="heading" aria-level={2}>{tt('about.software')}</div>
        <div className="card about"><p>{tt('about.code')}</p><p>{tt('about.fonts')}</p></div>
        <p className="credit inset">{tt('about.nasa')}</p>
      </div>
    </div>
  );
}
