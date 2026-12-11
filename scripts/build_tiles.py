"""Bouwt de kaarttegels voor de site uit een OPL-bestand.

Gebruik (zie .github/workflows/pages.yml):
    osmium tags-filter ... | osmium add-locations-to-ways | osmium cat -f opl  ->  nl.opl
    python scripts/build_tiles.py nl.opl site/data

Per tegel komt er een JSON-lijst met elementen in dezelfde vorm als Overpass `out geom`,
zodat de site precies dezelfde code gebruikt als bij live ophalen.
"""
import datetime
import json
import os
import re
import sys

from tiling import tile_key, tiles_for_bbox, bbox, simplify, rounded

RCN_KEEP = ("highway", "surface", "tracktype", "name", "ref")
# Gelijk aan classify() in js/core/scores.js.
AREA = {
    ("landuse", "forest"), ("landuse", "industrial"),
    ("natural", "wood"), ("natural", "heath"), ("natural", "scrub"), ("natural", "wetland"), ("natural", "water"),
    ("leisure", "park"), ("leisure", "nature_reserve"),
    ("waterway", "river"), ("waterway", "canal"),
    ("highway", "primary"), ("highway", "secondary"), ("highway", "trunk"),
}
AREA_TOL = 0.00008  # ~8 m: ruim genoeg voor "ligt dit in het bos"

_ESC = re.compile(r"%([0-9a-fA-F]+)%")
_WAYNODE = re.compile(r"n(-?\d+)(?:x([-\d.]*)y([-\d.]*))?")


def _unescape(s):
    return _ESC.sub(lambda m: chr(int(m.group(1), 16)), s)


def _tags(s):
    out = {}
    if not s:
        return out
    for kv in s.split(","):
        k, _, v = kv.partition("=")
        out[_unescape(k)] = _unescape(v)
    return out


def parse_line(line):
    """Eén OPL-regel -> (soort, id, tags, extra).

    extra is (lat, lon) voor een node, [(id, lat, lon)] voor een way
    (lat/lon None zonder locatie) en [(soort, ref, rol)] voor een relatie.
    """
    parts = line.rstrip("\n").split(" ")
    kind, oid = parts[0][0], int(parts[0][1:])
    fields = {p[0]: p[1:] for p in parts[1:] if p}
    tags = _tags(fields.get("T", ""))
    if kind == "n":
        x, y = fields.get("x", ""), fields.get("y", "")
        return kind, oid, tags, ((float(y), float(x)) if x and y else None)
    if kind == "w":
        nodes = []
        for m in _WAYNODE.finditer(fields.get("N", "")):
            x, y = m.group(2), m.group(3)
            nodes.append((int(m.group(1)), float(y) if y else None, float(x) if x else None))
        return kind, oid, tags, nodes
    members = []
    for item in filter(None, fields.get("M", "").split(",")):
        ref, _, role = item[1:].partition("@")
        members.append((item[0], int(ref), _unescape(role)))
    return kind, oid, tags, members


def area_tags(tags):
    return {k: v for k, v in tags.items() if (k, v) in AREA}


def build(src, out_dir):
    # Ronde 1: relaties (die staan in OSM-bestanden achteraan).
    rcn_ways, mp, mp_ways = set(), {}, set()
    rcn_rels = 0
    with open(src, encoding="utf-8") as f:
        for line in f:
            if line[0] != "r":
                continue
            _, rid, tags, members = parse_line(line)
            if tags.get("network") == "rcn":
                rcn_rels += 1
                rcn_ways.update(ref for t, ref, _ in members if t == "w")
            elif tags.get("type") == "multipolygon" and area_tags(tags):
                outer = [ref for t, ref, role in members if t == "w" and role != "inner"]
                mp[rid] = (area_tags(tags), outer)
                mp_ways.update(outer)

    # Ronde 2: knooppunten en wegen.
    knoop, rcn, areas, mp_geom = {}, {}, {}, {}
    no_loc = 0
    with open(src, encoding="utf-8") as f:
        for line in f:
            if line[0] == "n":
                _, nid, tags, loc = parse_line(line)
                if "rcn_ref" in tags and loc:
                    knoop[nid] = (loc[0], loc[1], tags["rcn_ref"])
            elif line[0] == "w":
                _, wid, tags, nodes = parse_line(line)
                if len(nodes) < 2:
                    continue
                if any(n[1] is None for n in nodes):
                    no_loc += 1
                    continue
                pts = [(n[1], n[2]) for n in nodes]
                if wid in rcn_ways:
                    rcn[wid] = ({k: tags[k] for k in RCN_KEEP if k in tags}, [n[0] for n in nodes], pts)
                elif area_tags(tags):
                    areas[wid] = (area_tags(tags), simplify(pts, AREA_TOL))
                if wid in mp_ways:
                    mp_geom[wid] = simplify(pts, AREA_TOL)

    tiles = {}

    def add(keys, el):
        for k in keys:
            tiles.setdefault(k, {"els": [], "rcn": [], "knoop": set()})["els"].append(el)

    for wid, (tags, node_ids, pts) in rcn.items():
        keys = tiles_for_bbox(*bbox(pts))
        add(keys, {"type": "way", "id": wid, "tags": tags, "nodes": node_ids, "geometry": rounded(pts)})
        on_way = [n for n in node_ids if n in knoop]
        for k in keys:
            tiles[k]["rcn"].append(wid)
            tiles[k]["knoop"].update(on_way)
    for nid, (lat, lon, _) in knoop.items():
        tiles.setdefault(tile_key(lat, lon), {"els": [], "rcn": [], "knoop": set()})["knoop"].add(nid)
    for wid, (tags, pts) in areas.items():
        add(tiles_for_bbox(*bbox(pts)), {"type": "way", "id": wid, "tags": tags, "geometry": rounded(pts)})
    for rid, (tags, outer) in mp.items():
        geoms = [mp_geom[w] for w in outer if w in mp_geom]
        if not geoms:
            continue
        keys = tiles_for_bbox(*bbox([p for g in geoms for p in g]))
        members = [{"type": "way", "ref": w, "role": "outer", "geometry": rounded(mp_geom[w])} for w in outer if w in mp_geom]
        add(keys, {"type": "relation", "id": rid, "tags": tags, "members": members})

    os.makedirs(os.path.join(out_dir, "tiles"), exist_ok=True)
    written = []
    for key, t in tiles.items():
        if not t["rcn"] and not t["knoop"]:
            continue  # alleen bos of water, geen fietsnetwerk: niet nodig
        i, j = (int(x) for x in key.split("_"))
        els = [{"type": "node", "id": n, "lat": round(knoop[n][0], 6), "lon": round(knoop[n][1], 6),
                "tags": {"rcn_ref": knoop[n][2]}} for n in sorted(t["knoop"])]
        els += t["els"]
        # Eén kunstmatige relatie per tegel, met een eigen id: bij het samenvoegen van tegels
        # houdt de site per id maar één kopie over, en dan mogen er geen wegen wegvallen.
        els.append({"type": "relation", "id": -(i * 10000 + j) - 1, "tags": {"type": "route", "network": "rcn"},
                    "members": [{"type": "way", "ref": w, "role": ""} for w in sorted(t["rcn"])]})
        with open(os.path.join(out_dir, "tiles", f"{key}.json"), "w", encoding="utf-8") as f:
            json.dump(els, f, separators=(",", ":"), ensure_ascii=False)
        written.append(key)

    stats = {"built": datetime.date.today().isoformat(), "tiles": sorted(written),
             "knooppunten": len(knoop), "verbindingswegen": len(rcn),
             "rcn_relaties": rcn_rels, "zonder_locatie": no_loc}
    with open(os.path.join(out_dir, "index.json"), "w", encoding="utf-8") as f:
        json.dump(stats, f, separators=(",", ":"))
    return stats


if __name__ == "__main__":
    s = build(sys.argv[1], sys.argv[2])
    print(f"{len(s['tiles'])} tegels, {s['knooppunten']} knooppunten, {s['verbindingswegen']} wegen")
    print(f"relaties: {s['rcn_relaties']} knooppuntenroutes, wegen overgeslagen zonder coördinaten: {s['zonder_locatie']}")
    # Zonder wegen kan de site geen route maken: dan liever niet publiceren (de vorige versie blijft staan).
    if s["verbindingswegen"] < 1000:
        sys.exit("Te weinig verbindingswegen gevonden; tegels worden niet gepubliceerd.")
