"""Bake deterministic broadleaf crown cards, including visible fork silhouettes."""

from PIL import Image, ImageDraw
import math
import random
from pathlib import Path


def bake(seed):
    rng = random.Random(seed)
    im = Image.new("RGBA", (512, 512))
    pen = ImageDraw.Draw(im)
    tips = []

    def branch(x, y, length, angle, depth):
        tx = x + math.sin(angle) * length
        ty = y - math.cos(angle) * length
        pen.line(
            (x, y, tx, ty),
            fill=(78 + depth * 3, 70 + depth * 2, 51, 255),
            width=max(1, round(depth**1.9 * 0.6)),
        )
        if depth <= 2:
            tips.append((tx, ty))
        if depth:
            for side in [-1, 1]:
                branch(
                    tx,
                    ty,
                    length * rng.uniform(0.61, 0.78),
                    angle + side * rng.uniform(0.24, 0.84),
                    depth - 1,
                )

    for angle in [-0.98, -0.56, -0.22, 0.16, 0.56, 0.98]:
        branch(256, 475, rng.uniform(95, 120), angle, 5)
    for x, y in sorted(tips, key=lambda q: -q[1]):
        shade = rng.uniform(0.75, 1.15) * (1.18 - y / 1000 - x / 3000)
        for _ in range(100):
            dx, dy = rng.gauss(0, 9), rng.gauss(0, 6)
            light = shade * rng.uniform(0.81, 1.24) * (1 - dy / 110)
            c = tuple(min(255, int(v * light)) for v in (112, 144, 68))
            pen.ellipse(
                (
                    x + dx,
                    y + dy,
                    x + dx + rng.uniform(2, 6),
                    y + dy + rng.uniform(2, 5),
                ),
                fill=(*c, 255),
            )
    im.crop(im.getbbox()).save(
        Path("public/materials/park") / f"canopy-{seed}.webp", quality=92, method=6
    )


for seed in (17, 39):
    bake(seed)
