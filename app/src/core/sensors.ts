// Phone orientation (compass + gyroscope) and GPS, using the standard web APIs, which also work inside Capacitor.
//
// Orientation comes from DeviceOrientation events:
//  - Android/Chrome: `deviceorientationabsolute` gives a heading relative to magnetic north at any tilt.
//  - iOS: `deviceorientation` is smooth but starts at an arbitrary heading, and `webkitCompassHeading` is only
//    trustworthy while the phone is held roughly like a book. So we learn the offset between the two in that
//    pose and keep using the gyro heading elsewhere (pointing at the zenith included).
// Magnetic north is converted to true north with the World Magnetic Model.
// A native attitude plugin (CoreMotion "true north" frame / Android rotation vector) would be a drop-in upgrade
// later: it only has to call the same `onQuat` callback.
import * as THREE from 'three';
import geomagnetism from 'geomagnetism';
import type { GeoLocation } from './types';

export type SensorStatus = 'granted' | 'denied' | 'unavailable';
type IOSEvent = DeviceOrientationEvent & { webkitCompassHeading?: number; webkitCompassAccuracy?: number };
type PermissionCtor = { requestPermission?: () => Promise<'granted' | 'denied'> };

const D = Math.PI / 180;
const zee = new THREE.Vector3(0, 0, 1), euler = new THREE.Euler(), q0 = new THREE.Quaternion();
const q1 = new THREE.Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2);   // camera looks out of the back of the phone

let handler: ((e: DeviceOrientationEvent) => void) | null = null;
let eventName: 'deviceorientationabsolute' | 'deviceorientation' = 'deviceorientation';
let iosOffset: number | null = null;     // absolute alpha − relative alpha, learned from the compass
let declination = 0;
/** True when the heading is anchored to north (false = relative only; the user lines it up by dragging). */
export let headingIsAbsolute = false;

export function setDeclinationFor(lat: number, lon: number) {
  try { declination = geomagnetism.model().point([lat, lon]).decl; } catch { declination = 0; }
}
const wrap = (a: number) => ((a % 360) + 540) % 360 - 180;

/** Asks for motion access if the platform requires it (must be called from a tap) and starts streaming orientation. */
export async function startSensors(onQuat: (q: THREE.Quaternion) => void): Promise<SensorStatus> {
  if (typeof window === 'undefined' || typeof DeviceOrientationEvent === 'undefined') return 'unavailable';
  const ctor = DeviceOrientationEvent as unknown as PermissionCtor;
  if (typeof ctor.requestPermission === 'function') {
    // Only a clear "no" stops here. Some browsers answer "prompt" and then deliver readings anyway, so the readings decide below.
    try { if ((await ctor.requestPermission() as string) === 'denied') return 'denied'; } catch { return 'denied'; }
  }
  stopSensors();
  eventName = 'ondeviceorientationabsolute' in window ? 'deviceorientationabsolute' : 'deviceorientation';
  let got = false; const q = new THREE.Quaternion();
  handler = (ev: DeviceOrientationEvent) => {
    const e = ev as IOSEvent; if (e.alpha == null || e.beta == null || e.gamma == null) return;
    got = true; let alpha = e.alpha;
    if (typeof e.webkitCompassHeading === 'number' && e.webkitCompassHeading >= 0) {
      // Learn / refine the compass offset only in the "reading a book" pose, where iOS's heading is reliable.
      if (iosOffset === null || (e.beta > 15 && e.beta < 75 && Math.abs(e.gamma) < 40)) {
        const target = 360 - e.webkitCompassHeading - e.alpha;
        iosOffset = iosOffset === null ? target : iosOffset + wrap(target - iosOffset) * 0.04;
      }
      alpha += iosOffset; headingIsAbsolute = true;
    } else headingIsAbsolute = eventName === 'deviceorientationabsolute' || e.absolute === true;
    if (headingIsAbsolute) alpha -= declination;
    const orient = (screen.orientation?.angle ?? (window as unknown as { orientation?: number }).orientation ?? 0) * D;
    euler.set(e.beta * D, alpha * D, -e.gamma * D, 'YXZ');
    q.setFromEuler(euler).multiply(q1).multiply(q0.setFromAxisAngle(zee, -orient));
    onQuat(q);
  };
  window.addEventListener(eventName, handler as EventListener, true);
  // Desktop browsers expose the API but never fire: give it a moment before deciding.
  await new Promise(r => setTimeout(r, 1200));
  if (!got && eventName === 'deviceorientationabsolute') {
    window.removeEventListener(eventName, handler as EventListener, true);
    eventName = 'deviceorientation'; window.addEventListener(eventName, handler as EventListener, true);
    await new Promise(r => setTimeout(r, 800));
  }
  if (!got) { stopSensors(); return 'unavailable'; }
  return 'granted';
}

export function stopSensors() {
  if (handler) window.removeEventListener(eventName, handler as EventListener, true);
  handler = null; iosOffset = null;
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
