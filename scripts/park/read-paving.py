"""Read paved squares, forecourts and car parks from a Naver general-map screenshot.

The Naver general map draws paving (squares, forecourts, roads, car parks) in neutral
white and green space in green. The OSM and guide-map sources leave several of the
central squares as plain ground, so they rendered as lawn with decorative trees.

This reads the white areas of one screenshot, georeferences it with an affine fit on
venue centres, and writes polygons in park metres to data/park/naver-paving.json,
which assemble.py lays down as paving and keeps clear of decorative trees.

The screenshot itself is not stored (map imagery copyright). To refresh, capture the
general map at the same framing and pass its path:
  .venv/bin/python scripts/park/read-paving.py <screenshot.png>
"""

import json, sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage
from shapely.affinity import affine_transform
from shapely.geometry import Polygon, box, mapping
from shapely.ops import unary_union

PARK = Path("public/data/park.json")
DEST = Path("data/park/naver-paving.json")
# Park (x, z) metres -> screenshot pixel (u, v), read on the 2026-11-26 capture
# (1420 x 1422 px, about 0.51 m/px, north up).
CONTROL = [
    ((0.0, 0.0), (972, 648)),  # KSPO DOME
    ((-94.4, 208.5), (797, 1062)),  # 티켓링크 라이브 아레나
    ((-213.4, 276.5), (565, 1200)),  # 우리금융아트홀
    ((-73.4, -187.1), (845, 255)),  # 올림픽수영경기장
    ((-364.9, 258.2), (265, 1165)),  # 벨로드롬
    ((-178.8, -213.7), (650, 232)),  # 88호수 수변무대
]
CLOSE_PX = 5  # fills labels, icons and parking stripes inside paving
OPEN_PX = 7  # removes footpaths through green space (already drawn as footways)
MIN_AREA_M2 = 150
SIMPLIFY_M = 1.0


def fit():
    park = np.array([c[0] for c in CONTROL])
    pixel = np.array([c[1] for c in CONTROL], float)
    a = np.hstack([park, np.ones((len(park), 1))])
    forward, *_ = np.linalg.lstsq(a, pixel, rcond=None)  # park -> pixel
    b = np.hstack([pixel, np.ones((len(pixel), 1))])
    inverse, *_ = np.linalg.lstsq(b, park, rcond=None)  # pixel -> park
    residual = np.linalg.norm(a @ forward - pixel, axis=1)
    metres_per_px = 1 / np.sqrt(abs(np.linalg.det(forward[:2])))
    return forward, inverse, residual, metres_per_px


def disk(r):
    y, x = np.ogrid[-r : r + 1, -r : r + 1]
    return x * x + y * y <= r * r


def mask_polygons(mask):
    """Pixel mask -> shapely geometry in pixel coordinates (row runs merged)."""
    boxes = []
    for v, row in enumerate(mask):
        edges = np.flatnonzero(np.diff(np.concatenate([[0], row.astype(np.int8), [0]])))
        for u0, u1 in zip(edges[::2], edges[1::2]):
            boxes.append(box(u0, v, u1, v + 1))
    return unary_union(boxes)


def main(path):
    forward, inverse, residual, mpp = fit()
    rgb = np.asarray(Image.open(path).convert("RGB")).astype(np.int16)
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    # Neutral near-white, including the light grey stripes drawn on squares (236,234,230).
    # Building roofs and car-park stalls are pale green (G > R by about 10) and stay out.
    white = (r >= 226) & (g >= 224) & (b >= 216) & (g - r <= 4) & (r - g <= 6) & (r - b <= 14)
    # Open first: footpaths and the white halos of map labels on green are thin and
    # vanish; then close the label and icon holes left inside real paving.
    white = ndimage.binary_opening(white, disk(OPEN_PX))
    white = ndimage.binary_closing(white, disk(CLOSE_PX))
    labels, count = ndimage.label(white)
    sizes = ndimage.sum(white, labels, range(1, count + 1))
    keep = np.isin(labels, 1 + np.flatnonzero(sizes * mpp * mpp >= MIN_AREA_M2))

    park = json.loads(PARK.read_text())
    boundary = Polygon(park["boundary"])
    m = inverse  # 3x2: [u, v, 1] @ m -> (x, z)
    to_park = [m[0, 0], m[1, 0], m[0, 1], m[1, 1], m[2, 0], m[2, 1]]
    frame = affine_transform(box(0, 0, rgb.shape[1], rgb.shape[0]), to_park)
    paving = affine_transform(mask_polygons(keep).simplify(0.7), to_park)
    paving = paving.intersection(boundary).buffer(0).simplify(SIMPLIFY_M)
    polys = [p for p in getattr(paving, "geoms", [paving]) if p.area >= MIN_AREA_M2]
    rnd = lambda ring: [[round(x, 1), round(z, 1)] for x, z in ring.coords]
    DEST.write_text(
        json.dumps(
            dict(
                source="Naver general map screenshot, 2026-11-26",
                method="neutral-white pixels, closed/opened, affine fit on 6 venue centres",
                residualMeters=[round(float(e * mpp), 1) for e in residual],
                frame=rnd(frame.exterior),
                polygons=[dict(exterior=rnd(p.exterior), holes=[rnd(h) for h in p.interiors]) for p in polys],
            ),
            ensure_ascii=False,
            separators=(",", ":"),
        )
    )
    print(len(polys), "paved areas,", round(sum(p.area for p in polys)), "m2,",
          "residual m", [round(float(e * mpp), 1) for e in residual], "->", DEST)


if __name__ == "__main__":
    main(sys.argv[1])
