// The sky itself: a three.js scene (stars, Milky Way, constellation lines and figures, planets, ground)
// plus a 2D canvas on top for names, markers and compass points.
// World frame: +X east, +Y up, +Z south. Everything fixed to the stars lives in `sky`, a group whose matrix
// is the J2000 → local-horizon rotation for the current time and place.
import { ASTERISMS, asterismLines, asterismOf } from '../core/asterisms';
import * as THREE from 'three';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { assetUrl, getObj, nameOf, type Catalog } from '../core/catalog';
import { bodyDir, bodyStates, bvToRgb, DEG, jupiterMoons, equToVec, mul, skyMatrix, worldFromAltAz, type BodyState, type Vec3 } from '../core/astro';
import { satInfo } from '../core/satellites';
import { isSmallBody, smallBodiesNow, smallCount, smallInfo } from '../core/smallbodies';
import { fmtTime, t } from '../core/i18n';
import { saturnMoons } from '../core/moons';
import type { StringKey } from '../core/i18n/en';
import { activeShowers, showerById } from '../core/events';
import type { Layers, ObjId } from '../core/types';
import { paintLandscape, SPAN_DEG, TOP_DEG, type LandPref } from './landscape';
import { ART_FRAG, ART_VERT, BG_FRAG, DIR_VERT, DSO_FRAG, DSO_VERT, GROUND_FRAG, STAR_FRAG, STAR_VERT } from './shaders';

const MW_OPACITY = 0.42;             // Milky Way strength (0 hidden … 1 full photo)
const DEEP_LIMIT = 8.1;
const NORTH_STAR = 'star:11767';   // Polaris              // faintest magnitude drawn once the fainter stars have loaded (zoomed right in)
/** Zoomed in, each planet is drawn as a small picture of itself, far bigger than life (as the Moon is): its width in degrees. */
const PLANET_DISC: Record<string, number> = { 'planet:mercury': 0.12, 'planet:venus': 0.17, 'planet:mars': 0.15, 'planet:jupiter': 0.24, 'planet:saturn': 0.2, 'planet:uranus': 0.14, 'planet:neptune': 0.13 };
const DISC_FROM = 28, DISC_FULL = 17;   // the pictures fade in between these fields of view
const SATURN_BALL = 0.18, BALL = 0.46;  // radius of the planet's ball as a share of its picture: Saturn's leaves room for the rings
/** Where a moon is drawn beside its enlarged planet: on the ball while it really is in front of or behind it, and
 *  otherwise pushed out by a gentle curve, so the moons keep their order and sides without leaving the screen. */
const moonSpread = (radii: number) => radii <= 1 ? radii : Math.pow(radii, 0.6);
const MIN_FOV = 8;                   // closest zoom, in degrees of view height: a nebula photo is still a good size and Jupiter's moons still get their names, but it stops before the sky turns empty and the drawings blurry
const R = 800;                       // radius of the celestial sphere in scene units
const GOLD = '#F2C879', GOLD_SOFT = '#F6D696', ICE = '#9CCBFF', TEXT = '#EEF2FF';
const PLANET_RGB: Record<string, Vec3> = {
  'planet:mercury': [0.82, 0.80, 0.76], 'planet:venus': [1.0, 0.97, 0.84], 'planet:mars': [1.0, 0.60, 0.40],
  'planet:jupiter': [1.0, 0.93, 0.80], 'planet:saturn': [0.98, 0.88, 0.62], 'planet:uranus': [0.66, 0.92, 0.95], 'planet:neptune': [0.55, 0.68, 1.0], 'planet:pluto': [0.86, 0.76, 0.66],
};

export interface SatPoint { id: ObjId; name: string; dir: Vec3; sunlit: boolean; }
export interface Hud {
  az: number; alt: number; fov: number; focus: string | null;
  guide: { sep: number; dAz: number; dAlt: number; onScreen: boolean; x: number; y: number; angle: number; alt: number } | null;
}
interface Label { id: ObjId; v: THREE.Vector3; mag: number; text: string; kind?: string; /** Constellations whose figure lines touch this star. */ cons?: string[]; }
/** A deep-sky object's photo placed on the sky. `deg` is the angle the picture's long side covers; `px` is the radius it is drawn at now (0 = hidden). */
interface DsoPic { id: ObjId; file: string; dir: THREE.Vector3; deg: number; mag: number; mesh: THREE.Mesh; mat: THREE.ShaderMaterial; aspect: number; state: 'none' | 'loading' | 'ready'; op: number; px: number; }
interface Art { id: string; mesh: THREE.Mesh; mat: THREE.ShaderMaterial; center: THREE.Vector3; file: string; style: number; state: 'none' | 'loading' | 'ready'; used: number; reveal: number; }
interface Highlight { line: LineSegments2; glow: LineSegments2; total: number; t: number; }

const v3 = (a: Vec3, s = 1) => new THREE.Vector3(a[0] * s, a[1] * s, a[2] * s);
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

/** How long the ring that shows where a target is takes to swell and fade, in ms. */
const PULSE_MS = 1100;

export class SkyRenderer {
  readonly gl: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private cam = new THREE.PerspectiveCamera(65, 1, 1, 3000);
  private sky = new THREE.Group();
  private ctx: CanvasRenderingContext2D;
  private w = 1; private h = 1; private dpr = 1;

  private starMat!: THREE.ShaderMaterial;
  private bodyGeo!: THREE.BufferGeometry;
  private discs: { id: string; mesh: THREE.Mesh; cv: HTMLCanvasElement; tex: THREE.CanvasTexture; key: string }[] = []; private discMix = -1;
  private sun!: THREE.Mesh; private moon!: THREE.Mesh; private moonTex!: THREE.CanvasTexture; private moonCanvas = document.createElement('canvas');
  private mw!: THREE.Mesh; private bg!: THREE.Mesh; private ground!: THREE.Mesh;
  private linesAll!: LineSegments2;
  /** Gold stick figures currently drawn (the centred constellation and any pinned one), keyed by constellation id. */
  private hl = new Map<string, Highlight>();
  private shown = new Set<string>();
  private uTime = { value: 0 };
  private cand: string | null = null; private candMs = 0;
  private lineMats: LineMaterial[] = [];
  private arts = new Map<string, Art>();
  private dsoPics = new Map<ObjId, DsoPic>();
  /** Meteor showers active now (radiant in the star frame) and Jupiter's four big moons. */
  private showers: { id: ObjId; v: THREE.Vector3; text: string }[] = [];
  private jmoons: { v: THREE.Vector3; name: string; host: string; radii: number }[] = [];
  private minorSeen = 0; private titanSeen = false;
  /** Comets and asteroids (star frame), with a point just beyond each comet for the direction of its tail. */
  private minor: { id: ObjId; v: THREE.Vector3; tail: THREE.Vector3; name: string; mag: number; comet: boolean }[] = [];
  /** Where the selected object was and will be in the sky (horizon frame), with the time of each point. */
  private track: { key: string; step: number; pts: { v: THREE.Vector3; t: number }[] } | null = null;
  /** Where a planet or the Sun moves among the stars over the months (star frame), one point every three days. */
  private wander: { key: string; pts: { v: THREE.Vector3; t: number; month: string }[] } | null = null;
  private deep: { pts: THREE.Points; mag: Float32Array } | null = null;
  private satGeo = new THREE.BufferGeometry(); private satPts!: THREE.Points;

  // view
  az = 180; alt = 35; fov = 65;
  mode: 'touch' | 'sensor' = 'touch';
  private vAz = 0; private vAlt = 0;
  private readonly reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  private fly: { tapTarget?: ObjId; fromAz: number; fromAlt: number; toAz: number; toAlt: number; t: number; dur: number; fromFov: number; toFov: number; bump: number; pulse?: ObjId } | null = null;
  private sensorQ = new THREE.Quaternion(); private hasSensorQ = false;
  yawOffset = 0;

  // state
  layers: Layers = { lines: true, art: true, labels: true, ground: true, milkyway: true, planets: true, dsos: true, satellites: true, paths: true, gridAlt: false, gridEq: false };
  ar = false; arMix = 0.6;
  selected: ObjId | null = null;
  guide: ObjId | null = null;
  bodies: BodyState[] = [];
  sats: SatPoint[] = [];
  /** Objects carrying a name the user bought, drawn with that name on the map. */
  named: { id: ObjId; name: string }[] = [];
  /** Public names given by other people (see core/registry.ts): drawn more quietly than the user's own, and only
   *  once the view is zoomed in or the star is selected. Empty while public names are switched off. */
  publicNamed: { id: ObjId; name: string }[] = [];
  private focus: string | null = null;
  private lang = 'en'; private fontDisplay = 'serif'; private fontBody = 'sans-serif'; private rtl = false;
  private cardinals: string[] = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  private conLabels: Label[] = []; private starLabels: Label[] = []; private dsoLabels: Label[] = [];
  private conRects: { id: ObjId; x: number; y: number; w: number; h: number }[] = [];
  private skyM = new THREE.Matrix4(); private lastBodies = -1e15; private time = 0; private lat = 0; private lon = 0;
  private hudTimer = 0; private focusTimer = 0; private frameNo = 0;
  /** Height in CSS px of the top and bottom chrome that sky labels must avoid, or null when the sky is uncovered. */
  hudInsets: [number, number] | null = [118, 92];
  onHud: ((h: Hud) => void) | null = null;
  onBodies: ((b: BodyState[]) => void) | null = null;

  constructor(canvas: HTMLCanvasElement, overlay: HTMLCanvasElement, private cat: Catalog) {
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.gl.setClearColor(0x000000, 0);
    this.ctx = overlay.getContext('2d')!;
    this.sky.matrixAutoUpdate = false;
    this.scene.add(this.sky);
    this.buildBackdrop(); this.buildMilkyWay(); this.buildArt(); this.buildLines(); this.buildGrids(); this.buildStars(); this.buildBodies(); this.buildSats(); this.buildGround(); this.buildDsoPics();
  }

  // ---------------------------------------------------------------- scene construction
  private dirMesh(frag: string, order: number, uniforms: Record<string, THREE.IUniform> = {}, transparent = false) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(R * 1.5, 48, 24), new THREE.ShaderMaterial({ vertexShader: DIR_VERT, fragmentShader: frag, uniforms, side: THREE.BackSide, depthTest: false, depthWrite: false, transparent }));
    m.renderOrder = order; m.frustumCulled = false; this.scene.add(m); return m;
  }
  private buildBackdrop() { this.bg = this.dirMesh(BG_FRAG, 0, { uDay: this.uDay, uTwi: this.uTwi }); }
  private buildGround() {
    this.ground = this.dirMesh(GROUND_FRAG, 8, { uOpacity: { value: 1 }, uDay: this.uDay, uTop: { value: TOP_DEG }, uSpan: { value: SPAN_DEG }, uNight: { value: null }, uDayTex: { value: null } }, true);
    this.ground.visible = false;
  }
  /** Paints the landscape for the place (after the current frame, so moving the location never stalls the view). */
  land: LandPref = 'auto';
  private landKey = ''; private landTimer = 0;
  private updateLandscape(s: number) {
    const key = s + '|' + this.land; if (key === this.landKey) return; this.landKey = key; clearTimeout(this.landTimer);
    this.landTimer = window.setTimeout(() => {
      const { night, day } = paintLandscape(s, this.land), u = (this.ground.material as THREE.ShaderMaterial).uniforms;
      const tex = (c: HTMLCanvasElement) => { const t = new THREE.CanvasTexture(c); t.wrapS = THREE.RepeatWrapping; t.minFilter = THREE.LinearFilter; t.generateMipmaps = false; t.colorSpace = THREE.NoColorSpace; return t; };
      (u.uNight.value as THREE.Texture | null)?.dispose(); (u.uDayTex.value as THREE.Texture | null)?.dispose();
      u.uNight.value = tex(night); u.uDayTex.value = tex(day); this.landReady = true;
    }, 30);
  }
  private landReady = false;
  /** Daylight 0 (night) … 1 (day) and the twilight glow, from the Sun's height; shared by the backdrop and the ground. */
  private uDay = { value: 0 }; private uTwi = { value: 0 };

  private buildMilkyWay() {
    // Equirectangular NASA panorama in celestial coordinates: u = 0.5 − RA/360 (RA grows to the left), v = Dec.
    const nu = 72, nv = 36, pos: number[] = [], uv: number[] = [], idx: number[] = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const u = i / nu, v = j / nv, e = equToVec((0.5 - u) * 360, v * 180 - 90);
      pos.push(e[0] * R * 1.2, e[1] * R * 1.2, e[2] * R * 1.2); uv.push(u, v);
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
    // Tinted cool and kept faint so it reads as a backdrop: the stars and figures must stay the loudest thing on screen.
    const mat = new THREE.MeshBasicMaterial({ color: 0x8fa6e6, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthTest: false, depthWrite: false });
    this.mw = new THREE.Mesh(g, mat); this.mw.renderOrder = 1; this.mw.frustumCulled = false; this.sky.add(this.mw);
    new THREE.TextureLoader().load(assetUrl('data/milkyway.jpg'), tex => { tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; mat.map = tex; mat.needsUpdate = true; mat.opacity = MW_OPACITY; });
  }

  private buildStars() {
    const c = this.cat, n = c.count, pos = new Float32Array(n * 3), col = new Float32Array(n * 3), mag = new Float32Array(n), seed = new Float32Array(n), tw = new Float32Array(n).fill(1);
    for (let i = 0; i < n; i++) {
      const e = equToVec(c.ra[i], c.dec[i]), rgb = bvToRgb(c.bv[i]);
      pos.set([e[0] * R, e[1] * R, e[2] * R], i * 3); col.set(rgb, i * 3); mag[i] = c.mag[i]; seed[i] = (c.hip[i] * 0.6180339) % 1;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aMag', new THREE.BufferAttribute(mag, 1)); g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1)); g.setAttribute('aTw', new THREE.BufferAttribute(tw, 1));
    this.starMat = new THREE.ShaderMaterial({
      vertexShader: STAR_VERT, fragmentShader: STAR_FRAG, transparent: true, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false,
      uniforms: { uPx: { value: 1 }, uZoom: { value: 1 }, uLimMag: { value: 6 }, uTime: { value: 0 }, uGround: { value: 1 }, uDim: { value: 1 } },
    });
    const pts = new THREE.Points(g, this.starMat); pts.renderOrder = 5; pts.frustumCulled = false; this.sky.add(pts);
  }

  /** Adds the fainter stars (magnitude 6.5 to 8) that appear as the view zooms in. They are scenery: no names, no tapping.
   *  `buf` is stars-deep.bin from the data build: four blocks (right ascension, declination, magnitude, colour), brightest star first. */
  addDeepStars(buf: ArrayBuffer) {
    const n = Math.floor(buf.byteLength / 6); if (!n || this.deep) return;
    const ra = new Uint16Array(buf, 0, n), dec = new Int16Array(buf, n * 2, n), m = new Uint8Array(buf, n * 4, n), bv = new Int8Array(buf, n * 5, n);
    const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), mag = new Float32Array(n), seed = new Float32Array(n), tw = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const e = equToVec(ra[i] / 65536 * 360, dec[i] / 32767 * 90);
      pos.set([e[0] * R, e[1] * R, e[2] * R], i * 3); col.set(bvToRgb(bv[i] / 50), i * 3); mag[i] = 6.5 + m[i] / 100; seed[i] = (i * 0.6180339) % 1;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aMag', new THREE.BufferAttribute(mag, 1)); g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1)); g.setAttribute('aTw', new THREE.BufferAttribute(tw, 1));
    const pts = new THREE.Points(g, this.starMat); pts.renderOrder = 4; pts.frustumCulled = false; pts.visible = false; this.sky.add(pts);
    this.deep = { pts, mag };
  }

  private buildBodies() {
    const ids = Object.keys(PLANET_RGB), n = ids.length;
    this.bodyGeo = new THREE.BufferGeometry();
    this.bodyGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    this.bodyGeo.setAttribute('aColor', new THREE.BufferAttribute(new Float32Array(ids.flatMap(id => PLANET_RGB[id])), 3));
    this.bodyGeo.setAttribute('aMag', new THREE.BufferAttribute(new Float32Array(n).fill(9), 1));
    this.bodyGeo.setAttribute('aSeed', new THREE.BufferAttribute(new Float32Array(n), 1));
    this.bodyGeo.setAttribute('aTw', new THREE.BufferAttribute(new Float32Array(n), 1));   // planets do not twinkle
    const pts = new THREE.Points(this.bodyGeo, this.starMat); pts.renderOrder = 6; pts.frustumCulled = false; this.sky.add(pts);

    const disc = (size: number, paint: (g: CanvasRenderingContext2D, s: number) => void) => { const cv = document.createElement('canvas'); cv.width = cv.height = size; paint(cv.getContext('2d')!, size); return cv; };
    const sunTex = new THREE.CanvasTexture(disc(256, (g, s) => {
      const gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
      gr.addColorStop(0, 'rgba(255,252,235,1)'); gr.addColorStop(0.09, 'rgba(255,244,200,1)'); gr.addColorStop(0.14, 'rgba(255,214,130,0.55)'); gr.addColorStop(0.4, 'rgba(255,180,90,0.14)'); gr.addColorStop(1, 'rgba(255,160,80,0)');
      g.fillStyle = gr; g.fillRect(0, 0, s, s);
    }));
    const plane = (tex: THREE.Texture, deg: number, blend: THREE.Blending) => {
      const size = 2 * R * 0.98 * Math.tan(deg * DEG / 2);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({ map: tex, transparent: true, blending: blend, depthTest: false, depthWrite: false, side: THREE.DoubleSide }));
      m.renderOrder = 7; m.frustumCulled = false; m.matrixAutoUpdate = false; this.sky.add(m); return m;
    };
    this.sun = plane(sunTex, 16, THREE.AdditiveBlending);
    this.moonCanvas.width = this.moonCanvas.height = 256;
    this.loadMoonMap();
    this.moonTex = new THREE.CanvasTexture(this.moonCanvas);
    this.moon = plane(this.moonTex, 3.2, THREE.NormalBlending);   // drawn about 6× its real size so the phase is visible
    for (const [id, deg] of Object.entries(PLANET_DISC)) {
      const sat = id === 'planet:saturn', cv = document.createElement('canvas'); cv.width = cv.height = sat ? 384 : 160;
      const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
      const mesh = plane(tex, deg / (2 * (sat ? SATURN_BALL : BALL)), THREE.NormalBlending); mesh.visible = false; mesh.renderOrder = 8;
      this.discs.push({ id, mesh, cv, tex, key: '' });
    }
  }

  /** A small picture of a planet: its colours and bands, Saturn's rings opened as they are now, and the phase of the inner planets. The lit side faces +X. */
  private paintPlanet(id: string, cv: HTMLCanvasElement, phase: number, tilt: number) {
    const s = cv.width, g = cv.getContext('2d')!, c = s / 2, sat = id === 'planet:saturn', r = s * (sat ? SATURN_BALL : BALL);
    g.clearRect(0, 0, s, s);
    const onBall = (draw: () => void) => { g.save(); g.beginPath(); g.arc(c, c, r, 0, 7); g.clip(); draw(); g.restore(); };
    const fill = (col: string) => onBall(() => { g.fillStyle = col; g.fillRect(0, 0, s, s); });
    const bands = (list: [number, number, string][]) => onBall(() => { for (const [y, h, col] of list) { g.fillStyle = col; g.fillRect(c - r, c + (y - h / 2) * r, 2 * r, h * r); } });
    const spot = (x: number, y: number, rx: number, ry: number, col: string) => onBall(() => { g.fillStyle = col; g.beginPath(); g.ellipse(c + x * r, c + y * r, rx * r, ry * r, 0, 0, 7); g.fill(); });
    // Saturn's rings as three flat bands, drawn whole behind the ball and then again over its near half.
    const open = Math.max(0.035, Math.abs(Math.sin(tilt * DEG)));
    const rings = (near: boolean) => {
      g.save(); if (near) { g.beginPath(); g.rect(0, tilt >= 0 ? c : 0, s, c); g.clip(); }
      for (const [a, b, col] of [[1.24, 1.5, 'rgba(160,142,104,0.5)'], [1.53, 1.95, 'rgba(238,222,180,0.96)'], [2.03, 2.27, 'rgba(206,188,146,0.88)']] as [number, number, string][]) {
        g.fillStyle = col; g.beginPath(); g.ellipse(c, c, b * r, b * r * open, 0, 0, 7); g.ellipse(c, c, a * r, a * r * open, 0, 0, 7); g.fill('evenodd');
      }
      g.restore();
    };
    switch (id) {
      case 'planet:jupiter':
        fill('#EADBC0'); bands([[-0.86, 0.3, '#A8977A'], [-0.56, 0.14, '#CDB590'], [-0.29, 0.2, '#B3875C'], [0.02, 0.1, '#F4EAD6'], [0.3, 0.2, '#B98C60'], [0.58, 0.14, '#C9B08A'], [0.86, 0.3, '#A8977A']]);
        spot(0.3, 0.33, 0.17, 0.1, '#C25A3C'); break;
      case 'planet:saturn':
        rings(false); fill('#EAD8AA'); bands([[-0.8, 0.4, '#C9B383'], [-0.38, 0.16, '#DCC895'], [0.02, 0.18, '#F3E6C2'], [0.4, 0.16, '#D9C48F'], [0.8, 0.4, '#C6AF7F']]); break;
      case 'planet:mars':
        fill('#DB7C4C'); spot(-0.2, 0.1, 0.42, 0.2, 'rgba(140,66,40,0.6)'); spot(0.38, -0.2, 0.26, 0.16, 'rgba(140,66,40,0.5)'); spot(0.1, 0.5, 0.3, 0.12, 'rgba(150,74,44,0.45)');
        spot(0, -0.96, 0.3, 0.1, 'rgba(251,244,236,0.92)'); break;
      case 'planet:venus': fill('#F6ECD0'); bands([[-0.4, 0.2, 'rgba(226,208,164,0.5)'], [0.3, 0.26, 'rgba(230,214,172,0.45)']]); break;
      case 'planet:mercury': fill('#B9AEA2'); spot(-0.3, -0.2, 0.2, 0.2, 'rgba(120,110,100,0.5)'); spot(0.3, 0.3, 0.16, 0.16, 'rgba(126,116,106,0.5)'); spot(0.1, -0.5, 0.12, 0.12, 'rgba(126,116,106,0.45)'); break;
      case 'planet:uranus': fill('#A8E0E4'); spot(0, -0.7, 0.7, 0.34, 'rgba(214,244,244,0.4)'); break;
      case 'planet:neptune': fill('#587CDF'); bands([[-0.34, 0.14, 'rgba(60,90,190,0.7)'], [0.4, 0.2, 'rgba(70,100,200,0.5)']]); spot(0.25, -0.1, 0.2, 0.05, 'rgba(230,240,255,0.7)'); break;
    }
    // A darker rim gives the ball its roundness.
    onBall(() => { const rim = g.createRadialGradient(c, c, r * 0.35, c, c, r); rim.addColorStop(0, 'rgba(0,0,0,0)'); rim.addColorStop(1, 'rgba(8,6,16,0.5)'); g.fillStyle = rim; g.fillRect(0, 0, s, s); });
    // The night side of Mercury, Venus and Mars: everything outside the lit shape (the half facing the Sun, plus or minus the terminator).
    if (phase < 0.985 && (id === 'planet:mercury' || id === 'planet:venus' || id === 'planet:mars')) onBall(() => {
      const k = 1 - 2 * phase; g.fillStyle = 'rgba(7,9,22,0.94)'; g.beginPath(); g.rect(0, 0, s, s);
      g.moveTo(c, c - r); g.arc(c, c, r, -Math.PI / 2, Math.PI / 2); g.ellipse(c, c, Math.abs(k) * r, r, 0, Math.PI / 2, -Math.PI / 2, k > 0); g.closePath(); g.fill('evenodd');
    });
    if (sat) rings(true);
  }

  /** The Moon's near side, cut once from the real map (lon 0 in the middle, east to the right): its brightness per canvas pixel, or -1 off the disc. */
  private moonAlbedo: Float32Array | null = null; private moonSun: THREE.Vector3 | null = null; private moonKey = '';
  private loadMoonMap() {
    const img = new Image(); img.crossOrigin = 'anonymous';
    img.onload = () => {
      const W = 1024, Hh = 512, cv = document.createElement('canvas'); cv.width = W; cv.height = Hh;
      const g = cv.getContext('2d', { willReadFrequently: true })!; g.drawImage(img, 0, 0, W, Hh);
      const src = g.getImageData(0, 0, W, Hh).data, s = this.moonCanvas.width, c = s / 2, r = s * 0.42, out = new Float32Array(s * s).fill(-1);
      for (let j = 0; j < s; j++) for (let i = 0; i < s; i++) {
        const x = (i + 0.5 - c) / r, y = (c - j - 0.5) / r, q = x * x + y * y; if (q > 1) continue;
        const z = Math.sqrt(1 - q), lat = Math.asin(y), lon = Math.atan2(x, z);
        const u = Math.min(W - 1, Math.floor((lon / (2 * Math.PI) + 0.5) * W)), v = Math.min(Hh - 1, Math.floor((0.5 - lat / Math.PI) * Hh)), k = (v * W + u) * 4;
        out[j * s + i] = (src[k] * 0.3 + src[k + 1] * 0.59 + src[k + 2] * 0.11) / 255;
      }
      this.moonAlbedo = out; this.moonKey = ''; if (this.moonSun) this.paintMoon(this.moonSun);
    };
    img.src = assetUrl('data/3d/moon.jpg');
  }

  /** The Moon as it looks now: the real map, north up, lit from the Sun's true direction (sun = the Sun seen from the Moon, in the
   *  picture's frame: x right, y up, z toward us), so the phase and the tilt of the terminator are both right. */
  private paintMoon(sun: THREE.Vector3) {
    this.moonSun = sun.clone();
    const key = `${Math.round(sun.x * 200)},${Math.round(sun.y * 200)},${Math.round(sun.z * 200)},${!!this.moonAlbedo}`; if (key === this.moonKey) return; this.moonKey = key;
    const s = this.moonCanvas.width, g = this.moonCanvas.getContext('2d')!, c = s / 2, r = s * 0.42;
    g.clearRect(0, 0, s, s);
    const halo = g.createRadialGradient(c, c, r * 0.96, c, c, s / 2), lit = Math.max(0.15, (1 + sun.z) / 2);
    halo.addColorStop(0, `rgba(215,225,255,${0.3 * lit})`); halo.addColorStop(1, 'rgba(215,225,255,0)'); g.fillStyle = halo; g.fillRect(0, 0, s, s);
    const im = g.getImageData(0, 0, s, s), d = im.data, alb = this.moonAlbedo;
    for (let j = 0; j < s; j++) for (let i = 0; i < s; i++) {
      const x = (i + 0.5 - c) / r, y = (c - j - 0.5) / r, q = x * x + y * y; if (q > 1) continue;
      const z = Math.sqrt(1 - q), n = x * sun.x + y * sun.y + z * sun.z;
      const t = Math.min(1, Math.max(0, (n + 0.04) / 0.12)), l = t * t * (3 - 2 * t);   // a soft terminator
      const a = alb ? alb[j * s + i] : 0.55, edge = Math.min(1, (1 - Math.sqrt(q)) * r);   // anti-aliased rim
      const v = a * (0.035 + 1.25 * l);   // the dark side keeps a faint earthshine
      const k = (j * s + i) * 4;
      d[k] = Math.min(255, v * 238 + 9 * (1 - l)); d[k + 1] = Math.min(255, v * 238 + 12 * (1 - l)); d[k + 2] = Math.min(255, v * 230 + 26 * (1 - l));
      d[k + 3] = Math.round(255 * edge + d[k + 3] * (1 - edge));
    }
    g.putImageData(im, 0, 0);
    this.moonTex.needsUpdate = true;
  }

  private buildSats() {
    this.satGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(600 * 3), 3)); this.satGeo.setDrawRange(0, 0);
    const cv = document.createElement('canvas'); cv.width = cv.height = 32; const g = cv.getContext('2d')!;
    const gr = g.createRadialGradient(16, 16, 0, 16, 16, 16); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.3, 'rgba(190,225,255,0.8)'); gr.addColorStop(1, 'rgba(160,200,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 32, 32);
    this.satPts = new THREE.Points(this.satGeo, new THREE.PointsMaterial({ map: new THREE.CanvasTexture(cv), size: 7, sizeAttenuation: false, transparent: true, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false, color: 0xcfe6ff }));
    this.satPts.renderOrder = 7; this.satPts.frustumCulled = false; this.scene.add(this.satPts);
  }

  /** Coordinate grids, drawn faintly under the stars: right ascension / declination turns with the sky, altitude / azimuth stays put. */
  /** Two spacings of each grid: every 30° for the wide view, every 15° when zoomed in, so the sky never gets crowded with lines. */
  private grids: Record<'eq' | 'alt', [LineSegments2, LineSegments2]> = {} as Record<'eq' | 'alt', [LineSegments2, LineSegments2]>;
  private gridStep() { return this.fov > 95 ? 30 : 15; }
  private buildGrids() {
    const push = (out: number[], f: (t: number) => number[], from: number, to: number, step: number) => { for (let t = from; t < to - 1e-6; t += step) { const a = f(t), b = f(Math.min(to, t + step)); out.push(a[0] * R, a[1] * R, a[2] * R, b[0] * R, b[1] * R, b[2] * R); } };
    const make = (st: number) => {
      const eq: number[] = [], alt: number[] = [];
      for (let d = -90 + st; d < 90; d += st) push(eq, ra => equToVec(ra, d), 0, 360, 2);
      for (let r = 0; r < 360; r += st) push(eq, d => equToVec(r, d), -90 + st, 90 - st, 2);
      for (let a = st; a < 90; a += st) push(alt, z => worldFromAltAz(a, z), 0, 360, 2);
      for (let z = 0; z < 360; z += st) push(alt, a => worldFromAltAz(a, z), 0, 90 - st, 2);
      const e = this.lineObj(eq, '#7fd3c8', 1, 0.32, 2), h = this.lineObj(alt, '#c3a8ff', 1, 0.3, 2);
      this.sky.remove(h); this.scene.add(h); e.visible = h.visible = false; return [e, h];
    };
    const [e30, h30] = make(30), [e15, h15] = make(15);
    this.grids = { eq: [e30, e15], alt: [h30, h15] };
  }

  private lineObj(positions: number[], color: string, width: number, opacity: number, order: number) {
    const g = new LineSegmentsGeometry(); g.setPositions(positions);
    const m = new LineMaterial({ color: new THREE.Color(color).getHex(), linewidth: width, transparent: true, opacity, depthTest: false, depthWrite: false });
    m.resolution.set(this.w, this.h); this.lineMats.push(m);
    const o = new LineSegments2(g, m); o.renderOrder = order; o.frustumCulled = false; this.sky.add(o); return o;
  }
  private segs(lines: number[][], out: number[] = []) {
    for (const l of lines) for (let i = 0; i + 3 < l.length; i += 2) { const a = equToVec(l[i], l[i + 1]), b = equToVec(l[i + 2], l[i + 3]); out.push(a[0] * R, a[1] * R, a[2] * R, b[0] * R, b[1] * R, b[2] * R); }
    return out;
  }
  private buildLines() {
    const all: number[] = []; for (const c of this.cat.constellations) this.segs(c.lines, all);
    this.linesAll = this.lineObj(all, '#93b2f2', 1.1, 0.3, 3);
  }
  /** Keeps a gold, self-drawing stick figure for every constellation in `shown`. */
  private syncHighlights(dt: number) {
    for (const [id, h] of this.hl) if (!this.shown.has(id)) {
      for (const o of [h.line, h.glow]) { this.sky.remove(o); o.geometry.dispose(); this.lineMats = this.lineMats.filter(m => m !== o.material); (o.material as LineMaterial).dispose(); }
      this.hl.delete(id);
    }
    for (const id of this.shown) if (!this.hl.has(id)) {
      const a = asterismOf(id), c = a ? null : this.cat.conById.get(id), src = a ? asterismLines(this.cat, a) : c?.lines; if (!src || !src.length) continue;
      const p = this.segs(src); let total = 0;
      for (let i = 0; i < p.length; i += 6) total += Math.hypot(p[i + 3] - p[i], p[i + 4] - p[i + 1], p[i + 5] - p[i + 2]);
      const glow = this.lineObj(p, a ? '#96DEFF' : GOLD, a ? 7 : 6, 0, 3), line = this.lineObj(p, a ? '#BFEBFF' : GOLD_SOFT, a ? 2.2 : 1.7, 0.95, 4);
      line.computeLineDistances(); const m = line.material as LineMaterial; m.dashed = true; m.dashSize = 0.001; m.gapSize = total * 3;
      this.hl.set(id, { line, glow, total, t: 0 });
    }
    for (const [id, h] of this.hl) {
      if (h.t < 1) {   // the lines draw themselves from star to star
        h.t = this.reducedMotion.matches ? 1 : Math.min(1, h.t + dt / 800); const e = 1 - Math.pow(1 - h.t, 2), m = h.line.material as LineMaterial;
        m.dashSize = Math.max(0.001, h.total * e);
        if (h.t >= 1) m.dashed = false;
      }
      // Keep a faint skeleton visible through the artwork, even at full reveal.
      const reveal = this.arts.get(id)?.reveal ?? 0;
      const fade = reveal * reveal * (3 - 2 * reveal);
      (h.line.material as LineMaterial).opacity = 0.95 - 0.68 * fade;
      (h.glow.material as LineMaterial).opacity = 0.15 * h.t * (1 - fade);
      h.line.visible = h.glow.visible = this.layers.lines;
    }
  }
  /** Constellation that must stay drawn wherever the user looks: the guide target's, or one tapped by name. */
  private pinnedCons(): string[] {
    const out: string[] = [];
    if (this.guide) { const o = getObj(this.cat, this.guide); const c = o?.kind === 'constellation' ? o.id.slice(4) : o?.kind === 'star' || o?.kind === 'dso' ? o.con : undefined; if (c) out.push(c); }
    if (this.selected?.startsWith('con:')) out.push(this.selected.slice(4));
    // a star pattern draws only its own lines, under its own key
    for (const id of [this.selected, this.guide]) if (id?.startsWith('pat:')) out.push(id);
    return out;
  }

  private buildArt() {
    const N = 8;
    for (const c of this.cat.constellations) {
      if (!c.art) continue;
      const an = c.art.a.map(a => ({ p: [a[0], a[1]] as [number, number], v: v3(equToVec(a[2], a[3])) }));
      const center = an[0].v.clone().add(an[1].v).add(an[2].v).normalize();
      const pole = Math.abs(center.z) > 0.98 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1);
      const east = new THREE.Vector3().crossVectors(pole, center).normalize(), north = new THREE.Vector3().crossVectors(center, east);
      // Gnomonic (tangent-plane) coordinates of the three anchor stars, then the affine map image px → plane.
      const q = an.map(a => { const k = 1 / a.v.dot(center); return [a.v.dot(east) * k, a.v.dot(north) * k]; });
      const [p1, p2, p3] = an.map(a => a.p), det = (p1[0] - p3[0]) * (p2[1] - p3[1]) - (p2[0] - p3[0]) * (p1[1] - p3[1]);
      if (Math.abs(det) < 1e-6) continue;
      const sol = (k: number) => { const a = ((q[0][k] - q[2][k]) * (p2[1] - p3[1]) - (q[1][k] - q[2][k]) * (p1[1] - p3[1])) / det, b = ((p1[0] - p3[0]) * (q[1][k] - q[2][k]) - (p2[0] - p3[0]) * (q[0][k] - q[2][k])) / det; return [a, b, q[2][k] - a * p3[0] - b * p3[1]]; };
      const X = sol(0), Y = sol(1), pos: number[] = [], uv: number[] = [], idx: number[] = [];
      for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
        const px = (i / N) * c.art.w, py = (j / N) * c.art.h, x = X[0] * px + X[1] * py + X[2], y = Y[0] * px + Y[1] * py + Y[2];
        const d = center.clone().addScaledVector(east, x).addScaledVector(north, y).normalize().multiplyScalar(R * 1.05);
        pos.push(d.x, d.y, d.z); uv.push(i / N, 1 - j / N);
      }
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = j * (N + 1) + i, b = a + 1, cc = a + N + 1, d = cc + 1; idx.push(a, cc, b, b, cc, d); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
      const mat = new THREE.ShaderMaterial({ vertexShader: ART_VERT, fragmentShader: ART_FRAG, transparent: true, blending: THREE.AdditiveBlending, premultipliedAlpha: true, side: THREE.DoubleSide, depthTest: false, depthWrite: false,
        uniforms: { map: { value: null }, uStyle: { value: c.art.style ?? 0 }, uReveal: { value: 0 }, uOpacity: { value: 1 }, uTime: this.uTime, uTexel: { value: new THREE.Vector2(1 / c.art.w, 1 / c.art.h) } } });
      const mesh = new THREE.Mesh(g, mat); mesh.renderOrder = 2; mesh.frustumCulled = false; mesh.visible = false; this.sky.add(mesh);
      this.arts.set(c.id, { id: c.id, mesh, mat, center, file: c.art.f, style: c.art.style ?? 0, state: 'none', used: 0, reveal: 0 });
    }
  }

  // ---------------------------------------------------------------- inputs from the app
  resize(w: number, h: number) {
    this.w = w; this.h = h; this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.gl.setPixelRatio(this.dpr); this.gl.setSize(w, h, false);
    const o = this.ctx.canvas; o.width = Math.round(w * this.dpr); o.height = Math.round(h * this.dpr);
    this.cam.aspect = w / h; this.lineMats.forEach(m => m.resolution.set(w, h));
  }

  /** Call when the language changes: rebuilds the label lists with localized names. */
  setLanguage(lang: string, fontDisplay: string, fontBody: string, rtl: boolean, cardinals: string[]) {
    this.lang = lang; this.fontDisplay = fontDisplay; this.fontBody = fontBody; this.rtl = rtl; this.cardinals = cardinals;
    const c = this.cat;
    this.conLabels = c.constellations.map(k => ({ id: 'con:' + k.id, v: v3(equToVec(k.c[0], k.c[1])), mag: k.rank, text: nameOf(getObj(c, 'con:' + k.id), lang) }));
    this.starLabels = Object.entries(c.starNames).filter(([, s]) => s.n).map(([hip]) => { const i = c.hipIndex.get(+hip)!; return { id: 'star:' + hip, v: v3(equToVec(c.ra[i], c.dec[i])), mag: c.mag[i], text: nameOf(getObj(c, 'star:' + hip), lang) }; }).sort((a, b) => a.mag - b.mag);
    // The stars of a star pattern are named when the pattern is picked.
    for (const a of ASTERISMS) for (const h of new Set(a.segs.flat())) { const st = this.starLabels.find(l => l.id === 'star:' + h); if (st) (st.cons ??= []).push('pat:' + a.key); }
    // Which figure each named star belongs to, so names in the focused constellation take priority.
    for (const k of c.constellations) for (const line of k.lines) for (let j = 0; j < line.length; j += 2) {
      const v = v3(equToVec(line[j], line[j + 1]));
      for (const st of this.starLabels) if (st.v.dot(v) > 0.99998) { (st.cons ??= []).includes(k.id) || st.cons.push(k.id); break; }
    }
    this.dsoLabels = c.dsos.map(o => ({ id: 'dso:' + o.id, kind: o.kind, v: v3(equToVec(o.ra, o.dec)), mag: o.mag, text: o.alt ? nameOf(getObj(c, 'dso:' + o.id), lang) : o.id })).sort((a, b) => a.mag - b.mag);
  }

  /** Sets the simulated time and observer; recomputes the sky rotation and (every few minutes of sim time) the planets. */
  setTime(ms: number, lat: number, lon: number) {
    this.time = ms; this.lat = lat; this.lon = lon;
    this.updateLandscape((Math.round(lat * 10) * 0.137 + Math.round(lon * 10) * 0.071) % 97);   // a view of its own for each place
    const date = new Date(ms), m = skyMatrix(date, lat, lon);
    this.skyM.set(m[0], m[1], m[2], 0, m[3], m[4], m[5], 0, m[6], m[7], m[8], 0, 0, 0, 0, 1);
    this.sky.matrix.copy(this.skyM); this.sky.matrixWorldNeedsUpdate = true;
    // also when the comet and asteroid list arrives, which is after the first frames
    if (Math.abs(ms - this.lastBodies) > 120e3 || this.minorSeen !== smallCount() || (!this.titanSeen && saturnMoons(date).length > 0)) { this.lastBodies = ms; this.minorSeen = smallCount(); this.updateBodies(date); this.titanSeen = this.jmoons.length > 4; }
  }
  private updateBodies(date: Date) {
    this.bodies = bodyStates(date, this.lat, this.lon);
    const day = new Intl.DateTimeFormat(document.documentElement.lang || undefined, { day: 'numeric', month: 'short' });
    this.showers = activeShowers(date).map(({ s, peak }) => ({ id: 'shower:' + s.id, v: v3(equToVec(s.ra, s.dec)), text: `${t(`shower.${s.id}` as StringKey)} · ${t('shower.peak', { date: day.format(peak) })}` }));
    this.minor = smallBodiesNow(date).map(m => ({ id: m.id, v: v3(m.dir), tail: v3(m.tail), name: m.name, mag: m.mag, comet: m.comet }));
    try { this.jmoons = [...jupiterMoons(date).map(m => ({ m, host: 'planet:jupiter' })), ...saturnMoons(date).map(m => ({ m, host: 'planet:saturn' }))].map(({ m, host }) => ({ v: v3(equToVec(m.ra, m.dec)), name: t(`moon.${m.id}` as StringKey), host, radii: Math.hypot(m.east, m.north) })); } catch { this.jmoons = []; }
    const pos = this.bodyGeo.getAttribute('position') as THREE.BufferAttribute, mag = this.bodyGeo.getAttribute('aMag') as THREE.BufferAttribute;
    Object.keys(PLANET_RGB).forEach((id, i) => { const b = this.bodies.find(x => x.id === id)!, e = equToVec(b.ra, b.dec); pos.setXYZ(i, e[0] * R, e[1] * R, e[2] * R); mag.setX(i, id === 'planet:pluto' ? 6.4 : Math.min(b.mag, 2.2) - 0.8); });   // Pluto is far too faint to see: a marker that appears only when zoomed in
    pos.needsUpdate = mag.needsUpdate = true;
    const s = this.bodies.find(b => b.id === 'sun')!, mo = this.bodies.find(b => b.id === 'moon')!;
    const sv = v3(equToVec(s.ra, s.dec)), mv = v3(equToVec(mo.ra, mo.dec));
    const place = (mesh: THREE.Mesh, dir: THREE.Vector3, xHint: THREE.Vector3) => {
      const z = dir.clone().negate(), x = xHint.clone().addScaledVector(dir, -xHint.dot(dir)).normalize(), y = new THREE.Vector3().crossVectors(z, x);
      mesh.matrix.makeBasis(x, y, z).setPosition(dir.clone().multiplyScalar(R * 0.98)); mesh.matrixWorldNeedsUpdate = true;
    };
    place(this.sun, sv, new THREE.Vector3(0, 0, 1));
    // The Moon's picture keeps its north toward the pole of the ecliptic (the Moon's own axis is within 1.5° of it), and is lit from where the Sun really is.
    const ecl = new THREE.Vector3(0, -Math.sin(23.44 * DEG), Math.cos(23.44 * DEG)), my = ecl.clone().addScaledVector(mv, -ecl.dot(mv)).normalize(), mz = mv.clone().negate(), mx = new THREE.Vector3().crossVectors(my, mz);
    this.moon.matrix.makeBasis(mx, my, mz).setPosition(mv.clone().multiplyScalar(R * 0.98)); this.moon.matrixWorldNeedsUpdate = true;
    this.paintMoon(new THREE.Vector3(sv.dot(mx), sv.dot(my), sv.dot(mz)).normalize());
    for (const d of this.discs) {
      const b = this.bodies.find(x => x.id === d.id); if (!b) continue;
      place(d.mesh, v3(equToVec(b.ra, b.dec)), sv);   // lit side toward the Sun, bands along the plane of the planets
      const key = `${Math.round(b.phase * 60)}|${Math.round((b.ringTilt ?? 0) * 2)}`;
      if (key !== d.key) { d.key = key; this.paintPlanet(d.id, d.cv, b.phase, b.ringTilt ?? 0); d.tex.needsUpdate = true; }
    }
    this.discMix = -1;   // brightness of the planets' points is set again below
    this.onBodies?.(this.bodies);
  }

  setSatellites(s: SatPoint[]) {
    this.sats = s;
    const pos = this.satGeo.getAttribute('position') as THREE.BufferAttribute; let n = 0;
    for (const p of s) { if (!p.sunlit || n >= 600) continue; pos.setXYZ(n++, p.dir[0] * R * 0.9, p.dir[1] * R * 0.9, p.dir[2] * R * 0.9); }
    pos.needsUpdate = true; this.satGeo.setDrawRange(0, n);
  }

  /** Orientation from the phone's sensors, already expressed in the world frame. */
  setSensorQuaternion(q: THREE.Quaternion) { this.sensorQ.copy(q); this.hasSensorQ = true; this.onSensor?.(q); }
  /** Also told of each reading from the phone's sensors (the flight to the stars steers with them). */
  onSensor: ((q: THREE.Quaternion) => void) | null = null;

  // ---------------------------------------------------------------- view control
  degPerPx() { return this.vfov() / this.h; }
  /** `fov` spans the longer screen side; three.js wants the vertical one. */
  private vfov(f = this.fov) { return this.w <= this.h ? f : 2 * Math.atan(Math.tan(f * DEG / 2) / (this.w / this.h)) / DEG; }

  focusTap(id: ObjId | null) {
    if (this.fly?.tapTarget) this.fly = null;
    if (!id || this.ar || this.mode !== 'touch' || this.reducedMotion.matches) return;
    // Leave room for the details card. Repeated taps never compound the zoom.
    const wide = id.startsWith('con:') || id.startsWith('pat:');
    this.flyTo(id, wide ? this.fov : Math.min(this.fov, 42), 0.12);
    if (this.fly) {
      this.fly.tapTarget = id;
      this.fly.dur = 950;
      this.fly.bump = 0;
    }
  }

  drag(dx: number, dy: number) {
    this.fly = null;
    if (this.mode === 'sensor') return;   // the phone steers. A sideways correction goes through the compass alignment (yawOffset)
    const k = this.degPerPx();
    this.az = (this.az - dx * k / Math.max(0.25, Math.cos(this.alt * DEG)) + 360) % 360;
    this.alt = clamp(this.alt + dy * k, -89.5, 89.5);
    this.vAz = this.vAlt = 0;
  }
  fling(vx: number, vy: number) { if (this.mode !== 'touch') return; const k = this.degPerPx(); this.vAz = -vx * k / Math.max(0.25, Math.cos(this.alt * DEG)); this.vAlt = vy * k; }
  zoomBy(factor: number) { if (this.ar) return; this.fov = clamp(this.fov / factor, MIN_FOV, 110); if (this.fly) { this.fly.fromFov = this.fly.toFov = this.fov; this.fly.bump = 0; } }

  /** Zooms like `zoomBy`, but with an object in view it stays under the same point of the screen: zooming in on what is selected closes in on it. */
  zoomToward(factor: number, id: ObjId | null) {
    if (this.fly?.tapTarget) this.fly = null;
    const before = this.fov, p = id && this.mode === 'touch' && !this.fly ? this.screenOf(id) : null; this.zoomBy(factor);
    if (!p || this.fov === before) return;
    const k = Math.tan(before * DEG / 2) / Math.tan(this.fov * DEG / 2);
    this.drag((p.x - this.w / 2) * (1 - k), (p.y - this.h / 2) * (1 - k));
  }

  /** World-frame unit direction of any object right now, or null if unknown. */
  dirOf(id: ObjId): THREE.Vector3 | null {
    if (isSmallBody(id)) { const m = this.minor.find(x => x.id === id) ?? smallInfo(id, new Date(this.time)); return m ? ('v' in m ? m.v.clone() : v3(m.dir)).applyMatrix4(this.skyM) : null; }
    if (id.startsWith('shower:')) { const sh = showerById(id.slice(7)); return sh ? v3(equToVec(sh.ra, sh.dec)).applyMatrix4(this.skyM) : null; }
    if (id.startsWith('sat:')) {
      // The drawn list holds only what is up and switched on: a satellite under the horizon, or with its layer off, can still be pointed at.
      const s = this.sats.find(x => x.id === id); if (s) return v3(s.dir);
      const l = satInfo(id, new Date(this.time), this.lat, this.lon); return l ? v3(worldFromAltAz(l.alt, l.az)) : null;
    }
    const o = getObj(this.cat, id, this.bodies); if (!o) return null;
    return v3(equToVec(o.ra, o.dec)).applyMatrix4(this.skyM);
  }
  /** Where an object is on the screen now, in CSS pixels, or null when it is behind the viewer or off the screen. */
  screenOf(id: ObjId): { x: number; y: number } | null {
    const d = this.dirOf(id); if (!d) return null; const p = this.toScreen(d, { x: 0, y: 0, front: true });
    return p.front && p.x > 0 && p.x < this.w && p.y > 0 && p.y < this.h ? { x: p.x, y: p.y } : null;
  }
  /** True at the closest zoom the sky allows. */
  atClosest() { return this.fov <= MIN_FOV + 0.01; }
  /** Smoothly turns the view to an object (touch mode only; with sensors the user turns the phone).
   *  `lift` places the object above the centre of the screen, as a fraction of the view's height (for a card that covers the lower part). */
  flyTo(id: ObjId, zoomTo?: number, lift = 0) {
    const d = this.dirOf(id); if (!d || this.mode !== 'touch') return;
    let toAlt = Math.asin(clamp(d.y, -1, 1)) / DEG; const toAz = (Math.atan2(d.x, -d.z) / DEG + 360) % 360;
    const pic = this.dsoPics.get(id); if (!zoomTo && pic && !this.ar) zoomTo = Math.min(this.fov, clamp(pic.deg * 4.5, MIN_FOV, 40));   // close enough for the photo to fill a good part of the view
    const pat = asterismOf(id); if (pat && !zoomTo) {   // frame the whole pattern
      const pts = [...new Set(pat.segs.flat())].map(h => this.cat.hipIndex.get(h)).filter((i): i is number => i !== undefined).map(i => v3(equToVec(this.cat.ra[i], this.cat.dec[i])).applyMatrix4(this.skyM));
      const span = Math.max(...pts.map(v => Math.acos(clamp(v.dot(d), -1, 1)) / DEG)); zoomTo = clamp(span * 2.8 * Math.max(this.w, this.h) / Math.min(this.w, this.h), 28, 100);
    }
    const con = id.startsWith('con:') ? this.cat.conById.get(id.slice(4)) : undefined;
    if (con?.fr && !zoomTo) zoomTo = clamp(con.fr * 2.6 * Math.max(this.w, this.h) / Math.min(this.w, this.h), 30, 100);   // frame the whole figure
    const toFov = zoomTo ? clamp(zoomTo, MIN_FOV, 110) : this.fov;
    if (lift) toAlt = clamp(toAlt - lift * this.vfov(toFov), -89, 89);
    // A long way to go reads as a story: the view draws back a little, glides across, and closes in on the new object.
    const here = this.forward(), dist = Math.acos(clamp(here.dot(d), -1, 1)) / DEG;
    const bump = dist > 12 ? Math.min(45, dist * 0.45, 110 - Math.max(this.fov, toFov)) : 0;
    // Already there (pressed again, or the view arrived a moment ago): nothing to move, so the target just pulses to show where it is.
    const turn = Math.hypot(((toAz - this.az + 540) % 360 - 180) * Math.cos(toAlt * DEG), toAlt - this.alt);
    this.vAz = this.vAlt = 0;
    if (turn < 0.3 && Math.abs(toFov - this.fov) < 0.5) { this.fly = null; this.pulse = { id, t: 0 }; return; }
    this.fly = { fromAz: this.az, fromAlt: this.alt, toAz, toAlt, t: 0, dur: 1300 + Math.min(2300, dist * 22), fromFov: this.fov, toFov, bump: Math.max(0, bump), pulse: id };
  }
  /** A ring that swells out of an object and fades, to show where it is. Plays when a flight ends. */
  private pulse: { id: ObjId; t: number } | null = null;

  /** True while the view is moving by itself (fly-to or a flick still coasting). */
  isAnimating() { return !!this.fly || !!this.pulse || Math.abs(this.vAz) + Math.abs(this.vAlt) > 0.002; }

  private updateCamera(dt: number) {
    if (this.fly?.tapTarget && (this.fly.tapTarget !== this.selected || this.ar || this.mode !== 'touch' || this.reducedMotion.matches)) this.fly = null;
    if (this.mode === 'sensor' && this.hasSensorQ) {
      const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -this.yawOffset * DEG).multiply(this.sensorQ);
      // Adaptive smoothing: a hand held still shakes by a fraction of a degree, so small differences are followed slowly
      // (a calm picture), while a real turn of the phone is followed almost at once (no lag).
      const gap = this.cam.quaternion.angleTo(q) / DEG, tau = gap < 0.4 ? 320 : gap > 5 ? 40 : 320 - (gap - 0.4) / 4.6 * 280;
      this.cam.quaternion.slerp(q, 1 - Math.exp(-dt / tau));
      const f = new THREE.Vector3(0, 0, -1).applyQuaternion(this.cam.quaternion);
      this.alt = Math.asin(clamp(f.y, -1, 1)) / DEG; this.az = (Math.atan2(f.x, -f.z) / DEG + 360) % 360;
    } else {
      if (this.fly) {
        const f = this.fly; f.t = Math.min(1, f.t + dt / f.dur);
        const e = f.tapTarget ? f.t * f.t * (3 - 2 * f.t) : f.bump ? (f.t < 0.5 ? 4 * f.t ** 3 : 1 - (-2 * f.t + 2) ** 3 / 2) : 1 - Math.pow(1 - f.t, 3);
        if (!this.ar) this.fov = clamp(f.fromFov + (f.toFov - f.fromFov) * e + f.bump * Math.sin(Math.PI * f.t), MIN_FOV, 110);
        const dAz = ((f.toAz - f.fromAz + 540) % 360) - 180;
        this.az = (f.fromAz + dAz * e + 360) % 360; this.alt = f.fromAlt + (f.toAlt - f.fromAlt) * e;
        if (f.t >= 1) { this.fly = null; if (f.pulse) this.pulse = { id: f.pulse, t: 0 }; }
      } else if (Math.abs(this.vAz) + Math.abs(this.vAlt) > 0.002) {
        this.az = (this.az + this.vAz * dt + 360) % 360; this.alt = clamp(this.alt + this.vAlt * dt, -89.5, 89.5);
        const k = Math.exp(-dt / 320); this.vAz *= k; this.vAlt *= k;
      }
      this.cam.quaternion.setFromEuler(new THREE.Euler(this.alt * DEG, -this.az * DEG, 0, 'YXZ'));
    }
    this.cam.fov = this.vfov(); this.cam.updateProjectionMatrix(); this.cam.updateMatrixWorld(true);
  }

  // ---------------------------------------------------------------- per-frame work
  private tmp = new THREE.Vector3();
  /** Projects a world direction to CSS pixels. `front` is false when it is behind the viewer. */
  private toScreen(world: THREE.Vector3, out: { x: number; y: number; front: boolean }) {
    this.tmp.copy(world).multiplyScalar(R).applyMatrix4(this.cam.matrixWorldInverse);
    out.front = this.tmp.z < 0; this.tmp.applyMatrix4(this.cam.projectionMatrix);
    out.x = (this.tmp.x * 0.5 + 0.5) * this.w; out.y = (-this.tmp.y * 0.5 + 0.5) * this.h; return out;
  }
  private forward() { return new THREE.Vector3(0, 0, -1).applyQuaternion(this.cam.quaternion); }

  frame(dt: number) {
    this.frameNo++;
    this.updateCamera(dt);
    if (this.pulse && (this.pulse.t += dt / PULSE_MS) >= 1) this.pulse = null;
    const zoom = 65 / this.fov, L = this.layers, u = this.starMat.uniforms;
    u.uPx.value = this.dpr; u.uZoom.value = clamp(zoom, 0.7, 3); u.uTime.value = performance.now() / 1000;
    const lim = clamp((this.layers.advanced ? 6.5 : 5.6) + Math.log2(zoom) * 1.3, 4.6, this.deep ? DEEP_LIMIT : 6.6); u.uLimMag.value = lim;
    if (this.deep) {
      // Sorted by brightness, so only the stars the zoom has reached are sent to the graphics chip.
      const m = this.deep.mag; let lo = 0, hi = m.length;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (m[mid] < lim) lo = mid + 1; else hi = mid; }
      this.deep.pts.visible = lo > 0; this.deep.pts.geometry.setDrawRange(0, lo);
    }
    // Light of the day: the sky and the ground brighten from about 8° below the horizon (end of twilight) to 8° above.
    const sunY = this.bodies.length ? this.dirOf('sun')?.y ?? -1 : -1, sd = clamp((sunY + 0.14) / 0.28, 0, 1), day = sd * sd * (3 - 2 * sd);
    this.uDay.value += (day - this.uDay.value) * Math.min(1, dt / 250); this.uTwi.value = clamp(1 - Math.abs(sunY + 0.03) / 0.12, 0, 1) * 0.8;
    u.uGround.value = L.ground && !this.ar ? 1 : 0; u.uDim.value = (this.ar ? 0.35 + 0.65 * this.arMix : 1) * (1 - 0.3 * this.uDay.value);
    this.bg.visible = !this.ar; this.ground.visible = L.ground && !this.ar && this.landReady;
    { const fine = this.gridStep() === 15; this.grids.eq[0].visible = !!L.gridEq && !fine; this.grids.eq[1].visible = !!L.gridEq && fine; this.grids.alt[0].visible = !!L.gridAlt && !fine; this.grids.alt[1].visible = !!L.gridAlt && fine; }
    this.mw.visible = L.milkyway; if ((this.mw.material as THREE.MeshBasicMaterial).map) (this.mw.material as THREE.MeshBasicMaterial).opacity = (this.ar ? 0.6 * MW_OPACITY * this.arMix : MW_OPACITY) * (1 - 0.8 * this.uDay.value);
    this.linesAll.visible = L.lines; (this.linesAll.material as LineMaterial).opacity = L.gridAlt || L.gridEq ? 0.14 : 0.3;   /* fainter under a grid */ this.uTime.value = performance.now() / 1000;
    this.sun.visible = this.moon.visible = L.planets; this.satPts.visible = L.satellites;
    // Planet pictures fade in as the zoom closes in (never in the camera view, which does not zoom); the glowing point under each one shrinks to a soft halo.
    const mix = L.planets && !this.ar ? clamp((DISC_FROM - this.fov) / (DISC_FROM - DISC_FULL), 0, 1) : 0;
    for (const d of this.discs) { d.mesh.visible = mix > 0; (d.mesh.material as THREE.MeshBasicMaterial).opacity = mix; }
    if (mix !== this.discMix && this.bodies.length) {
      this.discMix = mix; const mag = this.bodyGeo.getAttribute('aMag') as THREE.BufferAttribute;
      Object.keys(PLANET_RGB).forEach((id, i) => { const b = this.bodies.find(x => x.id === id); if (b) mag.setX(i, id === 'planet:pluto' ? 6.4 : Math.min(b.mag, 2.2) - 0.8 + (PLANET_DISC[id] ? mix * 2.6 : 0)); });
      mag.needsUpdate = true;
    }

    const fwd = this.forward(), fwdSky = fwd.clone().applyMatrix4(this.skyM.clone().invert());
    // The "centred" constellation: its label point must sit near the middle of the view for a moment (no flicker while panning).
    this.focusTimer -= dt;
    if (this.focusTimer <= 0) {
      this.focusTimer = 120; let best: string | null = null, bd = Math.cos(Math.min(24, this.fov * 0.36) * DEG);
      for (const c of this.conLabels) { const d = c.v.dot(fwdSky); if (d > bd) { bd = d; best = c.id.slice(4); } }
      if (best === this.cand) this.candMs += 120; else { this.cand = best; this.candMs = 0; }
      if (this.cand !== this.focus && this.candMs >= (this.cand ? 240 : 600)) this.focus = this.cand;
    }
    // A picked star pattern stands alone: its constellation's figure would hide it.
    const patPicked = !!this.selected?.startsWith('pat:');
    this.shown = new Set([patPicked ? null : this.focus, ...this.pinnedCons()].filter((x): x is string => !!x));
    this.syncHighlights(dt);
    // Constellation figures are not part of the fixed sky: one appears (animated) when its constellation is centred
    // or pinned, and dissolves when the user moves on. Textures near the view are preloaded so the reveal is instant.
    const near = Math.cos(Math.min(150, this.fov * 0.55 + 24) * DEG);
    for (const a of this.arts.values()) {
      const inView = a.center.dot(fwdSky) > near, want = L.art && this.shown.has(a.id);
      if ((inView || want) && L.art && a.state === 'none') this.loadArt(a);
      if (inView || want) a.used = this.frameNo;
      const ready = want && a.state === 'ready';
      const drawing = L.lines && (this.hl.get(a.id)?.t ?? 1) < 0.75;
      if (this.reducedMotion.matches) a.reveal = ready ? 1 : 0;
      else if (!ready) a.reveal = Math.max(0, a.reveal - dt / 420);
      else if (!drawing) a.reveal = Math.min(1, a.reveal + dt / 1500);
      a.mat.uniforms.uReveal.value = a.reveal; a.mat.uniforms.uOpacity.value = this.ar ? 0.7 + 0.5 * this.arMix : 1;
      a.mesh.visible = a.state === 'ready' && a.reveal > 0.002;
    }
    this.updateDsoPics(fwdSky, dt); this.buildTrack(); this.buildWander();
    this.gl.render(this.scene, this.cam);
    this.drawOverlay(fwd, zoom);
    this.hudTimer -= dt;
    if (this.hudTimer <= 0 && this.onHud) { this.hudTimer = 110; this.onHud({ az: this.az, alt: this.alt, fov: this.fov, focus: this.focus, guide: this.guideInfo(fwd) }); }
  }

  /** Path of the selected object across the sky: twelve hours back and ahead for stars, planets, the Sun and Moon
   *  (their daily arc from rising to setting), fifteen minutes each way for a satellite (its pass). */
  private buildTrack() {
    const id = this.selected; if (!id || id.startsWith('con:') || id.startsWith('pat:')) { this.track = null; return; }
    const sat = id.startsWith('sat:'), step = sat ? 20e3 : 600e3, n = sat ? 45 : 72, t0 = Math.round(this.time / step) * step;
    const key = `${id}|${t0}|${this.lat.toFixed(2)}|${this.lon.toFixed(2)}`; if (this.track?.key === key) return;
    const pts: { v: THREE.Vector3; t: number }[] = [];
    if (sat) { for (let k = -n; k <= n; k++) { const t = t0 + k * step, l = satInfo(id, new Date(t), this.lat, this.lon); if (l) pts.push({ v: v3(worldFromAltAz(l.alt, l.az)), t }); } }
    else {
      const o = id.startsWith('star:') || id.startsWith('dso:') ? getObj(this.cat, id) : null; let at: (t: number) => Vec3;
      const sm = isSmallBody(id) ? smallInfo(id, new Date(t0)) : null;
      if (sm) { const j = sm.dir; at = () => j; }
      else if (o) { const j = equToVec(o.ra, o.dec); at = () => j; }
      else {
        // The Sun, Moon and planets move against the stars: take their place 12 h before, now and 12 h after, and blend.
        const pos = [-1, 0, 1].map(q => { const b = bodyStates(new Date(t0 + q * 12 * 3600e3), this.lat, this.lon).find(x => x.id === id); return b ? equToVec(b.ra, b.dec) : null; });
        if (pos.some(q => !q)) { this.track = null; return; }
        at = t => { const f = (t - t0) / (12 * 3600e3), a = f < 0 ? pos[0]! : pos[1]!, b = f < 0 ? pos[1]! : pos[2]!, u = f < 0 ? f + 1 : f; return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u]; };
      }
      for (let k = -n; k <= n; k++) { const t = t0 + k * step; pts.push({ v: v3(mul(skyMatrix(new Date(t), this.lat, this.lon), at(t))).normalize(), t }); }
    }
    this.track = { key, step, pts };
  }
  /** Half a year back and ahead of a planet's (or the Sun's) place among the stars. */
  private buildWander() {
    const id = this.selected; if (!id || !(id === 'sun' || id.startsWith('planet:') || isSmallBody(id))) { this.wander = null; return; }
    const day = 86400e3, t0 = Math.round(this.time / day) * day, key = `${id}|${t0}`; if (this.wander?.key === key) return;
    const fmt = new Intl.DateTimeFormat(document.documentElement.lang || undefined, { month: 'short' }), pts: { v: THREE.Vector3; t: number; month: string }[] = []; let last = -1;
    for (let k = -60; k <= 60; k++) { const t = t0 + k * 3 * day, d = new Date(t), j = isSmallBody(id) ? smallInfo(id, d)?.dir ?? null : bodyDir(id, d, this.lat, this.lon); if (!j) continue;
      const m = d.getMonth(); pts.push({ v: v3(j), t, month: m !== last && last !== -1 ? fmt.format(d) : '' }); last = m; }
    this.wander = { key, pts };
  }

  /** Photos of the showpiece clusters, nebulae and galaxies, placed on the sky where the objects are. */
  private buildDsoPics() {
    const geo = new THREE.PlaneGeometry(1, 1);
    void fetch(assetUrl('content/credits.json')).then(r => r.ok ? r.json() : []).then((rows: { id: string; file: string }[]) => {
      for (const row of rows) { const o = row.id.startsWith('dso:') ? this.cat.dsoById.get(row.id.slice(4)) : null; if (!o) continue;
        const major = Math.max(...String(o.dim).split('x').map(Number).filter(n => n > 0), 4);
        const mat = new THREE.ShaderMaterial({ vertexShader: DSO_VERT, fragmentShader: DSO_FRAG, uniforms: { map: { value: null }, uOpacity: { value: 0 } }, transparent: true, blending: THREE.AdditiveBlending, premultipliedAlpha: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide });
        const mesh = new THREE.Mesh(geo, mat); mesh.renderOrder = 3; mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.visible = false; this.sky.add(mesh);
        // The photos are framed a little wider than the catalogue size of the object.
        this.dsoPics.set(row.id, { id: row.id, file: row.file, dir: v3(equToVec(o.ra, o.dec)), deg: major / 60 * 1.35, mag: o.mag, mesh, mat, aspect: 1, state: 'none', op: 0, px: 0 }); }
    }).catch(() => undefined);
  }
  private readonly pole = v3(equToVec(0, 90));
  /** Shows each photo once it is big enough to see: the brightest objects always (as small pictures when zoomed out),
   *  the rest when zoomed in. Zoomed far in, a photo covers its real area of sky. */
  private updateDsoPics(fwdSky: THREE.Vector3, dt: number) {
    const pxPerDeg = this.h / this.vfov(), lim = Math.cos(Math.min(170, this.fov * 0.8 + 12) * DEG), D = R * 0.96;
    for (const d of this.dsoPics.values()) {
      const show = d.mag < 5.2, inView = d.dir.dot(fwdSky) > lim, realPx = d.deg * pxPerDeg, px = Math.max(realPx, show ? 26 : 22);
      const want = this.layers.dsos && inView && (show || this.fov < 36) ? (show ? 1 : clamp((36 - this.fov) / 8, 0, 1)) : 0;
      if (want > 0 && d.state === 'none') { d.state = 'loading';
        new THREE.TextureLoader().load(assetUrl('content/' + d.file), tex => { tex.anisotropy = 4; d.mat.uniforms.map.value = tex; d.aspect = tex.image.width / tex.image.height; d.state = 'ready'; }, undefined, () => { d.state = 'none'; }); }
      d.op = d.state === 'ready' ? (want > d.op ? Math.min(want, d.op + dt / 500) : Math.max(want, d.op - dt / 300)) : 0;
      d.mesh.visible = d.op > 0.01; d.px = d.mesh.visible ? px / 2 : 0; if (!d.mesh.visible) continue;
      // Kept gentle so a photo reads as part of the sky: a faint glow while it is a small enlarged marker, fuller at true size.
      d.mat.uniforms.uOpacity.value = d.op * (realPx >= px ? 0.9 : 0.55) * (this.ar ? 0.5 + 0.5 * this.arMix : 1);
      const size = 2 * D * Math.tan(px / pxPerDeg * DEG / 2), w = d.aspect >= 1 ? size : size * d.aspect, h = d.aspect >= 1 ? size / d.aspect : size;
      const c = d.dir, n = this.pole.clone().addScaledVector(c, -this.pole.dot(c)).normalize(), west = c.clone().cross(n), back = c.clone().negate();
      d.mesh.matrix.makeBasis(west.multiplyScalar(w), n.multiplyScalar(h), back).setPosition(c.x * D, c.y * D, c.z * D); d.mesh.matrixWorldNeedsUpdate = true;
    }
  }

  /** Star-atlas symbols: ellipse = galaxy, dotted circle = open cluster, crossed circle = globular cluster,
   *  square = nebula, circle with four ticks = planetary nebula. */
  private dsoGlyph(g: CanvasRenderingContext2D, kind: string, x: number, y: number) {
    g.save(); g.strokeStyle = 'rgba(156,203,255,0.85)'; g.fillStyle = 'rgba(156,203,255,0.85)'; g.lineWidth = 1.2; g.beginPath();
    if (kind === 'galaxy') { g.ellipse(x, y, 7.5, 3.6, -0.5, 0, 7); g.stroke(); g.beginPath(); g.arc(x, y, 1.1, 0, 7); g.fill(); }
    else if (kind === 'openCluster') { g.setLineDash([2.2, 2.4]); g.arc(x, y, 6.2, 0, 7); g.stroke(); }
    else if (kind === 'globular') { g.arc(x, y, 6, 0, 7); g.moveTo(x - 6, y); g.lineTo(x + 6, y); g.moveTo(x, y - 6); g.lineTo(x, y + 6); g.stroke(); }
    else if (kind === 'planetaryNebula') { g.arc(x, y, 3.8, 0, 7); for (let q = 0; q < 4; q++) { const a = q * Math.PI / 2; g.moveTo(x + Math.cos(a) * 5.2, y + Math.sin(a) * 5.2); g.lineTo(x + Math.cos(a) * 8, y + Math.sin(a) * 8); } g.stroke(); }
    else { g.roundRect(x - 5.5, y - 5.5, 11, 11, 2.5); g.stroke(); }
    g.restore();
  }

  private loadArt(a: Art) {
    a.state = 'loading';
    new THREE.TextureLoader().load(assetUrl(a.file), tex => { tex.colorSpace = a.style ? THREE.NoColorSpace : THREE.SRGBColorSpace; tex.generateMipmaps = false; tex.minFilter = THREE.LinearFilter; a.mat.uniforms.map.value = tex; a.state = 'ready'; this.trimArt(); }, undefined, () => { a.state = 'none'; });
  }
  /** Keeps GPU memory bounded: drops the textures that have been off-screen the longest. */
  private trimArt() {
    const ready = [...this.arts.values()].filter(a => a.state === 'ready'); if (ready.length <= 36) return;
    // Never drop a figure that is in view right now, or it would reload and be dropped again every frame.
    ready.filter(a => a.used < this.frameNo - 60).sort((x, y) => x.used - y.used).slice(0, ready.length - 36).forEach(a => { (a.mat.uniforms.map.value as THREE.Texture | null)?.dispose(); a.mat.uniforms.map.value = null; a.reveal = 0; a.mesh.visible = false; a.state = 'none'; });
  }

  private guideInfo(fwd: THREE.Vector3): Hud['guide'] {
    if (!this.guide) return null; const d = this.dirOf(this.guide); if (!d) return null;
    const p = this.toScreen(d, { x: 0, y: 0, front: true }), sep = Math.acos(clamp(d.dot(fwd), -1, 1)) / DEG;
    const tAlt = Math.asin(clamp(d.y, -1, 1)) / DEG, tAz = (Math.atan2(d.x, -d.z) / DEG + 360) % 360;
    // Direction on screen toward the target, measured in the camera's own frame so it stays right when the phone is tilted.
    const c = d.clone().applyQuaternion(this.cam.quaternion.clone().invert()), angle = Math.atan2(-c.y, c.x);
    const onScreen = p.front && p.x > 0 && p.x < this.w && p.y > 0 && p.y < this.h;
    return { sep, dAz: ((tAz - this.az + 540) % 360) - 180, dAlt: tAlt - this.alt, onScreen, x: p.x, y: p.y, angle, alt: tAlt };
  }

  // ---------------------------------------------------------------- 2D overlay: names and markers
  private drawOverlay(fwd: THREE.Vector3, zoom: number) {
    const g = this.ctx, W = this.w, H = this.h, p = { x: 0, y: 0, front: true }, w3 = new THREE.Vector3();
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); g.clearRect(0, 0, W, H);
    this.conRects.length = 0;
    const cosLim = Math.cos(Math.min(89, this.fov * 0.5 * Math.hypot(1, W / H) + 6) * DEG);
    // Keep names out from under the top bar / heading and the dock.
    const taken: number[][] = this.hudInsets ? [[0, 0, W, this.hudInsets[0]], [0, H - this.hudInsets[1], W, this.hudInsets[1]]] : [];
    const free = (x: number, y: number, bw: number, bh: number) => { for (const r of taken) if (x < r[0] + r[2] && x + bw > r[0] && y < r[1] + r[3] && y + bh > r[1]) return false; taken.push([x, y, bw, bh]); return true; };
    const vis = (v: THREE.Vector3) => { w3.copy(v).applyMatrix4(this.skyM); if (w3.dot(fwd) < cosLim) return false; if (this.layers.ground && !this.ar && w3.y < 0.004) return false; this.toScreen(w3, p); return p.front && p.x > -40 && p.x < W + 40 && p.y > -20 && p.y < H + 20; };
    const text = (s: string, x: number, y: number, font: string, color: string, align: CanvasTextAlign = 'left', shadow = true) => {
      g.font = font; g.textAlign = align; g.textBaseline = 'middle';
      if (shadow) { g.shadowColor = 'rgba(4,6,15,0.9)'; g.shadowBlur = 4; } g.fillStyle = color; g.fillText(s, x, y); g.shadowBlur = 0;
    };
    const ls = (v: string) => { try { (g as unknown as { letterSpacing: string }).letterSpacing = v; } catch { /* older browsers: no tracking */ } };

    // compass points along the horizon
    if (this.layers.ground || this.ar) {
      for (let i = 0; i < 8; i++) {
        const az = i * 45 * DEG; w3.set(Math.sin(az), 0, -Math.cos(az)); if (w3.dot(fwd) < cosLim) continue; this.toScreen(w3, p); if (!p.front) continue;
        const main = i % 2 === 0;
        text(this.cardinals[i], p.x, p.y - (main ? 16 : 13), `${main ? 600 : 500} ${main ? 15 : 11}px ${this.fontBody}`, main ? GOLD : 'rgba(169,180,214,0.85)', 'center');
        g.strokeStyle = main ? GOLD : 'rgba(169,180,214,0.6)'; g.lineWidth = 1; g.beginPath(); g.moveTo(p.x, p.y - 5); g.lineTo(p.x, p.y + 1); g.stroke();
      }
    }
    if (this.layers.labels) {
      // Sun, Moon, planets first: they always get a label.
      if (this.layers.planets) for (const b of this.bodies) {
        if (b.id === 'planet:pluto' && this.fov > 30 && this.selected !== b.id) continue;
        if (!vis(v3(equToVec(b.ra, b.dec)))) continue;
        const disc = PLANET_DISC[b.id] && this.discMix > 0 ? PLANET_DISC[b.id] / 2 * (H / this.vfov()) * (b.id === 'planet:saturn' ? 2.3 : 1) * this.discMix + 6 : 0;
        const name = nameOf(getObj(this.cat, b.id, this.bodies), this.lang), moonR = b.id === 'moon' ? 3.2 * 0.42 * (H / this.vfov()) : 0, off = b.id === 'sun' ? 22 : b.id === 'moon' ? Math.max(20, moonR + 8) : Math.max(11, disc);
        if (moonR > 12) free(p.x - moonR, p.y - moonR, 2 * moonR, 2 * moonR);
        if (disc > 12) free(p.x - disc + 6, p.y - disc + 6, 2 * disc - 12, 2 * disc - 12);   // nothing is written over the planet's picture
        g.font = `600 13px ${this.fontBody}`; const tw = g.measureText(name).width; free(p.x + off, p.y - 9, tw, 18);
        text(name, p.x + off, p.y, `600 13px ${this.fontBody}`, b.id === 'moon' || b.id === 'sun' ? TEXT : GOLD_SOFT);
      }
      // names the user bought: a small gold star above the object, with the chosen name
      for (const nm of this.named) {
        const d = this.dirOf(nm.id); if (!d || d.dot(fwd) < cosLim) continue; this.toScreen(d, p); if (!p.front) continue;
        g.fillStyle = GOLD; g.beginPath(); for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4 - Math.PI / 2, rr = k % 2 ? 2.6 : 8; g.lineTo(p.x + Math.cos(a) * rr, p.y - 18 + Math.sin(a) * rr); } g.fill();
        g.font = `600 13px ${this.fontBody}`; const tw = g.measureText(nm.name).width; free(p.x - tw / 2 - 4, p.y - 46, tw + 8, 18);
        text(nm.name, p.x, p.y - 36, `600 13px ${this.fontBody}`, GOLD_SOFT, 'center');
      }
      for (const nm of this.publicNamed) {
        const picked = nm.id === this.selected; if (!picked && this.fov > 45) continue;
        const d = this.dirOf(nm.id); if (!d || d.dot(fwd) < cosLim || (this.layers.ground && !this.ar && d.y < 0)) continue; this.toScreen(d, p); if (!p.front) continue;
        g.font = `500 11.5px ${this.fontBody}`; const tw = g.measureText(nm.name).width; if (!free(p.x - tw / 2 - 10, p.y - 30, tw + 20, 15) && !picked) continue;
        g.fillStyle = 'rgba(246,214,150,0.85)'; g.beginPath(); for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4 - Math.PI / 2, rr = k % 2 ? 1.5 : 4.5; g.lineTo(p.x - tw / 2 - 7 + Math.cos(a) * rr, p.y - 23 + Math.sin(a) * rr); } g.fill();
        text(nm.name, p.x + 3, p.y - 22, `500 11.5px ${this.fontBody}`, 'rgba(246,214,150,0.85)', 'center');
      }
      // constellation names
      if (this.fov > 22) for (const c of this.conLabels) {
        const isFocus = this.shown.has(c.id.slice(4)); if (!isFocus && (c.mag > 2 && zoom < 0.9)) continue; if (!vis(c.v)) continue;
        const size = isFocus ? 17 : 12, font = `400 ${size}px ${this.fontDisplay}`; g.font = font; ls(this.rtl ? '0px' : isFocus ? '5px' : '3px');
        const s = this.rtl ? c.text : c.text.toUpperCase(), tw = g.measureText(s).width, y = p.y + (isFocus ? 0 : 0);
        if (free(p.x - tw / 2 - 4, y - size / 2 - 3, tw + 8, size + 6)) { text(s, p.x, y, font, isFocus ? GOLD_SOFT : 'rgba(147,164,212,0.8)', 'center'); this.conRects.push({ id: c.id, x: p.x - tw / 2 - 6, y: y - size / 2 - 8, w: tw + 12, h: size + 16 }); }
        ls('0px');
      }
      // star names, brightest first, more as you zoom in
      const magLim = clamp((this.layers.advanced ? 2.8 : 1.6) + Math.log2(Math.max(zoom, 0.5)) * 1.5 + (W > 700 ? 0.6 : 0), 0.8, 6.5);
      // The North Star is the one star everybody looks for, and it is not bright enough to earn a name at the widest
      // view by the rule below. It is always named, ahead of the others.
      const north = this.starLabels.find(s => s.id === NORTH_STAR);
      // More names near the middle of the view, only the brightest at the edges: the eye reads the centre.
      const half = Math.min(89, this.fov * 0.5 * Math.hypot(1, W / H)) * DEG, fwdSky = fwd.clone().applyMatrix4(this.skyM.clone().invert());
      // A label goes to the right of its star, or, when that is taken, to the left, above or below it.
      const fits = (x: number, y: number, w: number, h: number) =>
        x >= 3 && x + w <= W - 3 && y >= 3 && y + h <= H - 3 && free(x, y, w, h);
      const place = (x: number, y: number, tw: number, h: number, gap: number): [number, number, CanvasTextAlign] | null => {
        if (x < 0 || x > W || y < 0 || y > H) return null;
        if (fits(x + gap - 1, y - h / 2, tw + 4, h)) return [x + gap, y, 'left'];
        if (fits(x - gap - tw - 3, y - h / 2, tw + 4, h)) return [x - gap, y, 'right'];
        if (fits(x - tw / 2 - 2, y - gap - h, tw + 4, h)) return [x, y - gap - h / 2 + 1, 'center'];
        if (fits(x - tw / 2 - 2, y + gap, tw + 4, h)) return [x, y + gap + h / 2, 'center'];
        return null;
      };
      if (north && vis(north.v)) {
        const font = `600 12.5px ${this.fontBody}`, name = this.lang === 'en' ? `${north.text} (North Star)` : north.text;
        g.font = font;
        const at = place(p.x, p.y, g.measureText(name).width, 16, 9);
        if (at) text(name, at[0], at[1], font, TEXT, at[2]);
      }
      // Prioritize the focused figure, revealing its fainter names as the field narrows.
      const focusLimit = magLim + 1.1;
      for (const s of this.starLabels) {
        if (s === north || (s.mag > focusLimit && s.id !== this.selected) || !s.cons?.some(k => this.shown.has(k)) || !vis(s.v)) continue;
        const bright = s.mag < 1.2, font = `${bright ? 600 : 500} ${bright ? 12.5 : 11.5}px ${this.fontBody}`; g.font = font;
        const at = place(p.x, p.y, g.measureText(s.text).width, 16, 9); if (at) text(s.text, at[0], at[1], font, bright ? TEXT : 'rgba(205,214,240,0.86)', at[2]);
      }
      for (const s of this.starLabels) {
        if (s === north || s.cons?.some(k => this.shown.has(k)) || (s.mag > magLim + 0.7 && s.id !== this.selected)) continue;
        const off = Math.acos(clamp(s.v.dot(fwdSky), -1, 1)) / half;
        if (s.id !== this.selected && s.mag > magLim + 0.7 - 2 * clamp(off, 0, 1)) continue;
        if (!vis(s.v)) continue;
        const bright = s.mag < 1.2, font = `${bright ? 600 : 500} ${bright ? 12.5 : 11.5}px ${this.fontBody}`; g.font = font; const tw = g.measureText(s.text).width;
        const at = place(p.x, p.y, tw, 16, 9); if (at) text(s.text, at[0], at[1], font, bright ? TEXT : 'rgba(205,214,240,0.86)', at[2]);
      }
      // deep-sky objects: the atlas symbol for the type (or the photo, where one is showing) and, when zoomed or bright, the name
      if (this.layers.dsos) for (const o of this.dsoLabels) {
        const pic = this.dsoPics.get(o.id), rPx = pic?.px ?? 0;
        if (o.mag > 4.6 + Math.log2(Math.max(zoom, 0.6)) * 2.2 && o.id !== this.selected && !rPx) continue; if (!vis(o.v)) continue;
        if (!rPx) this.dsoGlyph(g, o.kind ?? '', p.x, p.y);
        const off = rPx ? Math.min(rPx * 0.75, 60) + 4 : 11; g.font = `500 11px ${this.fontBody}`; const tw = g.measureText(o.text).width;
        const at = place(p.x, p.y, tw, 16, off);
        if (at) text(o.text, at[0], at[1], g.font, 'rgba(156,203,255,0.9)', at[2]);
      }
      // meteor shower radiants: a small burst where the meteors seem to come from
      for (const sh of this.showers) { if (!vis(sh.v)) continue; g.save(); g.strokeStyle = 'rgba(186,244,214,0.9)'; g.lineWidth = 1.3; g.lineCap = 'round'; g.beginPath();
        for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4 + 0.2, r1 = k % 2 ? 9 : 12; g.moveTo(p.x + Math.cos(a) * 4.5, p.y + Math.sin(a) * 4.5); g.lineTo(p.x + Math.cos(a) * r1, p.y + Math.sin(a) * r1); } g.stroke(); g.restore();
        g.font = `500 11.5px ${this.fontBody}`; const tw = g.measureText(sh.text).width; if (free(p.x + 15, p.y - 8, tw + 4, 16)) text(sh.text, p.x + 16, p.y, `500 11.5px ${this.fontBody}`, 'rgba(186,244,214,0.95)'); }
      // comets (a head with a tail pointing away from the Sun) and asteroids (a small diamond)
      for (const m of this.minor) { const sel = m.id === this.selected, show = sel || (m.comet ? m.mag < 11.5 : m.mag < 9) || (this.fov < 25 && m.mag < 12.5); if (!show || !vis(m.v)) continue;
        const x0 = p.x, y0 = p.y; g.save();
        if (m.comet) { w3.copy(m.tail).applyMatrix4(this.skyM); this.toScreen(w3, p); let dx = p.x - x0, dy = p.y - y0; const n = Math.hypot(dx, dy) || 1; dx /= n; dy /= n; const L = clamp(26 - m.mag * 1.5, 8, 22);
          g.strokeStyle = 'rgba(176,236,255,0.8)'; g.lineCap = 'round'; for (const [a, l, w] of [[0, L, 1.6], [0.32, L * 0.7, 1], [-0.32, L * 0.7, 1]]) { const ca = Math.cos(a), sa = Math.sin(a), ux = dx * ca - dy * sa, uy = dx * sa + dy * ca; g.lineWidth = w; g.beginPath(); g.moveTo(x0 + ux * 3, y0 + uy * 3); g.lineTo(x0 + ux * l, y0 + uy * l); g.stroke(); }
          g.fillStyle = 'rgba(214,246,255,0.95)'; g.beginPath(); g.arc(x0, y0, 2.4, 0, 7); g.fill(); }
        else { g.strokeStyle = 'rgba(236,220,176,0.9)'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(x0, y0 - 4); g.lineTo(x0 + 4, y0); g.lineTo(x0, y0 + 4); g.lineTo(x0 - 4, y0); g.closePath(); g.stroke(); g.fillStyle = 'rgba(236,220,176,0.9)'; g.beginPath(); g.arc(x0, y0, 1, 0, 7); g.fill(); }
        g.restore();
        if (sel || (m.comet ? m.mag < 10.5 : m.mag < 8.6) || this.fov < 25) { g.font = `500 11.5px ${this.fontBody}`; const tw = g.measureText(m.name).width; if (free(x0 + 8, y0 - 8, tw + 4, 16)) text(m.name, x0 + 9, y0, `500 11.5px ${this.fontBody}`, m.comet ? 'rgba(176,236,255,0.95)' : 'rgba(236,220,176,0.95)'); }
      }
      // the moons of Jupiter and Saturn, once zoomed in far enough to separate them
      if (this.layers.planets && this.fov < 12) {
        const spots: { x: number; y: number; name: string }[] = [];
        for (const m of this.jmoons) { if (!vis(m.v)) continue;
          // Beside the enlarged picture of its planet, a moon at its true place would be hidden under it: it is moved out along the same direction.
          const hb = this.discMix > 0 ? this.bodies.find(b => b.id === m.host) : null;
          if (hb) { const mx = p.x, my = p.y; this.toScreen(w3.copy(v3(equToVec(hb.ra, hb.dec))).applyMatrix4(this.skyM), p); const dx = mx - p.x, dy = my - p.y, len = Math.hypot(dx, dy), far = PLANET_DISC[m.host] / 2 * (H / this.vfov()) * moonSpread(m.radii);
            if (len > 1e-4) { p.x += dx / len * far; p.y += dy / len * far; } else { p.x = mx; p.y = my; } }
          g.fillStyle = 'rgba(232,236,255,0.95)'; g.beginPath(); g.arc(p.x, p.y, 1.6, 0, 7); g.fill(); free(p.x - 4, p.y - 4, 8, 8); spots.push({ x: p.x, y: p.y, name: m.name });
        }
        // Names go on only after every moon has its dot, and try the sides too: the moons lie along one line, so a name above or below one often lands on the next.
        if (this.fov < 9.5) for (const m of spots) { g.font = `500 10px ${this.fontBody}`; const tw = g.measureText(m.name).width, side = tw / 2 + 7;
          for (const [dx, dy] of [[0, 12], [0, -12], [side, 0], [-side, 0], [0, 24], [0, -24]]) if (free(m.x + dx - tw / 2 - 2, m.y + dy - 7, tw + 4, 13)) { text(m.name, m.x + dx, m.y + dy, `500 10px ${this.fontBody}`, 'rgba(232,236,255,0.85)', 'center'); break; } }
      }
      // satellites: only the named headline ones get text
      if (this.layers.satellites) for (const s of this.sats) {
        if (!s.sunlit || !s.name) continue; w3.set(s.dir[0], s.dir[1], s.dir[2]); if (w3.y < 0 || w3.dot(fwd) < cosLim) continue; this.toScreen(w3, p); if (!p.front) continue;
        g.strokeStyle = 'rgba(156,203,255,0.6)'; g.beginPath(); g.arc(p.x, p.y, 9, 0, 7); g.stroke();
        text(s.name, p.x + 14, p.y, `500 11px ${this.fontBody}`, '#CFE5FF');
      }
    }
    // selection ring and guide target
    // A planet's slow path among the stars: fine dots, with the months along it.
    if (this.layers.paths && this.wander && this.wander.pts.length > 1) {
      const q = { x: 0, y: 0, front: true }, pts = this.wander.pts, now = this.time;
      const on = (v: THREE.Vector3) => { w3.copy(v).applyMatrix4(this.skyM); if (this.layers.ground && !this.ar && w3.y < 0) return false; if (w3.dot(fwd) < cosLim * 0.6) return false; this.toScreen(w3, q); return q.front && q.x > -200 && q.x < W + 200 && q.y > -200 && q.y < H + 200; };
      g.save(); g.lineWidth = 1.6; g.lineCap = 'round'; g.setLineDash([0.1, 5]);
      for (const future of [false, true]) { g.strokeStyle = future ? 'rgba(226,234,255,0.8)' : 'rgba(226,234,255,0.38)'; g.beginPath(); let open = false;
        for (const pt of pts) { if (future ? pt.t < now - 3 * 86400e3 : pt.t > now + 3 * 86400e3) { open = false; continue; } if (!on(pt.v)) { open = false; continue; } if (open) g.lineTo(q.x, q.y); else g.moveTo(q.x, q.y); open = true; }
        g.stroke(); }
      g.restore(); const marks: [number, number][] = []; const self = this.selected ? this.dirOf(this.selected) : null, sp = { x: -1e9, y: -1e9, front: true }; if (self) this.toScreen(self, sp);
      // A month mark is left out when it would crowd the planet itself or a mark already drawn. The path can double
      // back on itself (a planet's retrograde loop), so marks far apart in time can land side by side.
      for (const pt of pts) { if (!pt.month || !on(pt.v) || Math.hypot(q.x - sp.x, q.y - sp.y) < 64 || marks.some(m => Math.hypot(q.x - m[0], q.y - m[1]) < 46)) continue; const col = pt.t > now ? 'rgba(226,234,255,0.9)' : 'rgba(226,234,255,0.5)';
        g.font = `500 10px ${this.fontBody}`; const tw = g.measureText(pt.month).width; if (!free(q.x - tw / 2 - 3, q.y + 7, tw + 6, 13)) continue;
        g.strokeStyle = col; g.lineWidth = 1.2; g.beginPath(); g.arc(q.x, q.y, 2.6, 0, 7); g.stroke(); text(pt.month, q.x, q.y + 14, `500 10px ${this.fontBody}`, col, 'center'); marks.push([q.x, q.y]); }
    }
    // Track of the selected object: a dashed line, dim where it has been and gold where it is going, with times along it.
    if (this.layers.paths && this.track && this.track.pts.length > 1) {
      const tr = this.track, sat = tr.step < 60e3, every = sat ? 60e3 : 3600e3, q = { x: 0, y: 0, front: true }, pts = tr.pts;
      const on = (v: THREE.Vector3, o: typeof q) => { if (this.layers.ground && !this.ar && v.y < 0) return false; if (v.dot(fwd) < cosLim * 0.6) return false; this.toScreen(v, o); return o.front && o.x > -200 && o.x < W + 200 && o.y > -200 && o.y < H + 200; };
      g.save(); g.lineWidth = 1.5; g.lineCap = 'round'; g.setLineDash([5, 6]);
      for (const future of [false, true]) {
        g.strokeStyle = future ? 'rgba(246,214,150,0.8)' : 'rgba(156,203,255,0.42)'; g.beginPath(); let open = false;
        for (let i = 0; i < pts.length; i++) { const pt = pts[i]; if (future ? pt.t < this.time - tr.step : pt.t > this.time + tr.step) { open = false; continue; }
          if (!on(pt.v, q)) { open = false; continue; } if (open) g.lineTo(q.x, q.y); else g.moveTo(q.x, q.y); open = true; }
        g.stroke();
      }
      g.restore();
      let lx = -1e9, ly = -1e9; const here = this.selected ? this.dirOf(this.selected) : null, hp = { x: -1e9, y: -1e9, front: true }; if (here) this.toScreen(here, hp);
      for (const pt of pts) { if (pt.t % every !== 0 || Math.abs(pt.t - this.time) < every * 0.4 || !on(pt.v, q) || q.x < 8 || q.x > W - 8) continue;
        if (Math.hypot(q.x - lx, q.y - ly) < 58 || Math.hypot(q.x - hp.x, q.y - hp.y) < 34) continue;
        const future = pt.t > this.time, col = future ? 'rgba(246,214,150,0.95)' : 'rgba(156,203,255,0.7)', label = fmtTime(new Date(pt.t));
        g.font = `500 10.5px ${this.fontBody}`; const tw = g.measureText(label).width; if (!free(q.x - tw / 2 - 3, q.y - 21, tw + 6, 14)) continue;
        g.fillStyle = col; g.beginPath(); g.arc(q.x, q.y, 2.4, 0, 7); g.fill(); text(label, q.x, q.y - 14, `500 10.5px ${this.fontBody}`, col, 'center'); lx = q.x; ly = q.y; }
    }
    for (const [id, color] of [[this.selected, GOLD], [this.guide, ICE]] as const) {
      if (!id) continue; const d = this.dirOf(id); if (!d) continue; this.toScreen(d, p); if (!p.front) continue;
      const r = id === 'sun' || id === 'moon' ? 26 : 17;
      g.strokeStyle = color; g.lineWidth = 1.5; g.beginPath(); g.arc(p.x, p.y, r, 0, 7); g.stroke();
      g.beginPath(); for (const a of [0, 1, 2, 3]) { const c = Math.cos(a * Math.PI / 2), s = Math.sin(a * Math.PI / 2); g.moveTo(p.x + c * (r + 4), p.y + s * (r + 4)); g.lineTo(p.x + c * (r + 11), p.y + s * (r + 11)); } g.stroke();
    }
    if (this.pulse) {   // two rings swell out of the target and fade
      const d = this.dirOf(this.pulse.id); if (d) { this.toScreen(d, p); if (p.front) {
        const big = this.pulse.id.startsWith('con:') ? 90 : 46;
        for (const lag of [0, 0.28]) { const k = clamp((this.pulse.t - lag) / (1 - 0.28), 0, 1); if (k <= 0 || k >= 1) continue; const e = 1 - (1 - k) ** 2;
          g.strokeStyle = `rgba(246,214,150,${(0.9 * (1 - k)).toFixed(3)})`; g.lineWidth = 2; g.beginPath(); g.arc(p.x, p.y, 18 + e * big, 0, 7); g.stroke(); }
      } }
    }
    // Grid numbers, last so that names come first: each grid line is tagged where it leaves the visible sky, at the edge of
    // the screen, so the numbers slide along the edges as the view moves.
    if (this.layers.gridEq || this.layers.gridAlt) {
      const top = this.hudInsets ? this.hudInsets[0] : 0, bot = H - (this.hudInsets ? this.hudInsets[1] : 0), M = 4;
      const inside = (q: { x: number; y: number; front: boolean }) => q.front && q.x > M && q.x < W - M && q.y > top + M && q.y < bot - M;
      const tag = (x: number, y: number, s: string, color: string) => {
        g.font = `600 9.5px ${this.fontBody}`; const tw = g.measureText(s).width + 10, th = 15;
        const bx = clamp(x - tw / 2, M, W - M - tw), by = clamp(y - th / 2, top + M, bot - M - th);
        if (!free(bx, by, tw, th)) return;
        g.fillStyle = 'rgba(8,11,26,0.78)'; g.beginPath(); g.roundRect(bx, by, tw, th, 7.5); g.fill();
        g.strokeStyle = color.replace('0.9)', '0.35)'); g.lineWidth = 1; g.stroke();
        g.direction = 'ltr'; text(s, bx + tw / 2, by + th / 2 + 0.5, `600 9.5px ${this.fontBody}`, color, 'center', false); g.direction = 'inherit';
      };
      // Follows a grid line (as directions) and tags its first point inside the screen at each end where it comes in from outside.
      const run = (pts: (k: number) => THREE.Vector3 | null, n: number, s: string, color: string) => {
        let was = false, lastIn: { x: number; y: number } | null = null, tagged = 0;
        for (let k = 0; k <= n; k++) {
          const v = pts(k); let now = false;
          if (v && v.dot(fwd) > 0.05) { this.toScreen(v, p); now = inside(p); }
          if (now && !was && k > 0 && tagged < 1) { tag(p.x, p.y, s, color); tagged++; }
          if (!now && was && lastIn && tagged < 1) { tag(lastIn.x, lastIn.y, s, color); tagged++; }
          if (now) lastIn = { x: p.x, y: p.y }; was = now;
        }
      };
      const st = this.gridStep(), eqCol = 'rgba(150,222,212,0.9)', altCol = 'rgba(206,190,255,0.9)', hide = this.layers.ground && !this.ar;
      const eq = (ra: number, dec: number) => { const e = equToVec(ra, dec); w3.set(e[0], e[1], e[2]).applyMatrix4(this.skyM); return hide && w3.y < 0.08 ? null : w3; };   // not on the painted hills
      const hz = (alt: number, az: number) => { if (hide && alt < 4.5) return null; const v = worldFromAltAz(alt, az); return w3.set(v[0], v[1], v[2]); };
      if (this.layers.gridEq) {
        for (let d = -90 + st; d < 90; d += st) run(k => eq(k, d), 360, `${d > 0 ? '+' : d < 0 ? '−' : ''}${Math.abs(d)}°`, eqCol);
        for (let r = 0; r < 360; r += st) run(k => eq(r, -90 + st + k), 180 - 2 * st, `${r / 15}h`, eqCol);
      }
      if (this.layers.gridAlt) {
        for (let al = st; al < 90; al += st) run(k => hz(al, k), 360, `${al}°`, altCol);
        for (let z = 0; z < 360; z += st) run(k => hz(k, z), 90 - st, `${z}°`, altCol);
      }
    }
    // centre ring when the phone is the pointer
    if (this.mode === 'sensor' || this.guide) { g.strokeStyle = 'rgba(238,242,255,0.3)'; g.lineWidth = 1; g.beginPath(); g.arc(W / 2, H / 2, 28, 0, 7); g.stroke(); }
  }

  // ---------------------------------------------------------------- picking
  /** Object under a tap (CSS pixels), preferring brighter things, or null. */
  pick(x: number, y: number): ObjId | null {
    const p = { x: 0, y: 0, front: true }, w3 = new THREE.Vector3(), fwd = this.forward(); let best: ObjId | null = null, bs = 30;
    const consider = (id: ObjId, world: THREE.Vector3, bonus: number, reach = 30) => { if (world.dot(fwd) < 0.1) return; this.toScreen(world, p); if (!p.front) return; const d = Math.hypot(p.x - x, p.y - y); if (d > reach) return; const s = d - bonus; if (s < bs) { bs = s; best = id; } };
    if (this.layers.planets) for (const b of this.bodies) if (b.id !== 'planet:pluto' || this.fov <= 30 || this.selected === b.id) consider(b.id, v3(equToVec(b.ra, b.dec)).applyMatrix4(this.skyM), 16, b.id === 'sun' || b.id === 'moon' ? 40 : 32);
    if (this.layers.satellites) for (const s of this.sats) if (s.sunlit && s.dir[1] > 0) consider(s.id, v3(s.dir), s.name ? 10 : 2);
    const c = this.cat, lim = this.starMat.uniforms.uLimMag.value as number, e = this.skyM.elements, hideLow = this.layers.ground && !this.ar;
    for (let i = 0; i < c.count; i++) {
      if (c.mag[i] > lim) break; const q = equToVec(c.ra[i], c.dec[i]);
      w3.set(e[0] * q[0] + e[4] * q[1] + e[8] * q[2], e[1] * q[0] + e[5] * q[1] + e[9] * q[2], e[2] * q[0] + e[6] * q[1] + e[10] * q[2]);
      if (hideLow && w3.y < -0.02) continue; consider('star:' + c.hip[i], w3, (6.5 - c.mag[i]) * 2.2);
    }
    if (this.layers.dsos) for (const o of this.dsoLabels) { w3.copy(o.v).applyMatrix4(this.skyM); consider(o.id, w3, 4, 22); }
    for (const sh of this.showers) { w3.copy(sh.v).applyMatrix4(this.skyM); consider(sh.id, w3, 5, 26); }
    for (const m of this.minor) if ((m.comet ? m.mag < 11.5 : m.mag < 9) || (this.fov < 25 && m.mag < 12.5) || m.id === this.selected) { w3.copy(m.v).applyMatrix4(this.skyM); consider(m.id, w3, 5, 24); }
    if (!best) for (const r of this.conRects) if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) return r.id;
    return best;
  }

  dispose() { this.gl.dispose(); }
}
