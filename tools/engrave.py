#!/usr/bin/env python3
"""Turns scans of Urania's Mirror (1824, public domain) into constellation figures for the app.

For every (scan, constellation) pair in JOBS it
  1. separates engraved ink from paper and finds the hand-coloured figure,
  2. finds the printed star symbols and matches them to the real star catalogue (a small "plate solve"),
     which gives the mapping between picture pixels and sky coordinates,
  3. writes a texture (R = ink lines, G = figure body, B = soft body for glow) plus a preview picture,
  4. records three pixel↔sky anchor points in app/public/data/figures.json.

Scans go in tools/.cache/urania/<name>.jpg (1280 px wide thumbnails from Wikimedia Commons).
Needs: pip install opencv-python-headless numpy.   Usage: python3 tools/engrave.py [--debug]
"""
import itertools
import json
import os
import sys

import cv2
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
APP = os.path.join(HERE, '..', 'app', 'public')
SCANS = os.environ.get('URANIA_DIR', os.path.join(HERE, '.cache', 'urania'))
OUT_DIR = os.path.join(APP, 'art2')
DEBUG = '--debug' in sys.argv

# scan file -> constellations drawn on that card
JOBS = {
    'ursa': ['UMa'], 'orion': ['Ori'], 'leo': ['Leo', 'LMi'], 'taurus': ['Tau'], 'gemini': ['Gem'], 'scorpius': ['Sco'],
    'pegasus': ['Peg', 'Equ'], 'cygnus': ['Cyg', 'Lyr', 'Lac', 'Vul'], 'andromeda': ['And', 'Tri'],
}

# Hand-read positions (scan pixels) of a few labelled stars, for cards where automatic matching is unreliable
# (big constellations whose fur texture confuses the star detector). {constellation: [(HIP, x, y), ...]}
HINTS = {
    'UMa': [(54061, 666, 276), (53910, 664, 374), (58001, 535, 422), (59774, 509, 361), (62956, 415, 371), (67301, 200, 471)],
}

stars = json.load(open(os.path.join(APP, 'data', 'stars.json')))['data']
names = json.load(open(os.path.join(APP, 'data', 'starnames.json')))
CAT = {}
for i in range(0, len(stars), 5):
    ra, dec, mag, _, hip = stars[i:i + 5]
    c = names.get(str(int(hip)), {}).get('c')
    if c:
        CAT.setdefault(c, []).append((ra, dec, mag, int(hip)))


def vec(ra, dec):
    a, d = np.radians(ra), np.radians(dec)
    return np.stack([np.cos(d) * np.cos(a), np.cos(d) * np.sin(a), np.sin(d)], -1)


def tangent_frame(v):
    c = v.mean(0); c /= np.linalg.norm(c)
    pole = np.array([1.0, 0, 0]) if abs(c[2]) > 0.98 else np.array([0, 0, 1.0])
    east = np.cross(pole, c); east /= np.linalg.norm(east)
    return c, east, np.cross(c, east)


def layers(im):
    f = im.astype(np.float32) / 255
    gray = f.max(axis=2)
    paper = cv2.GaussianBlur(cv2.dilate(gray, np.ones((25, 25))), (0, 0), 30)
    ink = np.clip((paper - gray) / np.maximum(paper, 1e-3) * 1.7 - 0.06, 0, 1)
    hsv = cv2.cvtColor(im, cv2.COLOR_BGR2HSV).astype(np.float32)
    sat = np.clip((hsv[:, :, 1] / 255 - 0.16) * 3.2, 0, 1)
    return ink, sat


def star_symbols(ink):
    """Printed stars are solid blobs; thin engraved lines and lettering vanish under an opening."""
    solid = cv2.morphologyEx((ink > 0.55).astype(np.uint8), cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5)))
    n, lab, st, cen = cv2.connectedComponentsWithStats(solid)
    out = []
    for k in range(1, n):
        x, y, w, h, area = st[k]
        if 45 <= area <= 1400 and 0.55 < w / max(h, 1) < 1.8 and area / (w * h) > 0.3:
            out.append((cen[k][0], cen[k][1], area, k))
    out.sort(key=lambda t: -t[2])
    return out, lab


def solve(det, cat_xy, width, height):
    """Similarity transform from tangent-plane star positions to image pixels, found by voting.

    The cards show the sky as seen from Earth with north up and east to the left, so the transform is close to a
    half-turn (x = -xi, y = -eta) with a modest tilt; that prior, a requirement that the stars spread over a good
    part of the card, and one-to-one matching keep dense fur texture from producing false solutions."""
    zd = np.array([complex(d[0], d[1]) for d in det]); zc = cat_xy[:, 0] + 1j * cat_xy[:, 1]
    span = np.abs(zc[:, None] - zc[None, :]).max()
    smin, smax, tol = 0.30 * width / span, 1.5 * width / span, 0.020 * width
    best = (0, None, False)
    md, mc = min(30, len(zd)), min(8, len(zc))
    for i, j in itertools.permutations(range(md), 2):
        dd = zd[i] - zd[j]
        for a, b in itertools.permutations(range(mc), 2):
            A = dd / (zc[a] - zc[b])
            if not smin < abs(A) < smax or abs(np.angle(-A)) > np.radians(60):
                continue
            pred = A * zc + (zd[i] - A * zc[a])
            inside = (pred.real > 0) & (pred.real < width) & (pred.imag > 0) & (pred.imag < height)
            if inside.mean() < 0.7 or np.sqrt(np.ptp(pred.real) * np.ptp(pred.imag) / (width * height)) < 0.33:
                continue
            dist = np.abs(pred[:, None] - zd[None, :]); near = dist.argmin(1); hit = dist.min(1) < tol
            score = len(set(near[hit]))                      # each printed star may confirm only one catalogue star
            score += 0.5 * hit[:mc].sum()                    # bright stars matter more
            if score > best[0]:
                best = (score, (A, zd[i] - A * zc[a]), False)
    return best


def refine(det, cat_xy, A, B, mirror, width, M0=None):
    """Least-squares affine on the matched pairs, iterated with a shrinking tolerance."""
    zd = np.array([[d[0], d[1]] for d in det]); src = cat_xy.copy()
    if mirror:
        src = src * [1, -1]
    M = M0 if M0 is not None else np.array([[A.real, -A.imag, B.real], [A.imag, A.real, B.imag]])
    for tol in (0.025, 0.016, 0.011):
        pred = src @ M[:, :2].T + M[:, 2]
        d = np.linalg.norm(pred[:, None] - zd[None], axis=2); j = d.argmin(1); ok = d.min(1) < tol * width
        if ok.sum() < 4:
            break
        X = np.hstack([src[ok], np.ones((ok.sum(), 1))]); M = np.linalg.lstsq(X, zd[j[ok]], rcond=None)[0].T
    pred = src @ M[:, :2].T + M[:, 2]; d = np.linalg.norm(pred[:, None] - zd[None], axis=2)
    return M, d.min(1) < 0.011 * width, pred


def process(scan, cons, figures):
    path = os.path.join(SCANS, scan + '.jpg')
    if not os.path.exists(path):
        print(f'{scan}: scan not downloaded yet'); return
    im = cv2.imread(path); h, w = im.shape[:2]
    ink, sat = layers(im)
    det, lab = star_symbols(ink)
    painted = (cv2.GaussianBlur(sat, (0, 0), 4) > 0.35) | (cv2.GaussianBlur(ink, (0, 0), 7) > 0.17)
    painted = painted.astype(np.uint8); edge = int(0.035 * w)
    painted[:edge] = 0; painted[-edge:] = 0; painted[:, :edge] = 0; painted[:, -edge:] = 0   # printed frame and title strip
    tinted = cv2.morphologyEx(painted, cv2.MORPH_CLOSE, np.ones((15, 15), np.uint8))
    n, comp, st, _ = cv2.connectedComponentsWithStats(tinted)
    for con in cons:
        cs = sorted(CAT.get(con, []), key=lambda s: s[2])
        if len(cs) < 4 or len(det) < 4:
            print(f'{scan}/{con}: too few stars'); continue
        v = vec(np.array([s[0] for s in cs]), np.array([s[1] for s in cs])); c, east, north = tangent_frame(v)
        k = 1 / (v @ c); xy = np.stack([(v @ east) * k, (v @ north) * k], 1)
        if con in HINTS:
            # Snap each hand-read position to the nearest detected symbol, fit an affine map, then let all stars refine it.
            dxy0 = np.array([[d[0], d[1]] for d in det]); src, dst = [], []
            for hip, hx, hy in HINTS[con]:
                idx = [i for i, st_ in enumerate(cs) if st_[3] == hip]
                if not idx: continue
                dd = np.linalg.norm(dxy0 - [hx, hy], axis=1); j = dd.argmin()
                src.append(xy[idx[0]]); dst.append(dxy0[j] if dd[j] < 0.02 * w else [hx, hy])
            X = np.hstack([np.array(src), np.ones((len(src), 1))]); M0 = np.linalg.lstsq(X, np.array(dst), rcond=None)[0].T
            mirror = False; M, ok, pred = refine(det, xy, 0, 0, False, w, M0)
        else:
            score, sol, mirror = solve(det, xy, w, h)
            if sol is None or score < max(7, 0.2 * len(cs)):
                print(f'{scan}/{con}: no reliable star match (best score {score:.1f} for {len(cs)} stars)'); continue
            M, ok, pred = refine(det, xy, sol[0], sol[1], mirror, w)
        # The figure: every painted or densely engraved region that overlaps the area spanned by the matched stars.
        # (Colour alone misses pale skin; ink density alone misses flat washes. Lettering is too sparse to pass.)
        hull = np.zeros((h, w), np.uint8); pts = pred[ok].astype(np.int32)
        cv2.fillConvexPoly(hull, cv2.convexHull(pts), 1); hull = cv2.dilate(hull, np.ones((int(0.09 * w) | 1,) * 2, np.uint8))
        m = np.zeros((h, w), np.uint8)
        for cid in range(1, n):
            part = comp == cid
            if st[cid][2] > 0.97 * w and st[cid][3] > 0.97 * h: continue    # anything as large as the whole card is its frame
            inter = int(hull[part].sum())
            if st[cid][4] > 0.004 * w * h and (inter > 0.35 * st[cid][4] or inter > 0.12 * hull.sum()): m[part] = 1
        if not m.any():
            print(f'{scan}/{con}: matched stars but found no figure'); continue
        x, y, bw, bh = cv2.boundingRect(m); pad = 26
        x0, y0, x1, y1 = max(0, x - pad), max(0, y - pad), min(w, x + bw + pad), min(h, y + bh + pad)
        grow = cv2.dilate(m, np.ones((13, 13), np.uint8))
        lines = ink * cv2.GaussianBlur(grow.astype(np.float32), (0, 0), 5)
        # Remove the printed star symbols: the app draws the real stars there.
        sym = np.zeros((h, w), np.float32); dxy = np.array([[d[0], d[1]] for d in det])
        matched = set(np.linalg.norm(pred[ok][:, None] - dxy[None], axis=2).argmin(1).tolist())
        for k, d in enumerate(det):
            if k in matched or d[2] >= 60: cv2.circle(sym, (int(round(d[0])), int(round(d[1]))), int(4 + np.sqrt(d[2]) * 0.75), 1.0, -1)
        lines = lines * (1 - cv2.GaussianBlur(sym, (0, 0), 1.5))
        # Also drop hollow star symbols and lettering: small, compact, isolated ink shapes. Shading strokes are kept
        # because they are thin and elongated or part of larger connected line-work.
        nb, lb, sb, _ = cv2.connectedComponentsWithStats((lines > 0.3).astype(np.uint8), connectivity=8)
        small = np.zeros((h, w), np.uint8)
        for k in range(1, nb):
            bw2, bh2, ar = sb[k][2], sb[k][3], sb[k][4]
            if max(bw2, bh2) <= 0.028 * w and ar >= 10 and min(bw2, bh2) / max(bw2, bh2) > 0.42: small[lb == k] = 1
        lines = lines * (1 - cv2.GaussianBlur(cv2.dilate(small, np.ones((5, 5), np.uint8)).astype(np.float32), (0, 0), 1.2))
        body = cv2.GaussianBlur(np.maximum(sat, 0.55) * m, (0, 0), 2); soft = cv2.GaussianBlur(m.astype(np.float32), (0, 0), 11)
        tex = (np.clip(np.dstack([soft, body, lines])[y0:y1, x0:x1], 0, 1) * 255).astype(np.uint8)   # BGR order on disk
        s = min(1.0, 900 / max(tex.shape[:2]))
        if s < 1: tex = cv2.resize(tex, (round(tex.shape[1] * s), round(tex.shape[0] * s)), interpolation=cv2.INTER_AREA)
        os.makedirs(OUT_DIR, exist_ok=True)
        cv2.imwrite(os.path.join(OUT_DIR, con + '.jpg'), tex, [cv2.IMWRITE_JPEG_QUALITY, 86, cv2.IMWRITE_JPEG_SAMPLING_FACTOR, cv2.IMWRITE_JPEG_SAMPLING_FACTOR_444])
        # Preview used as the header picture on the constellation's page.
        t = tex.astype(np.float32) / 255; H, W = t.shape[:2]
        pv = np.zeros((H, W, 3), np.float32); pv[:] = (0.094, 0.035, 0.024)
        pv += np.array([1.0, 0.50, 0.36]) * t[:, :, 1:2] * 0.30 + np.array([1.0, 0.55, 0.40]) * (t[:, :, 0:1] * (1 - t[:, :, 1:2])) * 0.25
        pv += np.array([1.0, 0.82, 0.58]) * cv2.GaussianBlur(t[:, :, 2], (0, 0), 4)[:, :, None] * 0.5 + np.array([1.0, 0.93, 0.82]) * t[:, :, 2:3]
        cv2.imwrite(os.path.join(OUT_DIR, con + '_p.jpg'), (np.clip(pv, 0, 1) * 255).astype(np.uint8), [cv2.IMWRITE_JPEG_QUALITY, 86])
        # Three anchor points (texture pixels <-> sky), synthesised from the fitted transform.
        Minv = np.linalg.inv(np.vstack([M, [0, 0, 1]]))
        anchors = []
        for px, py in ((x0 + 0.1 * (x1 - x0), y0 + 0.1 * (y1 - y0)), (x1 - 0.1 * (x1 - x0), y0 + 0.15 * (y1 - y0)), (x0 + 0.5 * (x1 - x0), y1 - 0.1 * (y1 - y0))):
            xi, eta, _ = Minv @ [px, py, 1]
            if mirror: eta = -eta
            d = c + xi * east + eta * north; d /= np.linalg.norm(d)
            anchors.append([round((px - x0) * s, 1), round((py - y0) * s, 1), round(float(np.degrees(np.arctan2(d[1], d[0])) % 360), 4), round(float(np.degrees(np.arcsin(d[2]))), 4)])
        figures[con] = {'f': f'art2/{con}.jpg', 'p': f'art2/{con}_p.jpg', 'w': tex.shape[1], 'h': tex.shape[0], 'a': anchors, 'style': 1}
        print(f'{scan}/{con}: matched {int(ok.sum())}/{len(cs)} stars{" (mirrored)" if mirror else ""}, texture {tex.shape[1]}x{tex.shape[0]}')
        if DEBUG:
            dbg = im.copy()
            for d in det: cv2.circle(dbg, (int(d[0]), int(d[1])), 9, (0, 160, 0), 1)
            for p, good in zip(pred, ok): cv2.drawMarker(dbg, (int(p[0]), int(p[1])), (0, 0, 255) if good else (255, 0, 0), cv2.MARKER_CROSS, 16, 2)
            cv2.rectangle(dbg, (x0, y0), (x1, y1), (255, 0, 255), 2)
            cv2.imwrite(os.path.join(SCANS, f'debug_{con}.jpg'), dbg)


if __name__ == '__main__':
    fig_path = os.path.join(APP, 'data', 'figures.json')
    figures = json.load(open(fig_path)) if os.path.exists(fig_path) else {}
    for scan, cons in JOBS.items():
        process(scan, cons, figures)
    json.dump(figures, open(fig_path, 'w'), separators=(',', ':'))
    print('figures:', ' '.join(sorted(figures)))
