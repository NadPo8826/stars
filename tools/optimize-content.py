#!/usr/bin/env python3
"""Shrinks the bundled encyclopedia photos after tools/fetch-content.mjs has run.

- Constellation pages use the app's own figure drawing as their header, so their Wikipedia
  charts (large white-background PNGs) are dropped.
- Every other photo is re-encoded as a JPEG at most 900 px wide.
- Packs and credits.json are updated to match, and unreferenced files are deleted.

Needs: pip install opencv-python-headless numpy.   Usage: python3 tools/optimize-content.py
"""
import glob
import json
import os

import cv2
import numpy as np

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'app', 'public', 'content')
MAX_W, QUALITY = 900, 80

packs = {p: json.load(open(p, encoding='utf-8')) for p in glob.glob(os.path.join(ROOT, '*', '*.json')) if not p.endswith('lessons.json')}
done = {}   # original file -> (new file, w, h) or None when it could not be converted


def convert(rel):
    if rel in done:
        return done[rel]
    src = os.path.join(ROOT, rel)
    img = cv2.imread(src, cv2.IMREAD_UNCHANGED) if os.path.exists(src) else None
    if img is None:
        done[rel] = None
        return None
    if img.dtype != np.uint8:
        img = (img / 257).astype(np.uint8)
    if img.ndim == 2:
        img = cv2.cvtColor(img, cv2.COLOR_GRAY2BGR)
    elif img.shape[2] == 4:   # flatten transparency onto black
        a = img[:, :, 3:4].astype(np.float32) / 255
        img = (img[:, :, :3].astype(np.float32) * a).astype(np.uint8)
    h, w = img.shape[:2]
    if w > MAX_W:
        img = cv2.resize(img, (MAX_W, round(h * MAX_W / w)), interpolation=cv2.INTER_AREA)
    out = os.path.splitext(rel)[0] + '.jpg'
    tmp = os.path.join(ROOT, out + '.tmp.jpg')
    cv2.imwrite(tmp, img, [cv2.IMWRITE_JPEG_QUALITY, QUALITY])
    os.replace(tmp, os.path.join(ROOT, out))
    done[rel] = (out, img.shape[1], img.shape[0])
    return done[rel]


kept, dropped = set(), 0
for path, pack in packs.items():
    for oid, art in pack.items():
        im = art.get('image')
        if not im:
            continue
        if oid.startswith('con:'):
            art['image'] = None
            dropped += 1
            continue
        res = convert(im['file'])
        if res:
            im['file'], im['w'], im['h'] = res
        kept.add(im['file'])
    json.dump(pack, open(path, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))

cred_path = os.path.join(ROOT, 'credits.json')
if os.path.exists(cred_path):
    credits = []
    for c in json.load(open(cred_path, encoding='utf-8')):
        if c['id'].startswith('con:'):
            continue
        res = done.get(c['file'])
        if res:
            c['file'] = res[0]
        if c['file'] in kept:
            credits.append(c)
    json.dump(credits, open(cred_path, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)

removed = 0
for f in glob.glob(os.path.join(ROOT, 'img', '*')):
    if os.path.relpath(f, ROOT).replace(os.sep, '/') not in kept:
        os.remove(f)
        removed += 1
total = sum(os.path.getsize(f) for f in glob.glob(os.path.join(ROOT, 'img', '*')))
print(f'photos kept {len(kept)}, constellation charts dropped {dropped}, files removed {removed}, img folder {total / 1e6:.1f} MB')
