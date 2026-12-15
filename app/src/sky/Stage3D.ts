// The 3D close-up of one object: a planet, the Moon or the Sun with its real map, turned and lit as it is right now;
// a star with its real colour, next to the Sun at the same scale; or a satellite. One finger carries the viewer around
// it (the far stars, the sunlight and the Earth below all turn with the drag, as when flying around the object), two fingers
// zoom, and the whole thing can grow out of a point on the sky and shrink back into it.
import * as THREE from 'three';
import { assetUrl } from '../core/catalog';
import type { BodySpec, SatModel, SatSpec, Spec3D, StarSpec } from '../core/model3d';

/** A place on the canvas, in CSS pixels, with the radius the object has there. */
export interface Spot { x: number; y: number; r: number; }
export interface StageOptions {
  /** A still picture for a page: the star alone, no touch. */
  hero?: boolean;
  /** No movement by itself (the phone asks for reduced motion). */
  still?: boolean;
}

const CAM_Z = 10, FOV = 30, FAR = 300, EARTH_R = 200;
const ease = (t: number) => 1 - Math.pow(1 - t, 3);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** The colour a star of this surface temperature shows, a little richer than the eye sees it so the kinds are easy to tell apart. */
export function starColour(tempK: number): THREE.Color {
  const stops: [number, string][] = [[2600, '#ff5226'], [3300, '#ff6a2e'], [3600, '#ff7c36'], [3900, '#ff9644'], [4600, '#ffb260'], [5300, '#ffd08a'], [5800, '#ffe6b0'], [6600, '#fff5dc'], [7600, '#eef2ff'], [9500, '#cfdcff'], [12500, '#b4caff'], [20000, '#9db8ff'], [32000, '#8fabff']];
  if (tempK <= stops[0][0]) return new THREE.Color(stops[0][1]);
  for (let i = 1; i < stops.length; i++) if (tempK <= stops[i][0]) return new THREE.Color(stops[i - 1][1]).lerp(new THREE.Color(stops[i][1]), (tempK - stops[i - 1][0]) / (stops[i][0] - stops[i - 1][0]));
  return new THREE.Color(stops[stops.length - 1][1]);
}

const NOISE = `
  float h(vec3 x){ return fract(sin(dot(x, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
  float vn(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(h(i), h(i + vec3(1,0,0)), f.x), mix(h(i + vec3(0,1,0)), h(i + vec3(1,1,0)), f.x), f.y), mix(mix(h(i + vec3(0,0,1)), h(i + vec3(1,0,1)), f.x), mix(h(i + vec3(0,1,1)), h(i + vec3(1,1,1)), f.x), f.y), f.z); }
  float fbm(vec3 x){ float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++) { s += a * vn(x); x *= 2.07; a *= 0.5; } return s; }`;

/** A star's surface: slowly boiling cells in its own colour, darker toward the edge as real stars are. */
export function starMaterial(tempK: number, radiusSun: number | null): THREE.ShaderMaterial {
  const base = starColour(tempK), hot = tempK > 7000, warm = THREE.MathUtils.clamp((tempK - 4000) / 1800, 0, 1);
  // The darker lanes between the cells: redder on a cool star, a little bluer on a hot one.
  const bright = base.clone().lerp(new THREE.Color('#ffffff'), 0.6), dark = base.clone().multiply(hot ? new THREE.Color(0.78, 0.85, 0.98) : new THREE.Color(lerp(0.93, 0.96, warm), lerp(0.6, 0.8, warm), lerp(0.36, 0.58, warm)));
  // Giants have a few huge cells, small stars a fine grain.
  const cells = THREE.MathUtils.clamp(22 - 6.5 * Math.log10(Math.max(0.1, radiusSun ?? 1.5)), 4, 26);
  return new THREE.ShaderMaterial({
    uniforms: { c1: { value: bright }, c2: { value: base }, c3: { value: dark }, sc: { value: cells }, tm: { value: 0 }, edge: { value: hot ? new THREE.Vector3(0.5, 0.55, 0.66) : new THREE.Vector3(0.5, 0.36, 0.26) } },
    vertexShader: 'varying vec3 p; varying vec3 n; void main(){ p = position; n = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform vec3 c1; uniform vec3 c2; uniform vec3 c3; uniform vec3 edge; uniform float sc; uniform float tm; varying vec3 p; varying vec3 n; ${NOISE}
      void main(){ vec3 q = normalize(p) * sc + vec3(0.0, tm * 0.05, tm * 0.03); float g = fbm(q + fbm(q * 1.7 - vec3(tm * 0.04)) * 0.9); float cells = smoothstep(0.3, 0.75, g);
        vec3 col = mix(c3, c2, cells); col = mix(col, c1, smoothstep(0.6, 0.95, g) * 0.7);
        float mu = clamp(n.z, 0.0, 1.0); col *= edge + (vec3(1.0) - edge) * pow(mu, 0.6);
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
  });
}

function glowTexture(inner: string, outer: string): THREE.CanvasTexture {
  const g = document.createElement('canvas'); g.width = g.height = 256; const x = g.getContext('2d')!, gr = x.createRadialGradient(128, 128, 0, 128, 128, 128);
  gr.addColorStop(0, inner); gr.addColorStop(0.42, inner); gr.addColorStop(0.5, outer); gr.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = gr; x.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(g);
}
const rgba = (c: THREE.Color, a: number) => `rgba(${Math.round(c.r * 255)},${Math.round(c.g * 255)},${Math.round(c.b * 255)},${a})`;
/** The soft light around a star. `size` is the sprite's width in star radii. */
function halo(tempK: number, size: number, strength = 1): THREE.Sprite {
  const c = starColour(tempK), deep = c.clone().multiply(new THREE.Color(1, 0.86, 0.72));
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(rgba(c, 0.5 * strength), rgba(deep, 0.26 * strength)), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
  s.scale.setScalar(size); return s;
}

/** A soft glow just outside the sunlit edge, fading outward, so the ball reads as a world with air around it. */
function airGlow(color: string, power: number, k: number): THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial> {
  return new THREE.Mesh(new THREE.SphereGeometry(1.07, 96, 64), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.BackSide, blending: THREE.AdditiveBlending,
    uniforms: { c: { value: new THREE.Color(color) }, p: { value: power }, k: { value: k }, L: { value: new THREE.Vector3(0, 0, 1) }, a: { value: 1 } },
    vertexShader: 'varying vec3 n; varying vec3 wn; void main(){ n = normalize(normalMatrix * normal); wn = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform vec3 c; uniform float p; uniform float k; uniform float a; uniform vec3 L; varying vec3 n; varying vec3 wn; void main(){ float f = pow(clamp(-n.z / 0.356, 0.0, 1.0), p); float lit = smoothstep(-0.3, 0.45, dot(wn, L)); gl_FragColor = vec4(c, f * k * lit * a); }' }));
}

// ── Satellites built from simple shapes ─────────────────────────────────────────────────────────────────────────────
const hull = () => new THREE.MeshStandardMaterial({ color: '#d9dde4', metalness: 0.35, roughness: 0.5 });
const dark = () => new THREE.MeshStandardMaterial({ color: '#4b5263', metalness: 0.5, roughness: 0.5 });
const foil = () => new THREE.MeshStandardMaterial({ color: '#c79a45', metalness: 0.7, roughness: 0.36 });
const cells = () => new THREE.MeshStandardMaterial({ color: '#243f95', metalness: 0.55, roughness: 0.32, emissive: new THREE.Color('#0a1640'), side: THREE.DoubleSide });
/** A cylinder lying along x, from x0 to x1. */
function tube(x0: number, x1: number, r: number, mat: THREE.Material, r2 = r): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r2, r, Math.abs(x1 - x0), 32), mat); m.rotation.z = -Math.PI / 2; m.position.x = (x0 + x1) / 2; return m;
}
/** A flat solar wing centred on (x, y, z): `w` along x, `l` along y, cut into panels along its length. */
function wing(x: number, y: number, z: number, w: number, l: number, parts: number, mat: THREE.Material): THREE.Group {
  const g = new THREE.Group(), gap = l * 0.012, each = (l - gap * (parts - 1)) / parts;
  for (let i = 0; i < parts; i++) { const p = new THREE.Mesh(new THREE.BoxGeometry(w, each, 0.08), mat); p.position.y = -l / 2 + each / 2 + i * (each + gap); g.add(p); }
  g.position.set(x, y, z); return g;
}
/** China's Tiangong station: the core module, the two laboratories across it, their long wings, and the two docked ships. */
function tiangong(): THREE.Group {
  const g = new THREE.Group(), H = hull(), D = dark(), C = cells();
  g.add(tube(-10, 0, 2.1, H), tube(0, 6.4, 1.4, H), tube(-10.5, -10, 1.5, D));
  const node = new THREE.Mesh(new THREE.SphereGeometry(1.7, 32, 24), H); node.position.x = 8; g.add(node);
  for (const s of [1, -1]) {
    const lab = new THREE.Mesh(new THREE.CylinderGeometry(2.05, 2.05, 16.5, 32), H); lab.rotation.x = Math.PI / 2; lab.position.set(8, 0, s * 9.9); g.add(lab);
    const truss = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.3, 4.4), D); truss.position.set(8, 0, s * 20.3); g.add(truss);
    for (const u of [1, -1]) g.add(wing(8, u * 14.6, s * 21.4, 4.6, 26, 9, C));
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 55.4, 8), D); mast.position.set(8, 0, s * 21.4); g.add(mast);
    g.add(wing(3.2, s * 8.3, 0, 2.3, 12, 5, C));   // the core module's own smaller wings
  }
  // The cargo ship behind and the crew ship in front.
  g.add(tube(-20.4, -10.5, 1.65, H), tube(9.7, 12.4, 1.2, H), tube(12.4, 14.6, 1.25, D, 1.1), tube(14.6, 17.4, 1.3, H));
  for (const s of [1, -1]) { const w = wing(-17, 0, s * 5.6, 2.2, 7.6, 3, C); w.rotation.x = Math.PI / 2; g.add(w); const v = wing(15.9, 0, s * 4.6, 1.5, 6.4, 3, C); v.rotation.x = Math.PI / 2; g.add(v); }
  return g;
}
/** A typical satellite: a foil-wrapped body, two solar wings and a dish. */
function satellite(): THREE.Group {
  const g = new THREE.Group(), F = foil(), D = dark(), C = cells();
  g.add(new THREE.Mesh(new THREE.BoxGeometry(2.2, 3, 2.2), F));
  for (const s of [1, -1]) {
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 1.2, 8), D); arm.rotation.z = Math.PI / 2; arm.position.x = s * 1.7; g.add(arm);
    const w = wing(s * 5.1, 0.2, 0, 5.6, 2.4, 1, C); g.add(w);
    for (let i = 1; i < 4; i++) { const rib = new THREE.Mesh(new THREE.BoxGeometry(0.05, 2.4, 0.1), D); rib.position.set(s * (2.3 + i * 1.4), 0.2, 0); g.add(rib); }
  }
  const dish = new THREE.Mesh(new THREE.SphereGeometry(1.25, 32, 12, 0, Math.PI * 2, 0, 0.9), new THREE.MeshStandardMaterial({ color: '#eef1f6', metalness: 0.2, roughness: 0.45, side: THREE.DoubleSide }));
  dish.rotation.x = Math.PI; dish.position.y = 3.25; g.add(dish);
  const feed = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.1, 8), D); feed.position.y = 2.55; g.add(feed);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.95, 0.5, 24), D); base.position.y = -1.75; g.add(base);
  g.rotation.z = 0.25; return g;
}
/** A spent rocket stage: many of the bright "satellites" are these. */
function rocket(): THREE.Group {
  const g = new THREE.Group(), H = hull(), D = dark();
  g.add(tube(-4, 3.2, 1.5, H), tube(3.2, 4.2, 1.5, H, 1.05), tube(-4.25, -4, 1.5, D), tube(-0.9, -0.5, 1.52, D));
  g.add(tube(-5.9, -4.25, 1.15, new THREE.MeshStandardMaterial({ color: '#2c303b', metalness: 0.7, roughness: 0.4, side: THREE.DoubleSide }), 0.42));
  g.rotation.z = 0.5; return g;
}

async function loadModel(file: string): Promise<THREE.Object3D> {
  const [{ GLTFLoader }, { MeshoptDecoder }] = await Promise.all([import('three/examples/jsm/loaders/GLTFLoader.js'), import('three/examples/jsm/libs/meshopt_decoder.module.js')]);
  const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(assetUrl('data/3d/' + file));
  return gltf.scene;
}
/** Centres a model and scales it so its longest side is 2 (a "radius" of 1, like the balls). */
function fitted(m: THREE.Object3D): THREE.Group {
  const box = new THREE.Box3().setFromObject(m), size = box.getSize(new THREE.Vector3()), hold = new THREE.Group();
  m.position.sub(box.getCenter(new THREE.Vector3())); hold.add(m); hold.scale.setScalar(2 / Math.max(size.x, size.y, size.z)); return hold;
}
const SAT_POSE: Record<SatModel, [number, number, number]> = { iss: [0.5, -0.6, 0.12], hubble: [0.35, -0.9, 0.5], tiangong: [0.55, -0.85, 0.08], rocket: [0.3, -0.5, 0.2], generic: [0.4, -0.55, 0.05] };

export class Stage3D {
  /** Resolves once the picture or model is loaded and the first frame can be drawn. Rejects if it cannot be loaded. */
  readonly ready: Promise<void>;
  /** Where the "our Sun" label belongs: the point just under the small Sun, in CSS pixels. */
  onLabel: ((x: number, y: number, show: boolean) => void) | null = null;
  /** Called once when a finger first touches the object. */
  onTouch: (() => void) | null = null;
  /** Called when the user pinches the object away. */
  onPinchClose: (() => void) | null = null;

  private gl: THREE.WebGLRenderer; private scene = new THREE.Scene(); private cam = new THREE.PerspectiveCamera(FOV, 1, 0.1, 500);
  private root = new THREE.Group(); private turner = new THREE.Group(); private self = new THREE.Group();
  private w = 1; private h = 1; private px = 1;
  private home: Spot = { x: 0, y: 0, r: 100 }; private floor = 1e9;
  private zoom = 1; private zoomTo: number | null = null;
  private move: { t: number; dur: number; dir: 1 | -1; done: () => void } | null = null; private shown = 0;
  private raf = 0; private last = 0; private dirty = true; private gone = false; private idleAt = 0; private clock = 0;
  private ptrs = new Map<number, { x: number; y: number }>(); private pinch = 0; private vel = new THREE.Vector2(); private touched = false;
  private sunLight: THREE.DirectionalLight | null = null; private amb: THREE.AmbientLight | null = null; private full = 0; private fullTo = 0;
  private lightNow = new THREE.Vector3(0, 0, 1); private glow: ReturnType<typeof airGlow> | null = null; private ringShader: { uniforms: Record<string, THREE.IUniform> } | null = null;
  private starMats: THREE.ShaderMaterial[] = []; private sunBall: THREE.Object3D | null = null; private sunR = 0; private main = new THREE.Vector3(); private mainR = 1;
  private field: THREE.ShaderMaterial | null = null; private stars: THREE.Points | null = null; private lamps: { light: THREE.Light; at: THREE.Vector3 }[] = []; private ground: THREE.ShaderMaterial | null = null;
  private spin = 0; private fit = 1; private unsub: (() => void)[] = [];

  constructor(private canvas: HTMLCanvasElement, private spec: Spec3D, private opt: StageOptions = {}) {
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.gl.setClearColor(0x000000, 0); this.cam.position.set(0, 0, CAM_Z);
    this.scene.add(this.root); this.root.add(this.turner); this.turner.add(this.self);
    this.addField();
    this.ready = (spec.kind === 'body' ? this.buildBody(spec) : spec.kind === 'star' ? this.buildStar(spec) : this.buildSat(spec)).then(() => { this.dirty = true; });
    if (!opt.hero) this.listen();
    this.last = performance.now(); this.raf = requestAnimationFrame(this.loop);
  }

  // ── building ───────────────────────────────────────────────────────────────────────────────────────────────────
  /** A quiet field of far stars all around the viewer, so it can turn as the viewer moves around the object. */
  private addField() {
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const n = this.opt.hero ? 1600 : 11000, pos = new Float32Array(n * 3), col = new Float32Array(n * 3), size = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const z = rnd() * 2 - 1, a = rnd() * Math.PI * 2, c = Math.sqrt(1 - z * z); pos[i * 3] = c * Math.cos(a) * FAR; pos[i * 3 + 1] = c * Math.sin(a) * FAR; pos[i * 3 + 2] = z * FAR;
      const warm = rnd(), b = 0.35 + rnd() * 0.65; col.set(warm > 0.8 ? [b, b * 0.82, b * 0.62] : warm < 0.25 ? [b * 0.72, b * 0.85, b] : [b, b, b], i * 3); size[i] = rnd() < 0.06 ? 3.2 : 1 + rnd() * 1.4;
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.setAttribute('size', new THREE.BufferAttribute(size, 1));
    this.field = new THREE.ShaderMaterial({ vertexColors: true, transparent: true, depthWrite: false, uniforms: { dpr: { value: 1 }, a: { value: 0 } },
      vertexShader: 'attribute float size; uniform float dpr; varying vec3 vc; void main(){ vc = color; gl_PointSize = size * dpr; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform float a; varying vec3 vc; void main(){ float d = length(gl_PointCoord - 0.5); gl_FragColor = vec4(vc, smoothstep(0.5, 0.05, d) * 0.9 * a); }' });
    this.stars = new THREE.Points(geo, this.field); this.stars.frustumCulled = false; this.stars.renderOrder = -2; this.stars.position.set(0, 0, CAM_Z); this.scene.add(this.stars);
  }
  private texture(file: string): Promise<THREE.Texture> {
    return new THREE.TextureLoader().loadAsync(assetUrl('data/3d/' + file)).then(t => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; });
  }

  private async buildBody(s: BodySpec) {
    const map = await this.texture(s.tex), ringMap = s.ring ? await this.texture('saturn-ring.png') : null; if (this.gone) return;
    const o = s.orient, base = new THREE.Group(); this.turner.remove(this.self); base.setRotationFromMatrix(new THREE.Matrix4().set(o[0], o[1], o[2], 0, o[3], o[4], o[5], 0, o[6], o[7], o[8], 0, 0, 0, 0, 1)); this.turner.add(base); base.add(this.self);
    this.spin = s.spinSec; this.fit = s.ring ? 0.5 : 1;
    const geo = new THREE.SphereGeometry(1, 128, 96);
    if (!s.light) {
      // The Sun: its own light, darker toward the edge, with a soft halo.
      const mat = new THREE.ShaderMaterial({ uniforms: { map: { value: map } },
        vertexShader: 'varying vec2 vUv; varying vec3 n; void main(){ vUv = uv; n = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: 'uniform sampler2D map; varying vec2 vUv; varying vec3 n; void main(){ vec3 c = texture2D(map, vUv).rgb; float mu = clamp(n.z, 0.0, 1.0); c *= (vec3(0.5, 0.38, 0.26) + vec3(0.5, 0.62, 0.74) * pow(mu, 0.55)) * 1.25; gl_FragColor = vec4(c, 1.0);\n#include <colorspace_fragment>\n}' });
      this.self.add(new THREE.Mesh(geo, mat));
      const h = halo(5200, 3.5, 0.9); h.position.z = -0.5; this.root.add(h);
      return;
    }
    const ball = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map, roughness: 1, metalness: 0 })); ball.scale.y = s.oblate; this.self.add(ball);
    this.sunLight = new THREE.DirectionalLight(0xffffff, s.id === 'moon' ? 3.6 : 3.1); this.amb = new THREE.AmbientLight(0x8fa8ff, 0.05); this.scene.add(this.sunLight, this.amb);
    this.lightNow.set(s.light[0], s.light[1], s.light[2]).normalize();
    if (s.air) { this.glow = airGlow(s.air, 1.8, s.id === 'planet:venus' ? 0.6 : 0.42); this.glow.scale.y = s.oblate; this.self.add(this.glow); }
    if (ringMap) {
      const IN = 1.236, OUT = 2.327, rg = new THREE.RingGeometry(IN, OUT, 256, 1), uv = rg.attributes.uv, p = rg.attributes.position, v = new THREE.Vector3();
      for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); uv.setXY(i, (v.length() - IN) / (OUT - IN), 0.5); }
      const mat = new THREE.MeshBasicMaterial({ map: ringMap, transparent: true, side: THREE.DoubleSide, depthWrite: false, color: '#e9dcc0' });
      // The planet's shadow across the far side of the rings.
      mat.onBeforeCompile = sh => {
        sh.uniforms.L = { value: new THREE.Vector3(0, 0, 1) }; sh.uniforms.R = { value: 1 }; sh.uniforms.C = { value: new THREE.Vector3() }; this.ringShader = sh;
        sh.vertexShader = sh.vertexShader.replace('void main() {', 'varying vec3 wp; void main() { wp = (modelMatrix * vec4(position, 1.0)).xyz;');
        sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'varying vec3 wp; uniform vec3 L; uniform vec3 C; uniform float R; void main() {')
          .replace('#include <dithering_fragment>', '#include <dithering_fragment>\n vec3 d = wp - C; float t = dot(d, L); float off = length(d - L * t); if (t < 0.0) gl_FragColor.rgb *= mix(0.1, 1.0, smoothstep(R * 0.9, R * 1.0, off));');
      };
      const ring = new THREE.Mesh(rg, mat); ring.rotation.x = Math.PI / 2; this.self.add(ring);
    }
  }

  private async buildStar(s: StarSpec) {
    const q = s.radiusSun; let a = 1, x = 0;
    if (!this.opt.hero && q != null) {
      let b: number, sx: number, sy = 0;
      if (q >= 3) {
        // The Sun sits below and to the left of the star, both to scale, the pair centred.
        a = Math.min(1, 2.33 / (1.848 + 1.848 / q)); b = a / q; const d = a + 0.2 + b; x = (d * 0.848 + b - a) / 2; sx = x - d * 0.848; sy = -d * 0.53;
      } else {
        // Close in size: side by side, the star on the right.
        const k = Math.max(q, 1 / q), m = Math.min(0.72, 2.1 / (2 * (1 + 1 / k))); a = q >= 1 ? m : m * q; b = q >= 1 ? m / q : m;
        const total = 2 * a + 2 * b + 0.2; x = total / 2 - a; sx = -total / 2 + b;
      }
      this.sunBall = this.starBall(5772, 1, b); this.sunBall.position.set(sx, sy, 0); this.sunR = b; this.root.add(this.sunBall);
    }
    // The star itself turns under the finger. Its halo stays where it is.
    const star = this.starBall(s.tempK, q, a), ball = star.children[0]; star.position.x = x; this.root.add(star);
    this.turner.position.x = x; this.self.add(ball);
    this.main.set(x, 0, 0); this.mainR = a; this.spin = 300;
  }
  /** One glowing ball of radius `r` with its halo behind it. */
  private starBall(tempK: number, radiusSun: number | null, r: number): THREE.Group {
    const g = new THREE.Group(), mat = starMaterial(tempK, radiusSun), ball = new THREE.Mesh(new THREE.SphereGeometry(1, 96, 64), mat); this.starMats.push(mat);
    ball.rotation.set(0.3, 0.8, 0); ball.scale.setScalar(r);
    const hl = halo(tempK, 3.5 * r); hl.position.z = -0.5 * r; g.add(ball, hl); return g;
  }

  private async buildSat(s: SatSpec) {
    let model: THREE.Object3D;
    if (s.model === 'iss' || s.model === 'hubble') {
      model = await loadModel(s.model + '.glb'); if (this.gone) return;
      model.traverse(o => {
        const mesh = o as THREE.Mesh; if (!mesh.isMesh) return; const mt = mesh.material as THREE.MeshStandardMaterial;
        if (/SolarPanels/.test(mt.name)) { mt.color.set('#2a4aa6'); mt.metalness = 0.55; mt.roughness = 0.32; mt.emissive = new THREE.Color('#0a1640'); }
        else if (/Brown/.test(mt.name)) { mt.color.set('#c79a45'); mt.metalness = 0.6; mt.roughness = 0.4; }
        else if (s.model === 'iss') { mt.metalness = 0.25; mt.roughness = 0.55; }
      });
    } else model = s.model === 'tiangong' ? tiangong() : s.model === 'rocket' ? rocket() : satellite();
    const hold = fitted(model), pose = SAT_POSE[s.model], stand = new THREE.Group(); this.self.add(hold);
    this.turner.remove(this.self); stand.rotation.set(pose[0], pose[1], pose[2]); stand.add(this.self); this.turner.add(stand); this.spin = s.model === 'rocket' ? 60 : 0;   // a spent stage tumbles, a working craft holds still this.fit = s.model === 'rocket' || s.model === 'generic' ? 0.82 : 1.05;
    const key = new THREE.DirectionalLight(0xffffff, 3.4); key.position.set(-0.7, 0.9, 0.8);
    const fill = new THREE.DirectionalLight(0x6fa8ff, 0.8); fill.position.set(0.4, -1, 0.3);   // light coming back up from the Earth below
    const dome = new THREE.HemisphereLight(0x9cc0ff, 0x2a3a70, 1.25);
    this.scene.add(key, fill, dome); this.lamps = [key, fill, dome].map(light => ({ light, at: light.position.clone() }));
    // The Earth below. It is worked out for each point of the picture, not built from flat pieces, so its edge stays a clean curve from any side.
    this.ground = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { C: { value: new THREE.Vector3(0, -1e4, 0) }, R: { value: EARTH_R }, t: { value: Math.tan(THREE.MathUtils.degToRad(FOV / 2)) }, asp: { value: 1 }, a: { value: 0 } },
      vertexShader: 'varying vec2 v; void main(){ v = position.xy; gl_Position = vec4(position.xy, 0.9999, 1.0); }',
      fragmentShader: `uniform vec3 C; uniform float R; uniform float t; uniform float asp; uniform float a; varying vec2 v;
        void main(){ vec3 d = normalize(vec3(v.x * asp * t, v.y * t, -1.0)); float cc = dot(C, C), b = dot(d, C); if (cc <= R * R || b <= 0.0) discard;
          float m = sqrt(max(cc - b * b, 0.0));
          if (m < R) { float in_ = R - m; vec3 c = mix(vec3(0.02, 0.07, 0.22), vec3(0.16, 0.42, 0.95), exp(-in_ / 7.0)); c = mix(c, vec3(0.62, 0.82, 1.0), exp(-in_ / 0.4)); gl_FragColor = vec4(c, a); }
          else { float g = exp(-(m - R) / 0.8); gl_FragColor = vec4(mix(vec3(0.35, 0.62, 1.0), vec3(0.62, 0.82, 1.0), g * g), g * a); }   // the air above the edge, joining it without a step
        }` });
    const earth = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.ground); earth.frustumCulled = false; earth.renderOrder = -1; this.scene.add(earth);
  }

  // ── size and place ─────────────────────────────────────────────────────────────────────────────────────────────
  resize(w: number, h: number) {
    this.w = Math.max(1, w); this.h = Math.max(1, h); const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.gl.setPixelRatio(dpr); this.gl.setSize(this.w, this.h, false); this.cam.aspect = this.w / this.h; this.cam.updateProjectionMatrix();
    this.px = 2 * CAM_Z * Math.tan(THREE.MathUtils.degToRad(FOV / 2)) / this.h; if (this.field) this.field.uniforms.dpr.value = dpr; this.dirty = true;
  }
  /** Where the object rests: its centre and the radius of its ball, in CSS pixels. `floor` is the top of whatever covers the bottom of the view. */
  layout(home: Spot, floor = 1e9) { this.home = home; this.floor = floor; this.dirty = true; }
  /** The radius, in CSS pixels, that the main ball has when it rests at `r`. A page uses it to hand the picture over to the close-up. */
  ballRadius(r: number) { return r * this.fit * this.mainR; }

  /** Lit as it is right now (false) or all of it (true). */
  setFullLight(on: boolean) { this.fullTo = on ? 1 : 0; this.dirty = true; }

  /** Grows the object out of `from` (a point on the sky, or a picture on a page). Without it, the object just settles into place. */
  open(from: Spot | null): Promise<void> { return this.animate(from, 1, from ? 760 : 420); }
  /** Shrinks it back into `to`. */
  close(to: Spot | null): Promise<void> { return this.animate(to, -1, to ? 520 : 260); }
  private animate(spot: Spot | null, dir: 1 | -1, dur: number): Promise<void> {
    if (this.opt.still) dur = 1;
    return new Promise(done => { this.move?.done(); this.zoomTo = dir < 0 ? 1 : null; this.spot = spot; this.move = { t: 0, dur, dir, done }; this.dirty = true; });
  }
  /** Stops drawing while something else covers the picture. */
  setPaused(on: boolean) { this.paused = on; this.dirty = true; }
  private paused = false;
  /** Shows the object at rest at once (pages). */
  show() { this.shown = 1; this.dirty = true; }

  // ── touch ──────────────────────────────────────────────────────────────────────────────────────────────────────
  private listen() {
    const c = this.canvas, on = <K extends keyof HTMLElementEventMap>(k: K, f: (e: HTMLElementEventMap[K]) => void, o?: AddEventListenerOptions) => { c.addEventListener(k, f, o); this.unsub.push(() => c.removeEventListener(k, f)); };
    const touch = () => { this.idleAt = performance.now(); if (!this.touched) { this.touched = true; this.onTouch?.(); } };
    on('pointerdown', e => { c.setPointerCapture?.(e.pointerId); this.ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY }); this.pinch = 0; this.vel.set(0, 0); this.zoomTo = null; touch(); });
    on('pointermove', e => {
      const p = this.ptrs.get(e.pointerId); if (!p) return; const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY; touch();
      if (this.ptrs.size === 1) { this.turn(dx, dy); this.vel.set(this.vel.x * 0.5 + dx * 0.5, this.vel.y * 0.5 + dy * 0.5); this.movedAt = performance.now(); }
      else if (this.ptrs.size === 2) { const [a, b] = [...this.ptrs.values()], d = Math.hypot(a.x - b.x, a.y - b.y); if (this.pinch) this.zoom = THREE.MathUtils.clamp(this.zoom * d / this.pinch, 0.4, 2.2); this.pinch = d; this.dirty = true; }
    });
    const up = (e: PointerEvent) => {
      const was = this.ptrs.size; this.ptrs.delete(e.pointerId); this.pinch = 0; if (performance.now() - this.movedAt > 90) this.vel.set(0, 0);   // the finger stopped before it lifted: no coasting
      if (was === 2) { this.vel.set(0, 0); if (this.zoom < 0.74) this.onPinchClose?.(); else if (this.zoom < 1) this.zoomTo = 1; }
    };
    on('pointerup', up); on('pointercancel', up);
    on('wheel', e => { e.preventDefault(); this.zoom = THREE.MathUtils.clamp(this.zoom * Math.exp(-e.deltaY * 0.0015), 0.7, 2.2); touch(); this.dirty = true; }, { passive: false });
  }
  private qx = new THREE.Quaternion(); private qy = new THREE.Quaternion(); private movedAt = 0;
  private turn(dx: number, dy: number) {
    const k = 0.0075 / Math.sqrt(this.zoom);
    this.qy.setFromAxisAngle(new THREE.Vector3(0, 1, 0), dx * k); this.qx.setFromAxisAngle(new THREE.Vector3(1, 0, 0), dy * k);
    this.turner.quaternion.premultiply(this.qx).premultiply(this.qy); this.dirty = true;
  }

  // ── every frame ────────────────────────────────────────────────────────────────────────────────────────────────
  private loop = (now: number) => {
    if (this.gone) return; this.raf = requestAnimationFrame(this.loop);
    if (this.opt.hero && now - this.last < 30) return;   // a picture on a page: half the frame rate is plenty
    const dt = Math.min(100, now - this.last); this.last = now; if (this.paused) return;
    if (this.move) {
      const m = this.move; m.t = Math.min(1, m.t + dt / m.dur); this.shown = m.dir > 0 ? ease(m.t) : 1 - ease(m.t);
      if (m.t >= 1) { this.move = null; this.shown = m.dir > 0 ? 1 : 0; m.done(); }
      this.dirty = true;
    }
    if (this.zoomTo != null) { this.zoom = lerp(this.zoom, this.zoomTo, 1 - Math.exp(-dt / 110)); if (Math.abs(this.zoom - this.zoomTo) < 0.004) { this.zoom = this.zoomTo; this.zoomTo = null; } this.dirty = true; }
    if (this.full !== this.fullTo) { this.full = Math.abs(this.fullTo - this.full) < 0.01 ? this.fullTo : lerp(this.full, this.fullTo, 1 - Math.exp(-dt / 140)); this.dirty = true; }
    const held = this.ptrs.size > 0, still = !!this.opt.still;
    if (!held && this.vel.lengthSq() > 0.02) { this.turn(this.vel.x, this.vel.y); this.vel.multiplyScalar(Math.exp(-dt / 260)); this.idleAt = now; }
    if (!still && !held && this.spin && now - this.idleAt > 1800) { this.self.rotation.y += dt / 1000 * Math.PI * 2 / this.spin; this.dirty = true; }
    if (!still && this.starMats.length) { this.clock += dt / 1000; for (const m of this.starMats) m.uniforms.tm.value = this.clock; this.dirty = true; }
    if (!this.dirty) return; this.dirty = false;
    this.place(); this.gl.render(this.scene, this.cam);
  };
  /** The spot the object grows out of or shrinks into. */
  private spot: Spot | null = null;

  private place() {
    const e = this.shown, px = this.px, home = this.home, from = this.spot, unit = home.r * this.fit;
    // At rest the ball's radius is `unit`. On the way it grows from the spot's radius, evenly in ratio so the start is not a jump.
    let k = this.zoom, cx = home.x, cy = home.y;
    if (e < 1) {
      if (from) { const k0 = Math.max(0.004, from.r / (unit * this.mainR)); k = Math.pow(k0, 1 - e) * Math.pow(this.zoom, e); const sx = from.x - this.main.x * unit * k0, sy = from.y; cx = lerp(sx, home.x, e); cy = lerp(sy, home.y, e); }
      else k = this.zoom * lerp(0.84, 1, e);
    }
    this.root.position.set((cx - this.w / 2) * px, (this.h / 2 - cy) * px, 0); this.root.scale.setScalar(unit * k * px);
    if (this.field) this.field.uniforms.a.value = this.opt.hero ? 0.8 : e;
    // Dragging moves the viewer, not the object: everything that is fixed in space turns together.
    const q = this.turner.quaternion; this.stars?.quaternion.copy(q); for (const l of this.lamps) l.light.position.copy(l.at).applyQuaternion(q);
    // Light: from the real Sun, or from just beside the viewer when the whole face is asked for.
    if (this.sunLight && this.amb) {
      const f = this.full, L = this.sunLight.position.copy(this.lightNow).applyQuaternion(q).lerp(new THREE.Vector3(0.18, 0.22, 1).normalize(), f).normalize();
      this.sunLight.intensity = lerp(this.spec.id === 'moon' ? 3.6 : 3.1, 2.5, f); this.amb.intensity = lerp(this.spec.id === 'moon' ? 0.085 : 0.05, 0.75, f);
      if (this.glow) { this.glow.material.uniforms.L.value.copy(L); this.glow.material.uniforms.a.value = lerp(1, 0.75, f); }
      if (this.ringShader) { this.ringShader.uniforms.L.value.copy(L); this.ringShader.uniforms.C.value.copy(this.root.position); this.ringShader.uniforms.R.value = unit * k * px; }
    }
    if (this.sunBall) {
      // Too small to see at this scale: keep it a visible point.
      const min = 1.3 / Math.max(1, unit * k), r = Math.max(this.sunR, min); this.sunBall.scale.setScalar(r / this.sunR);
      const p = this.sunBall.position; this.onLabel?.(cx + p.x * unit * k, cy - p.y * unit * k + r * unit * k, e > 0.9);
    }
    if (this.ground) {
      // At rest the Earth is straight below the satellite, far enough down that its edge just shows above the panel at the bottom.
      // Then it turns around the satellite with everything else: circle around and it stays below, look down and it fills the view.
      const top = Math.min(this.floor - 46, this.h - 150) + (1 - e) * 120, beta = Math.atan(Math.max(0.02, (top - this.h / 2) * px / CAM_Z)), ry = this.root.position.y;
      const D = ry + (EARTH_R + CAM_Z * Math.sin(beta)) / Math.cos(beta), u = this.ground.uniforms;
      (u.C.value as THREE.Vector3).set(0, -D, 0).applyQuaternion(q).add(this.root.position).sub(this.cam.position); u.asp.value = this.w / this.h; u.a.value = e;
    }
  }

  dispose() {
    this.gone = true; cancelAnimationFrame(this.raf); this.unsub.forEach(f => f()); this.move?.done(); this.move = null;
    this.scene.traverse(o => {
      const m = o as THREE.Mesh; m.geometry?.dispose?.();
      for (const mat of ([] as THREE.Material[]).concat(m.material ?? [])) { for (const v of Object.values(mat as unknown as Record<string, unknown>)) if (v instanceof THREE.Texture) v.dispose(); mat.dispose(); }
    });
    this.gl.dispose(); this.gl.forceContextLoss();
  }
}
