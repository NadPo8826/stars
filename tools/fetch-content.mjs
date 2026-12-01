#!/usr/bin/env node
/**
 * Nocturne — encyclopedia content pipeline.
 *
 * Bundles Wikipedia articles (plain text) + one lead image per sky object so the
 * app works offline, and writes a title index so everything else can be fetched
 * live.
 *
 *   node tools/fetch-content.mjs --langs en,he
 *
 * Options
 *   --langs a,b,c      languages to build packs for (default: en,he). English is
 *                      always used as the pivot for resolving titles; every other
 *                      language is reached through enwiki langlinks, so adding a
 *                      language is just another code here (plus, optionally, an
 *                      entry in BOILERPLATE_SECTIONS below).
 *   --refresh          ignore the on-disk cache and refetch everything
 *   --no-images        skip image download (packs get "image": null)
 *   --verbose          log every rate-limit wait
 *
 * No npm dependencies: Node >= 22.21 built-ins only. Raw API responses and
 * downloaded images are cached under tools/.cache/, so reruns are fast and do
 * not hit the network again.
 *
 * Network manners: one request at a time per host (at most three hosts in
 * flight), a pause between requests, and 429 / 5xx answers are retried after
 * the server's Retry-After (or an exponential back-off). Anonymous clients get
 * only a handful of API calls per minute, so a cold run takes a long time —
 * it can be interrupted and restarted, the cache keeps what was fetched.
 *
 * Outputs (app/public/content/):
 *   <lang>/{solar,stars,constellations,dsos}.json   bundled articles
 *   img/<slug>.<ext>                                lead images (shared by all languages)
 *   wiki-titles.json   id -> { en, he, … } for the core set + all Messier + named stars <= mag 4.5
 *   facts.json         core stars: numbers parsed from the enwiki Starbox templates
 *   credits.json       image attribution
 */

import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';

// ───────────────────────────── configuration ─────────────────────────────

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const DATA_DIR = path.join(ROOT, 'data');
const CACHE_DIR = path.join(HERE, '.cache');
const OUT_DIR = path.join(ROOT, 'app', 'public', 'content');
const IMG_DIR = path.join(OUT_DIR, 'img');

const USER_AGENT = 'NocturneStarApp/0.1 (content build script)';
const MIN_GAP_MS = 500; // pause between two requests to the same host
const MAX_IN_FLIGHT = 3; // requests in flight across all hosts
const BASE_BACKOFF_MS = 2500;
const MAX_TRIES = 8; // network errors / 5xx per request
const MAX_RATE_LIMIT_WAITS = 60; // 429s per request (each one waits for Retry-After)

const GROUPS = ['solar', 'stars', 'constellations', 'dsos'];
const ARTICLE_CHAR_CAP = 30000;
const SUMMARY_PARAGRAPHS = 3;

/**
 * Wikimedia only serves a fixed ladder of thumbnail widths; any other width
 * (including 1000) is answered with HTTP 400. We ask for the step closest to
 * the 1000 px we would like.
 */
const THUMB_WIDTH = 960;
/** The API hands out thumbnail URLs on thumb.wikimedia.org; the same paths are served by upload.wikimedia.org. */
const THUMB_HOST_REWRITE = { 'thumb.wikimedia.org': 'upload.wikimedia.org' };

const STAR_CORE_MAG = 2.6; // named stars at least this bright are bundled
const STAR_TITLES_MAG = 4.5; // named stars at least this bright get a wiki-titles entry
// Bundled regardless of magnitude: Polaris, Mizar, Alcor, Algol, Mira, Albireo, Alcyone, Thuban.
const EXTRA_CORE_STARS = [11767, 65378, 65477, 14576, 10826, 95947, 17702, 68756];
const CORE_DSOS = [1, 3, 4, 5, 8, 11, 13, 16, 17, 20, 22, 27, 31, 33, 35, 37, 42, 44, 45, 51, 57, 63, 64, 81, 82, 83, 87, 97, 101, 104];

/**
 * Section headings that are dropped together with everything nested under them.
 * Per language; a language without an entry falls back to the English list.
 */
const BOILERPLATE_SECTIONS = {
  en: [
    'References', 'Notes', 'Footnotes', 'Citations', 'See also', 'External links', 'Further reading',
    'Bibliography', 'Sources', 'Gallery', 'Explanatory notes',
  ],
  he: ['ראו גם', 'קישורים חיצוניים', 'הערות שוליים', 'לקריאה נוספת', 'ביאורים', 'גלריה', 'מקורות'],
};

/** Optional per-language sanity check on a fetched article (is it really in that language?). */
const SCRIPT_CHECK = {
  he: /[א-ת]/,
};

const SOLAR = [
  { id: 'sun', candidates: ['Sun'], lead: /\bstar\b/i },
  { id: 'moon', candidates: ['Moon'], lead: /natural satellite/i },
  ...['Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune'].map((n) => ({
    id: `planet:${n.toLowerCase()}`,
    candidates: [`${n} (planet)`, n],
    lead: /\bplanet\b/i,
  })),
];

/** Fixes for the constellation table in data/constellations.json (names as Wikipedia spells them). */
const CONSTELLATION_FIX = {
  Ser: { name: 'Serpens' },
  CrA: { name: 'Corona Australis', gen: 'Coronae Australis' },
  Cru: { gen: 'Crucis' },
};

const GREEK = {
  α: 'Alpha', β: 'Beta', γ: 'Gamma', δ: 'Delta', ε: 'Epsilon', ζ: 'Zeta', η: 'Eta', θ: 'Theta',
  ι: 'Iota', κ: 'Kappa', λ: 'Lambda', μ: 'Mu', ν: 'Nu', ξ: 'Xi', ο: 'Omicron', π: 'Pi', ρ: 'Rho',
  σ: 'Sigma', τ: 'Tau', υ: 'Upsilon', φ: 'Phi', χ: 'Chi', ψ: 'Psi', ω: 'Omega',
};

/** enwiki categories used to recognise disambiguation-like pages and star articles. */
const CAT_DISAMBIG = ['Category:All disambiguation pages', 'Category:All set index articles'];

const ID_PATTERN = /^(sun|moon|planet:(mercury|venus|mars|jupiter|saturn|uranus|neptune)|star:\d+|con:[A-Za-z]{3}|dso:M\d{1,3})$/;

let OPTS = { langs: ['en', 'he'], refresh: false, images: true };

// ───────────────────────────── small helpers ─────────────────────────────

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sha1 = (s) => crypto.createHash('sha1').update(s).digest('hex');
const log = (...a) => console.log(...a);
const fold = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const slugOf = (id) => id.replace(/:/g, '-');

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

async function writeAtomic(file, data) {
  await fsp.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  await fsp.writeFile(tmp, data);
  await fsp.rename(tmp, file);
}

/** Compact JSON with one top-level entry per line (small on disk, still diffable). */
function stringifyByEntry(value) {
  if (Array.isArray(value)) return `[\n${value.map((v) => JSON.stringify(v)).join(',\n')}\n]\n`;
  const rows = Object.entries(value).map(([k, v]) => `${JSON.stringify(k)}:${JSON.stringify(v)}`);
  return `{\n${rows.join(',\n')}\n}\n`;
}

/** Split titles into batches the API accepts (<= max titles, bounded URL length). */
function titleBatches(titles, max = 50, maxEncoded = 3500) {
  const out = [];
  let cur = [];
  let len = 0;
  for (const t of titles) {
    const l = encodeURIComponent(t).length + 3;
    if (cur.length && (cur.length >= max || len + l > maxEncoded)) {
      out.push(cur);
      cur = [];
      len = 0;
    }
    cur.push(t);
    len += l;
  }
  if (cur.length) out.push(cur);
  return out;
}

function wikiUrl(lang, title) {
  return `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`;
}

// ───────────────────────────── HTTP + cache ─────────────────────────────

const net = { hosts: new Map(), inFlight: 0, waiters: [], requests: 0, retries: 0, rateLimited: 0, cacheHits: 0 };

function hostState(host) {
  if (!net.hosts.has(host)) net.hosts.set(host, { tail: Promise.resolve(), nextAt: 0, pausedUntil: 0 });
  return net.hosts.get(host);
}

/** Runs fn with the host's turn: one request per host at a time, spaced out, at most MAX_IN_FLIGHT overall. */
async function withSlot(host, fn) {
  const h = hostState(host);
  let release;
  const prev = h.tail;
  h.tail = new Promise((r) => (release = r));
  await prev;
  try {
    for (let wait; (wait = Math.max(h.nextAt, h.pausedUntil) - Date.now()) > 0; ) await sleep(wait);
    while (net.inFlight >= MAX_IN_FLIGHT) await new Promise((r) => net.waiters.push(r));
    net.inFlight++;
    try {
      return await fn(h);
    } finally {
      net.inFlight--;
      h.nextAt = Date.now() + MIN_GAP_MS;
      net.waiters.shift()?.();
    }
  } finally {
    release();
  }
}

/**
 * GET with retries: 429 waits for Retry-After, 5xx and network errors back off
 * exponentially. Any other 4xx is fatal.
 */
async function httpGet(url, { binary = false } = {}) {
  const host = new URL(url).hostname;
  let errors = 0;
  let limited = 0;
  let last = '';
  while (errors < MAX_TRIES && limited < MAX_RATE_LIMIT_WAITS) {
    const backoff = Math.min(120_000, BASE_BACKOFF_MS * 2 ** errors) + Math.random() * 500;
    try {
      const out = await withSlot(host, async (h) => {
        net.requests++;
        const res = await fetch(url, {
          headers: { 'User-Agent': USER_AGENT },
          signal: AbortSignal.timeout(90_000),
        });
        if (res.status === 429 || res.status >= 500) {
          const ra = Number(res.headers.get('retry-after'));
          await res.arrayBuffer().catch(() => {});
          const wait = (ra > 0 ? Math.min(ra, 600) * 1000 : backoff) + 500 + Math.random() * 1000;
          h.pausedUntil = Math.max(h.pausedUntil, Date.now() + wait);
          return { retry: res.status, wait };
        }
        if (!res.ok) {
          await res.arrayBuffer().catch(() => {});
          const e = new Error(`HTTP ${res.status}`);
          e.fatal = true;
          e.status = res.status;
          throw e;
        }
        return {
          body: binary ? Buffer.from(await res.arrayBuffer()) : await res.text(),
          type: res.headers.get('content-type') ?? '',
        };
      });
      if (!out.retry) return out;
      last = `HTTP ${out.retry}`;
      if (out.retry === 429) {
        limited++;
        net.rateLimited++;
        if (OPTS.verbose) log(`  ${host}: rate limited, waiting ${Math.round(out.wait / 1000)}s`);
      } else errors++;
    } catch (e) {
      if (e.fatal) throw e;
      errors++;
      last = `${e.message}${e.cause ? ` (${e.cause.message})` : ''}`;
      const h = hostState(host);
      h.pausedUntil = Math.max(h.pausedUntil, Date.now() + backoff);
    }
    net.retries++;
  }
  throw new Error(`giving up (${last}) — ${url}`);
}

function cacheFile(kind, key, ext) {
  const h = sha1(key);
  return path.join(CACHE_DIR, kind, h.slice(0, 2), `${h}${ext}`);
}

/** One MediaWiki API call (GET), cached on disk by full URL. */
async function api(lang, params) {
  const all = { format: 'json', formatversion: '2', maxlag: '5', ...params };
  const q = new URLSearchParams();
  for (const k of Object.keys(all).sort()) q.set(k, String(all[k]));
  const url = `https://${lang}.wikipedia.org/w/api.php?${q}`;
  const file = cacheFile(`api/${lang}`, url, '.json');
  if (!OPTS.refresh) {
    try {
      const cached = JSON.parse(await fsp.readFile(file, 'utf8'));
      net.cacheHits++;
      return cached.body;
    } catch {
      /* not cached */
    }
  }
  for (let attempt = 0; ; attempt++) {
    const { body } = await httpGet(url);
    let json;
    try {
      json = JSON.parse(body);
    } catch {
      throw new Error(`non-JSON API response from ${url}`);
    }
    if (json.error) {
      if (['maxlag', 'ratelimited', 'readonly'].includes(json.error.code) && attempt < MAX_TRIES) {
        net.retries++;
        await sleep(5000 * (attempt + 1));
        continue;
      }
      throw new Error(`API error ${json.error.code}: ${json.error.info} — ${url}`);
    }
    await writeAtomic(file, JSON.stringify({ url, fetchedAt: new Date().toISOString(), body: json }));
    return json;
  }
}

/**
 * action=query with continuation followed and pages merged.
 * Returns { pages: Map(title -> page), resolve(inputTitle) -> { title, fragment, page } }.
 */
async function query(lang, params, { follow = true } = {}) {
  const pages = new Map();
  const normalized = new Map();
  const redirects = new Map();
  let cont = {};
  for (let guard = 0; guard < 100; guard++) {
    const json = await api(lang, { action: 'query', ...params, ...cont });
    const q = json.query ?? {};
    for (const n of q.normalized ?? []) normalized.set(n.from, n.to);
    for (const r of q.redirects ?? []) redirects.set(r.from, { to: r.to, fragment: r.tofragment ?? null });
    for (const p of q.pages ?? []) {
      const prev = pages.get(p.title);
      if (!prev) {
        pages.set(p.title, p);
        continue;
      }
      for (const [k, v] of Object.entries(p)) {
        if (Array.isArray(v) && Array.isArray(prev[k])) prev[k].push(...v);
        else if (prev[k] === undefined) prev[k] = v;
      }
    }
    if (!follow || !json.continue) break;
    cont = json.continue;
  }
  const resolve = (input) => {
    let title = normalized.get(input) ?? input;
    let fragment = null;
    for (let i = 0; i < 5 && redirects.has(title); i++) {
      const r = redirects.get(title);
      fragment = r.fragment;
      title = r.to;
    }
    return { title, fragment, page: pages.get(title) };
  };
  return { pages, resolve };
}

// ───────────────────────────── object catalogue ─────────────────────────────

function loadConstellations() {
  const gj = readJson(path.join(DATA_DIR, 'constellations.json'));
  const byAbbr = new Map();
  for (const f of gj.features) {
    if (byAbbr.has(f.id)) continue; // Serpens appears twice (Caput / Cauda)
    const fix = CONSTELLATION_FIX[f.id] ?? {};
    byAbbr.set(f.id, { abbr: f.id, name: fix.name ?? f.properties.name, gen: fix.gen ?? f.properties.gen });
  }
  return byAbbr;
}

/** Build the list of objects: core ones get a bundled article, the rest only a wiki-titles entry. */
function buildCatalogue() {
  const objects = [];
  const constellations = loadConstellations();

  for (const s of SOLAR) objects.push({ id: s.id, group: 'solar', core: true, kind: 'fixed', candidates: s.candidates, lead: s.lead });

  // stars
  const names = readJson(path.join(DATA_DIR, 'starnames.json'));
  const mags = new Map(readJson(path.join(DATA_DIR, 'stars.8.json')).features.map((f) => [String(f.id), f.properties.mag]));
  const stars = [];
  for (const [hip, s] of Object.entries(names)) {
    const name = (s.name ?? '').trim();
    if (!name) continue;
    const mag = mags.get(hip);
    const hasMag = typeof mag === 'number';
    const core = (hasMag && mag <= STAR_CORE_MAG) || EXTRA_CORE_STARS.includes(Number(hip));
    if (!core && !(hasMag && mag <= STAR_TITLES_MAG)) continue;
    stars.push({ id: `star:${hip}`, group: 'stars', core, kind: 'star', hip: Number(hip), name, mag, star: s, con: constellations.get(s.c) ?? null });
  }
  stars.sort((a, b) => a.hip - b.hip);
  for (const st of stars) st.candidates = starCandidates(st);
  objects.push(...stars);

  // constellations
  for (const c of constellations.values()) {
    objects.push({
      id: `con:${c.abbr}`, group: 'constellations', core: true, kind: 'fixed',
      candidates: [`${c.name} (constellation)`, c.name],
      lead: /constellation/i,
    });
  }

  // Messier objects
  const messier = readJson(path.join(DATA_DIR, 'messier.json'));
  for (const f of messier.features) {
    const n = Number(String(f.id).replace(/^M/, ''));
    const desig = (f.properties.desig ?? '').trim();
    const parts = [`Messier\\s*${n}`, `M\\s?${n}`];
    if (/^(NGC|IC) \d+$/.test(desig)) parts.push(escapeRe(desig));
    objects.push({
      id: `dso:M${n}`, group: 'dsos', core: CORE_DSOS.includes(n), kind: 'fixed',
      candidates: [`Messier ${n}`],
      lead: new RegExp(`(?<![A-Za-z0-9])(${parts.join('|')})(?![0-9])`),
    });
  }
  return objects;
}

/**
 * Candidate enwiki titles for a star, with how much each one proves:
 *   name   proper name ("Castor (star)", "Castor") — may be anything
 *   exact  an unambiguous designation ("Alpha Geminorum", "66 Geminorum", "V761 Centauri")
 *   loose  Bayer letter with its index dropped ("Gamma Andromedae" for γ1 And) — may be a list page
 *   cat    catalogue redirect ("HIP 36850", "HD 60179")
 */
function starCandidates(st) {
  const out = [];
  const add = (t, kind) => {
    if (t && !out.some((c) => c.t === t)) out.push({ t, kind });
  };
  const s = st.star;
  const gen = st.con?.gen;
  add(`${st.name} (star)`, 'name');
  add(st.name, 'name');
  const m = /^([α-ω])(\d*)$/.exec(s.bayer ?? '');
  if (gen && m && GREEK[m[1]]) {
    if (m[2]) {
      add(`${GREEK[m[1]]}${m[2]} ${gen}`, 'exact');
      add(`${GREEK[m[1]]} ${gen}`, 'loose');
    } else add(`${GREEK[m[1]]} ${gen}`, 'exact');
  }
  if (gen && /^\d+$/.test(s.flam ?? '')) add(`${s.flam} ${gen}`, 'exact');
  const v = /^(V0*\d+|[A-Z]{2})$/.exec(s.var ?? '');
  if (gen && v) add(`${v[1].replace(/^V0+/, 'V')} ${gen}`, 'exact');
  add(`HIP ${st.hip}`, 'cat');
  if (/^HD \d+$/.test(s.hd ?? '')) add(s.hd, 'cat');
  return out;
}

// ───────────────────────────── title resolution ─────────────────────────────

/** Resolve a set of enwiki titles (following redirects) and flag missing / disambiguation pages. */
async function resolveTitles(lang, titles) {
  const out = new Map();
  for (const batch of titleBatches(titles)) {
    const params = { prop: 'pageprops', ppprop: 'disambiguation', redirects: '1', titles: batch.join('|') };
    if (lang === 'en') Object.assign(params, { prop: 'pageprops|categories', clcategories: CAT_DISAMBIG.join('|'), cllimit: 'max' });
    const { resolve } = await query(lang, params);
    for (const t of batch) {
      const r = resolve(t);
      const p = r.page;
      const cats = new Set((p?.categories ?? []).map((c) => c.title));
      out.set(t, {
        title: r.title,
        fragment: r.fragment,
        missing: !p || p.missing === true || p.invalid === true || p.ns !== 0,
        disambig: !!(p?.pageprops && 'disambiguation' in p.pageprops) || CAT_DISAMBIG.some((c) => cats.has(c)),
      });
    }
  }
  return out;
}

/** Lead sections (plain text) for a set of exact page titles. */
async function fetchIntros(lang, titles) {
  const out = new Map();
  for (const batch of titleBatches(titles, 20)) {
    const { pages } = await query(lang, { prop: 'extracts', exintro: '1', explaintext: '1', exlimit: 'max', titles: batch.join('|') });
    for (const t of batch) out.set(t, pages.get(t)?.extract ?? '');
  }
  return out;
}

function usable(r) {
  return r && !r.missing && !r.disambig && !r.fragment;
}

function pickFixed(o, resolved, intros) {
  for (const c of o.candidates) {
    const r = resolved.get(c);
    if (!usable(r)) continue;
    const lead = intros.get(r.title) ?? '';
    if (o.lead.test(lead) || o.lead.test(r.title)) return { title: r.title, how: 'lead' };
  }
  return null;
}

function pickStar(st, resolved, intros) {
  const cands = st.candidates.map((c) => ({ ...c, r: resolved.get(c.t) })).filter((c) => usable(c.r));
  const pagesOf = (kind) => new Set(cands.filter((c) => c.kind === kind).map((c) => c.r.title));
  const exact = pagesOf('exact');
  const loose = pagesOf('loose');
  const cat = pagesOf('cat');
  const con = st.con;
  const leadInfo = (title) => {
    const lead = fold(intros.get(title) ?? '');
    return {
      lead,
      star: /\bstars?\b/.test(lead),
      con: !!con && (lead.includes(fold(con.name)) || lead.includes(fold(con.gen))),
    };
  };
  const ok = (title) => {
    const l = leadInfo(title);
    return l.star || l.con;
  };
  // 1. the proper name lands on a page that a designation / catalogue redirect also lands on
  for (const c of cands) {
    if (c.kind !== 'name') continue;
    const t = c.r.title;
    if ((exact.has(t) || cat.has(t) || loose.has(t)) && ok(t)) return { title: t, how: 'name+designation' };
  }
  // 2. an unambiguous designation
  for (const c of cands) if (c.kind === 'exact' && ok(c.r.title)) return { title: c.r.title, how: 'designation' };
  // 3. the system article (index dropped), but only when a catalogue redirect agrees
  for (const c of cands) if (c.kind === 'loose' && cat.has(c.r.title) && ok(c.r.title)) return { title: c.r.title, how: 'designation' };
  // 4. a catalogue redirect on its own
  for (const c of cands) if (c.kind === 'cat' && ok(c.r.title)) return { title: c.r.title, how: 'catalogue' };
  // 5. name only: the lead must name a star, the constellation and the Bayer designation
  const m = /^([α-ω])(\d*)$/.exec(st.star.bayer ?? '');
  if (con && m) {
    const g = fold(con.gen);
    const des = new RegExp(`(${m[1]}|${fold(GREEK[m[1]])})\\s?[0-9¹²³⁴-⁹]?\\s?${escapeRe(g)}`);
    for (const c of cands) {
      if (c.kind !== 'name') continue;
      const l = leadInfo(c.r.title);
      if (l.star && l.con && des.test(l.lead)) return { title: c.r.title, how: 'name+lead' };
    }
  }
  return null;
}

/** id -> { title, how } on enwiki. Objects that cannot be verified are left out. */
async function resolveEnglish(objects, report) {
  const allCands = [...new Set(objects.flatMap((o) => o.candidates.map((c) => (typeof c === 'string' ? c : c.t))))];
  log(`Resolving ${allCands.length} candidate titles for ${objects.length} objects…`);
  const resolved = await resolveTitles('en', allCands);
  const pagesToRead = [...new Set([...resolved.values()].filter(usable).map((r) => r.title))];
  const intros = await fetchIntros('en', pagesToRead);
  const out = new Map();
  for (const o of objects) {
    const pick = o.kind === 'star' ? pickStar(o, resolved, intros) : pickFixed(o, resolved, intros);
    if (pick) out.set(o.id, pick);
    else report.unresolved.push({ id: o.id, name: o.name ?? o.candidates[0], core: o.core });
  }
  return out;
}

/**
 * Titles in another language via enwiki langlinks, verified on the target wiki:
 * the page must exist, not be a disambiguation page, and link back to the same English article.
 */
async function resolveLanguage(lang, objects, enTitles, report) {
  const out = new Map();
  const missing = (report.missing[lang] = []);
  const want = [...new Set([...enTitles.values()].map((v) => v.title))];
  const link = new Map();
  for (const batch of titleBatches(want)) {
    const { pages } = await query('en', { prop: 'langlinks', lllang: lang, lllimit: 'max', titles: batch.join('|') });
    for (const t of batch) {
      const ll = pages.get(t)?.langlinks?.[0]?.title;
      if (ll) link.set(t, ll);
    }
  }
  const targets = [...new Set([...link.values()].filter((t) => !t.includes('#')))];
  const check = new Map();
  for (const batch of titleBatches(targets, 50, 2500)) {
    const { resolve } = await query(lang, {
      prop: 'langlinks|pageprops', ppprop: 'disambiguation', lllang: 'en', lllimit: 'max', redirects: '1', titles: batch.join('|'),
    });
    for (const t of batch) check.set(t, resolve(t));
  }
  for (const o of objects) {
    const en = enTitles.get(o.id)?.title;
    if (!en) continue;
    const ll = link.get(en);
    let reason = null;
    let title = null;
    if (!ll) reason = 'no langlink';
    else if (ll.includes('#')) reason = `langlink points at a section (${ll})`;
    else {
      const r = check.get(ll);
      const p = r?.page;
      const back = p?.langlinks?.[0]?.title;
      if (!p || p.missing || p.ns !== 0) reason = `linked page missing (${ll})`;
      else if (r.fragment) reason = `linked page redirects to a section (${ll} → ${r.title}#${r.fragment})`;
      else if (p.pageprops && 'disambiguation' in p.pageprops) reason = `linked page is a disambiguation page (${r.title})`;
      else if (back !== en) reason = `linked page (${r.title}) links back to "${back ?? 'nothing'}", not "${en}"`;
      else title = r.title;
    }
    if (title) out.set(o.id, { title });
    else missing.push({ id: o.id, en, core: o.core, reason });
  }
  return out;
}

// ───────────────────────────── article text ─────────────────────────────

const SUPERSCRIPT = { 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹', '-': '⁻', '−': '⁻' };

/** Line-level clean-up of a TextExtracts plain-text extract. */
function cleanLines(raw) {
  const src = raw.replace(/\r\n?/g, '\n').split('\n');
  const drop = new Array(src.length).fill(false);
  // TextExtracts renders <math> as a block of indented token lines ending in "{\displaystyle …}".
  // Drop that whole block, not just the LaTeX line.
  const mathNoise = (l) => l.trim() === '' || /^\s{2,}\S/.test(l);
  for (let i = 0; i < src.length; i++) {
    if (!src[i].includes('\\displaystyle')) continue;
    drop[i] = true;
    for (let j = i - 1; j >= 0 && !drop[j] && mathNoise(src[j]); j--) drop[j] = true;
    for (let j = i + 1; j < src.length && mathNoise(src[j]) && !src[j].includes('\\displaystyle'); j++) drop[j] = true;
  }
  const out = [];
  for (let i = 0; i < src.length; i++) {
    if (drop[i]) continue;
    let l = src[i].replace(/[\u{200B}\u{FEFF}]/gu, '').replace(/[ \t\u{A0}]+/gu, ' ').trim();
    // flattened superscripts in scientific notation: "1.496×108 km" → "1.496×10⁸ km"
    l = l.replace(/(?<![\d.,])(\d{1,3}(?:\.\d+)?)\s?×\s?10([−-]?[1-9]\d?)(?!\d)/g, (_, m, e) => `${m}×10${[...e].map((ch) => SUPERSCRIPT[ch]).join('')}`);
    // leftovers of stripped templates: "( )", "(, )", " ,"
    l = l.replace(/\s*\(\s*[,;]?\s*\)/g, '').replace(/\(\s*[,;]\s*/g, '(').replace(/\s+([,;.])(?=\s|$)/g, '$1');
    out.push(l);
  }
  return out;
}

/**
 * Turn an extract (explaintext, exsectionformat=wiki) into { summary, sections }.
 * Paragraphs are separated by "\n\n".
 */
function parseArticle(raw, lang) {
  const boiler = new Set((BOILERPLATE_SECTIONS[lang] ?? BOILERPLATE_SECTIONS.en).map((h) => h.trim().toLowerCase()));
  const HEADING = /^(={2,6})\s*(.*?)\s*\1$/;
  const lead = [];
  let sections = [];
  let cur = null;
  let skipBelow = 0; // while > 0: inside a boilerplate section of that level
  for (const line of cleanLines(raw)) {
    const m = HEADING.exec(line);
    if (m) {
      const level = m[1].length;
      const h = m[2];
      if (skipBelow && level > skipBelow) continue;
      skipBelow = 0;
      if (boiler.has(h.toLowerCase())) {
        skipBelow = level;
        cur = null;
        continue;
      }
      cur = { h, level, paras: [] };
      sections.push(cur);
    } else if (skipBelow) {
      continue;
    } else if (line) {
      (cur ? cur.paras : lead).push(line);
    }
  }
  const summary = lead.slice(0, SUMMARY_PARAGRAPHS).join('\n\n');

  // keep sections in order until the article reaches the cap; never cut inside a paragraph
  let total = summary.length;
  let truncated = false;
  const kept = [];
  for (const s of sections) {
    if (total >= ARTICLE_CHAR_CAP) {
      truncated = true;
      break;
    }
    const paras = [];
    for (const p of s.paras) {
      if (total >= ARTICLE_CHAR_CAP) {
        truncated = true;
        break;
      }
      paras.push(p);
      total += p.length;
    }
    kept.push({ h: s.h, level: s.level, text: paras.join('\n\n') });
  }
  // remove empty sections (a heading with no text is kept only as the parent of non-empty subsections)
  sections = [];
  for (let i = kept.length - 1; i >= 0; i--) {
    const s = kept[i];
    const next = sections[0];
    if (s.text || (next && next.level > s.level)) sections.unshift(s);
  }
  return { summary, sections, leadParagraphs: lead.length, truncated, chars: total };
}

async function fetchArticle(lang, title) {
  const { resolve } = await query(lang, { prop: 'extracts', explaintext: '1', exsectionformat: 'wiki', redirects: '1', titles: title });
  const r = resolve(title);
  if (!r.page || r.page.missing || typeof r.page.extract !== 'string') return null;
  return { title: r.page.title, extract: r.page.extract };
}

// ───────────────────────────── lead images ─────────────────────────────

function stripHtml(html) {
  return String(html ?? '')
    .replace(/<(style|script)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;|&#160;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/\s+/g, ' ')
    .trim();
}

function clip(s, max) {
  return s.length <= max ? s : `${s.slice(0, max - 1).trimEnd()}…`;
}

/** Public domain, CC0, CC BY and CC BY-SA (any version) are acceptable. */
function licenseOk(shortName) {
  const s = String(shortName ?? '').trim().toLowerCase();
  if (!s || /\b(nc|nd)\b/.test(s)) return false;
  return /^(public domain|pd(\b|$)|cc0|cc[ -]pd|cc[ -]by(-sa)?( |$))/.test(s);
}

/** Pixel size from the file header (PNG / JPEG / GIF / WebP); null if unknown. */
function imageSize(buf) {
  if (buf.length > 24 && buf.readUInt32BE(0) === 0x89504e47) return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20), ext: 'png' };
  if (buf.length > 10 && buf.toString('latin1', 0, 3) === 'GIF') return { w: buf.readUInt16LE(6), h: buf.readUInt16LE(8), ext: 'gif' };
  if (buf.length > 30 && buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') {
    const fmt = buf.toString('latin1', 12, 16);
    if (fmt === 'VP8X') return { w: 1 + buf.readUIntLE(24, 3), h: 1 + buf.readUIntLE(27, 3), ext: 'webp' };
    if (fmt === 'VP8 ') return { w: buf.readUInt16LE(26) & 0x3fff, h: buf.readUInt16LE(28) & 0x3fff, ext: 'webp' };
    if (fmt === 'VP8L') {
      const b = buf.readUInt32LE(21);
      return { w: 1 + (b & 0x3fff), h: 1 + ((b >> 14) & 0x3fff), ext: 'webp' };
    }
    return null;
  }
  if (buf.length > 4 && buf[0] === 0xff && buf[1] === 0xd8) {
    let i = 2;
    while (i + 9 < buf.length) {
      if (buf[i] !== 0xff) {
        i++;
        continue;
      }
      const marker = buf[i + 1];
      if (marker === 0xff) {
        i++;
        continue;
      }
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
        i += 2;
        continue;
      }
      const len = buf.readUInt16BE(i + 2);
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
        return { w: buf.readUInt16BE(i + 7), h: buf.readUInt16BE(i + 5), ext: 'jpg' };
      }
      i += 2 + len;
    }
  }
  return null;
}

/**
 * Lead image of each core object's English article. Returns id -> image record
 * (as stored in the packs) and fills report.images / the credits list.
 */
async function fetchImages(core, enTitles, report) {
  const images = new Map();
  const credits = [];
  const skip = (o, file, reason) => report.images.skipped.push({ id: o.id, file: file ?? null, reason });
  const withTitle = core.filter((o) => enTitles.has(o.id));

  // 1. which file is the page image?
  const fileOf = new Map();
  for (const batch of titleBatches([...new Set(withTitle.map((o) => enTitles.get(o.id).title))])) {
    const { pages } = await query('en', { prop: 'pageimages', piprop: 'original|name', pilicense: 'free', pilimit: 'max', titles: batch.join('|') });
    for (const t of batch) {
      const p = pages.get(t);
      if (p?.pageimage) fileOf.set(t, `File:${p.pageimage.replace(/_/g, ' ')}`);
    }
  }

  // 2. where is it hosted, how is it licensed, and what is the thumbnail URL?
  const info = new Map();
  for (const batch of titleBatches([...new Set(fileOf.values())], 50, 5000)) {
    const { resolve } = await query(
      'en',
      {
        prop: 'imageinfo', iiprop: 'url|extmetadata|size|mime', iiurlwidth: String(THUMB_WIDTH),
        iiextmetadatafilter: 'Artist|Credit|LicenseShortName|License', titles: batch.join('|'),
      },
      { follow: false }, // "continue" here only walks older file revisions
    );
    for (const f of batch) info.set(f, resolve(f).page);
  }

  // 3. filter + download
  await fsp.mkdir(IMG_DIR, { recursive: true });
  const fetchOne = async (o) => {
    const file = fileOf.get(enTitles.get(o.id).title);
    if (!file) return skip(o, null, 'article has no free page image');
    const page = info.get(file);
    const ii = page?.imageinfo?.[0];
    if (!ii) return skip(o, file, 'no imageinfo returned');
    if (page.imagerepository !== 'shared') return skip(o, file, `not hosted on Commons (imagerepository=${page.imagerepository || 'none'})`);
    const license = stripHtml(ii.extmetadata?.LicenseShortName?.value);
    if (!licenseOk(license)) return skip(o, file, `licence not accepted (${license || 'unknown'})`);
    if (ii.mime === 'image/svg+xml' && o.group !== 'constellations') return skip(o, file, 'SVG diagram/map');
    if (!ii.thumburl) return skip(o, file, 'no thumbnail URL');

    const url = new URL(ii.thumburl);
    if (THUMB_HOST_REWRITE[url.hostname]) url.hostname = THUMB_HOST_REWRITE[url.hostname];
    let ext = path.extname(decodeURIComponent(url.pathname)).slice(1).toLowerCase().replace('jpeg', 'jpg');
    const cached = cacheFile('img', url.href, '.bin');
    let buf;
    try {
      if (OPTS.refresh) throw new Error('refresh');
      buf = await fsp.readFile(cached);
      net.cacheHits++;
    } catch {
      try {
        const res = await httpGet(url.href, { binary: true });
        if (!/^image\//.test(res.type)) return skip(o, file, `download returned ${res.type || 'no content type'}`);
        buf = res.body;
        await writeAtomic(cached, buf);
      } catch (e) {
        return skip(o, file, `download failed (${e.message})`);
      }
    }
    const size = imageSize(buf);
    if (!size) return skip(o, file, 'downloaded file is not a recognised image');
    ext = size.ext;
    const rel = `img/${slugOf(o.id)}.${ext}`;
    await fsp.writeFile(path.join(OUT_DIR, rel), buf);
    const artist = clip(stripHtml(ii.extmetadata?.Artist?.value) || stripHtml(ii.extmetadata?.Credit?.value) || 'Unknown', 120);
    images.set(o.id, { file: rel, w: size.w, h: size.h, artist, license, source: ii.descriptionurl });
    report.images.bytes += buf.length;
  };
  let done = 0;
  for (const o of withTitle) {
    await fetchOne(o);
    if (++done % 25 === 0) log(`  [img] ${done}/${withTitle.length}`);
  }

  for (const o of core) {
    const im = images.get(o.id);
    if (im) credits.push({ id: o.id, file: im.file, artist: im.artist, license: im.license, source: im.source });
  }
  // remove images left over from earlier runs
  const keep = new Set(credits.map((c) => path.basename(c.file)));
  for (const f of await fsp.readdir(IMG_DIR)) if (!keep.has(f)) await fsp.rm(path.join(IMG_DIR, f));
  report.images.kept = credits.length;
  return { images, credits };
}

// ───────────────────────────── star facts (Starbox templates) ─────────────────────────────

const UNKNOWN = '§'; // stands in for wiki markup we do not understand

function stripRefs(s) {
  return s
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<ref\b[^>]*\/>/gi, '')
    .replace(/<ref\b[^>]*>[\s\S]*?<\/ref>/gi, '');
}

/** Bodies (text between the braces) of every template whose name matches. */
function findTemplates(text, nameRe) {
  const out = [];
  for (let i = text.indexOf('{{'); i !== -1; i = text.indexOf('{{', i + 2)) {
    let depth = 0;
    let j = i;
    for (; j < text.length - 1; j++) {
      if (text[j] === '{' && text[j + 1] === '{') {
        depth++;
        j++;
      } else if (text[j] === '}' && text[j + 1] === '}') {
        depth--;
        j++;
        if (depth === 0) break;
      }
    }
    if (depth !== 0) break;
    const body = text.slice(i + 2, j - 1);
    const name = body.split('|')[0].replace(/_/g, ' ').trim();
    if (nameRe.test(name)) out.push(body);
  }
  return out;
}

/** Named parameters of a template body (split on top-level pipes only). */
function templateParams(body) {
  const parts = [];
  let depth = 0;
  let cur = '';
  for (let i = 0; i < body.length; i++) {
    const two = body.slice(i, i + 2);
    if (two === '{{' || two === '[[') {
      depth++;
      cur += two;
      i++;
    } else if (two === '}}' || two === ']]') {
      depth--;
      cur += two;
      i++;
    } else if (body[i] === '|' && depth === 0) {
      parts.push(cur);
      cur = '';
    } else cur += body[i];
  }
  parts.push(cur);
  const named = {};
  for (const p of parts.slice(1)) {
    const eq = p.indexOf('=');
    if (eq === -1) continue;
    const k = p.slice(0, eq).trim().toLowerCase();
    if (/^[\w -]+$/.test(k) && !(k in named)) named[k] = p.slice(eq + 1).trim();
  }
  return named;
}

const TPL_INNER = new Set(['nowrap', 'nobr', 'nobreak', 'small', 'smaller', 'big', 'nobold', 'mvar', 'math']);
const TPL_DASH = new Set(['snd', 'spnd', 'spaced ndash', 'spaced en dash', 'ndash', 'en dash', 'dash', '–']);
const TPL_ERROR = new Set(['±', '+-', 'plusmn', 'pm', 'su']);
const TPL_EXP = new Set(['e', 'x10^', '×10^', 'esp']);
const TPL_UNIT = new Set(['solar mass', 'solar radius', 'solar luminosity', 'kelvin']);
const TPL_NOISE = new Set([
  'efn', 'sfn', 'sfnp', 'r', 'rp', 'refn', 'cn', 'citation needed', 'fact', 'clarify', 'dubious', 'when', 'vague',
  'better source needed', 'update inline', 'failed verification', 'verify source', 'nbsp', 'hsp', 'thin space',
  'thinsp', 'px1', 'px2', 'spaces', 'space',
]);

/** Reduce the handful of templates used inside Starbox values to plain text. */
function evalTemplates(s) {
  let prev;
  do {
    prev = s;
    s = s.replace(/\{\{([^{}]*)\}\}/g, (_, inner) => {
      const parts = inner.split('|').map((x) => x.trim());
      const name = parts[0].replace(/_/g, ' ').toLowerCase();
      const isNamed = (p) => /^[a-z][a-z0-9_ -]*=/i.test(p);
      const pos = parts.slice(1).filter((p) => !isNamed(p));
      const named = Object.fromEntries(parts.slice(1).filter(isNamed).map((p) => [p.slice(0, p.indexOf('=')).trim().toLowerCase(), p.slice(p.indexOf('=') + 1).trim()]));
      if (name === 'val') {
        if (!pos[0] || !/^[\d.,]+$/.test(pos[0])) return UNKNOWN;
        return `${pos[0]}${named.e ? `e${named.e}` : ''}${pos.length > 1 ? ' ± ' : ' '}`;
      }
      if (TPL_INNER.has(name)) return pos[0] ?? '';
      if (TPL_DASH.has(name)) return ' – ';
      if (TPL_ERROR.has(name)) return ' ± ';
      if (TPL_EXP.has(name)) return `e${pos[0] ?? ''}`;
      if (name === 'approx' || name === 'circa' || name === '~' || name === 'tilde') return '~';
      if (TPL_UNIT.has(name) || TPL_NOISE.has(name) || name.startsWith('cite ') || name.startsWith('#tag')) return ' ';
      return UNKNOWN;
    });
  } while (s !== prev);
  return s;
}

function plainValue(v) {
  let s = evalTemplates(stripRefs(v ?? ''));
  s = s
    .replace(/&nbsp;|&thinsp;|&#160;|&#8239;|&#8201;/g, ' ')
    .replace(/&plusmn;/g, '±')
    .replace(/&ndash;/g, '–')
    .replace(/&minus;/g, '−')
    .replace(/&times;/g, '×')
    .replace(/&asymp;|&approx;/g, '≈')
    .replace(/&sim;/g, '~')
    .replace(/×\s*10\s*<sup>\s*([−-]?\d+)\s*<\/sup>/gi, 'e$1')
    .replace(/×\s*10\^\s*([−-]?\d+)/g, 'e$1')
    .replace(/<su[pb]\b[^>]*>[\s\S]*?<\/su[pb]>/gi, ' ± ') // error bars
    .replace(/<br\s*\/?>/gi, ' ; ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1')
    .replace(/'{2,}/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return s;
}

const NUM = String.raw`(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?)(?:e([−-]?\d+))?`;
const NUM_HEAD = new RegExp(`^(?:[~≈∼]\\s*)?${NUM}(.*)$`);
const NUM_RANGE = new RegExp(`^\\s*(?:–|—|-|−|to)\\s*(?:[~≈∼]\\s*)?${NUM}`);
const sig3 = (x) => Number(x.toPrecision(3));

/**
 * A clean number from a Starbox value, or undefined. "a ± b" → a; an ascending
 * range "a – b" → midpoint (3 significant figures). Anything unclear is rejected.
 */
function parseNumber(v) {
  const s = plainValue(v);
  const m = NUM_HEAD.exec(s);
  if (!m) return undefined;
  const num = (digits, exp) => Number(digits.replace(/,/g, '')) * (exp ? 10 ** Number(exp.replace('−', '-')) : 1);
  let x = num(m[1], m[2]);
  const rest = m[3];
  const r = NUM_RANGE.exec(rest);
  if (r) {
    const y = num(r[1], r[2]);
    if (y > x) x = sig3((x + y) / 2);
  } else if (!/^\s*($|±|\+|\(|\[|;|§|[A-Za-z☉⊙])/.test(rest)) return undefined;
  return Number.isFinite(x) ? x : undefined;
}

function parseSpectral(v) {
  let s = plainValue(v).replace(new RegExp(`(\\s*${UNKNOWN})+$`), '').trim();
  s = s.split(' ; ')[0].trim();
  if (!s || s.length > 40 || s.includes(UNKNOWN) || !/^[A-Zsdkg]/.test(s)) return undefined;
  return s;
}

const FACT_LIMITS = { distLy: [1, 30000], radiusSun: [0.005, 3000], massSun: [0.05, 300], lumSun: [1e-4, 1e7], tempK: [1500, 300000] };

/** Facts from the wikitext of a star article (first / primary component of the Starbox). */
function parseStarFacts(wikitext) {
  const text = stripRefs(wikitext);
  const first = (re) => {
    const t = findTemplates(text, re)[0];
    return t ? templateParams(t) : {};
  };
  const character = first(/^starbox character$/i);
  const astrometry = first(/^starbox astrometry$/i);
  const detail = first(/^starbox detail$/i);
  const facts = {};
  const raw = {};
  const put = (key, value, source) => {
    if (value === undefined) return;
    const [lo, hi] = FACT_LIMITS[key];
    if (value < lo || value > hi) return;
    facts[key] = value;
    raw[key] = source;
  };
  if (astrometry.dist_ly) put('distLy', parseNumber(astrometry.dist_ly), `dist_ly=${astrometry.dist_ly}`);
  else if (astrometry.dist_pc) {
    const pc = parseNumber(astrometry.dist_pc);
    if (pc !== undefined) put('distLy', sig3(pc * 3.26156), `dist_pc=${astrometry.dist_pc}`);
  } else if (astrometry.parallax) {
    const mas = parseNumber(astrometry.parallax);
    if (mas !== undefined && mas > 0.1) put('distLy', sig3(3261.56 / mas), `parallax=${astrometry.parallax}`);
  }
  const cls = character.class ?? character.class1;
  const spectral = cls ? parseSpectral(cls) : undefined;
  if (spectral) {
    facts.spectral = spectral;
    raw.spectral = cls;
  }
  put('radiusSun', parseNumber(detail.radius), `radius=${detail.radius}`);
  put('massSun', parseNumber(detail.mass), `mass=${detail.mass}`);
  const lum = detail.luminosity ?? detail.luminosity_bolometric;
  put('lumSun', parseNumber(lum), `luminosity=${lum}`);
  put('tempK', parseNumber(detail.temperature), `temperature=${detail.temperature}`);
  // key order as documented
  const ordered = {};
  for (const k of ['distLy', 'spectral', 'radiusSun', 'massSun', 'lumSun', 'tempK']) if (k in facts) ordered[k] = facts[k];
  return { facts: ordered, raw };
}

async function fetchStarFacts(coreStars, enTitles, report) {
  const out = {};
  // two ids can share one article (e.g. both components of α Centauri): the Starbox's
  // primary column would be wrong for the secondary, so only the brighter id gets facts.
  const seen = new Map();
  const picked = new Map();
  const withTitle = coreStars.filter((o) => enTitles.has(o.id));
  // Wikitext of the lead section (that is where the Starbox lives). Same text as
  // action=parse&prop=wikitext&section=0, but 50 pages per request instead of one.
  const wikitext = new Map();
  for (const batch of titleBatches([...new Set(withTitle.map((o) => enTitles.get(o.id).title))])) {
    const { pages } = await query('en', { prop: 'revisions', rvprop: 'content', rvslots: 'main', rvsection: '0', titles: batch.join('|') });
    for (const t of batch) wikitext.set(t, pages.get(t)?.revisions?.[0]?.slots?.main?.content ?? '');
  }
  for (const o of withTitle) {
    const title = enTitles.get(o.id).title;
    const { facts, raw } = parseStarFacts(wikitext.get(title) ?? '');
    report.facts[o.id] = { name: o.name, title, facts, raw };
  }
  // brightest first, so that the primary of a shared article is the one that keeps the facts
  const byBrightness = [...coreStars].sort((a, b) => (a.mag ?? 99) - (b.mag ?? 99));
  for (const o of byBrightness) {
    const r = report.facts[o.id];
    if (!r) continue;
    if (seen.has(r.title)) {
      r.sharedWith = seen.get(r.title);
      // distance is a property of the system; the rest belongs to the primary
      if (r.facts.distLy !== undefined) picked.set(o.id, { distLy: r.facts.distLy });
      continue;
    }
    seen.set(r.title, o.id);
    if (Object.keys(r.facts).length) picked.set(o.id, r.facts);
  }
  for (const o of coreStars) if (picked.has(o.id)) out[o.id] = picked.get(o.id);
  return out;
}

// ───────────────────────────── build ─────────────────────────────

/** Download + parse the articles of one language. Returns [{ o, entry }] (entry.image is filled in later). */
async function fetchArticles(lang, core, titles, report) {
  const stats = (report.packs[lang] = { counts: {}, bytes: {}, truncated: 0, longLeads: 0, dropped: [] });
  const todo = core.filter((o) => titles.get(o.id));
  const out = [];
  let done = 0;
  for (const o of todo) {
    const title = titles.get(o.id).title;
    const art = await fetchArticle(lang, title);
    if (++done % 25 === 0) log(`  [${lang}] ${done}/${todo.length} articles`);
    let reason = null;
    let parsed = null;
    if (!art) reason = 'article could not be fetched';
    else if (SCRIPT_CHECK[lang] && !SCRIPT_CHECK[lang].test(art.extract)) reason = 'text is not in the expected script';
    else {
      parsed = parseArticle(art.extract, lang);
      if (!parsed.summary) reason = 'article has no lead text';
    }
    if (reason) {
      stats.dropped.push({ id: o.id, title, reason });
      continue;
    }
    if (parsed.truncated) stats.truncated++;
    if (parsed.leadParagraphs > SUMMARY_PARAGRAPHS) stats.longLeads++;
    out.push({
      o,
      entry: { title: art.title, url: wikiUrl(lang, art.title), summary: parsed.summary, sections: parsed.sections, image: null },
    });
  }
  return out;
}

async function writePacks(lang, entries, images, report) {
  const packs = Object.fromEntries(GROUPS.map((g) => [g, {}]));
  for (const { o, entry } of entries) packs[o.group][o.id] = { ...entry, image: images.get(o.id) ?? null };
  const stats = report.packs[lang];
  for (const g of GROUPS) {
    const text = stringifyByEntry(packs[g]);
    await writeAtomic(path.join(OUT_DIR, lang, `${g}.json`), text);
    stats.counts[g] = Object.keys(packs[g]).length;
    stats.bytes[g] = Buffer.byteLength(text);
  }
}

/** Re-read everything that was written and check it against the contract with the app. */
async function validate(langs, coreIds) {
  const problems = [];
  const load = async (rel) => {
    try {
      return JSON.parse(await fsp.readFile(path.join(OUT_DIR, rel), 'utf8'));
    } catch (e) {
      problems.push(`${rel}: ${e.message}`);
      return null;
    }
  };
  const checkIds = (rel, ids) => {
    for (const id of ids) if (!ID_PATTERN.test(id)) problems.push(`${rel}: bad id ${id}`);
  };
  for (const lang of langs) {
    for (const g of GROUPS) {
      const rel = `${lang}/${g}.json`;
      const pack = await load(rel);
      if (!pack) continue;
      checkIds(rel, Object.keys(pack));
      for (const [id, e] of Object.entries(pack)) {
        if (!coreIds.has(id)) problems.push(`${rel}: ${id} is not a core object`);
        if (typeof e.title !== 'string' || !e.title) problems.push(`${rel}: ${id} has no title`);
        if (!e.url?.startsWith(`https://${lang}.wikipedia.org/wiki/`)) problems.push(`${rel}: ${id} bad url`);
        if (typeof e.summary !== 'string' || !e.summary) problems.push(`${rel}: ${id} has no summary`);
        if (!Array.isArray(e.sections) || e.sections.some((s) => typeof s.h !== 'string' || !Number.isInteger(s.level) || typeof s.text !== 'string')) {
          problems.push(`${rel}: ${id} bad sections`);
        }
        if (JSON.stringify(e).includes('\\\\displaystyle')) problems.push(`${rel}: ${id} still contains LaTeX`);
        if (e.image !== null) {
          const im = e.image;
          if (!im?.file || !(im.w > 0) || !(im.h > 0) || !im.license || !im.source || typeof im.artist !== 'string') problems.push(`${rel}: ${id} bad image record`);
          else if (!fs.existsSync(path.join(OUT_DIR, im.file))) problems.push(`${rel}: ${id} image file missing (${im.file})`);
        }
      }
    }
  }
  for (const rel of ['wiki-titles.json', 'facts.json']) {
    const obj = await load(rel);
    if (obj) checkIds(rel, Object.keys(obj));
  }
  const credits = await load('credits.json');
  if (credits) {
    if (!Array.isArray(credits)) problems.push('credits.json: not an array');
    else {
      checkIds('credits.json', credits.map((c) => c.id));
      for (const c of credits) if (!fs.existsSync(path.join(OUT_DIR, c.file))) problems.push(`credits.json: ${c.file} missing`);
    }
  }
  return problems;
}

async function dirBytes(dir) {
  let total = 0;
  for (const e of await fsp.readdir(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    total += e.isDirectory() ? await dirBytes(p) : (await fsp.stat(p)).size;
  }
  return total;
}

function parseArgs(argv) {
  const o = { ...OPTS };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const value = () => (a.includes('=') ? a.slice(a.indexOf('=') + 1) : argv[++i]) ?? '';
    if (a === '--langs' || a.startsWith('--langs=')) o.langs = value().split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
    else if (a === '--refresh') o.refresh = true;
    else if (a === '--no-images') o.images = false;
    else if (a === '--verbose') o.verbose = true;
    else if (a === '--help' || a === '-h') o.help = true;
    else throw new Error(`unknown argument: ${a}`);
  }
  if (!o.langs.length) throw new Error('--langs needs at least one language code');
  for (const l of o.langs) if (!/^[a-z]{2,3}(-[a-z0-9]{1,12})*$/.test(l)) throw new Error(`bad language code: ${l}`);
  o.langs = [...new Set(o.langs)];
  return o;
}

async function main() {
  OPTS = parseArgs(process.argv.slice(2));
  if (OPTS.help) {
    log('usage: node tools/fetch-content.mjs [--langs en,he] [--refresh] [--no-images] [--verbose]');
    return;
  }
  const started = Date.now();
  const report = { langs: OPTS.langs, unresolved: [], how: {}, missing: {}, packs: {}, images: { kept: 0, bytes: 0, skipped: [] }, facts: {} };

  const objects = buildCatalogue();
  const core = objects.filter((o) => o.core);
  log(`Catalogue: ${objects.length} objects, ${core.length} bundled (${GROUPS.map((g) => `${g} ${core.filter((o) => o.group === g).length}`).join(', ')})`);

  // 1. English titles for everything
  const titles = { en: await resolveEnglish(objects, report) };
  for (const o of objects) {
    const t = titles.en.get(o.id);
    if (t) report.how[o.id] = `${t.how}: ${t.title}`;
  }
  log(`English titles: ${titles.en.size}/${objects.length} verified`);

  // 2. other languages through langlinks
  for (const lang of OPTS.langs) {
    if (lang === 'en') continue;
    titles[lang] = await resolveLanguage(lang, objects, titles.en, report);
    log(`${lang} titles: ${titles[lang].size}/${titles.en.size}`);
  }

  // 3. articles, lead images and star facts. Different hosts have separate queues, so run them side by side.
  log('Fetching articles, images and star facts…');
  const coreStars = core.filter((o) => o.group === 'stars');
  const [imageResult, facts, ...articles] = await Promise.all([
    OPTS.images ? fetchImages(core, titles.en, report) : { images: new Map(), credits: [] },
    fetchStarFacts(coreStars, titles.en, report),
    ...OPTS.langs.map((lang) => fetchArticles(lang, core, titles[lang], report)),
  ]);
  const { images, credits } = imageResult;
  if (OPTS.images) log(`Images: ${credits.length} kept, ${report.images.skipped.length} skipped`);

  // 4. article packs
  for (const [i, lang] of OPTS.langs.entries()) await writePacks(lang, articles[i], images, report);

  // 5. index files
  const wikiTitles = {};
  for (const o of objects) {
    const en = titles.en.get(o.id);
    if (!en) continue;
    const row = { en: en.title };
    for (const lang of OPTS.langs) if (lang !== 'en' && titles[lang].get(o.id)) row[lang] = titles[lang].get(o.id).title;
    wikiTitles[o.id] = row;
  }
  await writeAtomic(path.join(OUT_DIR, 'wiki-titles.json'), stringifyByEntry(wikiTitles));
  await writeAtomic(path.join(OUT_DIR, 'facts.json'), stringifyByEntry(facts));
  if (OPTS.images) await writeAtomic(path.join(OUT_DIR, 'credits.json'), stringifyByEntry(credits));

  // 6. validate + report
  const problems = await validate(OPTS.langs, new Set(core.map((o) => o.id)));
  report.problems = problems;
  report.totalBytes = await dirBytes(OUT_DIR);
  report.net = { requests: net.requests, retries: net.retries, rateLimited: net.rateLimited, cacheHits: net.cacheHits, seconds: Math.round((Date.now() - started) / 1000) };
  report.wikiTitles = Object.keys(wikiTitles).length;
  report.factsCount = Object.keys(facts).length;
  await writeAtomic(path.join(CACHE_DIR, 'last-report.json'), JSON.stringify(report, null, 1));

  log('\n──────── summary ────────');
  for (const lang of OPTS.langs) {
    const s = report.packs[lang];
    log(`${lang}: ${GROUPS.map((g) => `${g} ${s.counts[g]} (${(s.bytes[g] / 1024).toFixed(0)} kB)`).join(', ')}; ${s.truncated} capped at ~${ARTICLE_CHAR_CAP} chars`);
    for (const d of s.dropped) log(`  dropped ${d.id} (${d.title}): ${d.reason}`);
  }
  for (const [lang, list] of Object.entries(report.missing)) {
    const c = list.filter((m) => m.core);
    log(`${lang}: ${c.length} bundled objects without an article${c.length ? `: ${c.map((m) => `${m.id} (${m.en})`).join(', ')}` : ''}`);
  }
  if (report.unresolved.length) log(`unresolved (no verified English article): ${report.unresolved.map((u) => `${u.id} ${u.name}`).join(', ')}`);
  log(`wiki-titles: ${report.wikiTitles} ids; facts: ${report.factsCount} stars`);
  log(`images: ${report.images.kept} kept (${(report.images.bytes / 1048576).toFixed(1)} MB), ${report.images.skipped.length} skipped`);
  const reasons = {};
  for (const s of report.images.skipped) {
    const k = s.reason.replace(/\(.*\)/, '').trim();
    reasons[k] = (reasons[k] ?? 0) + 1;
  }
  for (const [k, n] of Object.entries(reasons)) log(`  ${n} × ${k}`);
  log(`total size of ${path.relative(ROOT, OUT_DIR)}: ${(report.totalBytes / 1048576).toFixed(2)} MB`);
  log(`network: ${net.requests} requests (${net.rateLimited} rate-limited, ${net.retries - net.rateLimited} other retries), ${net.cacheHits} cache hits, ${report.net.seconds}s`);
  log(`full report: ${path.relative(ROOT, path.join(CACHE_DIR, 'last-report.json'))}`);
  if (problems.length) {
    log(`\nVALIDATION FAILED (${problems.length}):`);
    for (const p of problems.slice(0, 50)) log(`  ${p}`);
    process.exitCode = 1;
  } else log('validation: OK');
}

// Exported for tests / ad-hoc inspection.
export { parseArticle, parseStarFacts, parseNumber, licenseOk, starCandidates, buildCatalogue, api, query };

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  // Node's built-in fetch only honours HTTPS_PROXY when NODE_USE_ENV_PROXY is set: re-run ourselves with it.
  if ((process.env.HTTPS_PROXY || process.env.https_proxy) && !process.env.NODE_USE_ENV_PROXY) {
    const r = spawnSync(process.execPath, ['--disable-warning=UNDICI-EHPA', ...process.argv.slice(1)], {
      stdio: 'inherit',
      env: { ...process.env, NODE_USE_ENV_PROXY: '1' },
    });
    process.exit(r.status ?? 1);
  }
  main().catch((e) => {
    console.error(`\nfetch-content failed: ${e.stack ?? e}`);
    process.exit(1);
  });
}
