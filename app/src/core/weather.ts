// Cloud forecast for the stargazing verdict on the Tonight screen.
// Source: MET Norway's Locationforecast (free under CC BY 4.0, credit "MET Norway"). Their terms ask for coordinates
// of at most four decimals, no repeat requests before `Expires`, and no fetching while the app is not in use.
// Once the app has many users this call should go through our own gateway, which also keeps users' IP addresses private.

export interface WxHour { t: number; cloud: number; }          // start of the hour (ms) and cloud cover in percent
export interface Forecast { key: string; expires: number; hours: WxHour[]; }

const URL = 'https://api.met.no/weatherapi/locationforecast/2.0/compact', SKEY = 'starloom.wx', HOUR = 3600e3;
const mem = new Map<string, Forecast>(), pending = new Map<string, Promise<Forecast | null>>();
const keyOf = (lat: number, lon: number) => `${lat.toFixed(2)},${lon.toFixed(2)}`;   // about a kilometre: plenty for clouds

function stored(key: string): Forecast | null {
  try { const f = JSON.parse(localStorage.getItem(SKEY) || 'null') as Forecast | null; return f && f.key === key && Array.isArray(f.hours) ? f : null; } catch { return null; }
}

/** The forecast for a place, from memory or storage while it is still fresh, otherwise from the network. Null when it cannot be had. */
export function getForecast(lat: number, lon: number): Promise<Forecast | null> {
  const key = keyOf(lat, lon), have = mem.get(key) ?? stored(key);
  if (have && have.expires > Date.now()) { mem.set(key, have); return Promise.resolve(have); }
  if (!pending.has(key)) {
    const [la, lo] = key.split(',');
    const p = fetch(`${URL}?lat=${la}&lon=${lo}`).then(async r => {
      if (!r.ok) return have ?? null;
      const j = await r.json() as { properties?: { timeseries?: { time: string; data?: { instant?: { details?: { cloud_area_fraction?: number } } } }[] } };
      const hours: WxHour[] = (j.properties?.timeseries ?? []).map(e => ({ t: Date.parse(e.time), cloud: e.data?.instant?.details?.cloud_area_fraction ?? NaN })).filter(h => Number.isFinite(h.t) && Number.isFinite(h.cloud) && h.t < Date.now() + 72 * HOUR);
      if (!hours.length) return have ?? null;
      const exp = Date.parse(r.headers.get('Expires') ?? ''), f: Forecast = { key, hours, expires: Math.max(Date.now() + 0.5 * HOUR, Number.isFinite(exp) ? exp : Date.now() + HOUR) };
      mem.set(key, f); try { localStorage.setItem(SKEY, JSON.stringify(f)); } catch { /* storage blocked */ }
      return f;
    }).catch(() => have ?? null).finally(() => pending.delete(key));   // offline: an older forecast is better than none
    pending.set(key, p);
  }
  return pending.get(key)!;
}

/** Cloud cover at one moment, between the two nearest forecast times. Null outside the forecast. */
export function cloudAt(f: Forecast, ms: number): number | null {
  const h = f.hours; if (!h.length || ms < h[0].t - HOUR || ms > h[h.length - 1].t + HOUR) return null;
  let i = h.findIndex(x => x.t >= ms); if (i < 0) i = h.length - 1; if (i === 0) return h[0].cloud;
  const a = h[i - 1], b = h[i], k = (ms - a.t) / Math.max(1, b.t - a.t);
  return a.cloud + (b.cloud - a.cloud) * Math.max(0, Math.min(1, k));
}
