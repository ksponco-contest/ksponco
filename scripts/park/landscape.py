"""Park-scale land cover, sports markings and schematic parking bays."""

import math
from shapely.affinity import rotate
from shapely.geometry import LineString, Point, box
from shapely.ops import unary_union


def mapped_details(features, boundary, traced_parking):
    groups = {k: [] for k in ("parking", "court", "paint")}
    woods = []
    trees = []
    fixtures = []
    for tags, g, _ in features.values():
        if not g.intersects(boundary):
            continue
        if tags.get("natural") in ("wood", "scrub"):
            woods.append(g.intersection(boundary))
        if g.geom_type == "Point" and boundary.covers(g):
            if tags.get("natural") == "tree":
                trees.append(list(g.coords[0]))
            kind = (
                "bench"
                if tags.get("amenity") == "bench"
                else "lamp"
                if tags.get("highway") == "street_lamp"
                else None
            )
            if kind:
                fixtures.append(
                    dict(kind=kind, position=list(g.coords[0]), yaw=0, source="osm")
                )
        if g.geom_type != "Polygon" or g.area < 45:
            continue
        parking = tags.get("amenity") == "parking" and tags.get("parking") not in (
            "underground",
            "multi-storey",
        )
        court = tags.get("leisure") == "pitch"
        if not (parking or court):
            continue
        area = g.intersection(boundary)
        if area.is_empty:
            continue
        # Retire a matched lot as one feature, including its old striping.
        # Clipping the generic rows left triangular fragments outside the trace.
        if parking and area.intersection(traced_parking).area > 0.05 * area.area:
            continue
        groups["parking" if parking else "court"].append(area)
        rect = list(g.minimum_rotated_rectangle.exterior.coords)
        a, b = max(zip(rect, rect[1:]), key=lambda pair: math.dist(*pair))
        angle = math.degrees(math.atan2(b[1] - a[1], b[0] - a[0]))
        centre = g.centroid.coords[0]
        local = rotate(area, -angle, origin=centre)
        x, z, xx, zz = local.bounds
        marks = []
        if parking:
            row = z + 2
            while row + 5 < zz:
                marks.append(LineString([(x + 1, row), (xx - 1, row)]))
                slot = x + 2
                while slot < xx - 1:
                    marks.append(LineString([(slot, row), (slot, row + 5)]))
                    slot += 2.55
                row += 12
        elif xx - x > 6 and zz - z > 6:
            inner = box(x + 1, z + 1, xx - 1, zz - 1)
            marks.extend(
                [
                    inner.boundary,
                    LineString([((xx + x) / 2, z + 1), ((xx + x) / 2, zz - 1)]),
                ]
            )
            if tags.get("sport") == "tennis":
                for y in [z + (zz - z) * 0.17, zz - (zz - z) * 0.17]:
                    marks.append(LineString([(x + 1, y), (xx - 1, y)]))
                for u in [x + (xx - x) * 0.25, x + (xx - x) * 0.75]:
                    marks.append(
                        LineString(
                            [(u, z + (zz - z) * 0.17), (u, zz - (zz - z) * 0.17)]
                        )
                    )
        if marks:
            lines = (
                unary_union(marks)
                .buffer(0.075, cap_style="flat", join_style="mitre")
                .intersection(local.buffer(-0.65))
            )
            groups["paint"].append(rotate(lines, angle, origin=centre))
    return groups, unary_union(woods), trees, fixtures
