// Onderweg-stand: groot het volgende bordje, pijl en afstand.
/* global L */
import { initRide, updateRide } from '../core/ride.js';
import { km } from './signBar.js';
import { bearing } from '../core/geo.js';

const $ = (id) => document.getElementById(id);
let state = null, watchId = null, wakeLock = null, miniMap = null, me = null, lastFix = null, heading = null;
let onReplan = null;

function render() {
  if (!state) return;
  const signs = state.route.signs;
  const i = state.nextSignIdx;
  const label = $('rideLabel'), sign = $('rideSign');
  if (state.phase === 'done') {
    label.textContent = 'Aangekomen 🎉';
    sign.textContent = '✓';
  } else if (state.phase === 'exit') {
    label.textContent = 'Naar bestemming';
    sign.textContent = 'B';
  } else if (state.phase === 'approach') {
    label.textContent = `Naar startpunt`;
    sign.textContent = signs[0]?.ref ?? '–';
  } else {
    label.textContent = 'Volg bordje';
    sign.textContent = signs[i]?.ref ?? '–';
  }
  const hasExit = state.route.legs.some((l) => l.kind === 'exit');
  $('rideNext').textContent = signs[i + 1]?.ref ?? (state.phase === 'exit' || state.phase === 'done' || !hasExit ? '–' : 'B');
  const total = signs.length || 1;
  $('rideBar').style.width = `${Math.min(100, (i / total) * 100)}%`;
  $('rideDist').textContent = state.phase === 'done' ? '' : km(state.distanceToNext);
  const rot = heading == null ? state.bearingToNext : state.bearingToNext - heading;
  $('rideArrow').style.transform = `rotate(${rot}deg)`;
  $('rideOff').hidden = !state.offRoute;
}

function onFix(pos) {
  const fix = { lat: pos.coords.latitude, lon: pos.coords.longitude, accuracy: pos.coords.accuracy, time: pos.timestamp ?? Date.now() };
  $('rideGps').textContent = `gps ±${Math.round(fix.accuracy)} m`;
  if (Number.isFinite(pos.coords.heading)) heading = pos.coords.heading;
  else if (lastFix && fix.accuracy <= 50) {
    const moved = Math.hypot(fix.lat - lastFix.lat, fix.lon - lastFix.lon);
    if (moved > 0.00008) heading = bearing(lastFix, fix);
  }
  if (fix.accuracy <= 50) lastFix = fix;
  state = updateRide(state, fix);
  if (me) me.setLatLng([fix.lat, fix.lon]); else if (miniMap) me = L.circleMarker([fix.lat, fix.lon], { radius: 8, color: 'white', fillColor: '#1f6fd1', fillOpacity: 1, weight: 3 }).addTo(miniMap);
  if (miniMap) miniMap.panTo([fix.lat, fix.lon], { animate: true });
  render();
}

/**
 * @param {object} route FullRoute
 * @param {{createMap:Function, onReplan:(pos:{lat:number,lon:number}) => void}} deps
 */
export async function startRide(route, deps) {
  onReplan = deps.onReplan;
  state = initRide(route);
  $('ride').hidden = false;
  if (!miniMap) {
    miniMap = deps.createMap($('rideMap'), { minimal: true });
  }
  miniMap.eachLayer((l) => { if (!(l instanceof L.TileLayer)) miniMap.removeLayer(l); });
  me = null;
  for (const leg of route.legs) {
    L.polyline(leg.coords.map((c) => [c.lat, c.lon]), leg.kind === 'nodes' ? { color: '#127a3a', weight: 6 } : { color: '#1f6fd1', weight: 4, dashArray: '6 8' }).addTo(miniMap);
  }
  setTimeout(() => {
    miniMap.invalidateSize();
    const first = route.legs[0].coords[0];
    miniMap.setView([first.lat, first.lon], 16);
  }, 50);
  render();

  if ('geolocation' in navigator) {
    watchId = navigator.geolocation.watchPosition(onFix, (err) => {
      $('rideGps').textContent = err.code === 1 ? 'geen toestemming voor locatie' : 'gps niet beschikbaar';
    }, { enableHighAccuracy: true, maximumAge: 2000, timeout: 20000 });
  } else {
    $('rideGps').textContent = 'gps niet beschikbaar';
  }
  try { wakeLock = await navigator.wakeLock?.request('screen'); } catch { /* geen wake lock */ }
}

export function stopRide() {
  if (watchId != null) navigator.geolocation.clearWatch(watchId);
  watchId = null;
  wakeLock?.release?.();
  wakeLock = null;
  $('ride').hidden = true;
}

export function initRideView() {
  $('stopRide').addEventListener('click', stopRide);
  $('replanHere').addEventListener('click', () => {
    if (lastFix && onReplan) { stopRide(); onReplan({ lat: lastFix.lat, lon: lastFix.lon }); }
  });
  // Voor testen in de browser: window.__ride.fix(lat, lon, accuracy)
  window.__ride = { fix: (lat, lon, accuracy = 5, timestamp) => onFix({ timestamp, coords: { latitude: lat, longitude: lon, accuracy, heading: null } }), state: () => state };
}
