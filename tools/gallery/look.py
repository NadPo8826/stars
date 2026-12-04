#!/usr/bin/env python3
"""Ad-hoc extra searches for objects the first harvest served badly. Prints the candidates and draws one sheet."""
import json, os, sys, time
from harvest import search, get, BAD, BAD_CREDIT, HERE
from PIL import Image, ImageDraw
Q = json.load(open(sys.argv[1])); out = {}
for oid, terms in Q.items():
    seen = {}
    for term in terms:
        for it in search(term, 10):
            d = it['data'][0]; nid = d['nasa_id']
            if nid in seen: continue
            title = d.get('title', ''); desc = d.get('description', '') or ''; credit = (d.get('secondary_creator') or d.get('photographer') or '').strip()
            if BAD.search(title) or BAD_CREDIT.search(credit) or BAD_CREDIT.search(desc): continue
            thumb = next((l['href'] for l in it.get('links', []) if l.get('render') == 'image'), None)
            if not thumb: continue
            seen[nid] = dict(id=nid, title=title, credit=credit, center=d.get('center', ''), year=(d.get('date_created') or '')[:4], desc=desc[:400], thumb=thumb, term=term)
        time.sleep(0.3)
    out[oid] = list(seen.values())[:12]
    for c in out[oid]:
        f = os.path.join(HERE, 'thumbs', c['id'] + '.jpg')
        if not os.path.exists(f):
            b = get(c['thumb'].replace(' ', '%20'), binary=True)
            if b: open(f, 'wb').write(b)
json.dump(out, open(sys.argv[2], 'w'), ensure_ascii=False, indent=1)
T = 150; rows = list(out.items()); W = 70 + 12 * (T + 4); img = Image.new('RGB', (W, len(rows) * (T + 4)), (28, 28, 28)); dr = ImageDraw.Draw(img)
for r, (oid, cs) in enumerate(rows):
    dr.text((4, r * (T + 4) + 60), oid.replace('dso:', '').replace('planet:', ''), fill=(255, 255, 255))
    for i, c in enumerate(cs):
        print(oid, i, c['id'][:30], '|', c['title'][:62], '|', c['credit'][:34], c['year'])
        try:
            im = Image.open(os.path.join(HERE, 'thumbs', c['id'] + '.jpg')).convert('RGB'); im.thumbnail((T, T))
            img.paste(im, (70 + i * (T + 4), r * (T + 4))); dr.text((72 + i * (T + 4), r * (T + 4) + 2), str(i), fill=(255, 235, 60))
        except Exception as e: pass
img.save(sys.argv[3], quality=80)
