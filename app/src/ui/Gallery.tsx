// Real photos of an object: a strip of small pictures on its page, and a full-screen viewer to swipe through them.
// The list is content/gallery.json: for each object, the photo files with a short caption and the credit.
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { assetUrl } from '../core/catalog';
import { useT } from '../core/i18n';
import { useApp } from '../core/store';
import type { ObjId } from '../core/types';
import { Icon } from './icons';

export interface GalleryPhoto { f: string; t?: string; cap?: Record<string, string>; credit: string; license: string; source: string; }
let rows: Record<string, GalleryPhoto[]> | null = null, loading: Promise<Record<string, GalleryPhoto[]>> | null = null;
export function loadGallery() {
  loading ??= fetch(assetUrl('content/gallery.json')).then(r => (r.ok ? r.json() : {})).then((o: Record<string, GalleryPhoto[]>) => (rows = o && typeof o === 'object' ? o : {}), () => (rows = {}));
  return loading;
}
export function useGallery(): Record<string, GalleryPhoto[]> {
  const [, bump] = useState(0);
  useEffect(() => { if (!rows) void loadGallery().then(() => bump(n => n + 1)); }, []);
  return rows ?? {};
}

function Viewer({ photos, start, onClose }: { photos: GalleryPhoto[]; start: number; onClose: () => void }) {
  const tt = useT(), lang = useApp(s => s.lang), rail = useRef<HTMLDivElement>(null), [at, setAt] = useState(start);
  useEffect(() => { const el = rail.current; if (el) el.scrollLeft = el.clientWidth * start * (getComputedStyle(el).direction === 'rtl' ? -1 : 1); }, [start]);
  useEffect(() => { const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); }; window.addEventListener('keydown', key); return () => window.removeEventListener('keydown', key); }, [onClose]);
  const onScroll = () => { const el = rail.current; if (el && el.clientWidth) setAt(Math.round(Math.abs(el.scrollLeft) / el.clientWidth)); };
  const cap = photos[at]?.cap?.[lang] ?? photos[at]?.cap?.en ?? '';
  return (
    <div className="lightbox" role="dialog" aria-modal="true" aria-label={tt('gal.title')}>
      <div className="lb-rail" ref={rail} onScroll={onScroll}>
        {photos.map((p, i) => <div className="lb-slide" key={p.f} onClick={onClose}><img src={assetUrl('content/' + p.f)} alt={p.cap?.[lang] ?? ''} loading={Math.abs(i - start) < 2 ? 'eager' : 'lazy'} onClick={e => e.stopPropagation()} /></div>)}
      </div>
      <button className="round glass lb-close" aria-label={tt('gal.close')} onClick={onClose}><Icon name="close" size={20} /></button>
      <div className="lb-foot">{cap && <p>{cap}</p>}<span className="num" dir="ltr">{at + 1} / {photos.length}</span></div>
    </div>
  );
}

/** The strip on an object's page. Nothing at all when the object has no photos. */
export function GalleryStrip({ id }: { id: ObjId }) {
  const tt = useT(), lang = useApp(s => s.lang), photos = useGallery()[id], [open, setOpen] = useState<number | null>(null);
  if (!photos?.length) return null;
  return (
    <>
      <h2>{tt('gal.title')}</h2>
      <div className="galstrip">
        {photos.map((p, i) => <button key={p.f} onClick={() => setOpen(i)} aria-label={p.cap?.[lang] ?? tt('gal.photo', { n: i + 1 })}><img src={assetUrl('content/' + (p.t ?? p.f))} alt="" loading="lazy" /></button>)}
      </div>
      {/* on the body itself: inside the scrolling screen a fixed layer would scroll away with the page */}
      {open !== null && createPortal(<Viewer photos={photos} start={open} onClose={() => setOpen(null)} />, document.body)}
    </>
  );
}
