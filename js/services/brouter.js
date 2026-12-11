// Straatroute over gewone wegen (aanloop en uitloop) via de openbare BRouter-server.
import { haversine } from '../core/geo.js';

const BASE = 'https://brouter.de/brouter';

/**
 * @returns {Promise<{coords:{lat:number,lon:number}[], length:number, fallback:boolean}>}
 */
export async function streetRoute(a, b) {
  if (haversine(a, b) < 20) return { coords: [a, b], length: haversine(a, b), fallback: false };
  try {
    const url = `${BASE}?lonlats=${a.lon},${a.lat}|${b.lon},${b.lat}&profile=trekking&alternativeidx=0&format=geojson`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`BRouter ${res.status}`);
    const f = (await res.json()).features[0];
    const coords = f.geometry.coordinates.map(([lon, lat]) => ({ lat, lon }));
    return { coords, length: Number(f.properties['track-length']) || haversine(a, b), fallback: false };
  } catch {
    return { coords: [a, b], length: haversine(a, b) * 1.3, fallback: true };
  }
}
