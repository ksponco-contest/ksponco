"""Bake the park's shared height field and clipped terrain surfaces."""

import json
import math
from collections import defaultdict
from pathlib import Path

import numpy as np
from scipy.interpolate import LinearNDInterpolator
from scipy.ndimage import gaussian_filter
from shapely import constrained_delaunay_triangles, distance, points, prepare
from shapely.geometry import LineString, Polygon
from shapely.ops import unary_union

STEP = 8
SOURCE = Path("data/park/terrain/seoul-contours.json")


def seoul_heights(origin, x0, z0, cols, rows):
    survey = json.loads(SOURCE.read_text())
    if any(abs(survey["origin"][axis] - origin[axis]) > 1e-8 for axis in ("lat", "lon")):
        raise ValueError("Seoul terrain samples must use the park origin")

    samples = defaultdict(list)
    for height, coords in survey["contours"]:
        contour = LineString(coords)
        count = math.ceil(contour.length / 4) + 1
        for point in contour.interpolate(np.linspace(0, contour.length, count)):
            samples[(round(point.x, 1), round(point.y, 1))].append(height)
    for x, z, height in survey["spots"]:
        samples[(round(x, 1), round(z, 1))].append(height)

    interpolate = LinearNDInterpolator(
        list(samples), [np.mean(values) for values in samples.values()]
    )
    # Sample at 4 m before smoothing so the rendered 8 m grid keeps the ridges
    # and does not inherit corners from long source triangles between contours.
    x = x0 + np.arange(-4, cols * 2 + 3) * (STEP / 2)
    z = z0 + np.arange(-4, rows * 2 + 3) * (STEP / 2)
    heights = interpolate(x[None, :], z[:, None])
    if not np.isfinite(heights).all():
        raise ValueError("Seoul terrain samples do not cover the park height grid")
    smoothed = gaussian_filter(heights, sigma=1)
    return smoothed[4 : 4 + rows * 2 : 2, 4 : 4 + cols * 2 : 2]


def bake(park):
    boundary = Polygon(park["boundary"])
    minx, minz, maxx, maxz = boundary.bounds
    x0 = STEP * (math.floor(minx / STEP) - 1)
    z0 = STEP * (math.floor(minz / STEP) - 1)
    cols = math.ceil((maxx - x0) / STEP) + 2
    rows = math.ceil((maxz - z0) / STEP) + 2
    surfaces = defaultdict(list)
    for layer in park["layers"]:
        for outer, holes in zip(layer["polygons"], layer["holes"]):
            surfaces[layer["kind"]].append(Polygon(outer, holes).buffer(0))
    for line in park["lines"]:
        if line.get("bridge"):
            continue  # raised deck, drawn by Bridges.tsx
        surfaces[line["kind"]].append(
            LineString(line["points"]).buffer(
                line["width"] / 2, cap_style="flat", join_style="bevel"
            )
        )
    groups = {
        kind: unary_union(polys).intersection(boundary)
        for kind, polys in surfaces.items()
    }

    heights = seoul_heights(park["origin"], x0, z0, cols, rows)
    grid = points(*np.meshgrid(x0 + np.arange(cols) * STEP, z0 + np.arange(rows) * STEP))
    base = float(heights[-z0 // STEP, -x0 // STEP])
    water = groups["water"]
    water_bodies = [water] if water.geom_type == "Polygon" else water.geoms
    # One grid diagonal of coverage keeps every water triangle horizontal.
    # Blend the shore back into the local relief over the next grid cell.
    pad = STEP * math.sqrt(2)
    for body in water_bodies:
        bank_distance = distance(body.boundary, grid)
        level = float(np.percentile(heights[bank_distance <= pad], 25))
        edge = np.clip((distance(body, grid) - pad) / STEP, 0, 1)
        blend = edge * edge * (3 - 2 * edge)
        heights = level + (heights - level) * blend

    field = dict(
        x0=x0,
        z0=z0,
        step=STEP,
        cols=cols,
        rows=rows,
        datum=round(base, 2),
        heights=np.round(heights - base, 2).ravel().tolist(),
    )
    Path("src/lib/geo/park-heights.json").write_text(
        json.dumps(field, separators=(",", ":"))
    )

    # Grass and the fallback park surface meet at a shared edge.
    groups["ground"] = groups["ground"].difference(groups["grass"])
    meshes = {}
    for kind, area in groups.items():
        positions = []
        indices = []
        meshes[kind] = dict(xz=positions, index=indices)
        if area.is_empty:
            continue
        lookup = {}
        prepare(area)
        ax, az, bx, bz = area.bounds
        for row in range(math.floor((az - z0) / STEP), math.ceil((bz - z0) / STEP)):
            for col in range(math.floor((ax - x0) / STEP), math.ceil((bx - x0) / STEP)):
                x = x0 + col * STEP
                z = z0 + row * STEP
                corners = [(x, z), (x + STEP, z), (x + STEP, z + STEP), (x, z + STEP)]
                for tri in [(0, 2, 1), (0, 3, 2)]:
                    cell = Polygon([corners[t] for t in tri])
                    if not area.intersects(cell):
                        continue
                    facets = (
                        (cell,)
                        if area.covers(cell)
                        else constrained_delaunay_triangles(area.intersection(cell)).geoms
                    )
                    for facet in facets:
                        a, b, c = [
                            (round(px, 3), round(pz, 3))
                            for px, pz in list(facet.exterior.coords)[:3]
                        ]
                        cross = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
                        if abs(cross) < 1e-8:
                            continue
                        # Clockwise in XZ gives an upward face in Three.js.
                        for key in ((a, b, c) if cross < 0 else (a, c, b)):
                            if key not in lookup:
                                lookup[key] = len(positions) // 2
                                positions.extend(key)
                            indices.append(lookup[key])
    return meshes
