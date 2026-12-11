// Klein, met de hand opgebouwd netwerk in Overpass-formaat (`out geom`).
//
//            K3 (id 3, "7")
//           /  |
//   W4    /    | W2 (gravel, "Bospad", door bos)
//   J(301)     |
//   | \ W5     |
//  W3  501 (doodlopend)
//   |          |
//  K1 ------- K2 (id 2, "34")
//  (id 1, "12")  W1 (asfalt, "Dijkweg")
//
//  K4 (id 4, ook "12") ligt 30 km verderop, los.
import { offset } from '../../js/core/geo.js';

export const O = { lat: 52.1, lon: 5.1 };
const P = {};
P[1] = O;
P[2] = offset(O, 90, 2000);
P[101] = offset(O, 90, 700);
P[102] = offset(O, 90, 1400);
P[201] = offset(P[2], 0, 700);
P[202] = offset(offset(P[2], 0, 1400), 90, 30);
P[3] = offset(P[2], 0, 2000);
P[301] = offset(O, 0, 1000);
P[501] = offset(P[301], 270, 400);
P[4] = offset(O, 45, 30000);
// bos rond W2
P[901] = offset(offset(P[2], 180, 200), 270, 300);
P[902] = offset(offset(P[2], 180, 200), 90, 300);
P[903] = offset(offset(P[3], 0, 200), 90, 300);
P[904] = offset(offset(P[3], 0, 200), 270, 300);

const node = (id, tags) => ({ type: 'node', id, lat: P[id].lat, lon: P[id].lon, ...(tags ? { tags } : {}) });
const way = (id, nodes, tags) => ({
  type: 'way', id, nodes, tags,
  geometry: nodes.map((n) => ({ lat: P[n].lat, lon: P[n].lon })),
});

export const nodes = [
  node(1, { rcn_ref: '12' }),
  node(2, { rcn_ref: '34' }),
  node(3, { rcn_ref: '7' }),
  node(4, { rcn_ref: '12' }),
];

export const ways = [
  way(11, [1, 101, 102, 2], { highway: 'cycleway', surface: 'asphalt', name: 'Dijkweg' }),
  way(12, [2, 201, 202, 3], { highway: 'track', surface: 'gravel', name: 'Bospad' }),
  way(13, [1, 301], { highway: 'cycleway', surface: 'asphalt' }),
  way(14, [301, 3], { highway: 'cycleway', surface: 'asphalt' }),
  way(15, [301, 501], { highway: 'cycleway', surface: 'asphalt' }),
  way(19, [901, 902, 903, 904, 901], { landuse: 'forest' }),
];

export const relation = {
  type: 'relation', id: 1000,
  tags: { type: 'route', route: 'bicycle', network: 'rcn' },
  members: [11, 12, 13, 14, 15].map((ref) => ({ type: 'way', ref, role: '' })),
};

export const elements = [...nodes, ...ways, relation];
export const positions = P;
