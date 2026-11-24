"""Bake a park-clipped triangulated surface on a shared 40 m elevation grid."""

import json
import math
from collections import defaultdict
from pathlib import Path

import numpy as np
import pymupdf
from shapely import constrained_delaunay_triangles
from shapely.geometry import Polygon, Point, LineString
from shapely.ops import unary_union

STEP = 40


def bake(park, sample_lonlat):
    boundary = Polygon(park["boundary"])
    minx, minz, maxx, maxz = boundary.bounds
    x0 = STEP * (math.floor(minx / STEP) - 1)
    z0 = STEP * (math.floor(minz / STEP) - 1)
    cols = math.ceil((maxx - x0) / STEP) + 2
    rows = math.ceil((maxz - z0) / STEP) + 2
    tile = pymupdf.Pixmap("data/park/terrain/12-3494-1586.png")
    rgb = (
        np.frombuffer(tile.samples, dtype=np.uint8)
        .reshape(tile.height, tile.width, tile.n)
        .astype(float)
    )
    dem = rgb[:, :, 0] * 256 + rgb[:, :, 1] + rgb[:, :, 2] / 256 - 32768
    surfaces = defaultdict(list)
    for layer in park["layers"]:
        for outer, holes in zip(layer["polygons"], layer["holes"]):
            surfaces[layer["kind"]].append(Polygon(outer, holes).buffer(0))
    for line in park["lines"]:
        surfaces[line["kind"]].append(
            LineString(line["points"]).buffer(
                line["width"] / 2, cap_style="flat", join_style="bevel"
            )
        )
    groups = {
        k: unary_union(polys).intersection(boundary) for k, polys in surfaces.items()
    }
    levels = []
    for lat, lon in sample_lonlat(x0, z0, cols, rows, STEP):
        u = ((lon + 180) / 360 * 4096 - 3494) * 256 - 0.5
        v = (
            (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) * 2048 - 1586
        ) * 256 - 0.5
        i, j = math.floor(u), math.floor(v)
        if not (0 <= i < 255 and 0 <= j < 255):
            raise ValueError("DEM tile coverage")
        a, b = u - i, v - j
        levels.append(
            float(
                (1 - b) * ((1 - a) * dem[j, i] + a * dem[j, i + 1])
                + b * ((1 - a) * dem[j + 1, i] + a * dem[j + 1, i + 1])
            )
        )
    # The satellite DEM can contain roof returns. Level banks and foundations
    # across adjacent grid vertices before interpolating the scene surface.
    grid = [
        Point(x0 + i % cols * STEP, z0 + i // cols * STEP) for i in range(len(levels))
    ]
    original = levels.copy()
    for area in [
        *[Polygon(b["footprint"][0]) for b in park["buildings"]],
        *groups["water"].geoms,
    ]:
        nearby = [i for i, p in enumerate(grid) if p.distance(area) < STEP * 1.45]
        if nearby:
            level = float(np.percentile([original[i] for i in nearby], 25))
            for i in nearby:
                levels[i] = level
    base = levels[(-z0 // STEP) * cols + (-x0 // STEP)]
    field = dict(
        x0=x0,
        z0=z0,
        step=STEP,
        cols=cols,
        rows=rows,
        heights=[round(v - base, 2) for v in levels],
    )
    Path("src/lib/geo/park-heights.json").write_text(
        json.dumps(field, separators=(",", ":"))
    )
    meshes = {}
    for kind, area in groups.items():
        positions = []
        indices = []
        lookup = {}
        for row in range(rows - 1):
            for col in range(cols - 1):
                x = x0 + col * STEP
                z = z0 + row * STEP
                corners = [(x, z), (x + STEP, z), (x + STEP, z + STEP), (x, z + STEP)]
                for tri in [(0, 1, 2), (0, 2, 3)]:
                    cell = Polygon([corners[t] for t in tri])
                    if not area.intersects(cell):
                        continue
                    section = area.intersection(cell)
                    for facet in constrained_delaunay_triangles(section).geoms:
                        for px, pz in list(facet.exterior.coords)[:3]:
                            key = (round(px, 2), round(pz, 2))
                            if key not in lookup:
                                lookup[key] = len(positions) // 2
                                positions.extend(key)
                            indices.append(lookup[key])
        meshes[kind] = dict(xz=positions, index=indices)
    return meshes
