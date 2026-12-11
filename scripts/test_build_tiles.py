import json
import os
import tempfile
import unittest

from build_tiles import parse_line, build

# Klein stukje kaart in OPL-vorm (zoals `osmium cat -f opl` na add-locations-to-ways).
# Knooppunt 1 in tegel 578_34, knooppunt 2 in de buurtegel 578_35 (grens lon 5.25).
OPL = """\
n1 Trcn_ref=12 x5.2400000 y52.0500000
n2 Trcn_ref=34 x5.2600000 y52.0500000
n9 Tbarrier=gate x5.2500000 y52.0500000
w10 Thighway=cycleway,surface=asphalt,name=Lage%20%weg Nn1x5.2400000y52.0500000,n3x5.2500000y52.0500000,n2x5.2600000y52.0500000
w11 Tlanduse=forest Nn4x5.2410000y52.0510000,n5x5.2420000y52.0510000,n6x5.2420000y52.0520000,n4x5.2410000y52.0510000
w12 Nn7x5.2430000y52.0530000,n8x5.2440000y52.0530000,n13x5.2440000y52.0540000,n7x5.2430000y52.0530000
w14 Thighway=residential Nn20x5.0000000y52.0000000
r20 Ttype=route,route=bicycle,network=rcn Mw10@
r21 Ttype=multipolygon,natural=wood Mw12@outer
"""


class ParseTest(unittest.TestCase):
    def test_node(self):
        kind, oid, tags, extra = parse_line("n1 Trcn_ref=12 x5.24 y52.05")
        self.assertEqual((kind, oid, tags), ("n", 1, {"rcn_ref": "12"}))
        self.assertEqual(extra, (52.05, 5.24))

    def test_escapes(self):
        _, _, tags, _ = parse_line("w10 Tname=Lage%20%weg%2c%x,surface=asphalt Nn1x5y52,n2x6y53")
        self.assertEqual(tags["name"], "Lage weg,x")

    def test_way_nodes(self):
        _, _, _, nodes = parse_line("w10 T Nn1x5.1y52.2,n2x5.3y52.4")
        self.assertEqual(nodes, [(1, 52.2, 5.1), (2, 52.4, 5.3)])

    def test_relation_members(self):
        _, _, tags, members = parse_line("r20 Tnetwork=rcn Mw10@,w11@outer,n5@")
        self.assertEqual(tags, {"network": "rcn"})
        self.assertEqual(members, [("w", 10, ""), ("w", 11, "outer"), ("n", 5, "")])


class BuildTest(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp()
        src = os.path.join(self.dir, "in.opl")
        with open(src, "w", encoding="utf-8") as f:
            f.write(OPL)
        self.out = os.path.join(self.dir, "out")
        self.stats = build(src, self.out)

    def tile(self, key):
        with open(os.path.join(self.out, "tiles", f"{key}.json"), encoding="utf-8") as f:
            return json.load(f)

    def test_rcn_way_in_both_tiles_with_its_knooppunten(self):
        for key in ("578_34", "578_35"):
            els = self.tile(key)
            way = next(e for e in els if e["type"] == "way" and e["id"] == 10)
            self.assertEqual(way["nodes"], [1, 3, 2])
            self.assertEqual(len(way["geometry"]), 3)
            self.assertEqual(way["tags"]["name"], "Lage weg")
            refs = {e["tags"]["rcn_ref"] for e in els if e["type"] == "node"}
            self.assertEqual(refs, {"12", "34"})
            rel = next(e for e in els if e["type"] == "relation" and e["tags"].get("network") == "rcn")
            self.assertIn({"type": "way", "ref": 10, "role": ""}, rel["members"])

    def test_rcn_relation_ids_unique_per_tile(self):
        a = next(e for e in self.tile("578_34") if e["type"] == "relation" and e["tags"].get("network") == "rcn")
        b = next(e for e in self.tile("578_35") if e["type"] == "relation" and e["tags"].get("network") == "rcn")
        self.assertNotEqual(a["id"], b["id"])

    def test_areas(self):
        els = self.tile("578_34")
        forest = next(e for e in els if e["type"] == "way" and e["id"] == 11)
        self.assertEqual(forest["tags"], {"landuse": "forest"})
        self.assertEqual(forest["geometry"][0], forest["geometry"][-1])
        mp = next(e for e in els if e["type"] == "relation" and e["id"] == 21)
        self.assertEqual(mp["tags"]["natural"], "wood")
        self.assertEqual(mp["members"][0]["role"], "outer")
        self.assertEqual(len(mp["members"][0]["geometry"]), 4)

    def test_irrelevant_ways_dropped(self):
        ids = {(e["type"], e["id"]) for e in self.tile("578_34")}
        self.assertNotIn(("way", 14), ids)
        self.assertNotIn(("node", 9), ids)

    def test_index(self):
        with open(os.path.join(self.out, "index.json"), encoding="utf-8") as f:
            idx = json.load(f)
        self.assertEqual(sorted(idx["tiles"]), ["578_34", "578_35"])
        self.assertEqual(self.stats["knooppunten"], 2)
        self.assertEqual(self.stats["rcn_relaties"], 1)
        self.assertEqual(self.stats["zonder_locatie"], 0)


if __name__ == "__main__":
    unittest.main()
