// The flight to the stars: the real stars around a ship that moves through space.
// Each star sits at its measured place (parsecs from the Sun). Every frame its direction and brightness are worked out
// again from where the ship is (on the graphics card, for all ~109,000 stars), so nearby stars slide against far ones
// (parallax) and brighten or fade with distance. The few nearest stars are drawn on their own as discs of their true size.
// World frame as in the sky view: +X east, +Y up, +Z south, for the place and moment the flight started, so pointing
// the phone at a star in the real sky points the ship at it too.
import * as THREE from 'three';
import { assetUrl, getObj, nameOf, type Catalog } from '../core/catalog';
import { bvToRgb, DEG, equToVec, type Mat3 } from '../core/astro';
import { STAR_FRAG } from './shaders';
import { starMaterial } from './Stage3D';
import {
  apparentMag, arrivalDistance, AU_PER_PC, extraName, idOf, LIGHT_S_PER_PC, nearest, physicsOf, RSUN_PC, tripDistance, tripSeconds,
  type Space, type StarPhysics, type V3,
  flightName,
} from '../core/space';

const R = 100;   // radius of the sphere the stars are drawn on, in scene units
const NEAR = 4;  // stars drawn as discs
const MIN_FOV = 6, MAX_FOV = 110;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

const POINT_VERT = /* glsl */ `
attribute float aAbs;
attribute vec3 aColor;
attribute float aIdx;
uniform vec3 uObs;       // ship position, parsecs
uniform float uPx;
uniform float uZoom;
uniform float uLim;
uniform vec4 uHide;      // stars drawn as discs instead
varying vec3 vColor;
varying float vAlpha;
varying float vGlow;
void main() {
  vec3 rel = position - uObs;
  float d = max(length(rel), 1e-12);
  float m = aAbs + 5.0 * log2(d) * 0.30103 - 5.0;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(rel / d * ${R.toFixed(1)}, 1.0);
  bool hide = aIdx == uHide.x || aIdx == uHide.y || aIdx == uHide.z || aIdx == uHide.w;
  float mm = max(m, -4.0);
  float size = max(1.5, 8.5 * pow(0.70, mm + 1.5)) * (0.8 + 0.2 * uZoom);
  float fade = 1.0 - smoothstep(uLim - 1.2, uLim, m);
  vAlpha = hide ? 0.0 : fade * clamp(1.15 - m * 0.11, 0.3, 1.0);
  vGlow = smoothstep(3.5, -0.5, m);
  vColor = aColor;
  gl_PointSize = (hide || fade <= 0.0) ? 0.0 : min(size * 3.4, 90.0) * uPx;
}`;

/** Motion streaks: each star also gets a short line from where it is now to where it appeared a moment ago. */
const TRAIL_VERT = /* glsl */ `
attribute float aAbs;
attribute vec3 aColor;
attribute float aIdx;
attribute float aEnd;
uniform vec3 uObs;
uniform vec3 uTrail;     // how far the ship moved in that moment, parsecs
uniform float uAmt;
uniform float uLim;
uniform vec4 uHide;
varying vec3 vColor;
varying float vAlpha;
void main() {
  vec3 rel = position - uObs;
  float d = max(length(rel), 1e-12);
  float m = aAbs + 5.0 * log2(d) * 0.30103 - 5.0;
  vec3 r2 = position - (uObs - aEnd * uTrail);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(normalize(r2) * ${R.toFixed(1)}, 1.0);
  bool hide = aIdx == uHide.x || aIdx == uHide.y || aIdx == uHide.z || aIdx == uHide.w;
  float fade = 1.0 - smoothstep(uLim - 2.5, uLim - 1.0, m);
  vAlpha = hide ? 0.0 : uAmt * fade * clamp(1.0 - m * 0.12, 0.25, 1.0) * (1.0 - aEnd);
  vColor = aColor;
}`;
const TRAIL_FRAG = /* glsl */ `
precision mediump float;
varying vec3 vColor;
varying float vAlpha;
void main() { gl_FragColor = vec4(vColor, vAlpha * 0.8); }`;

/** A nearby star: a limb-darkened disc of its true angular size inside its glow. */
const DISC_VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const DISC_FRAG = /* glsl */ `
precision highp float;
uniform vec3 uColor;
uniform float uDisc;     // disc radius as a part of the quad's half-width
uniform float uGlow;     // 0 … 1
varying vec2 vUv;
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  if (r > 1.0) discard;
  float s = clamp(r / uDisc, 0.0, 1.0);
  float limb = 1.0 - 0.6 * (1.0 - sqrt(max(0.0, 1.0 - s * s)));
  float disc = smoothstep(1.0, 0.97, r / uDisc);
  float edge = max(r - uDisc, 0.0);
  float corona = exp(-edge / max(uDisc * 0.35, 0.02)) * 0.7;
  float halo = pow(1.0 - r, 2.4) * 0.55;
  float spike = (exp(-abs(p.x) * 55.0) + exp(-abs(p.y) * 55.0)) * pow(1.0 - r, 1.6) * 0.45;
  vec3 hot = mix(uColor, vec3(1.0), 0.22) * 1.15;
  vec3 col = hot * limb * disc + uColor * (corona + halo + spike) * uGlow * (1.0 - disc);
  float a = disc + (corona + halo + spike) * uGlow * (1.0 - disc);
  gl_FragColor = vec4(col, clamp(a, 0.0, 1.0));
}`;

/** A body of the solar system, where it is today (the flight's start), in parsecs from the Sun. Index -1 is Earth (home),
 *  -2, -3… the rest, in the order given. */
export interface Body {
  id: string; name: string; pos: V3; rPc: number; rgb: [number, number, number]; albedo: number;
  /** Surface map (in public/data/3d), the night-side lights map, the colour of the air at the edge, and Saturn's rings. */
  tex: string; night?: string; air?: string; ring?: boolean;
  /** How the body is turned now: its own axes (longitude 0, north pole, longitude 90° W) in J2000 equatorial axes, column by column. */
  orient: number[];
}
/** Stand-in targets for the lift-off and the landing (not stars). */
export const LAUNCH = -999, LANDED = -998;
/** Height above the ground where the flight starts and ends, parsecs (2 km). */
const GROUND_ALT = 2 / 3.0857e13;
/** Height the lift-off climbs to before the ship is free, parsecs (100,000 km: the whole Earth sits in the middle of the view, clear of the panels). */
const ORBIT_ALT = 100000 / 3.0857e13;
/** Below these heights (km) the flight is see-through: the sky screen shows under it, so lift-off starts from the sky as
 *  the user saw it and landing ends in it. */
const FADE_LO = 3, FADE_HI = 500;

const PLANET_VERT = /* glsl */ `
varying vec2 vUv; varying vec3 vN; varying vec3 vW;
void main() { vUv = uv; vN = normalize(mat3(modelMatrix) * normal); vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
/** A planet in sunlight: its real map, a soft terminator, city lights on Earth's night side and a thin rim of air. */
const PLANET_FRAG = /* glsl */ `
uniform sampler2D map; uniform sampler2D night; uniform float hasNight; uniform vec3 L; uniform vec3 air; uniform float airK; uniform float ready;
varying vec2 vUv; varying vec3 vN; varying vec3 vW;
void main() {
  vec3 n = normalize(vN), v = normalize(cameraPosition - vW);
  float d = dot(n, L), diff = max(d, 0.0), tw = smoothstep(-0.1, 0.15, d);
  vec3 day = mix(vec3(0.5), texture2D(map, vUv).rgb, ready);
  vec3 col = day * (diff * 1.1 + 0.012);
  if (hasNight > 0.5) { vec3 nl = texture2D(night, vUv).rgb; col += nl * nl * vec3(1.6, 1.3, 0.9) * (1.0 - tw); }
  float rim = pow(1.0 - max(dot(n, v), 0.0), 2.5);
  col += air * rim * airK * smoothstep(-0.2, 0.35, d);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;
/** The glow of the air just outside a planet's sunlit edge. */
const AIR_FRAG = /* glsl */ `
uniform vec3 c; uniform vec3 L; uniform float k;
varying vec2 vUv; varying vec3 vN; varying vec3 vW;
void main() {
  vec3 n = normalize(vN), v = normalize(cameraPosition - vW);
  float f = pow(clamp(1.0 - abs(dot(n, v)) , 0.0, 1.0), 4.0) * smoothstep(0.98, 0.55, abs(dot(n, v)) + 0.0);
  float lit = smoothstep(-0.25, 0.45, dot(n, L));
  gl_FragColor = vec4(c, clamp(f * lit * k, 0.0, 1.0));
}`;

const HOME_RGB = '#9CCBFF';

export interface FlightHud {
  /** Distance from the Sun, parsecs. */
  fromSun: number;
  /** Speed as a multiple of the speed of light. */
  speedC: number;
  phase: 'idle' | 'turn' | 'auto' | 'free' | 'arrived' | 'launch' | 'land';
  /** Star the autopilot is flying to (negative: a body of the solar system, -1 is Earth), or null. */
  target: number | null;
  /** Distance left to the target, parsecs, and seconds left on screen. */
  left: number; secondsLeft: number;
  /** Length of the whole trip, parsecs (for "light would take …"). */
  trip: number;
  /** Distance from the centre of the Earth, parsecs. */
  fromEarth: number;
  /** The star nearest the ship other than the Sun, and how far it is. */
  near: number; nearD: number;
  /** Star at the middle of the view, if one is there. */
  aim: number | null;
}

interface Trip {
  from: V3; dir: V3; D: number; stop: number; dur: number; t: number; target: number; turn: number; q0: THREE.Quaternion | null; q1: THREE.Quaternion | null;
  /** 'launch' and 'land' go straight up or down above the user's place, by height (h0 → h1) rather than by distance. */
  kind: 'trip' | 'launch' | 'land'; h0?: number; h1?: number;
  /** A slow turn of the view while it moves (dragging mode only): from q0 to q1 over the part of the trip from `lookFrom` on. */
  look?: { q0: THREE.Quaternion; q1: THREE.Quaternion; from: number } | null;
  /** What to do when it ends. */
  then?: (() => void) | null;
}

export class FlightRenderer {
  private gl: THREE.WebGLRenderer; private ctx: CanvasRenderingContext2D;
  private scene = new THREE.Scene(); private cam = new THREE.PerspectiveCamera(60, 1, 0.0005, 1000);
  private space = new THREE.Group(); private skyM = new THREE.Matrix4(); private skyInv = new THREE.Matrix4();
  private pointMat!: THREE.ShaderMaterial; private trailMat!: THREE.ShaderMaterial;
  private discs: { mesh: THREE.Mesh; mat: THREE.ShaderMaterial; i: number }[] = [];
  private w = 1; private h = 1; private dpr = 1;
  /** Ship position, parsecs, in full double precision (the graphics card only gets single precision, which is why the nearest stars are drawn here). */
  obs: V3;
  /** Earth's place when the flight started: "home". */
  readonly home: V3;
  readonly bodies: Body[];
  /** Straight up at the user's place (J2000 unit vector), the point 2 km above it, and the view the sky screen had there. */
  private zen: V3; readonly ground: V3; private groundQ: THREE.Quaternion;
  mode: 'touch' | 'sensor' = 'touch'; yawOffset = 0;
  az = 0; alt = 0; fov = 65;
  private sensorQ = new THREE.Quaternion(); private hasSensorQ = false;
  private trip: Trip | null = null;
  /** Free flight: the chosen speed (multiple of c) or 0 when stopped, and the speed now (eases toward it). */
  private cruise = 0; private speedC = 0;
  private arrived: number | null = null;
  private lastMove: V3 = [0, 0, 0];
  private nearList: { i: number; d: number }[] = []; private nearAt: V3 = [1e9, 0, 0];
  private phys = new Map<number, StarPhysics>();
  private hudT = 0; private time = 0; private boost = 0;
  private lang = 'en'; private font = 'sans-serif'; private rtl = false;
  /** Names drawn this frame (for tapping). */
  private shown: { i: number; x: number; y: number }[] = [];
  onHud: ((h: FlightHud) => void) | null = null;
  onArrive: ((target: number) => void) | null = null;
  labels = { sun: 'Sun', earth: 'Earth' };
  /** Measured star data by index (facts.json), filled in by the screen. */
  facts = new Map<number, Partial<StarPhysics> & { tempK?: number; lumSun?: number; radiusSun?: number }>();

  constructor(canvas: HTMLCanvasElement, overlay: HTMLCanvasElement, private sp: Space, private cat: Catalog, opt: { sky: Mat3; bodies: Body[]; az: number; alt: number; fov: number }) {
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
    this.gl.setClearColor(0x02030a, 1);
    this.ctx = overlay.getContext('2d')!;
    const m = opt.sky; this.skyM.set(m[0], m[1], m[2], 0, m[3], m[4], m[5], 0, m[6], m[7], m[8], 0, 0, 0, 0, 1); this.skyInv.copy(this.skyM).transpose();
    this.space.matrixAutoUpdate = false; this.space.matrix.copy(this.skyM); this.scene.add(this.space);
    this.bodies = opt.bodies; this.home = [...opt.bodies[0].pos];
    // The user's place: straight up from it is the zenith of the sky view (row 2 of the sky matrix, read back to J2000).
    this.zen = [m[3], m[4], m[5]];
    const E = this.home, rE = opt.bodies[0].rPc;
    this.ground = [E[0] + this.zen[0] * (rE + GROUND_ALT), E[1] + this.zen[1] * (rE + GROUND_ALT), E[2] + this.zen[2] * (rE + GROUND_ALT)];
    this.obs = [...this.ground];
    this.az = opt.az; this.alt = opt.alt; this.fov = clamp(opt.fov, 30, 90);
    this.groundQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(this.alt * DEG, -this.az * DEG, 0, 'YXZ'));
    this.cam.quaternion.copy(this.groundQ);
    this.buildMilkyWay(); this.buildStars(); this.buildDiscs(); this.buildBodies(); this.buildStarBall();
  }

  setLanguage(lang: string, font: string, rtl: boolean) { this.lang = lang; this.font = font; this.rtl = rtl; }

  private buildMilkyWay() {
    // The same panorama as the sky view. The Milky Way's clouds are thousands of light-years away and more, so over the
    // trips made here it barely changes: it stays at infinity.
    const nu = 72, nv = 36, pos: number[] = [], uv: number[] = [], idx: number[] = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const u = i / nu, v = j / nv, e = equToVec((0.5 - u) * 360, v * 180 - 90);
      pos.push(e[0] * R * 1.2, e[1] * R * 1.2, e[2] * R * 1.2); uv.push(u, v);
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
    const mat = new THREE.MeshBasicMaterial({ color: 0x8fa6e6, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthTest: false, depthWrite: false });
    const mw = new THREE.Mesh(g, mat); mw.renderOrder = 1; mw.frustumCulled = false; this.space.add(mw);
    new THREE.TextureLoader().load(assetUrl('data/milkyway.jpg'), tex => { tex.colorSpace = THREE.SRGBColorSpace; mat.map = tex; mat.needsUpdate = true; mat.opacity = 0.5; });
  }

  private buildStars() {
    const sp = this.sp, n = sp.n, pos = new Float32Array(n * 3), col = new Float32Array(n * 3), idx = new Float32Array(n);
    for (let i = 0; i < n; i++) { pos[i * 3] = sp.x[i]; pos[i * 3 + 1] = sp.y[i]; pos[i * 3 + 2] = sp.z[i]; col.set(bvToRgb(sp.ci[i]), i * 3); idx[i] = i; }
    const shared = { uObs: { value: new THREE.Vector3() }, uLim: { value: 6.5 }, uHide: { value: new THREE.Vector4(-1, -1, -1, -1) } };
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aAbs', new THREE.BufferAttribute(sp.absMag, 1)); g.setAttribute('aIdx', new THREE.BufferAttribute(idx, 1));
    this.pointMat = new THREE.ShaderMaterial({ vertexShader: POINT_VERT, fragmentShader: STAR_FRAG, transparent: true, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false,
      uniforms: { ...shared, uPx: { value: 1 }, uZoom: { value: 1 } } });
    const pts = new THREE.Points(g, this.pointMat); pts.renderOrder = 5; pts.frustumCulled = false; this.space.add(pts);

    // Streaks: every star twice (now, a moment ago).
    const p2 = new Float32Array(n * 6), c2 = new Float32Array(n * 6), a2 = new Float32Array(n * 2), i2 = new Float32Array(n * 2), e2 = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) for (let k = 0; k < 2; k++) {
      const j = i * 2 + k; p2.set(pos.subarray(i * 3, i * 3 + 3), j * 3); c2.set(col.subarray(i * 3, i * 3 + 3), j * 3); a2[j] = sp.absMag[i]; i2[j] = i; e2[j] = k;
    }
    const tg = new THREE.BufferGeometry();
    tg.setAttribute('position', new THREE.BufferAttribute(p2, 3)); tg.setAttribute('aColor', new THREE.BufferAttribute(c2, 3));
    tg.setAttribute('aAbs', new THREE.BufferAttribute(a2, 1)); tg.setAttribute('aIdx', new THREE.BufferAttribute(i2, 1)); tg.setAttribute('aEnd', new THREE.BufferAttribute(e2, 1));
    this.trailMat = new THREE.ShaderMaterial({ vertexShader: TRAIL_VERT, fragmentShader: TRAIL_FRAG, transparent: true, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false,
      uniforms: { ...shared, uTrail: { value: new THREE.Vector3() }, uAmt: { value: 0 } } });
    const tr = new THREE.LineSegments(tg, this.trailMat); tr.renderOrder = 4; tr.frustumCulled = false; tr.visible = false; this.space.add(tr);
    this.trails = tr;
  }
  private trails!: THREE.LineSegments;

  private buildDiscs() {
    for (let k = 0; k < NEAR; k++) {
      const mat = new THREE.ShaderMaterial({ vertexShader: DISC_VERT, fragmentShader: DISC_FRAG, transparent: true, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false,
        uniforms: { uColor: { value: new THREE.Color(1, 1, 1) }, uDisc: { value: 0.1 }, uGlow: { value: 1 } } });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat); mesh.renderOrder = 7; mesh.frustumCulled = false; mesh.visible = false;
      this.scene.add(mesh); this.discs.push({ mesh, mat, i: -1 });
    }
  }

  private bodyMeshes: { group: THREE.Group; mat: THREE.ShaderMaterial; air: THREE.Mesh | null; ring: THREE.Mesh | null; orient: THREE.Matrix4 }[] = [];
  private buildBodies() {
    const loader = new THREE.TextureLoader(), load = (f: string, mat: THREE.ShaderMaterial, key: string) => loader.load(assetUrl('data/3d/' + f), tex => {
      tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; mat.uniforms[key].value = tex; if (key === 'map') mat.uniforms.ready.value = 1;
    });
    const geo = new THREE.SphereGeometry(1, 96, 64);
    for (const B of this.bodies) {
      // `transparent` puts the globes in the same drawing pass as the stars, so they are drawn after them and hide the stars behind.
      const mat = new THREE.ShaderMaterial({ vertexShader: PLANET_VERT, fragmentShader: PLANET_FRAG, depthTest: true, depthWrite: true, transparent: true,
        uniforms: { map: { value: null }, night: { value: null }, hasNight: { value: B.night ? 1 : 0 }, L: { value: new THREE.Vector3(1, 0, 0) },
          air: { value: new THREE.Color(B.air ?? '#000000') }, airK: { value: B.air ? 0.55 : 0 }, ready: { value: 0 } } });
      load(B.tex, mat, 'map'); if (B.night) load(B.night, mat, 'night');
      const group = new THREE.Group(); group.matrixAutoUpdate = false; group.visible = false;
      const ball = new THREE.Mesh(geo, mat); ball.renderOrder = 9; ball.frustumCulled = false; group.add(ball);
      let air: THREE.Mesh | null = null, ring: THREE.Mesh | null = null;
      if (B.air) {
        air = new THREE.Mesh(new THREE.SphereGeometry(1.06, 96, 64), new THREE.ShaderMaterial({ vertexShader: PLANET_VERT, fragmentShader: AIR_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.BackSide,
          uniforms: { c: { value: new THREE.Color(B.air) }, L: mat.uniforms.L, k: { value: 0.9 } } }));
        air.renderOrder = 10; air.frustumCulled = false; group.add(air);
      }
      if (B.ring) {
        // Saturn's rings, 1.24 to 2.27 planet radii, in the plane of its equator; the map runs from the inner edge outward.
        const rg = new THREE.RingGeometry(1.24, 2.27, 160, 1), pos = rg.getAttribute('position'), uv = rg.getAttribute('uv');
        for (let i = 0; i < pos.count; i++) { const r = Math.hypot(pos.getX(i), pos.getY(i)); uv.setXY(i, (r - 1.24) / (2.27 - 1.24), 0.5); }
        const rm = new THREE.MeshBasicMaterial({ transparent: true, side: THREE.DoubleSide, depthWrite: false, color: 0xd8ccb0 });
        loader.load(assetUrl('data/3d/saturn-ring.png'), tex => { tex.colorSpace = THREE.SRGBColorSpace; rm.map = tex; rm.needsUpdate = true; });
        ring = new THREE.Mesh(rg, rm); ring.rotation.x = -Math.PI / 2; ring.renderOrder = 11; ring.frustumCulled = false; group.add(ring);
      }
      const o = B.orient, orient = new THREE.Matrix4().set(o[0], o[3], o[6], 0, o[1], o[4], o[7], 0, o[2], o[5], o[8], 0, 0, 0, 0, 1);
      this.space.add(group); this.bodyMeshes.push({ group, mat, air, ring, orient });
    }
  }
  /** The nearest star up close: a ball with a slowly boiling surface in its own colour (the 3D close-up's star). */
  private starBall: { mesh: THREE.Mesh; i: number } | null = null;
  private buildStarBall() {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 96, 64), new THREE.MeshBasicMaterial()); mesh.renderOrder = 8; mesh.frustumCulled = false; mesh.visible = false;
    this.space.add(mesh); this.starBall = { mesh, i: -1 };
  }

  resize(w: number, h: number) {
    this.w = w; this.h = h; this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.gl.setPixelRatio(this.dpr); this.gl.setSize(w, h, false);
    const o = this.ctx.canvas; o.width = Math.round(w * this.dpr); o.height = Math.round(h * this.dpr);
    this.cam.aspect = w / h;
  }
  private vfov(f = this.fov) { return this.w <= this.h ? f : 2 * Math.atan(Math.tan(f * DEG / 2) / (this.w / this.h)) / DEG; }
  private degPerPx() { return this.vfov() / this.h; }

  setSensorQuaternion(q: THREE.Quaternion) { this.sensorQ.copy(q); this.hasSensorQ = true; }
  drag(dx: number, dy: number) {
    if (this.mode === 'sensor') return;
    if (this.trip && this.trip.turn > 0) this.trip.turn = 0;   // a hand on the view takes over from the turn toward the target
    const k = this.degPerPx();
    this.az = (this.az - dx * k / Math.max(0.25, Math.cos(this.alt * DEG)) + 360) % 360;
    this.alt = clamp(this.alt + dy * k, -89.5, 89.5);
  }
  zoomBy(f: number) { this.fov = clamp(this.fov / f, MIN_FOV, MAX_FOV); }

  // ---------------------------------------------------------------- the ship
  physics(i: number): StarPhysics {
    let p = this.phys.get(i);
    if (!p) { const f = this.facts.get(i); p = physicsOf(this.sp, i, f ? { tempK: f.tempK, lumSun: f.lumSun, radiusSun: f.radiusSun } : null); this.phys.set(i, p); }
    return p;
  }
  posOf(i: number): V3 { return i < 0 ? this.bodies[-i - 1].pos : [this.sp.x[i], this.sp.y[i], this.sp.z[i]]; }
  /** Where the ship stops for a target: a little way out, close enough for it to fill a good part of the view. */
  private stopFor(i: number) { return i < 0 ? this.bodies[-i - 1].rPc * 8 : arrivalDistance(this.physics(i).radiusSun); }

  /** Autopilot to a star (index), or home to Earth (-1). Dragging mode first turns the view toward it. */
  flyTo(target: number, point: V3 | null = null, stopAt: number | null = null, then: (() => void) | null = null) {
    const to = point ?? this.posOf(target), d = [to[0] - this.obs[0], to[1] - this.obs[1], to[2] - this.obs[2]] as V3, D = Math.hypot(d[0], d[1], d[2]);
    const stop = stopAt ?? this.stopFor(target); this.cruise = 0; this.arrived = null; this.coast = null;
    if (D <= stop * 1.05 || D <= 0) { this.trip = null; if (then) then(); else { this.arrived = target; this.onArrive?.(target); } return; }
    const dir: V3 = [d[0] / D, d[1] / D, d[2] / D];
    let q0: THREE.Quaternion | null = null, q1: THREE.Quaternion | null = null, turn = 0;
    if (this.mode === 'touch') {
      // Look a little below the star, so on arrival it stands in the upper part of the screen, clear of the card about it.
      const w = new THREE.Vector3(...dir).applyMatrix4(this.skyM), alt = clamp(Math.asin(clamp(w.y, -1, 1)) / DEG - this.vfov() * 0.24, -89, 89), az = (Math.atan2(w.x, -w.z) / DEG + 360) % 360;
      q0 = this.cam.quaternion.clone(); q1 = new THREE.Quaternion().setFromEuler(new THREE.Euler(alt * DEG, -az * DEG, 0, 'YXZ'));
      turn = 300 + Math.min(1500, q0.angleTo(q1) / DEG * 12); this.turnTo = { az, alt };
    }
    this.trip = { kind: 'trip', from: [...this.obs], dir, D, stop, dur: tripSeconds(D - stop) * 1000, t: 0, target, turn, q0, q1, then };
  }
  /** A view that looks along a J2000 direction, raised by `raise` degrees (dragging mode). */
  private lookQ(dir: V3, raise = 0) {
    const w = new THREE.Vector3(...dir).normalize().applyMatrix4(this.skyM), alt = clamp(Math.asin(clamp(w.y, -1, 1)) / DEG + raise, -89.5, 89.5), az = (Math.atan2(w.x, -w.z) / DEG + 360) % 360;
    return new THREE.Quaternion().setFromEuler(new THREE.Euler(alt * DEG, -az * DEG, 0, 'YXZ'));
  }
  private vertical(kind: 'launch' | 'land', h0: number, h1: number, dur: number, look: Trip['look'], then: (() => void) | null) {
    this.cruise = 0; this.coast = null; this.arrived = null;
    this.trip = { kind, from: [...this.obs], dir: [...this.zen], D: Math.abs(h1 - h0), stop: 0, dur, t: 0, target: kind === 'launch' ? LAUNCH : LANDED, turn: 0, q0: null, q1: null, h0, h1, look, then };
  }
  /** Lift-off from the user's place: straight up to 40,000 km, the Earth falling away below. With nothing else to do,
   *  the view turns down at the end to watch the Earth shrink. */
  launch(then: (() => void) | null = null) {
    this.obs = [...this.ground];
    // With nothing else to do, the view pitches down (keeping its compass direction) to look straight back down at the Earth.
    const look = then ? null : { q0: this.groundQ.clone(), q1: new THREE.Quaternion().setFromEuler(new THREE.Euler(-89.5 * DEG, -this.az * DEG, 0, 'YXZ')), from: 0.45 };
    this.vertical('launch', GROUND_ALT, ORBIT_ALT, 7000, look, then);
  }
  /** Home: to a point high above the user's place, then straight down to it, the view coming round to the sky it started with. */
  land() {
    const E = this.home, rE = this.bodies[0].rPc, top: V3 = [E[0] + this.zen[0] * (rE + ORBIT_ALT), E[1] + this.zen[1] * (rE + ORBIT_ALT), E[2] + this.zen[2] * (rE + ORBIT_ALT)];
    const descend = () => {
      // First a turn to look straight down at the Earth below, then down toward it, the view pitching up (on the same compass
      // direction) to the sky the user started from as the ground comes near.
      const g = new THREE.Vector3(0, 0, -1).applyQuaternion(this.groundQ), gAz = (Math.atan2(g.x, -g.z) / DEG + 360) % 360;
      const downQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(-89.5 * DEG, -gAz * DEG, 0, 'YXZ'));
      this.vertical('land', ORBIT_ALT, GROUND_ALT, 7500, { q0: downQ, q1: this.groundQ.clone(), from: 0.4 }, null);
      const tr = this.trip!;
      if (this.mode === 'touch') { tr.q0 = this.cam.quaternion.clone(); tr.q1 = downQ; tr.turn = 300 + Math.min(1500, tr.q0.angleTo(tr.q1) / DEG * 12); }
    };
    this.flyTo(-1, top, 0, descend);
  }
  private turnTo: { az: number; alt: number } | null = null;
  /** Free flight toward where the view points, at a multiple of the speed of light (0 stops). */
  setCruise(c: number) { if (c === 0) { this.stop(); return; } this.trip = null; this.cruise = c; this.coast = null; this.arrived = null; }
  /** Brakes: from autopilot or free flight the ship slows down along the way it was going and stops in a few seconds. */
  stop() {
    const tr = this.trip;
    if (tr) { this.coast = tr.turn > 0 ? null : tr.dir; if (tr.turn > 0) this.speedC = 0; this.turnTo = null; }
    else if (this.speedC > 0) this.coast = this.forwardEq();
    this.trip = null; this.cruise = 0;
  }
  private coast: V3 | null = null;
  get target() { return this.trip?.target ?? null; }

  private forwardEq(): V3 {
    const f = new THREE.Vector3(0, 0, -1).applyQuaternion(this.cam.quaternion).applyMatrix4(this.skyInv);
    return [f.x, f.y, f.z];
  }

  private updateCamera(dt: number) {
    const tr = this.trip;
    if (this.mode === 'sensor' && this.hasSensorQ) {
      const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -this.yawOffset * DEG).multiply(this.sensorQ);
      const gap = this.cam.quaternion.angleTo(q) / DEG, tau = gap < 0.4 ? 320 : gap > 5 ? 40 : 320 - (gap - 0.4) / 4.6 * 280;
      this.cam.quaternion.slerp(q, 1 - Math.exp(-dt / tau));
    } else if (tr && tr.turn > 0 && tr.q0 && tr.q1) {
      tr.turn = Math.max(0, tr.turn - dt);
      const total = 300 + Math.min(1500, tr.q0.angleTo(tr.q1) / DEG * 12), u = 1 - tr.turn / total, e = u < 0.5 ? 4 * u ** 3 : 1 - (-2 * u + 2) ** 3 / 2;
      this.cam.quaternion.slerpQuaternions(tr.q0, tr.q1, e);
      if (tr.turn <= 0 && this.turnTo) { this.az = this.turnTo.az; this.alt = this.turnTo.alt; this.turnTo = null; }
      return;
    } else if (tr && tr.look && tr.turn <= 0 && tr.t / tr.dur >= tr.look.from) {
      const u = (tr.t / tr.dur - tr.look.from) / (1 - tr.look.from), e = u < 0.5 ? 4 * u ** 3 : 1 - (-2 * u + 2) ** 3 / 2;
      this.cam.quaternion.slerpQuaternions(tr.look.q0, tr.look.q1, e);
    } else if (tr && tr.look && tr.turn <= 0) this.cam.quaternion.copy(tr.look.q0);
    else this.cam.quaternion.setFromEuler(new THREE.Euler(this.alt * DEG, -this.az * DEG, 0, 'YXZ'));
    const f = new THREE.Vector3(0, 0, -1).applyQuaternion(this.cam.quaternion);
    this.alt = Math.asin(clamp(f.y, -1, 1)) / DEG; this.az = (Math.atan2(f.x, -f.z) / DEG + 360) % 360;
  }

  private move(dt: number) {
    const before: V3 = [...this.obs], tr = this.trip;
    if (tr) {
      if (tr.turn <= 0) {
        tr.t = Math.min(tr.dur, tr.t + dt);
        if (tr.kind !== 'trip') {
          // Up or down by height, evenly in its logarithm: a few kilometres a second near the ground, thousands higher up.
          const u = tr.t / tr.dur, e = u * u * (3 - 2 * u), h = tr.h0! * Math.pow(tr.h1! / tr.h0!, e), E = this.home, r = this.bodies[0].rPc + h;
          this.obs = [E[0] + this.zen[0] * r, E[1] + this.zen[1] * r, E[2] + this.zen[2] * r];
        } else {
          const s = tripDistance(tr.t / tr.dur, tr.D, tr.stop);
          this.obs = [tr.from[0] + tr.dir[0] * s, tr.from[1] + tr.dir[1] * s, tr.from[2] + tr.dir[2] * s];
        }
        if (tr.t >= tr.dur) {
          const tg = tr.target; this.trip = null; this.speedC = 0;
          if (tr.look && this.mode === 'touch') { const f = new THREE.Vector3(0, 0, -1).applyQuaternion(this.cam.quaternion); this.alt = Math.asin(clamp(f.y, -1, 1)) / DEG; this.az = (Math.atan2(f.x, -f.z) / DEG + 360) % 360; }
          if (tr.then) tr.then(); else if (tg === LANDED) this.onArrive?.(tg); else if (tg !== LAUNCH) { this.arrived = tg; this.onArrive?.(tg); }
        }
      }
    } else {
      // Free flight: the speed eases toward the chosen one in steps of ten (fast enough to feel, smooth enough to follow).
      const goal = this.cruise, k = 1 - Math.exp(-dt / (goal ? 450 : 260));
      if (goal <= 0) { this.speedC = this.speedC < 0.01 ? 0 : Math.exp(Math.log(this.speedC) + (Math.log(0.005) - Math.log(this.speedC)) * k); if (!this.speedC) this.coast = null; }
      else this.speedC = Math.exp(Math.log(Math.max(this.speedC, 0.01)) + (Math.log(goal) - Math.log(Math.max(this.speedC, 0.01))) * k);
      if (this.speedC > 0) {
        const f = this.coast ?? this.forwardEq(), pcPerS = this.speedC / LIGHT_S_PER_PC, s = pcPerS * dt / 1000;
        this.obs = [this.obs[0] + f[0] * s, this.obs[1] + f[1] * s, this.obs[2] + f[2] * s];
      }
    }
    const mv: V3 = [this.obs[0] - before[0], this.obs[1] - before[1], this.obs[2] - before[2]];
    if (tr) { const pcPerS = Math.hypot(...mv) / Math.max(dt, 1) * 1000; this.speedC = this.speedC * 0.7 + pcPerS * LIGHT_S_PER_PC * 0.3; if (!this.trip) this.speedC = 0; }
    this.lastMove = mv;
  }

  // ---------------------------------------------------------------- per frame
  frame(dt: number) {
    this.time += dt;
    this.updateCamera(dt); this.move(dt);
    // At warp speed the view widens a little, the way speed feels: back to normal as the ship slows down.
    const boostGoal = clamp((Math.log10(Math.max(this.speedC, 1)) - 3) * 3.2, 0, 18); this.boost += (boostGoal - this.boost) * (1 - Math.exp(-dt / 600));
    this.cam.fov = this.vfov(clamp(this.fov + this.boost, MIN_FOV, MAX_FOV + 12)); this.cam.updateProjectionMatrix(); this.cam.updateMatrixWorld(true);
    const o = this.obs;
    // The nearest stars: looked up again once the ship has moved a good part of the distance to them.
    const moved = Math.hypot(o[0] - this.nearAt[0], o[1] - this.nearAt[1], o[2] - this.nearAt[2]);
    if (!this.nearList.length || moved > this.nearList[0].d * 0.05 + 1e-9 || moved > 0.05) { this.nearList = nearest(this.sp, o, NEAR); this.nearAt = [...o]; }
    const zoom = 65 / this.fov, u = this.pointMat.uniforms, tu = this.trailMat.uniforms;
    (u.uObs.value as THREE.Vector3).set(o[0], o[1], o[2]);
    u.uPx.value = this.dpr; u.uZoom.value = Math.min(zoom, 4); u.uLim.value = Math.min(9, 6.5 + 2.5 * Math.log10(Math.max(1, zoom)));
    const hide = u.uHide.value as THREE.Vector4;
    // Streaks for the last tenth of a second of travel, once the ship moves fast enough for the nearer stars to slide.
    const tl = 120 / Math.max(dt, 1), mv = this.lastMove;
    (tu.uTrail.value as THREE.Vector3).set(mv[0] * tl, mv[1] * tl, mv[2] * tl);
    tu.uAmt.value = clamp((Math.log10(Math.max(this.speedC, 1)) - 4) / 3, 0, 1); this.trails.visible = tu.uAmt.value > 0.01;
    // Discs for the nearest stars, in double precision.
    const pxPerRad = this.h / (this.cam.fov * DEG), w = new THREE.Vector3();
    const hideIdx = [-1, -1, -1, -1];
    this.discs.forEach((dsk, k) => {
      const nb = this.nearList[k]; dsk.mesh.visible = false; if (!nb) return;
      const i = nb.i, p = this.posOf(i), rel: V3 = [p[0] - o[0], p[1] - o[1], p[2] - o[2]], d = Math.hypot(...rel); if (d <= 0) return;
      const ph = this.physics(i), m = apparentMag(this.sp.absMag[i], d), discPx = Math.atan(ph.radiusSun * RSUN_PC / d) * pxPerRad;
      // Only worth it when the star is bright or shows a disc; otherwise the ordinary point is the right picture.
      if (m > -1.5 && discPx < 1.2) return;
      hideIdx[k] = i;
      const mm = clamp(m, -9, 6), spritePx = Math.max(1.5, 8.5 * Math.pow(0.7, mm + 1.5)) * 1.7;
      const half = Math.max(discPx * (m < -6 ? 3.2 : 2.2), spritePx, 4), ang = half / pxPerRad;
      w.set(rel[0] / d, rel[1] / d, rel[2] / d).applyMatrix4(this.skyM);
      dsk.mesh.position.copy(w).multiplyScalar(R * 0.9); dsk.mesh.quaternion.copy(this.cam.quaternion);
      dsk.mesh.scale.setScalar(R * 0.9 * Math.tan(Math.min(ang, 1.4)));
      const c = bvToRgb(this.sp.ci[i]); (dsk.mat.uniforms.uColor.value as THREE.Color).setRGB(c[0], c[1], c[2]);
      dsk.mat.uniforms.uDisc.value = clamp(discPx / half, 0.07, 0.98); dsk.mat.uniforms.uGlow.value = clamp((2 - m) / 6, 0.25, 1);
      dsk.mesh.visible = true; dsk.i = i;
    });
    hide.set(hideIdx[0], hideIdx[1], hideIdx[2], hideIdx[3]);
    this.placeBodies(pxPerRad); this.placeStarBall(pxPerRad);
    this.gl.render(this.scene, this.cam);
    this.drawLabels();
    // Near the ground the flight fades into the sky screen under it (by height, in its logarithm).
    const hKm = (Math.hypot(o[0] - this.home[0], o[1] - this.home[1], o[2] - this.home[2]) - this.bodies[0].rPc) * 3.0857e13;
    const a = clamp(Math.log(Math.max(hKm, 1e-3) / FADE_LO) / Math.log(FADE_HI / FADE_LO), 0, 1), op = (a * a * (3 - 2 * a)).toFixed(3);
    if (op !== this.lastOp) { this.lastOp = op; this.gl.domElement.style.opacity = op; this.ctx.canvas.style.opacity = op; }
    this.hudT -= dt;
    if (this.hudT <= 0 && this.onHud) { this.hudT = 100; this.onHud(this.hud()); }
  }

  /** Each body as a globe once it is more than a couple of pixels wide. A globe is put at a fixed distance in the scene,
   *  scaled to keep its true angular size, nearer ones nearer, so the numbers stay small even a few km above the ground. */
  private placeBodies(pxPerRad: number) {
    const o = this.obs, order = this.bodies.map((B, b) => ({ b, d: Math.hypot(B.pos[0] - o[0], B.pos[1] - o[1], B.pos[2] - o[2]) })).sort((x, y) => x.d - y.d);
    const m = new THREE.Matrix4(), sc = new THREE.Matrix4(), L = new THREE.Vector3();
    order.forEach(({ b, d }, rank) => {
      const B = this.bodies[b], M = this.bodyMeshes[b]; M.group.visible = false;
      if (d <= B.rPc * 1.00001 || Math.asin(Math.min(1, B.rPc / d)) * pxPerRad < 1.6) return;
      const D = 20 + rank * 25, k = D / d;
      m.makeTranslation((B.pos[0] - o[0]) * k, (B.pos[1] - o[1]) * k, (B.pos[2] - o[2]) * k).multiply(M.orient).multiply(sc.makeScale(B.rPc * k, B.rPc * k, B.rPc * k));
      M.group.matrix.copy(m); M.group.matrixWorldNeedsUpdate = true; M.group.visible = true;
      // Sunlight comes from the Sun (the origin), in world axes.
      L.set(-B.pos[0], -B.pos[1], -B.pos[2]).normalize().applyMatrix4(this.skyM); (M.mat.uniforms.L.value as THREE.Vector3).copy(L);
      if (M.air) M.air.visible = d > B.rPc * 1.08;   // from inside the air, its glow would cover the sky
      if (M.ring) (M.ring.material as THREE.MeshBasicMaterial).color.setScalar(0.85);
    });
  }
  private placeStarBall(pxPerRad: number) {
    const sb = this.starBall; if (!sb) return; sb.mesh.visible = false;
    const nb = this.nearList[0]; if (!nb) return;
    const i = nb.i, p = this.posOf(i), o = this.obs, d = Math.hypot(p[0] - o[0], p[1] - o[1], p[2] - o[2]), ph = this.physics(i), r = ph.radiusSun * RSUN_PC;
    if (d <= r || Math.asin(r / d) * pxPerRad < 7) return;
    if (sb.i !== i) { (sb.mesh.material as THREE.Material).dispose(); const sm = starMaterial(ph.tempK, ph.radiusSun); sm.transparent = true; sb.mesh.material = sm; sb.i = i; }
    const D = 300, k = D / d;
    sb.mesh.position.set((p[0] - o[0]) * k, (p[1] - o[1]) * k, (p[2] - o[2]) * k); sb.mesh.scale.setScalar(r * k);
    sb.mesh.rotation.set(0.3, this.time / 60000, 0); sb.mesh.visible = true;
    const u = (sb.mesh.material as THREE.ShaderMaterial).uniforms; if (u?.tm) u.tm.value = this.time / 1000;
  }

  private hud(): FlightHud {
    const o = this.obs, tr = this.trip, nb = this.nearList[0];
    let left = 0, secondsLeft = 0, trip = 0;
    if (tr && tr.kind === 'trip') { const s = tripDistance(tr.t / tr.dur, tr.D, tr.stop); left = Math.max(0, tr.D - tr.stop - s); secondsLeft = (tr.dur - tr.t + tr.turn) / 1000; trip = tr.D - tr.stop; }
    return {
      fromSun: Math.hypot(...o), fromEarth: Math.hypot(o[0] - this.home[0], o[1] - this.home[1], o[2] - this.home[2]), speedC: this.speedC, target: tr ? (tr.kind === 'trip' ? tr.target : null) : this.arrived, left, secondsLeft, trip,
      phase: tr ? (tr.kind === 'launch' ? 'launch' : tr.kind === 'land' || (tr.target === -1 && tr.then) ? 'land' : tr.turn > 0 ? 'turn' : 'auto') : this.speedC > 0.01 || this.cruise ? 'free' : this.arrived !== null ? 'arrived' : 'idle',
      near: (this.nearList.find(x => x.i !== 0) ?? nb)?.i ?? 0, nearD: (this.nearList.find(x => x.i !== 0) ?? nb)?.d ?? 0, aim: this.aim,
    };
  }
  private aim: number | null = null; private lastOp = '';

  private nameOf(i: number): string {
    if (i < 0) return this.bodies[-i - 1].name;
    if (i === 0) return this.labels.sun;
    return flightName(this.sp, this.cat, i, this.lang);
  }
  /** True for a star the sky map knows by name (not only by catalogue number). */
  private named(i: number) {
    if (i <= 0) return true;
    const id = idOf(this.sp, i); if (!id) return this.sp.extraNames.has(i); const sn = this.cat.starNames[id.slice(5)];
    return !!sn?.n || !!sn?.b;
  }

  private toScreen(rel: V3, out: { x: number; y: number; front: boolean }) {
    const d = Math.hypot(...rel) || 1, v = new THREE.Vector3(rel[0] / d * R, rel[1] / d * R, rel[2] / d * R).applyMatrix4(this.skyM).applyMatrix4(this.cam.matrixWorldInverse);
    out.front = v.z < 0; v.applyMatrix4(this.cam.projectionMatrix);
    out.x = (v.x * 0.5 + 0.5) * this.w; out.y = (-v.y * 0.5 + 0.5) * this.h; return out;
  }

  private drawLabels() {
    const g = this.ctx, W = this.w, H = this.h, o = this.obs, sp = this.sp, k = sp.hipOf.length;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); g.clearRect(0, 0, W, H);
    const lim = this.fov < 30 ? 2.6 : 1.6, p = { x: 0, y: 0, front: true };
    const cand: { i: number; m: number; x: number; y: number; d: number }[] = [];
    const target = this.trip ? (this.trip.kind === 'trip' ? this.trip.target : null) : this.arrived;
    const fromSun = Math.hypot(...o), inSystem = fromSun * AU_PER_PC < 120;
    const onScreen = (rel: V3) => { this.toScreen(rel, p); return p.front && p.x > -20 && p.x < W + 20 && p.y > -20 && p.y < H + 20; };
    const consider = (i: number, must: boolean) => {
      const q = this.posOf(i), rel: V3 = [q[0] - o[0], q[1] - o[1], q[2] - o[2]], d = Math.hypot(...rel);
      const m = i < 0 ? this.bodyMag(-i - 1, d) : apparentMag(sp.absMag[i], d); if (!must && (m > lim || !this.named(i))) return;
      if (!onScreen(rel)) return;
      cand.push({ i, m: must ? -99 : m, x: p.x, y: p.y, d });
    };
    for (let i = 1; i < k; i++) if (i !== target) consider(i, false);
    for (const i of sp.extraNames.keys()) if (i !== target) consider(i, false);
    // The solar system: drawn and named while the ship is among the planets; Earth (home) is always marked.
    this.drawBodies(inSystem);
    for (let b = 0; b < this.bodies.length; b++) { const i = -b - 1; if (i !== target && (b === 0 || inSystem)) consider(i, true); }
    if (target !== null && target !== 0) consider(target, true);
    consider(0, true);
    cand.sort((a, b) => a.m - b.m);
    const boxes: [number, number, number, number][] = [], free = (x: number, y: number, w: number, h: number) => !boxes.some(b => x < b[0] + b[2] && x + w > b[0] && y < b[1] + b[3] && y + h > b[1]);
    g.textBaseline = 'middle'; g.direction = this.rtl ? 'rtl' : 'ltr'; g.textAlign = 'left';
    this.shown = []; let drawn = 0;
    // What is in the middle of the view: the star the "fly there" button would take.
    let aim: number | null = null, aimD = 46;
    for (const c of cand) {
      const dc = Math.hypot(c.x - W / 2, c.y - H / 2); if ((c.i !== 0 || !inSystem) && dc < aimD && !(c.i < 0 && !inSystem && c.i !== -1)) { aimD = dc; aim = c.i; }
      const isT = c.i === target, home = c.i === -1; let name = this.nameOf(c.i); if (!name) continue;
      if (isT && this.arrived === target && !this.trip) continue;
      if (c.i === 0 && !inSystem && target !== 0) continue;   // out here the Sun and Earth are one point: the Earth label (home) stands for both
      if (c.i >= 0 && this.discsOnScreen.some(([x, y, r]) => Math.hypot(c.x - x, c.y - y) < r)) continue;   // there: it fills the view and the title names it
      if (home && !inSystem) name += ' · ' + this.fmtDist(c.d);
      if (!isT && c.i > 0 && drawn >= 14) continue;
      const font = isT || home ? `600 13.5px ${this.font}` : c.i < 0 ? `500 12px ${this.font}` : `500 12px ${this.font}`; g.font = font;
      const tw = g.measureText(name).width, x = c.x + 9, y = c.y - 9;
      if (!isT && !home && c.i !== 0 && !free(x, y - 8, tw + 4, 16)) continue;
      boxes.push([x, y - 8, tw + 4, 16]); if (c.i > 0) drawn++;
      g.fillStyle = isT ? '#F2C879' : home ? HOME_RGB : c.i === 0 ? '#FFE2A8' : c.i < 0 ? 'rgba(206,226,255,0.9)' : 'rgba(226,232,250,0.86)';
      g.shadowColor = 'rgba(0,0,0,0.8)'; g.shadowBlur = 4;
      g.fillText(name, this.rtl ? x + tw : x, y); g.shadowBlur = 0;
      this.shown.push({ i: c.i, x: c.x, y: c.y });
      if (isT || (home && !inSystem)) { g.strokeStyle = isT ? 'rgba(242,200,121,0.9)' : 'rgba(156,203,255,0.8)'; g.lineWidth = 1.5; g.beginPath(); g.arc(c.x, c.y, isT ? 15 : 11, 0, Math.PI * 2); g.stroke(); }
    }
    this.aim = aim;
    // Off the screen: an arrow at the edge pointing the way to the target (gold) and to home (blue), wherever the ship is.
    const arrow = (i: number, colour: string, text: string, inset: number) => {
      if (cand.some(c => c.i === i)) return;
      const q = this.posOf(i), rel: V3 = [q[0] - o[0], q[1] - o[1], q[2] - o[2]];
      const v = new THREE.Vector3(...rel).normalize().applyMatrix4(this.skyM).applyMatrix4(this.cam.matrixWorldInverse);
      let ax = v.x, ay = -v.y; const n = Math.hypot(ax, ay) || 1; ax /= n; ay /= n;
      const top = 118, bottom = Math.max(top + 120, H - this.insetBottom - 16), cx = W / 2, cy = (top + bottom) / 2, rx = W / 2 - inset, ry = (bottom - top) / 2, s = Math.min(rx / Math.max(Math.abs(ax), 1e-6), ry / Math.max(Math.abs(ay), 1e-6));
      const x = cx + ax * s, y = cy + ay * s, ang = Math.atan2(ay, ax);
      g.save(); g.translate(x, y); g.rotate(ang); g.fillStyle = colour;
      g.beginPath(); g.moveTo(14, 0); g.lineTo(-8, -9); g.lineTo(-3, 0); g.lineTo(-8, 9); g.closePath(); g.fill(); g.restore();
      if (text) {
        g.font = `600 11.5px ${this.font}`; const tw = g.measureText(text).width;
        const tx = clamp(x - ax * 26 - tw / 2, 8, W - tw - 8), ty = clamp(y - ay * 22, 12, H - 12);
        g.fillStyle = colour; g.shadowColor = 'rgba(0,0,0,0.85)'; g.shadowBlur = 4; g.textAlign = 'left'; g.direction = 'ltr';
        g.fillText(text, tx, ty); g.shadowBlur = 0;
      }
    };
    if (target !== null && target !== -1) arrow(target, 'rgba(242,200,121,0.95)', '', 34);
    if (!(this.arrived === -1 && !this.trip) && Math.hypot(o[0] - this.home[0], o[1] - this.home[1], o[2] - this.home[2]) > this.bodies[0].rPc * 20)
      arrow(-1, 'rgba(156,203,255,0.95)', this.bodies[0].name + ' · ' + this.fmtDist(Math.hypot(o[0] - this.home[0], o[1] - this.home[1], o[2] - this.home[2])), 30);
    // Crosshair in the middle while flying freely: this is where the ship goes.
    if (this.cruise || this.speedC > 0.01 && !this.trip) {
      g.strokeStyle = 'rgba(242,200,121,0.55)'; g.lineWidth = 1.2; g.beginPath();
      g.moveTo(W / 2 - 16, H / 2); g.lineTo(W / 2 - 6, H / 2); g.moveTo(W / 2 + 6, H / 2); g.lineTo(W / 2 + 16, H / 2);
      g.moveTo(W / 2, H / 2 - 16); g.lineTo(W / 2, H / 2 - 6); g.moveTo(W / 2, H / 2 + 6); g.lineTo(W / 2, H / 2 + 16); g.stroke();
    }
  }
  /** Height of the panels at the bottom of the screen (CSS px): edge arrows stay above them. */
  insetBottom = 260;
  /** Distance as the HUD writes it; the screen sets it, so the units follow the language. */
  fmtDist: (pc: number) => string = pc => (pc * 3.26156).toFixed(1) + ' ly';

  /** How bright a planet looks from the ship: sunlight it reflects back (geometric albedo, Lambert phase), magnitude. */
  private bodyMag(b: number, d: number): number {
    const B = this.bodies[b], o = this.obs, r = Math.hypot(...B.pos) * AU_PER_PC, dA = d * AU_PER_PC, R = B.rPc * AU_PER_PC;
    if (r <= 0 || dA <= 0) return 99;
    const toSun: V3 = [-B.pos[0], -B.pos[1], -B.pos[2]], toShip: V3 = [o[0] - B.pos[0], o[1] - B.pos[1], o[2] - B.pos[2]];
    const cosA = clamp((toSun[0] * toShip[0] + toSun[1] * toShip[1] + toSun[2] * toShip[2]) / (Math.hypot(...toSun) * Math.hypot(...toShip) || 1), -1, 1), a = Math.acos(cosA);
    const phase = Math.max(1e-4, (Math.sin(a) + (Math.PI - a) * Math.cos(a)) / Math.PI);
    return -26.74 - 2.5 * Math.log10(B.albedo * phase * (R * R) / (r * r * dA * dA));
  }

  /** Planet discs drawn this frame (x, y, radius): stars behind them get no names. */
  private discsOnScreen: [number, number, number][] = [];
  /** The planets and the Moon: a dot when far, a disc of their true size, lit from the Sun's side, when near. */
  private drawBodies(inSystem: boolean) {
    const g = this.ctx, o = this.obs, p = { x: 0, y: 0, front: true }, sunP = { x: 0, y: 0, front: true }; this.discsOnScreen = [];
    const pxPerRad = this.h / (this.cam.fov * DEG);
    this.toScreen([-o[0], -o[1], -o[2]], sunP);
    this.bodies.forEach((B, b) => {
      if (!inSystem && b > 0) return;
      const rel: V3 = [B.pos[0] - o[0], B.pos[1] - o[1], B.pos[2] - o[2]], d = Math.hypot(...rel); if (d <= B.rPc) return;
      this.toScreen(rel, p); if (!p.front || p.x < -400 || p.x > this.w + 400 || p.y < -400 || p.y > this.h + 400) return;
      const m = this.bodyMag(b, d), rpx = Math.asin(Math.min(1, B.rPc / d)) * pxPerRad;
      if (rpx < 1.2 && m > 7) return;
      const [cr, cg, cb] = B.rgb.map(v => Math.round(v * 255));
      if (rpx >= 1.6) { if (rpx > 4) this.discsOnScreen.push([p.x, p.y, rpx * (B.ring ? 2.3 : 1)]); return; }   // drawn as a globe
      const a = clamp((7 - m) / 6, 0.25, 1), rr = clamp(1.1 + (2 - m) * 0.25, 1.1, 2.6);
      g.fillStyle = `rgba(${cr},${cg},${cb},${a})`; g.beginPath(); g.arc(p.x, p.y, rr, 0, Math.PI * 2); g.fill();
    });
  }

  /** The star at a point on the screen: a named one if there is one close, otherwise the brightest star near the finger. */
  pick(x: number, y: number): number | null {
    let best: number | null = null, bd = 30;
    for (const s of this.shown) { const d = Math.hypot(s.x - x, s.y - y); if (d < bd) { bd = d; best = s.i; } }
    if (best !== null) return best;
    const o = this.obs, sp = this.sp, p = { x: 0, y: 0, front: true }; let bm = 4.5;
    for (let i = 0; i < sp.hipOf.length; i++) {
      const rel: V3 = [sp.x[i] - o[0], sp.y[i] - o[1], sp.z[i] - o[2]], m = apparentMag(sp.absMag[i], Math.hypot(...rel)); if (m > bm) continue;
      this.toScreen(rel, p); if (!p.front || Math.hypot(p.x - x, p.y - y) > 26) continue; bm = m; best = i;
    }
    return best;
  }

  dispose() {
    this.scene.traverse(ob => { const m = ob as THREE.Mesh; m.geometry?.dispose(); const mat = m.material as THREE.Material | undefined; mat?.dispose(); });
    this.gl.dispose();
  }
}
