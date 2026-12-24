// Today's weather for the outfit suggestion, from Open-Meteo (no account, no key). Only runs when switched on in
// Settings. The position is rounded to about 10 km before it leaves the phone, and the answer is kept for an hour.
import { settings } from './db.js';

const KEY = 'drape.weather';
const WORDS = [[0, 'clear'], [3, 'cloudy'], [48, 'foggy'], [57, 'drizzle'], [67, 'rain'], [77, 'snow'], [82, 'showers'], [86, 'snow showers'], [99, 'thunderstorms']];

const locate = () => new Promise((res, rej) => navigator.geolocation
  ? navigator.geolocation.getCurrentPosition((p) => res(p.coords), rej, { maximumAge: 36e5, timeout: 8000 }) : rej(new Error('no geolocation')));

export async function weather() {
  if (!settings.get().weather) return null;
  try {
    const cached = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (cached && Date.now() - cached.at < 36e5) return cached;
    const c = await locate(), lat = c.latitude.toFixed(1), lon = c.longitude.toFixed(1);
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code&timezone=auto&forecast_days=1`;
    const d = (await (await fetch(url)).json()).daily;
    const hi = Math.round(d.temperature_2m_max[0]), lo = Math.round(d.temperature_2m_min[0]), code = d.weather_code[0];
    const w = { at: Date.now(), hi, lo, temp: Math.round((hi * 2 + lo) / 3), rain: d.precipitation_probability_max[0] >= 50, words: WORDS.find(([max]) => code <= max)?.[1] || 'mixed' };
    localStorage.setItem(KEY, JSON.stringify(w));
    return w;
  } catch { return null; }
}
export const weatherLine = (w) => (w ? `${w.lo}° to ${w.hi}°, ${w.words}${w.rain && !/rain|shower|drizzle|storm/.test(w.words) ? ', rain likely' : ''}` : null);
