"""Hulpfuncties voor het opdelen in tegels. Moet gelijk lopen met js/core/tiles.js."""
import math

TILE_LAT = 0.09
TILE_LON = 0.15


def tile_key(lat, lon):
    return f"{math.floor(lat / TILE_LAT)}_{math.floor(lon / TILE_LON)}"


def tiles_for_bbox(s, w, n, e):
    """Alle tegelsleutels die een rechthoek raakt."""
    out = set()
    for i in range(math.floor(s / TILE_LAT), math.floor(n / TILE_LAT) + 1):
        for j in range(math.floor(w / TILE_LON), math.floor(e / TILE_LON) + 1):
            out.add(f"{i}_{j}")
    return out


def bbox(points):
    lats = [p[0] for p in points]
    lons = [p[1] for p in points]
    return min(lats), min(lons), max(lats), max(lons)


def _dist(p, a, b):
    # Afstand van p tot lijnstuk a-b, in graden (klein gebied, lon geschaald op 52°N).
    k = 0.616
    ax, ay, bx, by, px, py = a[1] * k, a[0], b[1] * k, b[0], p[1] * k, p[0]
    dx, dy = bx - ax, by - ay
    if dx == 0 and dy == 0:
        return math.hypot(px - ax, py - ay)
    t = max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)))
    return math.hypot(px - (ax + t * dx), py - (ay + t * dy))


def simplify(points, tol):
    """Douglas-Peucker; begin en eind blijven altijd staan."""
    if len(points) < 3:
        return list(points)
    keep = [False] * len(points)
    keep[0] = keep[-1] = True
    stack = [(0, len(points) - 1)]
    while stack:
        i, j = stack.pop()
        best, idx = 0.0, -1
        for k in range(i + 1, j):
            d = _dist(points[k], points[i], points[j])
            if d > best:
                best, idx = d, k
        if idx >= 0 and best > tol:
            keep[idx] = True
            stack.append((i, idx))
            stack.append((idx, j))
    return [p for p, k in zip(points, keep) if k]


def rounded(points, digits=5):
    return [{"lat": round(p[0], digits), "lon": round(p[1], digits)} for p in points]
