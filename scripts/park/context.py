"""Surrounding city context (outside the park) for the aerial map.

Reads the same projected Overpass payload as assemble.py on stdin and writes
public/data/context.json: building blocks, the road network as filled ribbons,
water outside the park and other green spaces. Everything is OSM; heights fall
back to levels × 3.2 m, then a per-type default (marked estimated).
"""

import json
import sys
from pathlib import Path

from shapely.geometry import LineString, Polygon, box
from shapely.ops import polygonize, unary_union

PARK_ID = 6185423
# Ribbon widths in metres by OSM highway class (visual estimates).
ROAD_WIDTH = {
    "trunk": 30,
    "primary": 26,
    "secondary": 20,
    "tertiary": 14,
    "trunk_link": 9,
    "primary_link": 9,
    "secondary_link": 8,
    "tertiary_link": 8,
    "residential": 7,
    "living_street": 6,
    "unclassified": 7,
    "service": 5,
}
DEFAULT_HEIGHT = {
    "apartments": 45,
    "commercial": 14,
    "retail": 10,
    "office": 24,
    "school": 15,
    "university": 18,
    "hospital": 24,
    "church": 14,
    "house": 7,
    "detached": 7,
    "residential": 12,
    "garage": 4,
    "roof": 4,
}


def geometry(e):
    if e["type"] == "relation" and e.get("tags", {}).get("type") == "multipolygon":
        def rings(role):
            lines = [
                LineString(m["geometry"])
                for m in e["members"]
                if m.get("role") == role and m.get("geometry") and all(m["geometry"])
            ]
            return unary_union(list(polygonize(lines)))

        return rings("outer").difference(rings("inner"))
    pts = e.get("geometry")
    if not pts or len(pts) < 2 or not all(pts):
        return None
    if pts[0] == pts[-1] and len(pts) > 3:
        return Polygon(pts).buffer(0)
    return LineString(pts)


def polys(g):
    if g.is_empty:
        return []
    if g.geom_type == "Polygon":
        return [g]
    return [p for part in getattr(g, "geoms", []) for p in polys(part)]


def rnd(coords):
    return [[round(x, 1), round(z, 1)] for x, z in coords]


def pack(g, tolerance=0.6):
    out = []
    for p in polys(g.simplify(tolerance)):
        if p.area < 4:
            continue
        out.append([rnd(p.exterior.coords), *[rnd(h.coords) for h in p.interiors]])
    return out


def height_of(t):
    for key, scale in (("height", 1), ("building:levels", 3.2)):
        try:
            v = float(str(t.get(key, "")).removesuffix(" m")) * scale
            if v > 0:
                return round(v, 1), "measured" if key == "height" else "levels"
        except ValueError:
            pass
    return DEFAULT_HEIGHT.get(t.get("building"), 9), "default"


raw = json.load(sys.stdin)
features = []
park = None
for e in raw["elements"]:
    g = geometry(e) if e["type"] != "node" else None
    if g is None or g.is_empty:
        continue
    if e["id"] == PARK_ID:
        park = g
    features.append((e.get("tags", {}), g))
assert park is not None
# Keep a frame around the park inside the downloaded bounding box.
xs, zs = [], []
for _, g in features:
    a, b, c, d = g.bounds
    xs += [a, c]
    zs += [b, d]
frame = box(min(xs) + 40, min(zs) + 40, max(xs) - 40, max(zs) - 40)
outside = frame.difference(park.buffer(1))

buildings, roads, water, green = [], [], [], []
for t, g in features:
    if "building" in t and g.geom_type in ("Polygon", "MultiPolygon"):
        if park.contains(g.centroid) or not frame.contains(g.centroid):
            continue
        h, src = height_of(t)
        for p in polys(g.simplify(0.4)):
            if p.area < 12:
                continue
            buildings.append(
                dict(
                    footprint=[rnd(p.exterior.coords)],
                    height=h,
                    heightSource=src,
                )
            )
    hw = t.get("highway")
    if hw in ROAD_WIDTH and g.geom_type == "LineString" and t.get("tunnel") != "yes":
        roads.append(g.buffer(ROAD_WIDTH[hw] / 2, cap_style="round", join_style="round"))
    if t.get("natural") == "water" or t.get("waterway") in ("riverbank",):
        if g.geom_type in ("Polygon", "MultiPolygon"):
            water.append(g)
    if t.get("waterway") in ("river", "stream") and g.geom_type == "LineString":
        water.append(g.buffer(9 if t["waterway"] == "river" else 4))
    if (
        t.get("leisure") in ("park", "pitch", "garden", "playground", "sports_centre")
        or t.get("landuse") in ("grass", "forest", "recreation_ground")
        or t.get("natural") in ("wood", "scrub")
    ) and g.geom_type in ("Polygon", "MultiPolygon"):
        if t.get("leisure") == "park" and g.area > 1e6:
            continue  # The Olympic Park itself.
        green.append(g)

road_area = unary_union(roads).intersection(outside)
water_area = unary_union(water).intersection(outside)
green_area = unary_union(green).intersection(outside).difference(road_area)
out = dict(
    version=1,
    source="osm",
    frame=rnd(frame.exterior.coords),
    # City ground with the park cut out (the park terrain dips below the city plane).
    ground=pack(outside, 0.3),
    buildings=buildings,
    roads=pack(road_area),
    water=pack(water_area),
    green=pack(green_area),
    generatedAt=raw["timestamp"],
)
Path("public/data/context.json").write_text(
    json.dumps(out, ensure_ascii=False, separators=(",", ":"))
)
print(
    "context:",
    len(buildings),
    "buildings,",
    len(out["roads"]),
    "road polygons,",
    len(out["water"]),
    "water,",
    len(out["green"]),
    "green",
)
