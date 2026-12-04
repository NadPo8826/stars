// Small stroke icons, drawn inline so they take the current text colour.
const P: Record<string, string[]> = {
  sky: ['M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z', 'M19 16v4M17 18h4'],
  find: ['M11 4.5a6.5 6.5 0 1 0 0 13a6.5 6.5 0 0 0 0-13z', 'M16 16l4.5 4.5'],
  moon: ['M20 14.5A8.5 8.5 0 0 1 9.5 4A8.5 8.5 0 1 0 20 14.5z'],
  book: ['M12 6.5C10 5 7 4.5 4 5v13c3-.5 6 0 8 1.5c2-1.500 5-2 8-1.500V5c-3-.5-6 0-8 1.500z', 'M12 6.500v13'],
  compass: ['M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18z', 'M15.5 8.5l-2 5l-5 2l2-5z'],
  hand: ['M9 11V5.500a1.500 1.500 0 0 1 3 0V10m0-.5V4.500a1.500 1.500 0 0 1 3 0V10m0-3a1.500 1.500 0 0 1 3 0v6.500c0 4-2.500 6.500-6 6.500c-3 0-4.500-1.500-6-4l-2-3.500a1.400 1.400 0 0 1 2.300-1.600L9 14'],
  layers: ['M12 3l9 5l-9 5l-9-5z', 'M3 13l9 5l9-5'],
  gear: ['M10.3 5.6L10.7 3.1L13.3 3.1L13.7 5.6L15.3 6.3L17.4 4.8L19.2 6.6L17.7 8.7L18.4 10.3L20.9 10.7L20.9 13.3L18.4 13.7L17.7 15.3L19.2 17.4L17.4 19.2L15.3 17.7L13.7 18.4L13.3 20.9L10.7 20.9L10.3 18.4L8.7 17.7L6.6 19.2L4.8 17.4L6.3 15.3L5.6 13.7L3.1 13.3L3.1 10.7L5.6 10.3L6.3 8.7L4.8 6.6L6.6 4.8L8.7 6.3z', 'M12 9.2a2.8 2.8 0 1 0 0 5.6a2.8 2.8 0 0 0 0-5.600z'],
  eye: ['M2 12s3.6-6.500 10-6.500S22 12 22 12s-3.600 6.500-10 6.500S2 12 2 12z', 'M12 9a3 3 0 1 0 0 6a3 3 0 0 0 0-6z'],
  pin: ['M12 21s-7-6.200-7-11a7 7 0 0 1 14 0c0 4.800-7 11-7 11z', 'M12 7.500a2.500 2.500 0 1 0 0 5a2.500 2.500 0 0 0 0-5z'],
  clock: ['M12 3.500a8.500 8.500 0 1 0 0 17a8.500 8.500 0 0 0 0-17z', 'M12 7v5l3.500 2'],
  back: ['M15 5l-7 7l7 7'],
  fwd: ['M9 5l7 7l-7 7'],
  down: ['M5 9l7 7l7-7'],
  close: ['M6 6l12 12M18 6L6 18'],
  go: ['M21 3L10 14', 'M21 3l-7 18l-4-7l-7-4z'],
  camera: ['M4 8h3l1.500-2h7L17 8h3v11H4z', 'M12 10.500a3 3 0 1 0 0 6a3 3 0 0 0 0-6z'],
  play: ['M8 5v14l11-7z'],
  pause: ['M8 5v14M16 5v14'],
  ff: ['M13 6v12l8-6zM3 6v12l8-6z'],
  rw: ['M11 6v12l-8-6zM21 6v12l-8-6z'],
  reset: ['M4 12a8 8 0 1 0 2.500-5.800', 'M4 4v5h5'],
  info: ['M12 3.500a8.500 8.500 0 1 0 0 17a8.500 8.500 0 0 0 0-17z', 'M12 11v5M12 8v.500'],
  sat: ['M8 12h8M13 7l4 4-4 4-4-4z', 'M4 9l3 3-3 3M20 9l-3 3 3 3'],
  check: ['M5 12l5 5l9-10'],
  arrow: ['M5 12h14M13 6l6 6l-6 6'],
  lock: ['M8 11V8a4 4 0 0 1 8 0v3', 'M6 11h12v9H6z'],
  sunset: ['M3 19h18', 'M6.5 19a5.5 5.5 0 0 1 11 0', 'M12 3v6M9.5 6.500L12 9l2.500-2.500'],
  sunrise: ['M3 19h18', 'M6.5 19a5.5 5.5 0 0 1 11 0', 'M12 9V3M9.500 5.500L12 3l2.500 2.500'],
  cube: ['M12 3l8 4.500v9L12 21l-8-4.500v-9z', 'M4 7.500l8 4.500l8-4.500M12 12v9'],
  turn: ['M4 12a8 8 0 0 1 14-5.300M20 4v4h-4M20 12a8 8 0 0 1-14 5.300M4 20v-4h4'],
  bell: ['M6 16v-5a6 6 0 0 1 12 0v5l1.5 2.5h-15z', 'M10 21a2.2 2.2 0 0 0 4 0'],
  sun: ['M12 8a4 4 0 1 0 0 8a4 4 0 0 0 0-8z', 'M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.800 1.800M17.300 17.300l1.800 1.800M4.900 19.100l1.800-1.800M17.300 6.700l1.800-1.800'],
  cal: ['M7 5h10a3 3 0 0 1 3 3v9a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3z', 'M4 10h16M8.500 3v4M15.500 3v4'],
  heart: ['M12 20s-7-4.500-7-10a4 4 0 0 1 7-2.500A4 4 0 0 1 19 10c0 5.500-7 10-7 10z'],
};
const FILLED = new Set(['play', 'ff', 'rw']);

export function Icon({ name, size = 20, flip = false, solid = false }: { name: keyof typeof P | string; size?: number; flip?: boolean; solid?: boolean }) {
  const filled = solid || FILLED.has(name);
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill={filled ? 'currentColor' : 'none'} stroke={filled ? 'none' : 'currentColor'}
      strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" style={flip ? { transform: 'scaleX(-1)' } : undefined}>
      {(P[name] ?? []).map((d, i) => <path key={i} d={d} />)}
    </svg>
  );
}
