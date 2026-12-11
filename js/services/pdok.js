// Adressen zoeken via de PDOK Locatieserver (alleen Nederland).
const BASE = 'https://api.pdok.nl/bzk/locatieserver/search/v3_1/free';

/** @returns {Promise<{label:string, lat:number, lon:number}[]>} */
export async function searchAddress(q) {
  if (!q || q.trim().length < 3) return [];
  const url = `${BASE}?q=${encodeURIComponent(q.trim())}&rows=5&fl=weergavenaam,centroide_ll&fq=${encodeURIComponent('type:(adres OR weg OR woonplaats OR postcode)')}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`PDOK gaf fout ${res.status}`);
  const data = await res.json();
  return (data.response?.docs ?? []).map((d) => {
    const m = /POINT\(([-\d.]+) ([-\d.]+)\)/.exec(d.centroide_ll ?? '');
    return m ? { label: d.weergavenaam, lon: Number(m[1]), lat: Number(m[2]) } : null;
  }).filter(Boolean);
}
