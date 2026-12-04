#!/usr/bin/env python3
"""Contact sheets of the photos that were finally taken, to check each one by eye."""
import json, os, sys
from harvest import HERE, APP
from PIL import Image, ImageDraw
out = json.load(open(os.path.join(HERE, 'picked.json'))); rows = list(out.items()); T = 220; PER = 13
for s in range(0, len(rows), PER):
    part = rows[s:s + PER]; img = Image.new('RGB', (80 + 5 * (T + 6), len(part) * (T * 3 // 4 + 6)), (28, 28, 28)); dr = ImageDraw.Draw(img)
    for r, (oid, ps) in enumerate(part):
        y = r * (T * 3 // 4 + 6); dr.text((4, y + 60), oid.split(':')[-1], fill=(255, 255, 255))
        for i, p in enumerate(ps):
            im = Image.open(os.path.join(APP, 'public/content', p['t'])); im.thumbnail((T, T * 3 // 4)); img.paste(im, (80 + i * (T + 6), y)); dr.text((82 + i * (T + 6), y + 2), str(i + 1), fill=(255, 235, 60))
    img.save(os.path.join(HERE, 'sheets', 'proof-%d.jpg' % (s // PER)), quality=82)
print('ok')
