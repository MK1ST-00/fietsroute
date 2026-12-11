import unittest

from tiling import tile_key, tiles_for_bbox, simplify, rounded


class TilingTest(unittest.TestCase):
    def test_tile_key_matches_site(self):
        # zelfde sleutel als js/core/tiles.js: floor(lat/0.09)_floor(lon/0.15)
        self.assertEqual(tile_key(52.0894, 5.1101), "578_34")
        self.assertEqual(tile_key(52.0, 5.0), "577_33")

    def test_tiles_for_bbox_covers_corners(self):
        keys = tiles_for_bbox(52.08, 5.10, 52.20, 5.40)
        for lat, lon in [(52.08, 5.10), (52.20, 5.40), (52.08, 5.40), (52.20, 5.10)]:
            self.assertIn(tile_key(lat, lon), keys)

    def test_simplify_keeps_ends_and_drops_straight_points(self):
        line = [(52.0, 5.0 + i * 0.001) for i in range(11)]
        out = simplify(line, 0.00005)
        self.assertEqual(out, [line[0], line[-1]])

    def test_simplify_keeps_corners(self):
        line = [(52.0, 5.0), (52.0, 5.01), (52.01, 5.01)]
        self.assertEqual(simplify(line, 0.00005), line)

    def test_rounded(self):
        self.assertEqual(rounded([(52.1234567, 5.7654321)], 5), [{"lat": 52.12346, "lon": 5.76543}])


if __name__ == "__main__":
    unittest.main()
