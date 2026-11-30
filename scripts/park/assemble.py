"""Build static scene from projected Overpass geometry, official guide and CSV."""

import json, sys, random
from collections import defaultdict
from pathlib import Path
from shapely.geometry import Point, Polygon, LineString
from shapely.ops import polygonize, substring, unary_union
from guide import alignment, guide_surfaces
from facilities import attach_csv
from relief import bake
from landscape import mapped_details
from tennis import tennis_layout
from parking_layout import parking_layout
import math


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


RENAMED = {
    75956850: "서울백제어린이박물관",  # OSM: 몽촌역사관
    76425931: "국립스포츠박물관",  # OSM: 서울올림픽기념관
    16563734: "세계평화의문",  # OSM: 올림픽공원 세계평화의문
}
VENUE_ENGLISH = {75956853: "ticketLINK Live Arena"}
# Buildings that are the same place as a POI below share its id, so the map shows
# one label and one place card for them.
BUILDING_POI_IDS = {16563734: "gate_peace"}
# Display names follow the park guide or the tenant at each mapped footprint.
BUILDING_LABELS = {
    75542627: "투썸플레이스 (평화의 광장)",
    75542630: "올림픽공원프라자",
    75542631: "세븐일레븐 (평화의 광장)",
    75956856: "올림픽수영장",
    75956848: "실내테니스장",
    8679966: "올림픽테니스경기장",
    76425868: "백제집자리전시관·움집터전시관",
    76425872: "서울역사편찬원",
    76425878: "국민체력센터",
    76425881: "송도불고기·제일제면소",
    76425916: "시설지원센터",
}
STATION_LINES = {"올림픽공원": [5, 9], "몽촌토성": [8], "한성백제": [9]}
region = boundary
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
        pois[-1]["subwayLines"] = STATION_LINES[t["name"]]
    if not g.intersects(region):
        continue
    center = coord(g.centroid.coords[0])
    name = BUILDING_LABELS.get(i, t.get("name"))
    # OSM still carries the pre-renovation names; current names follow the
    # agency site and the Naver map labels at the same footprint (2026-11).
    renamed = RENAMED.get(i)
    if renamed:
        name = renamed
    if i == 9229376:
        # Stadium building with an inner ring under the named velodrome area.
        name = features[75956859][0]["name"]
    if i == 474102189:
        zones["plaza"].append(g)  # paved circle at 88 Lawn, traversable in both views
    elif "building" in t and g.centroid.within(region):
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
                else BUILDING_POI_IDS.get(i, f"osm_{typ}_{i}")
                + (f"_{j}" if j else "")
            )
            label = dict(
                ko=venue[1] if venue else name,
                en=None if renamed else VENUE_ENGLISH.get(i, t.get("name:en")),
                aliases=[t["name"]] if i in BUILDING_POI_IDS and renamed else [],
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
            landmark_model = {
                16563734: "peace-gate",
                9229376: "velodrome",
                75956856: "swimming",
            }.get(i)
            if landmark_model:
                b["modelUrl"] = "/models/park/" + landmark_model + ".glb"
            if i == 9229376:
                b.update(height=15, category="sports")
            if name:
                b["name"] = label
            if venue:
                b["venueId"] = venue[0]
                b["modelUrl"] = "/models/park/" + venue[0] + ".glb"
                poi(
                    ident,
                    "venue",
                    venue[1],
                    b["center"],
                    en=label["en"],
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
        if i == 474088362:
            # East of 나홀로나무 this way loops back north from the diagonal trail
            # across the open lawn. The Naver map and the aerial view show only
            # grass there (2026-11-26), so keep the diagonal part alone.
            g = substring(g, 0, g.project(Point(-598.4, -278.2)))
        for segment in parts(g.intersection(region), "LineString"):
            lines.append(
                dict(
                    kind="footway" if foot else "road",
                    source="osm",
                    confidence="measured",
                    width=2.8 if foot else 7,
                    points=ring(segment.simplify(0.4).coords),
                    # Resolved against the water below once it is merged.
                    _bridge=t.get("bridge", "no") != "no",
                )
            )
    if t.get("amenity") in ("toilets", "cafe") and g.centroid.within(boundary):
        poi(
            "amenity_" + str(i),
            "amenity",
            name or {"toilets": "화장실", "cafe": "카페"}[t["amenity"]],
            center,
            aliases=["공중화장실"] if t["amenity"] == "toilets" and not name else (),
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
        pois[-1].update(stationId=station["id"], subwayLines=station["subwayLines"])


def osm_poi(id, kind, name, osm_id, aliases=()):
    poi(id, kind, name, features[osm_id][1].centroid.coords[0], aliases=aliases)


def guide_poi(id, kind, name, pdf, confidence="aligned", aliases=()):
    poi(id, kind, name, warp(pdf)[0], "guide-map", confidence, aliases=aliases)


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
osm_poi(BUILDING_POI_IDS[16563734], "gate", "세계평화의문", 16563734)
osm_poi("lawn_tree", "lawn", "나홀로나무", 3739451104)
for id, name, xy in [
    ("lawn_피크닉장", "피크닉장", (258, 290)),
    ("lawn_가족놀이동산", "가족놀이동산", (299, 401)),
    ("lawn_지구촌공원", "지구촌공원", (387, 609)),
    ("lawn_88잔디마당", "88마당", (463, 422)),
]:
    guide_poi(id, "lawn", name, xy)
for id, name, i in [
    ("peace", "평화의 광장", 473971980),
    ("lake", "88호수", 222074696),
    ("moat", "몽촌해자", 6968154),
]:
    g = features[i][1]
    poi("landmark_" + id, "plaza", name, g.representative_point().coords[0])
guide_poi("landmark_fort", "plaza", "몽촌토성", (300, 520))
# 안내도 범례의 문화역사존 장소. 번호 표식과 화단 중심을 판독했다(2026-11-27).
for id, name, xy in [
    ("rose", "장미광장", (697, 622)),
    ("flower", "들꽃마루", (620, 639)),
    ("sculpture", "조각공원", (354, 625)),
    ("fountain", "음악분수", (258, 540)),
]:
    guide_poi("landmark_" + id, "plaza", name, xy)
# 장소 카드가 있는 박물관·미술관은 건물과 같은 id로 라벨을 단다(공연장과 같은 방식).
for id, name, i, aliases in [
    ("osm_way_415026027", "한성백제박물관", 415026027, ()),
    ("osm_way_75956850", "서울백제어린이박물관", 75956850, ()),
    ("osm_relation_6185424", "소마미술관", 6185424, ("SOMA",)),
]:
    osm_poi(id, "plaza", name, i, aliases=aliases)

water = unary_union(zones["water"])
# Bridges over water are drawn as raised decks (Bridges.tsx); draped on the terrain
# they sank under the water surface and the crossing looked cut. Bridges over dry
# ground (overpasses, boardwalks) stay on the terrain.
for line in lines:
    if line.pop("_bridge") and LineString(line["points"]).intersects(water):
        line["bridge"] = True
# 성내천 footbridge between the inner trail and the east-bank trail, north of the
# 서울체육중 grounds. OSM has no way here; the Naver general map and satellite view
# (2026-11-26) both show it. Ends are read from the map (about ±5 m) and snapped
# onto the two mapped trails.
foot_trails = [LineString(l["points"]) for l in lines if l["kind"] == "footway"]


def on_trail(x, z):
    p = Point(x, z)
    trail = min(foot_trails, key=p.distance)
    return coord(trail.interpolate(trail.project(p)).coords[0])


lines.append(
    dict(
        kind="footway",
        source="manual",
        confidence="aligned",
        width=2.8,
        points=[on_trail(7.7, -306.3), on_trail(39.5, -311.5)],
        bridge=True,
    )
)
# Guide path fill is a backing shape under green parcels; remove visible foreground.
guide["path"] = guide["path"].difference(
    unary_union([guide["grass"], guide["water"], water])
)
guide["plaza"] = guide["plaza"].difference(
    unary_union([guide["grass"], guide["path"], water])
)
layers = []


def layer(kind, source, g):
    polys = [p for p in parts(g, "Polygon") if p.area > (0.04 if kind == "paint" and source == "manual" else 2)]
    if polys:
        layers.append(
            dict(
                kind=kind,
                source=source,
                confidence={
                    "guide-map": "aligned",
                    "manual": "estimated",
                    "osm": "measured",
                }[source],
                polygons=[ring(p.exterior.coords) for p in polys],
                holes=[[ring(h.coords) for h in p.interiors] for p in polys],
            )
        )


layer("ground", "osm", boundary)
# The guide's path fill runs 10–25 m beside the mapped OSM trails after alignment,
# which drew every fortress trail twice. OSM footways carry the path network alone.
# The guide's light paving doubles as the base fill of the southern zone, where the
# aerial view shows lawns and tree-lined walks. Keep it as paving only around
# buildings, mapped squares and walkways; the rest becomes ground (grass).
guide["plaza"] = guide["plaza"].intersection(
    unary_union(
        [Polygon(v["footprint"][0]).buffer(30) for v in buildings]
        + [g.buffer(6) for g in zones["plaza"]]
        + [LineString(l["points"]).buffer(l["width"] / 2 + 5) for l in lines]
    )
)
stadium = next(b for b in buildings if b["id"] == "osm_relation_8679966")
tennis_sector, tennis, annexes = tennis_layout(stadium["footprint"])
for ident, title, poly in annexes:
    buildings.append(dict(id="facility_" + ident, category="facility", name=dict(ko=title),
                          center=coord(poly.centroid.coords[0]), footprint=footprint(poly),
                          height=5, heightSource="default", confidence="estimated", source="manual"))
stadium.update(height=8.8)
parking_pavement, parking_marks, parking_boulevard, parking_centers = parking_layout(buildings)
# Code/venue associations use the operator's parking guide. Historical
# occupancy is attached independently, only for codes present in the CSV.
parking_access = {
    "P1A": ("남2문", "K-아트홀·예술극장 방면"), "P1B": ("동2문", "K-아트홀·예술극장 방면"),
    "P2": ("동2문", "올림픽홀"), "P4": ("북2문", "올림픽수영장"),
    "P5": ("북2문", "KSPO DOME"), "P6": ("남2문", "티켓링크 라이브 아레나"),
    "P7": ("남2문", "우리금융아트홀"), "P8": ("남4문", "평화의 광장 남측·그린존"),
    "P9": ("서1문", "평화의 광장 북측"), "P10": ("서2문", "올림픽회관·올림픽파크텔"),
    "P11": ("동2문", "올림픽테니스경기장"), "south3": ("남3문", "소마미술관"),
}
related_parking = {
    "P2": "올림픽홀 지하주차장", "P10": "올림픽파크텔 및 지하 1·2층 주차장",
    "south3": "소마미술관 지하 1·2층 주차장",
}
for code, center in parking_centers.items():
    gate, destination = parking_access[code]
    name = "남3문 주차장" if code == "south3" else code + " 주차장"
    poi("parking_" + code, "parking", name, center, "manual", "aligned",
        aliases=[destination + " 주차장"])
    pois[-1]["info"] = {"진입 방면": gate, "인근 시설": destination}
    if code in related_parking:
        pois[-1]["info"]["관련 주차장"] = related_parking[code]
east_gate = next(p for p in pois if p["id"] == "gate_동2문")
east_gate["info"] = {"이용 주차장": "P1B, P2, P3, 테니스장, 그래피티의 벽 주차장"}
guide["plaza"] = guide["plaza"].difference(tennis_sector.union(parking_pavement))
for k in ("grass", "plaza"):
    layer(k, "guide-map", guide[k])
layer("plaza", "osm", unary_union(zones["plaza"]))
# Squares, forecourts and car parks the sources leave as ground, read from the Naver
# general map (read-paving.py). Without it the central squares rendered as lawn with trees.
naver_paving = unary_union(
    [
        Polygon(p["exterior"], p["holes"])
        for p in json.loads(Path("data/park/naver-paving.json").read_text())["polygons"]
    ]
).buffer(0).intersection(boundary).difference(water)
layer("plaza", "manual", naver_paving)
layer("water", "osm", water)
land, woods, mapped_trees, fixtures = mapped_details(features, boundary, parking_pavement)
for kind, areas in land.items():
    land[kind] = [unary_union(areas).difference(tennis_sector)]
    layer(kind, "osm", land[kind][0])
for kind, surface in tennis.items():
    layer(kind, "manual", surface.intersection(boundary))
    if kind in land:
        land[kind].append(surface)
layer("road", "manual", parking_boulevard)
layer("parking", "manual", parking_pavement)
layer("paint", "manual", parking_marks)
land["parking"].append(parking_pavement)
# Decorative trees use a deterministic seed and stand clear of buildings, water and paths.
exclude = [
    water.buffer(5),
    parking_boulevard.buffer(1.5),
    *[LineString(line["points"]).buffer(line["width"] / 2 + 4) for line in lines],
    *[Polygon(b["footprint"][0]).buffer(5) for b in buildings],
]
open_lawns = [
    Point(p["position"]).buffer(58 if "88잔디" in p["name"]["ko"] else 24)
    for p in pois
    if p["kind"] == "lawn"
]
# Open meadows read from the aerial view (Naver satellite, 2026-11) and converted
# with a 6-venue affine fit (≤3 px ≈ 7 m residual). Outlines are approximate.
CLEARINGS = [
    # North-west meadow around 나홀로나무
    [(-765, -493), (-678, -546), (-579, -565), (-513, -526), (-499, -437), (-524, -340),
     (-594, -285), (-680, -285), (-754, -300), (-791, -353), (-785, -426)],
    # 88잔디마당
    [(-287, -13), (-225, -44), (-151, -31), (-122, 36), (-140, 109), (-202, 138),
     (-271, 121), (-295, 60)],
    # Small meadow north of the fortress
    [(-463, -565), (-394, -574), (-370, -521), (-407, -478), (-456, -492)],
]
clearings = unary_union([Polygon(c) for c in CLEARINGS])
# The guide's light paving is also its base fill under the southern zone, where the
# aerial view shows tree-lined walks, so it only thins the planting. Mapped OSM
# squares, courts, parking and venue forecourts stay open.
forecourts = [
    Polygon(v["footprint"][0]).buffer(16)
    for v in buildings
    if v.get("modelUrl") and v["id"] not in ("venue_stage", "gate_peace")
]
paved = unary_union(
    [unary_union(zones["plaza"]), naver_paving] + land["court"] + land["parking"] + forecourts
)
# Everything green that is not paved, built, water or an open meadow is wooded.
# The aerial view shows closed canopy over the fortress slopes, the moat banks and
# the park rim, so planting covers the whole park rather than the guide's lawns only.
canopy = (
    boundary.buffer(-3)
    .difference(unary_union(exclude + open_lawns + [paved, clearings]))
)
a, b, c, d = boundary.bounds
rng = random.Random(88)
trees = [coord(p) for p in mapped_trees if not tennis_sector.covers(Point(p)) or not paved.covers(Point(p))]
occupied = {(round(x / 6), round(z / 6)) for x, z in trees}
step = 7.5
gz = b
while gz < d:
    gx = a
    while gx < c:
        x, z = gx + rng.uniform(0, step), gz + rng.uniform(0, step)
        gx += step
        # Low-frequency patches leave natural gaps; the fortress and OSM scrub stay dense.
        patch = math.sin(x / 61 + math.sin(z / 88)) * math.cos(z / 53) + 0.5 * math.sin(
            (x - z) / 33
        )
        pt = Point(x, z)
        dense = woods.covers(pt) or guide["grass"].covers(pt)
        limit = -0.55 if dense else 0.3 if guide["plaza"].covers(pt) else -0.15
        if patch < limit or not canopy.covers(pt):
            continue
        cell = (round(x / 6), round(z / 6))
        if cell not in occupied:
            trees.append(coord((x, z)))
            occupied.add(cell)
    gz += step
# Paved aprons and planted rows along the approaches to the eastern venues.
# Their dimensions are approximate, based on the open space in the aerial view.
arenas = [
    Polygon(b["footprint"][0])
    for b in buildings
    if b.get("modelUrl") and b["id"] not in ("venue_stage", "gate_peace")
]
aprons = (
    unary_union([g.buffer(14).difference(g) for g in arenas])
    .intersection(boundary)
    .difference(water)
)
layer("plaza", "manual", aprons)
campus = unary_union([g.buffer(125) for g in arenas]).intersection(boundary)
planting = campus.difference(
    unary_union(exclude + open_lawns + land["parking"] + land["court"] + [aprons, naver_paving])
)
for line in lines:
    if line["kind"] != "footway":
        continue
    path = LineString(line["points"])
    if not campus.intersects(path):
        continue
    for dist in range(4, int(path.length) - 1, 11):
        p = path.interpolate(dist)
        q = path.interpolate(dist + 1)
        angle = math.atan2(q.y - p.y, q.x - p.x)
        for side in [-1, 1]:
            offset = side * (line["width"] / 2 + 5.5)
            x = p.x - math.sin(angle) * offset
            z = p.y + math.cos(angle) * offset
            cell = (round(x / 5), round(z / 5))
            if cell not in occupied and planting.covers(Point(x, z)):
                trees.append(coord((x, z)))
                occupied.add(cell)
# Fixtures along mapped approaches supply human-scale cues; their positions are illustrative.
obstacles = unary_union(
    [water] + [Polygon(v["footprint"][0]).buffer(1) for v in buildings]
)
existing = [Point(f["position"]) for f in fixtures]
for line in lines:
    if line["kind"] != "footway":
        continue
    path = LineString(line["points"])
    for dist in range(18, int(path.length) - 3, 38):
        p = path.interpolate(dist)
        q = path.interpolate(dist + 1)
        angle = math.atan2(q.y - p.y, q.x - p.x)
        pos = Point(p.x - math.sin(angle) * 2.6, p.y + math.cos(angle) * 2.6)
        if (
            not boundary.contains(pos)
            or obstacles.contains(pos)
            or any(t.distance(pos) < 22 for t in existing)
        ):
            continue
        fixtures.append(
            dict(
                kind="bench" if len(existing) % 4 == 0 else "lamp",
                position=coord(pos.coords[0]),
                yaw=-angle,
                source="manual",
            )
        )
        existing.append(pos)
# Keep crowns back from the playing surfaces and paved circulation.
clear_courts = tennis["court"].buffer(4).union(tennis["plaza"].buffer(2)).union(parking_pavement.buffer(1.8))
# Mapped OSM trees on the Naver paving are kept: they are surveyed street trees in pits.
mapped = {tuple(coord(p)) for p in mapped_trees}
open_paving = naver_paving.buffer(-1)
trees = [
    p for p in trees
    if not clear_courts.contains(Point(p))
    and (tuple(p) in mapped or not open_paving.contains(Point(p)))
]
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
    fixtures=fixtures,
    pois=pois,
    decorativeTrees=dict(points=trees, source="manual", confidence="estimated"),
    alignment=report,
    generatedAt=raw["timestamp"],
)
park["terrainMeshes"] = bake(park)
for file, data in [("facilities", attach_csv(park["pois"])), ("park", park)]:
    Path(f"public/data/{file}.json").write_text(
        json.dumps(data, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
    )
print(
    len(buildings),
    "buildings,",
    len(lines),
    "lines,",
    len(park["pois"]),
    "POIs",
    report,
)
