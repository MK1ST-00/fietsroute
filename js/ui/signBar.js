// De route als rij bordjes met afstanden en een korte uitleg per stuk.
import { polylineLength } from '../core/geo.js';
import { category } from './profile.js';

export const km = (m) => (m >= 1000 ? `${(m / 1000).toFixed(1).replace('.', ',')} km` : `${Math.round(m / 10) * 10} m`);

function explain(part) {
  const tags = [];
  if (part.scenic > 0.5) tags.push('<span class="tag scenic">mooi</span>');
  if (part.unpaved > 0.5) tags.push('<span class="tag unpaved">onverhard</span>');
  if (part.boring > 0.5) tags.push('<span class="tag boring">saai</span>');
  if (part.road) tags.push(`<span class="tag">${escapeHtml(part.road)}</span>`);
  return tags.join('');
}

export function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/**
 * @param {HTMLElement} el
 * @param {{legs:object[], signs:object[], parts:object[]}} route
 * @param {(idx:number) => void} onSignClick
 */
export function renderSignBar(el, route, onSignClick) {
  const approach = route.legs.find((l) => l.kind === 'approach');
  const exit = route.legs.find((l) => l.kind === 'exit');
  const html = [];
  if (approach) {
    html.push('<div class="sb-row"><span class="sign sm start">A</span> <span>Start</span></div>');
    html.push(`<div class="sb-leg dashed"><b>${km(polylineLength(approach.coords))}</b> naar het eerste bordje</div>`);
  }
  route.signs.forEach((s, i) => {
    html.push(`<div class="sb-row"><button class="sign" data-idx="${i}" aria-label="Bordje ${escapeHtml(s.ref)}, toon op de kaart">${escapeHtml(s.ref)}</button></div>`);
    const part = route.parts[i];
    if (part) html.push(`<div class="sb-leg ${category(part)}"><b>${km(part.length)}</b> ${explain(part)}</div>`);
  });
  if (exit) {
    html.push(`<div class="sb-leg dashed"><b>${km(polylineLength(exit.coords))}</b> naar je bestemming</div>`);
    html.push('<div class="sb-row"><span class="sign sm end">B</span> <span>Bestemming</span></div>');
  }
  el.innerHTML = html.join('');
  el.querySelectorAll('button.sign[data-idx]').forEach((s) => s.addEventListener('click', () => onSignClick(Number(s.dataset.idx))));
}
