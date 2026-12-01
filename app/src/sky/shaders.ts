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

/** Night-sky backdrop: deep at the zenith, a touch lighter and bluer toward the horizon. */
export const BG_FRAG = /* glsl */ `
precision mediump float;
varying vec3 vDir;
void main() {
  float y = normalize(vDir).y;
  vec3 zenith = vec3(0.012, 0.018, 0.045);
  vec3 low = vec3(0.035, 0.055, 0.135);
  gl_FragColor = vec4(mix(low, zenith, smoothstep(-0.1, 0.75, y)), 1.0);
}`;

/** Ground veil and horizon glow, drawn over the stars. */
export const GROUND_FRAG = /* glsl */ `
precision mediump float;
varying vec3 vDir;
uniform float uOpacity;
void main() {
  float y = normalize(vDir).y;
  float below = smoothstep(0.004, -0.022, y);
  vec3 ground = mix(vec3(0.030, 0.045, 0.100), vec3(0.010, 0.014, 0.032), smoothstep(0.0, -0.45, y));
  float glow = exp(-max(y, 0.0) * 13.0) * 0.26;
  float line = smoothstep(0.007, 0.0, abs(y)) * 0.55;
  vec3 col = mix(vec3(0.20, 0.30, 0.62), ground, below) + vec3(0.55, 0.62, 0.85) * line * 0.35;
  float a = max(below * 0.95, glow * (1.0 - below)) + line * 0.25;
  gl_FragColor = vec4(col, clamp(a, 0.0, 1.0) * uOpacity);
}`;
