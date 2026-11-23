"""Build static scene from projected Overpass geometry, official guide and CSV."""

import json, sys, random
from collections import defaultdict
from pathlib import Path
from shapely.geometry import Point, Polygon, LineString
from shapely.ops import polygonize, unary_union
from guide import alignment, guide_surfaces
from facilities import attach_csv


def parts(g, kind):
    if g.is_empty:
        return []
    if g.geom_type == kind:
        return [g]
    return [part for item in getattr(g, "geoms", []) for part in parts(item, kind)]


def geometry(e):
    if "point" in e:
        return Point(e["point"])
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


def coord(pt):
    return [round(v, 1) for v in pt]


def ring(coords):
    return [coord(c) for c in coords]


def footprint(poly):
    return [ring(poly.exterior.coords), *[ring(h.coords) for h in poly.interiors]]


raw = json.load(sys.stdin)
features = {}
for item in raw["elements"]:
    geom = geometry(item)
    if geom is not None and not geom.is_empty:
        features[item["id"]] = (item["tags"], geom, item["type"])
boundary = features[6185423][1]
warp, report = alignment(features)
guide = guide_surfaces(warp, boundary)
zones = defaultdict(list)
buildings = []
pois = []
lines = []
venues = {
    75956855: ("kspodome", "KSPO DOME"),
    75956853: ("handball", "티켓링크 라이브 아레나"),
    75956846: ("hall", "올림픽홀"),
    75956852: ("art", "우리금융아트홀"),
    609827759: ("stage", "88호수 수변무대"),
}


def poi(id, kind, name, pos, source="osm", confidence="measured", en=None, aliases=()):
    pois.append(
        dict(
            id=id,
            kind=kind,
            name=dict(ko=name, en=en, aliases=list(aliases)),
            position=coord(pos),
            source=source,
            confidence=confidence,
        )
    )


region = boundary.buffer(22)
for i, (t, g, typ) in features.items():
    if t.get("railway") == "station" and t.get("name") in (
        "올림픽공원",
        "한성백제",
        "몽촌토성",
    ):
        poi(
            "station_" + str(i),
            "station",
            t["name"] + "역",
            g.centroid.coords[0],
            en=t.get("name:en"),
        )
    if not g.intersects(region):
        continue
    center = coord(g.centroid.coords[0])
    name = t.get("name")
    if "building" in t and g.centroid.within(region):
        for j, poly in enumerate(parts(g, "Polygon")):
            venue = venues.get(i)
            category = (
                "concert"
                if venue
                else "sports"
                if t.get("sport")
                else "facility"
                if name
                else "other"
            )
            height_source = "default"
            height = {"sports": 15, "concert": 20, "facility": 8, "other": 6}[category]
            if i == 609827759:
                height = 5
            for key, scale, reason in [
                ("building:levels", 3.5, "levels"),
                ("height", 1, "osm-height"),
            ]:
                try:
                    value = float(t.get(key, "").removesuffix(" m")) * scale
                    if value > 0:
                        height, height_source = value, reason
                except ValueError:
                    pass
            ident = (
                "venue_" + venue[0]
                if venue
                else f"osm_{typ}_{i}" + (f"_{j}" if j else "")
            )
            label = dict(
                ko=venue[1] if venue else name,
                en=t.get("name:en"),
                aliases=[name] if venue else [],
            )
            b = dict(
                id=ident,
                category=category,
                center=coord(poly.centroid.coords[0]),
                footprint=footprint(poly),
                height=height,
                heightSource=height_source,
                confidence="measured" if height_source == "osm-height" else "estimated",
                source="osm",
            )
            if name:
                b["name"] = label
            if venue:
                b["venueId"] = venue[0]
                poi(
                    ident,
                    "venue",
                    venue[1],
                    b["center"],
                    en=t.get("name:en"),
                    aliases=[name],
                )
            buildings.append(b)
    if t.get("natural") == "water":
        zones["water"].append(g.intersection(region))
    if t.get("place") == "square" or (
        t.get("highway") == "pedestrian" and g.geom_type == "Polygon"
    ):
        zones["plaza"].append(g.intersection(boundary))
    if t.get("highway") and g.geom_type == "LineString" and t.get("tunnel") != "yes":
        foot = t["highway"] in (
            "footway",
            "path",
            "steps",
            "pedestrian",
            "cycleway",
            "bridleway",
        )
        for segment in parts(g.intersection(region), "LineString"):
            lines.append(
                dict(
                    kind="footway" if foot else "road",
                    source="osm",
                    confidence="measured",
                    width=2.8 if foot else 7,
                    points=ring(segment.simplify(0.4).coords),
                )
            )
    if t.get("amenity") in ("toilets", "cafe") and g.centroid.within(boundary):
        poi(
            "amenity_" + str(i),
            "amenity",
            name or {"toilets": "공중화장실", "cafe": "카페"}[t["amenity"]],
            center,
        )
# Pair only the nearby station exits with the three mapped station centres.
stations = [p for p in pois if p["kind"] == "station"]
for i, (t, g, typ) in features.items():
    if t.get("railway") != "subway_entrance" or not t.get("ref"):
        continue
    station = min(stations, key=lambda p: g.distance(Point(p["position"])))
    if g.distance(Point(station["position"])) < 240:
        poi(
            "exit_" + str(i),
            "station",
            station["name"]["ko"] + " " + t["ref"] + "번 출구",
            g.coords[0],
        )


def osm_poi(id, kind, name, osm_id, aliases=()):
    poi(id, kind, name, features[osm_id][1].centroid.coords[0], aliases=aliases)


def guide_poi(id, kind, name, pdf, confidence="aligned", aliases=()):
    poi(id, kind, name, warp(pdf)[0], "guide-map", confidence, aliases=aliases)


# The agency parking diagram and the PDF share the illustrated base.
# Read the parking symbol at each agency-numbered sector in PDF points.
for code, pdf in {
    "P1A": (548,568), "P1B": (581,547), "P2": (619,500),
    "P4": (437,279), "P5": (574,368), "P6": (562,487),
    "P7": (490,539), "P8": (211,617), "P9": (129,578),
    "P10": (106,504), "P11": (675,465),
}.items():
    guide_poi("parking_"+code,"parking",code+" 주차장",pdf)
for name, xy in [
    ("북1문", (278, 218)),
    ("북2문", (437, 215)),
    ("동1문", (734, 408)),
    ("동2문", (734, 453)),
    ("남1문", (712, 655)),
    ("남2문", (500, 657)),
    ("남3문", (353, 657)),
    ("남4문", (249, 657)),
    ("서1문", (76, 566)),
    ("서2문", (76, 490)),
]:
    guide_poi("gate_" + name, "gate", name, xy)
osm_poi("gate_peace", "gate", "세계평화의문", 16563734)
osm_poi("lawn_tree", "lawn", "나홀로나무", 3739451104)
for name, xy in [
    ("피크닉장", (258, 290)),
    ("가족놀이동산", (299, 401)),
    ("지구촌공원", (387, 609)),
    ("88잔디마당", (463, 422)),
]:
    guide_poi(
        "lawn_" + name,
        "lawn",
        name,
        xy,
        aliases=["88마당"] if name == "88잔디마당" else [],
    )
for id, name, i in [
    ("peace", "평화의광장", 473971980),
    ("lake", "88호수", 222074696),
    ("moat", "몽촌해자", 6968154),
]:
    g = features[i][1]
    poi("landmark_" + id, "plaza", name, g.representative_point().coords[0])
guide_poi("landmark_fort", "plaza", "몽촌토성", (300, 520))

water = unary_union(zones["water"])
# Guide path fill is a backing shape under green parcels; remove visible foreground.
guide["path"] = guide["path"].difference(
    unary_union([guide["grass"], guide["water"], water])
)
guide["plaza"] = guide["plaza"].difference(
    unary_union([guide["grass"], guide["path"], water])
)
layers = []


def layer(kind, source, g):
    polys = [p for p in parts(g, "Polygon") if p.area > 2]
    if polys:
        layers.append(
            dict(
                kind=kind,
                source=source,
                confidence="aligned" if source == "guide-map" else "measured",
                polygons=[ring(p.exterior.coords) for p in polys],
                holes=[[ring(h.coords) for h in p.interiors] for p in polys],
            )
        )


layer("ground", "osm", boundary)
for k in ("grass", "plaza", "path"):
    layer(k, "guide-map", guide[k])
layer("plaza", "osm", unary_union(zones["plaza"]))
layer("water", "osm", water)
# Decorative trees use a deterministic seed and stand clear of buildings, water and paths.
exclude = [
    water.buffer(5),
    *[LineString(line["points"]).buffer(line["width"] / 2 + 4) for line in lines],
    *[Polygon(b["footprint"][0]).buffer(5) for b in buildings],
]
canopy = guide["grass"].buffer(-4).difference(unary_union(exclude))
a, b, c, d = boundary.bounds
rng = random.Random(88)
trees = []
for _ in range(4400):
    point = Point(rng.uniform(a, c), rng.uniform(b, d))
    if canopy.contains(point):
        trees.append(coord(point.coords[0]))
    if len(trees) == 530:
        break
park = dict(
    version=1,
    origin=raw["origin"],
    bounds=dict(minX=a, minZ=b, maxX=c, maxZ=d),
    boundary=ring(boundary.exterior.coords),
    boundarySource="osm",
    boundaryConfidence="measured",
    layers=layers,
    lines=lines,
    buildings=buildings,
    pois=pois,
    decorativeTrees=dict(points=trees, source="manual", confidence="estimated"),
    alignment=report,
    generatedAt=raw["timestamp"],
)
for file, data in [("facilities", attach_csv(pois)), ("park", park)]:
    Path(f"public/data/{file}.json").write_text(
        json.dumps(data, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
    )
print(len(buildings), "buildings,", len(lines), "lines,", len(pois), "POIs", report)
