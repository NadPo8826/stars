// Phone orientation (compass + gyroscope) and GPS, using the standard web APIs, which also work inside Capacitor.
//
// Orientation comes from DeviceOrientation events:
//  - Android/Chrome: `deviceorientationabsolute` gives a heading relative to magnetic north at any tilt.
//  - iOS: `deviceorientation` is smooth but starts at an arbitrary heading, and `webkitCompassHeading` is only
//    trustworthy while the phone is held roughly like a book. So we learn the offset between the two in that
//    pose and keep using the gyro heading elsewhere (pointing at the zenith included).
// Magnetic north is converted to true north with the World Magnetic Model.
// Inside the iPhone app, CoreMotion (MotionPlugin.swift) is used instead: it gives the same angles, already from
// magnetic north, and it starts without the tap iOS requires before a page may read motion. An Android rotation-vector
// plugin could be added the same way.
import * as THREE from 'three';
import geomagnetism from 'geomagnetism';
import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import type { GeoLocation } from './types';

/** The app's own CoreMotion reader (ios/App/App/MotionPlugin.swift). It starts without a tap, unlike the web events. */
interface MotionPlugin {
  start(): Promise<{ ok: boolean; absolute?: boolean }>;
  stop(): Promise<void>;
  addListener(event: 'orientation', fn: (e: { alpha: number; beta: number; gamma: number; absolute: boolean }) => void): Promise<PluginListenerHandle>;
}
const Motion = registerPlugin<MotionPlugin>('Motion');
/** True inside the iPhone app, where the phone's direction comes from CoreMotion and needs no tap to start. */
export const nativeMotion = () => Capacitor.getPlatform() === 'ios' && Capacitor.isPluginAvailable('Motion');
let nativeSub: PluginListenerHandle | null = null;

export type SensorStatus = 'granted' | 'denied' | 'unavailable';
type IOSEvent = DeviceOrientationEvent & { webkitCompassHeading?: number; webkitCompassAccuracy?: number };
type PermissionCtor = { requestPermission?: () => Promise<'granted' | 'denied'> };

const D = Math.PI / 180;
const zee = new THREE.Vector3(0, 0, 1), euler = new THREE.Euler(), q0 = new THREE.Quaternion();
const q1 = new THREE.Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2);   // camera looks out of the back of the phone

let handler: ((e: DeviceOrientationEvent) => void) | null = null;
let eventName: 'deviceorientationabsolute' | 'deviceorientation' = 'deviceorientation';
let iosOffset: number | null = null;     // absolute alpha − relative alpha, learned from the compass
let steady = false, last: { a: number; b: number; g: number; t: number } | null = null;   // has the offset been learned from a calm reading yet
let declination = 0;
/** True when the heading is anchored to north (false = relative only; the user lines it up by dragging). */
export let headingIsAbsolute = false;

export function setDeclinationFor(lat: number, lon: number) {
  try { declination = geomagnetism.model().point([lat, lon]).decl; } catch { declination = 0; }
}
const wrap = (a: number) => ((a % 360) + 540) % 360 - 180;

/** Asks for motion access if the platform requires it (must be called from a tap) and starts streaming orientation. */
export async function startSensors(onQuat: (q: THREE.Quaternion) => void): Promise<SensorStatus> {
  if (nativeMotion()) { const st = await startNative(onQuat); if (st === 'granted') return st; }   // else fall back to the web events
  if (typeof window === 'undefined' || typeof DeviceOrientationEvent === 'undefined') return 'unavailable';
  const ctor = DeviceOrientationEvent as unknown as PermissionCtor;
  if (typeof ctor.requestPermission === 'function') {
    // Only a clear "no" stops here. Some browsers answer "prompt" and then deliver readings anyway, so the readings decide below.
    try { if ((await ctor.requestPermission() as string) === 'denied') return 'denied'; } catch { return 'denied'; }
  }
  stopSensors();
  eventName = 'ondeviceorientationabsolute' in window ? 'deviceorientationabsolute' : 'deviceorientation';
  let got = false, first: (() => void) | null = null; const q = new THREE.Quaternion();
  // Waits for the first reading, or gives up after `ms` (desktop browsers expose the API but never fire).
  const firstReading = (ms: number) => new Promise<void>(r => { if (got) { r(); return; } const id = setTimeout(() => { first = null; r(); }, ms); first = () => { clearTimeout(id); first = null; r(); }; });
  handler = (ev: DeviceOrientationEvent) => {
    const e = ev as IOSEvent; if (e.alpha == null || e.beta == null || e.gamma == null) return;
    got = true; first?.(); let alpha = e.alpha;
    if (typeof e.webkitCompassHeading === 'number' && e.webkitCompassHeading >= 0) {
      // Learn / refine the compass offset only in the "reading a book" pose, where iOS's heading is reliable, and only while the
      // phone is held calmly: the compass reading lags behind the gyroscope, so an offset learned in the middle of a swing is wrong
      // by as much as the phone turned in that lag, and it would then stay wrong for as long as the phone points at the sky.
      const now = performance.now(), dt = last ? now - last.t : 0;
      const rate = last && dt > 0 && dt < 500 ? (Math.abs(wrap(e.alpha - last.a)) + Math.abs(e.beta - last.b) + Math.abs(e.gamma - last.g)) / dt * 1000 : Infinity;   // degrees a second
      last = { a: e.alpha, b: e.beta, g: e.gamma, t: now };
      const book = e.beta > 15 && e.beta < 75 && Math.abs(e.gamma) < 40, calm = rate < 25;
      if (iosOffset === null || (book && (calm || !steady))) {
        const target = 360 - e.webkitCompassHeading - e.alpha;
        iosOffset = iosOffset === null ? target : iosOffset + wrap(target - iosOffset) * 0.04;
        if (book && calm) steady = true;
      }
      alpha += iosOffset; headingIsAbsolute = true;
    } else headingIsAbsolute = eventName === 'deviceorientationabsolute' || e.absolute === true;
    if (headingIsAbsolute) alpha -= declination;
    onQuat(toQuat(q, alpha, e.beta, e.gamma));
  };
  window.addEventListener(eventName, handler as EventListener, true);
  await firstReading(1200);
  if (!got && eventName === 'deviceorientationabsolute') {
    window.removeEventListener(eventName, handler as EventListener, true);
    eventName = 'deviceorientation'; window.addEventListener(eventName, handler as EventListener, true);
    await firstReading(800);
  }
  if (!got) { stopSensors(); return 'unavailable'; }
  return 'granted';
}

/** Phone angles (DeviceOrientationEvent's alpha, beta, gamma, in degrees) to the camera quaternion. */
function toQuat(q: THREE.Quaternion, alpha: number, beta: number, gamma: number) {
  const orient = (screen.orientation?.angle ?? (window as unknown as { orientation?: number }).orientation ?? 0) * D;
  euler.set(beta * D, alpha * D, -gamma * D, 'YXZ');
  return q.setFromEuler(euler).multiply(q1).multiply(q0.setFromAxisAngle(zee, -orient));
}

/** CoreMotion through the app's own plugin: the same angles as the web events, already measured from magnetic north. */
async function startNative(onQuat: (q: THREE.Quaternion) => void): Promise<SensorStatus> {
  stopSensors();
  try {
    const q = new THREE.Quaternion(); let got = false;
    nativeSub = await Motion.addListener('orientation', e => {
      got = true; headingIsAbsolute = e.absolute;
      onQuat(toQuat(q, e.absolute ? e.alpha - declination : e.alpha, e.beta, e.gamma));
    });
    const r = await Motion.start(); if (!r.ok) { stopSensors(); return 'unavailable'; }
    for (let k = 0; k < 20 && !got; k++) await new Promise(res => setTimeout(res, 50));
    if (!got) { stopSensors(); return 'unavailable'; }
    return 'granted';
  } catch { stopSensors(); return 'unavailable'; }
}

export function stopSensors() {
  if (nativeSub) { void nativeSub.remove(); nativeSub = null; void Motion.stop().catch(() => { /* already stopped */ }); }
  if (handler) window.removeEventListener(eventName, handler as EventListener, true);
  handler = null; iosOffset = null; steady = false; last = null;
}

/** One GPS fix. Rejects when the user declines or the platform has no location. */
export function locate(): Promise<GeoLocation> {
  return new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) { reject(new Error('unavailable')); return; }
    navigator.geolocation.getCurrentPosition(
      p => resolve({ lat: +p.coords.latitude.toFixed(4), lon: +p.coords.longitude.toFixed(4), name: '', source: 'gps' }),
      err => reject(err), { enableHighAccuracy: false, timeout: 12000, maximumAge: 600000 });
  });
}

export function vibrate(ms: number) { try { navigator.vibrate?.(ms); } catch { /* not supported */ } }
