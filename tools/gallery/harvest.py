#!/usr/bin/env python3
"""Step 1 of the photo gallery: ask NASA's Image and Video Library for candidate photos of each object.
Writes candidates.json (metadata only) and thumbs/<nasa_id>.jpg for the contact sheets that a person then picks from.
Only NASA's library is used: its own material is free for commercial use."""
import json, os, re, ssl, sys, time, urllib.parse, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__)); APP = os.path.join(HERE, '..', '..', 'app')
CA = '/root/.ccr/ca-bundle.crt'; CTX = ssl.create_default_context(cafile=CA) if os.path.exists(CA) else None
UA = {'User-Agent': 'content-fetch/1.0'}

def get(url, binary=False):
    for wait in (0, 3, 9):
        time.sleep(wait)
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=30, context=CTX) as r:
                data = r.read(); return data if binary else json.loads(data)
        except Exception as e: err = e
    print('  failed', url[:90], err, file=sys.stderr); return None

def search(term, n=14):
    c = get('https://images-api.nasa.gov/search?' + urllib.parse.urlencode(dict(q=term, media_type='image', page_size=n)))
    return c['collection']['items'] if c else []

# Words that mark a picture that is not a photo of the object itself.
BAD = re.compile(r"artist|concept|illustration|animation|diagram|graph\b|spectrum|spectra|chart|poster|logo|portrait|team|engineer|technician|scientist|press|briefing|launch pad|rollout|model of|simulation|schematic|infographic|crew member|astronaut \w+ \w+ poses", re.I)
# Credits we do not take: not NASA's own, or with terms that are not plainly free for commercial use.
BAD_CREDIT = re.compile(r"©|copyright|courtesy|CXC|SAO\b|Chandra|ESO\b|all rights|used with permission|Getty|Reuters|AP Photo", re.I)

BODIES = {
  'sun': ['Sun SDO', 'solar flare SDO', 'sunspot'], 'moon': ['Moon Lunar Reconnaissance Orbiter', 'full Moon', 'Moon Apollo orbit'],
  'planet:mercury': ['Mercury MESSENGER'], 'planet:venus': ['Venus Magellan', 'Venus Mariner 10'], 'planet:mars': ['Mars Viking globe', 'Mars Hubble', 'Mars Valles Marineris'],
  'planet:jupiter': ['Jupiter Juno', 'Jupiter Great Red Spot', 'Jupiter Hubble'], 'planet:saturn': ['Saturn Cassini', 'Saturn rings Cassini'],
  'planet:uranus': ['Uranus Voyager', 'Uranus Webb'], 'planet:neptune': ['Neptune Voyager', 'Neptune Webb'], 'planet:pluto': ['Pluto New Horizons'],
  'sat:25544': ['International Space Station fly around', 'International Space Station Earth'], 'sat:20580': ['Hubble Space Telescope orbit servicing'],
}

def main():
    dsos = json.load(open(os.path.join(APP, 'public/data/dsos.json')))
    jobs = [(k, v, None) for k, v in BODIES.items()]
    for o in dsos:
        names = []
        if o.get('alt'): names.append(o['alt'].replace('´', "'"))
        m = re.fullmatch(r'M(\d+)', o['id'])
        if m: names += ['Messier %s' % m.group(1), 'M%s' % m.group(1)]
        if o.get('ngc'): names.append(o['ngc'])
        if re.match(r'NGC|IC', o['id']): names.append(re.sub(r'^(NGC|IC)', r'\1 ', o['id']))
        names = list(dict.fromkeys(names))
        # the text must name the object: exact designation, not "M3" inside "M31"
        pats = [re.compile(r'(?<![\w-])' + re.escape(n).replace(r'\ ', r'[\s-]?') + r'(?![\w-]*\d)', re.I) for n in names]
        jobs.append(('dso:' + o['id'], names, pats))
    out = {}; os.makedirs(os.path.join(HERE, 'thumbs'), exist_ok=True)
    for oid, terms, pats in jobs:
        seen = {}; 
        for term in terms:
            for it in search(term, 24 if pats is None else 12):
                d = it['data'][0]; nid = d['nasa_id']
                if nid in seen: continue
                title = d.get('title', ''); desc = d.get('description', '') or ''; credit = (d.get('secondary_creator') or d.get('photographer') or '').strip()
                text = title + ' ' + desc[:600]
                if BAD.search(title) or BAD.search(desc[:300]): continue
                if BAD_CREDIT.search(credit) or BAD_CREDIT.search(desc): continue
                if pats is not None and not any(p.search(text) for p in pats): continue
                thumb = next((l['href'] for l in it.get('links', []) if l.get('render') == 'image'), None)
                if not thumb: continue
                seen[nid] = dict(id=nid, title=title, credit=credit, center=d.get('center', ''), year=(d.get('date_created') or '')[:4], desc=desc[:400], thumb=thumb, term=term)
            time.sleep(0.35)
        keep = list(seen.values())[: (30 if pats is None else 8)]
        for c in keep:
            f = os.path.join(HERE, 'thumbs', c['id'] + '.jpg')
            if not os.path.exists(f):
                b = get(c['thumb'].replace(' ', '%20'), binary=True)
                if b: open(f, 'wb').write(b)
        if keep: out[oid] = keep
        print(oid, len(keep), flush=True)
        json.dump(out, open(os.path.join(HERE, 'candidates.json'), 'w'), ensure_ascii=False, indent=1)

if __name__ == '__main__': main()
