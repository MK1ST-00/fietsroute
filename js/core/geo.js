// Geo-hulpfuncties. Puur: geen DOM, geen netwerk.
/** @typedef {{lat:number, lon:number}} LatLon */

const R = 6371008.8; // gemiddelde aardstraal in meters
const rad = (d) => (d * Math.PI) / 180;
const deg = (r) => (r * 180) / Math.PI;

/** Afstand in meters over de grootcirkel. */
export function haversine(a, b) {
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Kompasrichting van a naar b in graden (0 = noord, 90 = oost). */
export function bearing(a, b) {
  const y = Math.sin(rad(b.lon - a.lon)) * Math.cos(rad(b.lat));
  const x = Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) - Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(rad(b.lon - a.lon));
  return (deg(Math.atan2(y, x)) + 360) % 360;
}

/** Punt op `meters` afstand in richting `bearingDeg` vanaf p. */
export function offset(p, bearingDeg, meters) {
  const d = meters / R;
  const br = rad(bearingDeg);
  const lat1 = rad(p.lat);
  const lat2 = Math.asin(Math.sin(lat1) * Math.cos(d) + Math.cos(lat1) * Math.sin(d) * Math.cos(br));
  const lon2 = rad(p.lon) + Math.atan2(Math.sin(br) * Math.sin(d) * Math.cos(lat1), Math.cos(d) - Math.sin(lat1) * Math.sin(lat2));
  return { lat: deg(lat2), lon: deg(lon2) };
}

export function polylineLength(coords) {
  let s = 0;
  for (let i = 1; i < coords.length; i++) s += haversine(coords[i - 1], coords[i]);
  return s;
}

/**
 * Kortste afstand van p tot de lijn, en hoeveel meter vanaf het begin van de
 * lijn het dichtstbijzijnde punt ligt. Lokale vlakke projectie rond p.
 */
export function distanceToPolyline(p, coords) {
  if (coords.length === 0) return { distance: Infinity, along: 0 };
  if (coords.length === 1) return { distance: haversine(p, coords[0]), along: 0 };
  const kx = Math.cos(rad(p.lat)) * rad(1) * R;
  const ky = rad(1) * R;
  const toXY = (q) => [(q.lon - p.lon) * kx, (q.lat - p.lat) * ky];
  let best = Infinity, bestAlong = 0, walked = 0;
  for (let i = 1; i < coords.length; i++) {
    const [ax, ay] = toXY(coords[i - 1]);
    const [bx, by] = toXY(coords[i]);
    const dx = bx - ax, dy = by - ay;
    const len2 = dx * dx + dy * dy;
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2));
    const cx = ax + t * dx, cy = ay + t * dy;
    const d = Math.hypot(cx, cy);
    const segLen = Math.sqrt(len2);
    if (d < best) { best = d; bestAlong = walked + t * segLen; }
    walked += segLen;
  }
  return { distance: best, along: bestAlong };
}

const angleDiff = (a, b) => { const d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d; };

/**
 * Lengtes (m) van aaneengesloten stukken waarin de richting minder dan
 * maxBendDeg afwijkt van de richting aan het begin van dat stuk.
 */
export function straightRuns(coords, maxBendDeg) {
  const runs = [];
  let runLen = 0, runBearing = null;
  for (let i = 1; i < coords.length; i++) {
    const len = haversine(coords[i - 1], coords[i]);
    if (len === 0) continue;
    const b = bearing(coords[i - 1], coords[i]);
    if (runBearing === null || angleDiff(b, runBearing) <= maxBendDeg) {
      if (runBearing === null) runBearing = b;
      runLen += len;
    } else {
      runs.push(runLen);
      runLen = len;
      runBearing = b;
    }
  }
  if (runLen > 0) runs.push(runLen);
  return runs;
}
