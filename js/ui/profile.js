// Visualisatie van het karakter van de route: kleurband en verdelingsbalken.
import { polylineLength } from '../core/geo.js';
import { km } from './signBar.js';

export const COLORS = { mooi: '#1d9a4d', onverhard: '#b07a2a', saai: '#9aa3a0', gewoon: '#8fc7a2', aanloop: '#5b8fd9' };
const LABEL = { mooi: 'mooi', onverhard: 'onverhard', saai: 'saai', gewoon: 'gewoon', aanloop: 'naar/van bordje' };

/** Het overheersende karakter van een stuk tussen twee bordjes. */
export function category(part) {
  if (part.scenic >= 0.5) return 'mooi';
  if (part.unpaved >= 0.5) return 'onverhard';
  if (part.boring >= 0.4) return 'saai';
  return 'gewoon';
}

/** Alle stukken van de route op volgorde, inclusief aanloop en uitloop. */
export function segments(route) {
  const out = [];
  const approach = route.legs.find((l) => l.kind === 'approach');
  const exit = route.legs.find((l) => l.kind === 'exit');
  if (approach) out.push({ cat: 'aanloop', length: polylineLength(approach.coords), label: 'Naar het eerste bordje' });
  route.parts.forEach((p, i) => out.push({
    cat: category(p), length: p.length,
    label: `${route.signs[i]?.ref ?? ''} → ${route.signs[i + 1]?.ref ?? ''}`,
  }));
  if (exit) out.push({ cat: 'aanloop', length: polylineLength(exit.coords), label: 'Naar je bestemming' });
  return out;
}

export function renderProfile(bandEl, barsEl, route) {
  const segs = segments(route);
  const total = segs.reduce((s, x) => s + x.length, 0) || 1;
  bandEl.innerHTML = segs.map((s) =>
    `<div style="width:${(s.length / total) * 100}%;background:${COLORS[s.cat]}" title="${s.label}: ${km(s.length)}, ${LABEL[s.cat]}"></div>`).join('');
  const share = {};
  for (const s of segs) share[s.cat] = (share[s.cat] ?? 0) + s.length;
  const nodesLen = route.parts.reduce((s, p) => s + p.length, 0) || 1;
  const unpaved = route.parts.reduce((s, p) => s + p.unpaved * p.length, 0) / nodesLen;
  const scenic = route.parts.reduce((s, p) => s + p.scenic * p.length, 0) / nodesLen;
  const boring = route.parts.reduce((s, p) => s + p.boring * p.length, 0) / nodesLen;
  bandEl.setAttribute('aria-label', `Route: ${Math.round(scenic * 100)}% mooi, ${Math.round(unpaved * 100)}% onverhard, ${Math.round(boring * 100)}% saai`);
  const rows = [
    ['Mooi', scenic, COLORS.mooi],
    ['Onverhard', unpaved, COLORS.onverhard],
    ['Saai', boring, COLORS.saai],
  ];
  barsEl.innerHTML = rows.map(([name, v, c]) =>
    `<div class="bar"><span>${name}</span><div class="track"><i style="width:${Math.round(v * 100)}%;background:${c}"></i></div><b>${Math.round(v * 100)}%</b></div>`).join('');
  return { total, scenic, unpaved, boring };
}
