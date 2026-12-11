// Tegels van ~10×10 km om kaartgegevens in stukken op te halen en te bewaren. Puur.
import { distanceToPolyline, haversine } from './geo.js';

export const TILE_LAT = 0.09;
export const TILE_LON = 0.15;
export const MAX_AB_METERS = 100000;
const HALF_DIAG = 7500; // ~halve diagonaal van een tegel

export const tileKey = (lat, lon) => `${Math.floor(lat / TILE_LAT)}_${Math.floor(lon / TILE_LON)}`;

export function tileBBox(key) {
  const [i, j] = key.split('_').map(Number);
  const s = i * TILE_LAT, w = j * TILE_LON;
  return { s, w, n: s + TILE_LAT, e: w + TILE_LON };
}

const center = (key) => { const b = tileBBox(key); return { lat: (b.s + b.n) / 2, lon: (b.w + b.e) / 2 }; };

function tilesAround(s, w, n, e, keep) {
  const out = [];
  for (let i = Math.floor(s / TILE_LAT); i <= Math.floor(n / TILE_LAT); i++) {
    for (let j = Math.floor(w / TILE_LON); j <= Math.floor(e / TILE_LON); j++) {
      const k = `${i}_${j}`;
      if (keep(center(k))) out.push(k);
    }
  }
  return out;
}

const mToLat = (m) => m / 111320;
const mToLon = (m, lat) => m / (111320 * Math.cos((lat * Math.PI) / 180));

/** Tegels langs het lijnstuk a–b, tot marginM meter ernaast. */
export function tilesForCorridor(a, b, marginM = 8000) {
  const lat = (a.lat + b.lat) / 2;
  return tilesAround(
    Math.min(a.lat, b.lat) - mToLat(marginM), Math.min(a.lon, b.lon) - mToLon(marginM, lat),
    Math.max(a.lat, b.lat) + mToLat(marginM), Math.max(a.lon, b.lon) + mToLon(marginM, lat),
    (c) => distanceToPolyline(c, [a, b]).distance <= marginM + HALF_DIAG,
  );
}

/** Tegels binnen radiusM rond c (voor rondjes). */
export function tilesForCircle(c, radiusM) {
  return tilesAround(
    c.lat - mToLat(radiusM), c.lon - mToLon(radiusM, c.lat),
    c.lat + mToLat(radiusM), c.lon + mToLon(radiusM, c.lat),
    (t) => haversine(c, t) <= radiusM + HALF_DIAG,
  );
}
