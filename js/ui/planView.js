// Kaartlagen voor het planscherm: knooppunten, de route en de bordjes.
/* global L */
import { escapeHtml } from './signBar.js';
import { COLORS, category } from './profile.js';

const ATTRIBUTION = '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>-bijdragers · routes: BRouter · adressen: PDOK';
const NODE_MIN_ZOOM = 13;

export function createMap(el, opts = {}) {
  const map = L.map(el, { zoomControl: !opts.minimal, attributionControl: !opts.minimal }).setView([52.1, 5.3], 9);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: ATTRIBUTION }).addTo(map);
  return map;
}

const signIcon = (ref, cls = '') => L.divIcon({ className: 'map-sign', html: `<span class="sign ${cls}">${escapeHtml(ref)}</span>`, iconSize: [0, 0] });

/**
 * @param {L.Map} map
 * @param {{onNodeAction:(action:string, node:object) => void}} handlers
 */
export function initPlanView(map, handlers) {
  const nodeLayer = L.layerGroup().addTo(map);
  const routeLayer = L.layerGroup().addTo(map);
  let graph = null;
  const signMarkers = [];

  const popupFor = (n) => {
    const div = document.createElement('div');
    div.innerHTML = `<strong>Knooppunt ${escapeHtml(n.ref)}</strong>
      <div class="popup-actions">
        <button data-a="from">Start hier</button>
        <button data-a="to">Eindig hier</button>
        <button data-a="via">Via dit knooppunt</button>
        <button data-a="avoid">Vermijd dit knooppunt</button>
      </div>`;
    div.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => { map.closePopup(); handlers.onNodeAction(b.dataset.a, n); }));
    return div;
  };

  function drawNodes() {
    nodeLayer.clearLayers();
    if (!graph || map.getZoom() < NODE_MIN_ZOOM) return;
    const b = map.getBounds().pad(0.1);
    let count = 0;
    for (const n of graph.nodes.values()) {
      if (!b.contains([n.lat, n.lon]) || !graph.adj.get(n.id)?.length) continue;
      if (++count > 600) break;
      L.marker([n.lat, n.lon], { icon: L.divIcon({ className: 'map-node', html: `<span>${escapeHtml(n.ref)}</span>`, iconSize: [0, 0] }) })
        .bindPopup(() => popupFor(n))
        .addTo(nodeLayer);
    }
  }
  map.on('moveend zoomend', drawNodes);

  return {
    setGraph(g) { graph = g; drawNodes(); },
    showRoute(route, { fit = true, colored = true } = {}) {
      routeLayer.clearLayers();
      signMarkers.length = 0;
      const all = [];
      for (const leg of route.legs) {
        const ll = leg.coords.map((c) => [c.lat, c.lon]);
        all.push(...ll);
        if (leg.kind === 'nodes') {
          L.polyline(ll, { color: 'white', weight: 10, opacity: 0.95 }).addTo(routeLayer);
          if (colored && route.parts.every((p) => p.coords)) {
            route.parts.forEach((p) => L.polyline(p.coords.map((c) => [c.lat, c.lon]), { color: COLORS[category(p)], weight: 6 }).addTo(routeLayer));
          } else {
            L.polyline(ll, { color: '#0f7a3c', weight: 6 }).addTo(routeLayer);
          }
        } else {
          L.polyline(ll, { color: COLORS.aanloop, weight: 5, dashArray: '6 8' }).addTo(routeLayer);
        }
      }
      route.signs.forEach((s, i) => {
        const m = L.marker([s.lat, s.lon], { icon: signIcon(s.ref), zIndexOffset: 1000 })
          .bindPopup(() => popupFor({ id: s.nodeId, ref: s.ref, lat: s.lat, lon: s.lon }))
          .addTo(routeLayer);
        signMarkers[i] = m;
      });
      const approach = route.legs.find((l) => l.kind === 'approach');
      const exit = route.legs.find((l) => l.kind === 'exit');
      if (approach) L.marker([approach.coords[0].lat, approach.coords[0].lon], { icon: signIcon('A', 'start') }).addTo(routeLayer);
      if (exit) { const e = exit.coords.at(-1); L.marker([e.lat, e.lon], { icon: signIcon('B', 'end') }).addTo(routeLayer); }
      if (fit && all.length) map.fitBounds(all, { padding: [30, 30] });
    },
    focusSign(idx) {
      const m = signMarkers[idx];
      if (m) { map.setView(m.getLatLng(), Math.max(map.getZoom(), 15)); }
    },
    clearRoute() { routeLayer.clearLayers(); },
  };
}
