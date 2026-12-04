#!/usr/bin/env python3
"""Step 2 of the photo gallery: download the chosen photos (picks.py), shrink them, and write content/gallery.json."""
import io, json, os, re, sys, urllib.parse
from harvest import get, HERE, APP, BAD_CREDIT
from picks import PICKS
from PIL import Image
Image.MAX_IMAGE_PIXELS = 400_000_000
RAW = os.path.join(HERE, 'raw'); OUT = os.path.join(APP, 'public/content/gallery'); os.makedirs(RAW, exist_ok=True); os.makedirs(OUT, exist_ok=True)
NOT_FREE = re.compile(r'Herschel|Planck|\bESO\b|DSS|NAOJ|Capella|Palomar|\bVLA\b|\bIRAM|MPIA|Schmidt|Eichst|Gill\b', re.I)
cache_f = os.path.join(HERE, 'meta-cache.json'); meta = json.load(open(cache_f)) if os.path.exists(cache_f) else {}

def raw(nid):
    f = os.path.join(RAW, re.sub(r'[^\w.-]', '_', nid) + '.jpg')
    if os.path.exists(f): return f
    man = get('https://images-api.nasa.gov/asset/' + urllib.parse.quote(nid)); hrefs = [i['href'] for i in man['collection']['items']] if man else []
    for suf in ('~large.jpg', '~medium.jpg', '~orig.jpg', '~small.jpg'):
        h = next((x for x in hrefs if x.endswith(suf)), None)
        if not h: continue
        b = get(h.replace('http://', 'https://').replace(' ', '%20'), binary=True)
        if b and len(b) > 4000: open(f, 'wb').write(b); return f
    return None

def save(im, path, side, q, limit=None):
    # Star fields and fine dust compress badly, so a photo that comes out heavy is saved again a little rougher.
    for side, q in ((side, q), (side, q - 8), (side, q - 14), (int(side * 0.86), q - 14), (int(side * 0.75), q - 16)):
        small = im.copy(); small.thumbnail((side, side), Image.LANCZOS); small.save(path, 'JPEG', quality=q, optimize=True, progressive=True)
        if not limit or os.path.getsize(path) <= limit: break
    return small.size

def main():
    out = {}; bad = []
    for oid, rows in PICKS.items():
        slug = oid.split(':')[-1].lower(); got = []
        for nid, he, en, credit in rows:
            if len(got) >= (4 if oid.startswith('dso:') else 7): break   # more for the Sun, the Moon and the planets, a few for the rest
            if nid not in meta:
                c = get('https://images-api.nasa.gov/search?' + urllib.parse.urlencode(dict(nasa_id=nid))); its = c['collection']['items'] if c else []
                if its: meta[nid] = its[0]['data'][0]
            d = meta.get(nid)
            if not d: bad.append((oid, nid, 'no record')); continue
            credit = credit or re.sub(r'\s+', ' ', (d.get('secondary_creator') or d.get('photographer') or '')).strip().rstrip('<;, ')
            credit = re.sub(r'\bNNASA', 'NASA', credit).replace(' /', '/').replace('/ ', '/')
            if not credit or BAD_CREDIT.search(credit) or NOT_FREE.search(credit): bad.append((oid, nid, 'credit: ' + credit)); continue
            f = raw(nid)
            if not f: bad.append((oid, nid, 'no file')); continue
            try: im = Image.open(f).convert('RGB')
            except Exception as e: bad.append((oid, nid, 'unreadable')); continue
            n = len(got) + 1; name = f'gallery/{slug}-{n}.jpg'; thumb = f'gallery/{slug}-{n}.t.jpg'
            w, h = save(im, os.path.join(OUT, f'{slug}-{n}.jpg'), 960, 62, 62_000); save(im, os.path.join(OUT, f'{slug}-{n}.t.jpg'), 264, 58)
            got.append(dict(f=name, t=thumb, w=w, h=h, cap=dict(he=he, en=en), credit=credit, license='CC BY 4.0' if re.search(r'\bESA\b', credit) else 'Public domain',
                            source='https://images.nasa.gov/details/' + urllib.parse.quote(nid), _id=nid))
        if got: out[oid] = got
        print(oid, len(got), flush=True)
    json.dump(meta, open(cache_f, 'w'))
    json.dump(out, open(os.path.join(HERE, 'picked.json'), 'w'), ensure_ascii=False, indent=1)
    pub = {k: [{a: b for a, b in p.items() if a != '_id'} for p in v] for k, v in out.items()}
    json.dump(pub, open(os.path.join(APP, 'public/content/gallery.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
    for b in bad: print('SKIPPED', *b)
    print(len(out), 'objects,', sum(len(v) for v in out.values()), 'photos')

if __name__ == '__main__': main()
