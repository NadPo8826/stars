// GLSL for the sky. Kept tiny on purpose: point-sprite stars, a gradient backdrop and a ground/horizon veil.

export const STAR_VERT = /* glsl */ `
attribute float aMag;
attribute vec3 aColor;
attribute float aSeed;
attribute float aTw;
uniform float uPx;       // device pixel ratio
uniform float uZoom;     // 1 at the default field of view, larger when zoomed in
uniform float uLimMag;   // faintest magnitude drawn
uniform float uTime;
uniform float uGround;   // 1 hides stars below the horizon
uniform float uDim;      // overall brightness (camera view lowers it)
varying vec3 vColor;
varying float vAlpha;
varying float vGlow;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  vec3 wd = normalize((modelMatrix * vec4(position, 0.0)).xyz);
  float m = max(aMag, -2.6);
  float size = max(1.5, 8.5 * pow(0.70, m + 1.5)) * (0.8 + 0.2 * uZoom);
  float tw = 1.0 + aTw * 0.2 * sin(uTime * (2.0 + aSeed * 4.0) + aSeed * 40.0) * smoothstep(0.9, 0.0, wd.y);
  float fade = 1.0 - smoothstep(uLimMag - 1.2, uLimMag, aMag);
  float horizon = mix(1.0, smoothstep(-0.03, 0.05, wd.y), uGround);
  vAlpha = fade * horizon * tw * clamp(1.15 - aMag * 0.11, 0.3, 1.0) * uDim;
  vGlow = smoothstep(3.5, -0.5, aMag);
  vColor = aColor;
  gl_PointSize = size * 3.4 * uPx;
}`;

export const STAR_FRAG = /* glsl */ `
precision mediump float;
varying vec3 vColor;
varying float vAlpha;
varying float vGlow;
void main() {
  vec2 p = gl_PointCoord - 0.5;
  float r = length(p) * 2.0;
  if (r > 1.0) discard;
  float core = smoothstep(0.34, 0.10, r);
  float halo = pow(1.0 - r, 2.6) * (0.22 + 0.5 * vGlow);
  float spike = (exp(-abs(p.x) * 70.0) + exp(-abs(p.y) * 70.0)) * pow(1.0 - r, 1.5) * vGlow * vGlow * 0.6;
  float a = (core + halo + spike) * vAlpha;
  gl_FragColor = vec4(mix(vColor, vec3(1.0), core * 0.75), a);
}`;

export const DIR_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

/** Sky backdrop: deep at the zenith, a touch lighter and bluer toward the horizon. uDay goes 0 (night) → 1 (day),
 *  with a warm band low in the sky while the Sun is near the horizon. */
export const BG_FRAG = /* glsl */ `
precision mediump float;
varying vec3 vDir;
uniform float uDay;
uniform float uTwi;
void main() {
  float y = normalize(vDir).y;
  vec3 zenith = mix(vec3(0.012, 0.018, 0.045), vec3(0.09, 0.20, 0.42), uDay);
  vec3 low = mix(vec3(0.035, 0.055, 0.135), vec3(0.32, 0.46, 0.68), uDay);
  vec3 col = mix(low, zenith, smoothstep(-0.1, 0.75, y));
  col += vec3(0.30, 0.13, 0.04) * uTwi * exp(-max(y, 0.0) * 6.0);
  gl_FragColor = vec4(col, 1.0);
}`;

/** The ground, drawn over the stars: a skyline of low hills and tree tops that is different for every place
 *  (uSeed comes from the location), a ground with some texture to it, a haze just under the skyline, and a glow along it.
 *  uDay 0 (night) → 1 (day) lights it up. */
export const GROUND_FRAG = /* glsl */ `
precision highp float;
varying vec3 vDir;
uniform float uOpacity;
uniform float uDay;
uniform float uSeed;
float h1(float x) { return fract(sin(x * 127.1 + uSeed * 31.7) * 43758.5453); }
float n1(float x) { float i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(h1(i), h1(i + 1.0), f); }
float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7)) + uSeed * 17.3) * 43758.5453); }
float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h2(i), h2(i + vec2(1.0, 0.0)), f.x), mix(h2(i + vec2(0.0, 1.0)), h2(i + vec2(1.0, 1.0)), f.x), f.y); }
void main() {
  vec3 d = normalize(vDir);
  float y = d.y, az = atan(d.x, -d.z);          // -pi..pi
  float u = (az + 3.14159265) / 6.2831853;       // 0..1 around the horizon
  // Skyline: rolling hills, and clumps of trees in some directions only.
  float hills = 0.003 + n1(u * 14.0) * 0.045 + n1(u * 45.0) * 0.016 + n1(u * 150.0) * 0.005;
  float grove = smoothstep(0.45, 0.7, n1(u * 18.0 + 7.0));
  float crowns = pow(n1(u * 900.0), 1.4) * 0.5 + pow(n1(u * 330.0), 1.2) * 0.5;
  float sky = hills + grove * (0.006 + crowns * 0.028);
  float below = smoothstep(sky + 0.0015, sky - 0.0025, y);
  // The ground itself: patches and streaks, darker toward the feet, lighter in the haze near the skyline.
  float depth = clamp((sky - y) / 0.5, 0.0, 1.0);
  // Texture laid on a flat plane under the viewer, so it recedes in perspective toward the skyline.
  vec2 q = d.xz / max(-y, 0.02) * 1.6;
  float fade = smoothstep(0.02, 0.25, -y);
  float tex = mix(0.5, n2(q) * 0.5 + n2(q * 3.1) * 0.3 + n2(q * 9.7) * 0.2, fade);
  vec3 nightCol = mix(vec3(0.034, 0.048, 0.098), vec3(0.008, 0.011, 0.026), smoothstep(0.0, 0.6, depth)) * (0.8 + 0.4 * tex);
  vec3 dayCol = mix(vec3(0.26, 0.29, 0.20), vec3(0.10, 0.13, 0.07), smoothstep(0.0, 0.6, depth)) * (0.75 + 0.5 * tex);
  vec3 ground = mix(nightCol, dayCol, uDay);
  // Trees and hill crests read as darker shapes against the haze.
  float silhouette = smoothstep(0.0, 0.012, sky - y) * (1.0 - smoothstep(0.012, 0.05, sky - y));
  ground = mix(ground, ground * 0.55, silhouette * grove);
  float haze = exp(-max(sky - y, 0.0) * 40.0) * (1.0 - smoothstep(0.0, 0.004, y - sky));
  ground = mix(ground, mix(vec3(0.16, 0.22, 0.42), vec3(0.55, 0.62, 0.72), uDay), haze * 0.35);
  float glow = exp(-max(y - sky, 0.0) * 13.0) * mix(0.22, 0.14, uDay);
  float line = smoothstep(0.004, 0.0, abs(y - sky)) * 0.35;
  vec3 col = mix(mix(vec3(0.20, 0.30, 0.62), vec3(0.75, 0.82, 0.95), uDay), ground, below) + vec3(0.55, 0.62, 0.85) * line * 0.3;
  float a = max(below * 0.97, glow * (1.0 - below)) + line * 0.2;
  gl_FragColor = vec4(col, clamp(a, 0.0, 1.0) * uOpacity);
}`;

export const ART_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

/** Constellation figure: the source painting becomes glowing line-art over a soft shaded body,
 *  and "materialises" outward from its middle as uReveal goes 0 → 1. */
export const ART_FRAG = /* glsl */ `
precision mediump float;
uniform sampler2D map;
uniform float uStyle;    // 0 painting (white on black), 1 engraving (R ink lines, G body, B soft body)
uniform float uReveal;   // 0 hidden … 1 fully drawn
uniform float uOpacity;
uniform float uTime;
uniform vec2 uTexel;     // size of one texture pixel
varying vec2 vUv;
float lum(vec2 uv) { return dot(texture2D(map, uv).rgb, vec3(0.3333)); }
// 1 where the painting has any paint (the figure's body), 0 on the empty background.
float body(vec2 uv) { return smoothstep(0.015, 0.11, lum(uv)); }
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
void main() {
  vec3 tx = texture2D(map, vUv).rgb;
  // Reveal front: a ragged ring that travels outward, glowing as it passes.
  float n = noise(vUv * 8.0 + uTime * 0.04);
  float r = length(vUv - 0.5) * 1.45 + (n - 0.5) * 0.24;
  float e = 1.0 - pow(1.0 - uReveal, 2.2);
  float front = e * 1.3 - 0.08;
  float mask = smoothstep(front, front - 0.16, r);
  float wave = exp(-pow((r - front) / 0.055, 2.0)) * (1.0 - e);
  float shimmer = 0.82 + 0.18 * noise(vUv * 36.0 + vec2(uTime * 0.30, -uTime * 0.18));
  float shade = 0.55 + 0.45 * smoothstep(0.95, 0.05, vUv.y + (n - 0.5) * 0.25);
  vec3 fillCol = mix(vec3(0.26, 0.46, 1.0), vec3(0.58, 0.44, 1.0), smoothstep(0.2, 0.9, vUv.x + (n - 0.5) * 0.4));
  vec3 lineCol = vec3(0.80, 0.92, 1.0);
  vec3 col; float M; float edge;
  if (uStyle > 0.5) {
    // Engraving: the lines are already drawn; give the body a soft inner glow and an aura just outside it.
    edge = tx.r; M = tx.g; float soft = tx.b;
    col = fillCol * M * (0.15 + 0.22 * smoothstep(0.55, 1.0, soft)) * shade * shimmer;
    col += fillCol * soft * (1.0 - M) * 0.26;
    col += lineCol * edge * (0.95 + 0.30 * shimmer);
    M = max(M, soft * 0.6);
  } else {
      float L = tx.r * 0.3333 + tx.g * 0.3333 + tx.b * 0.3333;
    // Contours: where the painting's brightness changes quickly (silhouette and inner ink lines).
    vec2 t = uTexel * 1.5;
    float gx = lum(vUv + vec2(t.x, 0.0)) - lum(vUv - vec2(t.x, 0.0));
    float gy = lum(vUv + vec2(0.0, t.y)) - lum(vUv - vec2(0.0, t.y));
    float g = length(vec2(gx, gy));
    edge = smoothstep(0.035, 0.20, g);
    vec2 t2 = uTexel * 4.0;
    float halo = smoothstep(0.02, 0.30, length(vec2(lum(vUv + vec2(t2.x, 0.0)) - lum(vUv - vec2(t2.x, 0.0)), lum(vUv + vec2(0.0, t2.y)) - lum(vUv - vec2(0.0, t2.y)))));
    // Volume: M says "this pixel is part of the figure"; a wide blur of M says how deep inside it is. The interior glows
    // from within, pixels near the silhouette catch a rim light, and a soft aura spills just outside the outline.
    M = body(vUv);
    vec2 b = uTexel * 12.0;
    float Mb = (body(vUv + vec2(b.x, 0.0)) + body(vUv - vec2(b.x, 0.0)) + body(vUv + vec2(0.0, b.y)) + body(vUv - vec2(0.0, b.y))
              + body(vUv + b * 0.7) + body(vUv - b * 0.7) + body(vUv + vec2(b.x, -b.y) * 0.7) + body(vUv + vec2(-b.x, b.y) * 0.7)) / 8.0;
    float inner = smoothstep(0.55, 1.0, Mb);
    float rim = M * (1.0 - smoothstep(0.45, 0.95, Mb));
    float aura = Mb * (1.0 - M);
    col = fillCol * M * (0.13 + 0.20 * inner) * shade * shimmer;
    col += vec3(0.50, 0.76, 1.0) * rim * 0.22;
    col += fillCol * aura * 0.30;
    col += lineCol * (edge * (0.80 + 0.35 * shimmer) + halo * 0.30);
  }
  col += vec3(1.0, 0.84, 0.52) * wave * (0.2 + M * 0.5 + edge);
  // The light is added to whatever is behind it. Alpha says how much of the background the figure covers: none where
  // it is dark, most of it under the bright lines. Over the map's own dark sky that changes nothing; in the camera view
  // it lets the camera picture show around and through the figure instead of being blacked out by the whole rectangle.
  vec3 lit = col * mask * uOpacity;
  gl_FragColor = vec4(lit, clamp(max(lit.r, max(lit.g, lit.b)) * 1.4, 0.0, 0.85));
}`;

// A deep-sky photo on the sky. It is added to the sky's own light, with the photo's dark background removed, its
// colours calmed and cooled towards the palette of the map, and a long soft edge, so it reads as a glow in the sky
// rather than a pasted picture.
export const DSO_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
export const DSO_FRAG = /* glsl */ `
  precision highp float;
  uniform sampler2D map; uniform float uOpacity; varying vec2 vUv;
  void main() {
    vec3 c = texture2D(map, vUv).rgb;
    c = max(c - 0.07, 0.0) / 0.93;                         // drop the photo's own sky background
    float l = dot(c, vec3(0.299, 0.587, 0.114));
    c = mix(vec3(l), c, 0.62) * vec3(0.9, 0.95, 1.06);     // calmer colour, slightly cool
    c = c / (1.0 + 0.55 * l);                              // tame the burnt-out cores
    float r = length((vUv - 0.5) * 2.0), m = 1.0 - smoothstep(0.2, 1.0, r);
    vec3 lit = c * m * sqrt(m) * uOpacity;                 // added light, covering the background only where it is bright (see ART_FRAG)
    gl_FragColor = vec4(lit, clamp(max(lit.r, max(lit.g, lit.b)) * 1.4, 0.0, 0.85));
  }
`;
