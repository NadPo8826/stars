// One-time burst of gold stars when the user first reaches a star they bought or received.
import { useEffect, useRef } from 'react';
import { useApp } from '../core/store';
import { useT } from '../core/i18n';
import { vibrate } from '../core/sensors';
import { useHud } from './common';
import { celebrateArrival } from '../core/store';

/** While guiding with the phone, "arriving" means the target is inside the centre ring. */
export function ArrivalWatcher() {
  const guide = useApp(s => s.guide), sep = useHud(s => s.guide?.sep ?? 99);
  useEffect(() => { if (guide && sep < 4) celebrateArrival(guide); }, [guide, sep < 4]);
  return null;
}

export function Celebration() {
  const tt = useT(), gid = useApp(s => s.celebrate), name = useApp(s => s.gifts.find(g => g.gid === s.celebrate)?.name), ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current; if (!gid || !cv) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;   // the message alone is shown
    vibrate(80);
    const dpr = Math.min(window.devicePixelRatio || 1, 2), W = cv.clientWidth, H = cv.clientHeight; cv.width = W * dpr; cv.height = H * dpr;
    const g = cv.getContext('2d')!; g.scale(dpr, dpr);
    const colors = ['#F2C879', '#F6D696', '#FFF6DC', '#9CCBFF', '#FFFFFF'];
    const parts = Array.from({ length: 110 }, (_, i) => { const a = Math.random() * Math.PI * 2, sp = 2.5 + Math.random() * 9;
      return { x: W / 2, y: H / 2, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 2.5, r: 3 + Math.random() * 7, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.3, c: colors[i % colors.length], star: i % 3 !== 0 }; });
    let raf = 0; const t0 = performance.now();
    const tick = (now: number) => {
      const t = (now - t0) / 3600; g.clearRect(0, 0, W, H); if (t >= 1) return;
      for (const p of parts) {
        p.x += p.vx; p.y += p.vy; p.vy += 0.16; p.vx *= 0.985; p.vy *= 0.985; p.rot += p.vr;
        g.globalAlpha = Math.max(0, 1 - t * t); g.fillStyle = p.c; g.beginPath();
        if (p.star) for (let k = 0; k < 8; k++) { const a = p.rot + k * Math.PI / 4, rr = k % 2 ? p.r * 0.35 : p.r; g.lineTo(p.x + Math.cos(a) * rr, p.y + Math.sin(a) * rr); }
        else g.arc(p.x, p.y, p.r * 0.35, 0, 7);
        g.fill();
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [gid]);
  if (!gid) return null;
  return <div className="celebrate" role="status"><canvas ref={ref} /><div className="msg">{tt('gift.found', { name: name ?? '' })}</div></div>;
}
