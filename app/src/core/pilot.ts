// Explicit development sessions only. No object IDs, device identifiers or network calls.
type Step =
  | 'first_open'
  | 'onboarding_completed'
  | 'first_target_selected'
  | 'guidance_started'
  | 'target_aligned'
  | 'first_sighting_confirmed'
  | 'lesson_completed'
  | 'subscription_started';
const key = 'starloom.pilot';
type Report = Partial<Record<Step, number>>;
function read(): Report | null {
  if (!import.meta.env.DEV) return null;
  try {
    const q = new URLSearchParams(location.search);
    if (q.has('pilot')) {
      if (q.get('pilot') === 'off') {
        sessionStorage.removeItem(key);
        return null;
      }
      return { first_open: performance.timeOrigin };
    }
    return JSON.parse(sessionStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
}
export const pilot = read();
export function recordStep(step: Step) {
  if (!pilot) return;
  pilot[step] ??= Date.now();
  try {
    sessionStorage.setItem(key, JSON.stringify(pilot));
  } catch {
    /* memory only */
  }
}
recordStep('first_open');
