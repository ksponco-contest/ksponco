"""Digitized points (PDF points from top left) and verified Illustrator fills."""

from pathlib import Path
import numpy as np
import pymupdf
from scipy.interpolate import LinearNDInterpolator, NearestNDInterpolator
from shapely.geometry import Polygon
from shapely.ops import unary_union

# OSM identifier and PDF centre for the same feature.
CONTROLS = {
    75956855: (531, 371),
    75956853: (537, 460),
    75956852: (509, 511),
    75956846: (644, 542),
    75956856: (458, 326),
    75956859: (455, 540),
    415026027: (413, 624),
    682920471: (97, 446),
    3739451104: (215, 353),
    75956850: (315, 262),
    16563734: (155, 598),
    76425868: (407, 394),
}


def alignment(features):
    xy = np.array(list(CONTROLS.values()))
    targets = np.array([features[i][1].centroid.coords[0] for i in CONTROLS])
    design = np.c_[xy, np.ones(len(xy))]
    matrix = np.linalg.lstsq(design, targets, rcond=None)[0]
    delta = targets - design @ matrix
    errors = np.linalg.norm(delta, axis=1)
    # Guard points extend the global affine trend continuously beyond the hull.
    corners = np.array([[0, 0], [850, 0], [850, 800], [0, 800]])
    interp = LinearNDInterpolator(
        np.vstack([xy, corners]),
        np.vstack([delta, NearestNDInterpolator(xy, delta)(corners)]),
    )

    def warp(coords):
        points = np.atleast_2d(coords)
        return np.c_[points, np.ones(len(points))] @ matrix + interp(points)

    report = {
        "method": "piecewise-affine",
        "controlPoints": len(xy),
        "rmsMeters": round(
            float(np.sqrt(np.mean(np.linalg.norm(warp(xy) - targets, axis=1) ** 2))), 2
        ),
        "globalAffineRmsMeters": round(float(np.sqrt(np.mean(errors**2))), 1),
        "residuals": [],
    }
    checks = []
    for index, target in enumerate(targets):
        keep = np.arange(len(xy)) != index
        fit = np.linalg.lstsq(design[keep], targets[keep], rcond=None)[0]
        diff = targets[keep] - design[keep] @ fit
        padded = np.vstack([xy[keep], corners])
        correction = LinearNDInterpolator(
            padded, np.vstack([diff, NearestNDInterpolator(xy[keep], diff)(corners)])
        )
        predicted = design[index] @ fit + correction(xy[index])[0]
        checks.append(float(np.linalg.norm(predicted - target)))
    report["leaveOneOutRmsMeters"] = round(
        float(np.sqrt(np.mean(np.square(checks)))), 1
    )
    for i, err, check in zip(CONTROLS, errors, checks):
        report["residuals"].append(
            {
                "osmId": i,
                "name": features[i][0].get("name", "움집터"),
                "pdf": CONTROLS[i],
                "affineMeters": round(float(err), 1),
                "heldOutMeters": round(check, 1),
            }
        )
    return warp, report


def guide_surfaces(warp, boundary):
    page = pymupdf.open(next(Path("docs/reference").glob("*.pdf")))[0]
    palette = {
        (0.481, 0.677, 0.509): "grass",
        (0.423, 0.674, 0.463): "grass",
        (0.457, 0.67, 0.486): "grass",
        (0.848, 0.906, 0.948): "water",
        (0.91, 0.902, 0.898): "path",
        (0.87, 0.874, 0.879): "plaza",
    }
    groups = {kind: [] for kind in palette.values()}
    for d in page.get_drawings():
        kind = palette.get(tuple(round(c, 3) for c in d["fill"] or ()))
        r = d["rect"]
        if (
            not kind
            or r.x0 < 65
            or r.x1 > 745
            or r.y0 < 198
            or r.y1 > 668
            or r.width * r.height < 100
        ):
            continue
        paths = []
        path = []
        for item in d["items"]:
            op, *p = item
            if op not in ("c", "l"):
                continue
            if path and tuple(p[0]) != path[-1]:
                paths.append(path)
                path = []
            if not path:
                path.append(tuple(p[0]))
            if op == "c":
                a, b, c, e = map(np.array, p)
                for t in np.linspace(0, 1, 10)[1:]:
                    path.append(
                        tuple(
                            (1 - t) ** 3 * a
                            + 3 * (1 - t) ** 2 * t * b
                            + 3 * (1 - t) * t * t * c
                            + t**3 * e
                        )
                    )
            else:
                path.append(tuple(p[-1]))
        paths.append(path)
        for pts in paths:
            if len(pts) > 2:
                poly = Polygon(warp(pts)).buffer(0).intersection(boundary)
                if poly.area > 12:
                    groups[kind].append(poly)
    return {kind: unary_union(parts).simplify(0.65) for kind, parts in groups.items()}
