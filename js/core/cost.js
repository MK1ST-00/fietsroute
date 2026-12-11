// Voorkeuren → kosten per verbinding. Puur.

/** @type {{surface:'paved'|'any'|'unpaved', avoidBoring:boolean, avoidMonotony:boolean, preferScenic:boolean, via:number[], avoid:number[]}} */
export const DEFAULT_PREFS = Object.freeze({
  surface: 'any',
  avoidBoring: true,
  avoidMonotony: true,
  preferScenic: true,
  via: [],
  avoid: [],
});

const clamp = (x) => Math.max(0, Math.min(2, Number(x) || 0));
const PAVED_MAX_UNPAVED = 0.2;   // "alleen verhard": hooguit 20% onverhard
const MONOTONY_FREE_M = 5000;    // tot 5 km langs dezelfde weg is gratis
const MONOTONY_STRENGTH = 0.25;  // hoe snel de straf groeit na de drempel

/**
 * Kosten van een verbinding in "gevoelde meters".
 * @param {object} edge   verbinding met length, unpaved, boring, scenic (0..1)
 * @param {object} prefs  voorkeuren (zie DEFAULT_PREFS)
 * @param {number} weight 0..1: hoe sterk de zachte voorkeuren meetellen
 * @returns {number} kosten, of Infinity als de verbinding verboden is
 */
export function edgeCost(edge, prefs, weight) {
  // Harde eisen: gelden altijd, ongeacht weight.
  if (prefs.avoid?.includes(edge.a) || prefs.avoid?.includes(edge.b)) return Infinity;
  if (prefs.surface === 'paved' && edge.unpaved > PAVED_MAX_UNPAVED) return Infinity;

  // Zachte voorkeuren: één vermenigvuldiger. 1 = neutraal, <1 = aantrekkelijk,
  // >1 = liever niet. Moet altijd > 0 blijven.
  let factor = 1;

  // Startwaarden; vermenigvuldigen houdt de factor vanzelf positief.
  // Sterktes 0..2 (schuifjes); 1 = de standaard hieronder.
  const s = clamp(prefs.scenicStrength ?? 1), b = clamp(prefs.boringStrength ?? 1), u = clamp(prefs.unpavedStrength ?? 1);
  if (prefs.preferScenic) factor *= 1 - 0.4 * s * edge.scenic;        // 100% mooi voelt 40% korter
  if (prefs.avoidBoring) factor *= 1 + 0.6 * b * edge.boring;         // 100% saai voelt 60% langer
  if (prefs.surface === 'unpaved') factor *= 1 - 0.3 * u * edge.unpaved; // bospaden voelen 30% korter

  return edge.length * (1 + weight * (factor - 1));
}

/**
 * Extra kosten (m) voor `addMeters` rijden langs dezelfde weg, als je er al
 * `runMeters` op zit. Tot de drempel gratis, daarna kwadratisch groeiend.
 */
export function monotonyPenalty(runMeters, addMeters) {
  const cumulative = (x) => (x <= MONOTONY_FREE_M ? 0 : (MONOTONY_STRENGTH * (x - MONOTONY_FREE_M) ** 2) / 1000);
  return cumulative(runMeters + addMeters) - cumulative(runMeters);
}
