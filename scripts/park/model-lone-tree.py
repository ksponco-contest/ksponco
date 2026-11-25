"""나홀로나무 (Standing Alone Tree), the park landmark on the north-west meadow.

The foliage is photographic: leaf-clump sprites cut from a reference photo
(data/park/lone-tree-reference.webp, transparent background) are packed into a 2x2
atlas. The web scene draws each clump as a camera-facing sprite over a broad
egg-shaped crown, so the photo's leaves read from any angle without flat cards turning
edge-on. A dark inner mass fills the gaps between clumps, the way shadowed foliage
reads in the photo. The trunk, main limbs and two support stakes are simple solids.

Dimensions are a visual estimate from the reference photo, not a survey.

Outputs (metres, base at the origin, Y-up):
  public/models/park/lone-tree.glb         trunk, limbs, stakes and inner mass
  public/models/park/lone-tree-leaves.webp leaf atlas, 2x2 tiles
  public/models/park/lone-tree.json        clumps: [x, y, z, size, tile, shade]

Run from the repository root:
  blender --background --factory-startup --python-exit-code 1 --python scripts/park/model-lone-tree.py
"""

import json, math, random
import bpy, bmesh
import numpy as np
from mathutils import Vector, Matrix
from pathlib import Path

PHOTO = Path("data/park/lone-tree-reference.webp")
DEST = Path("public/models/park/lone-tree.glb")
ATLAS = Path("public/models/park/lone-tree-leaves.webp")
CLUMPS = Path("public/models/park/lone-tree.json")
HEIGHT = 14.0
CROWN_BOTTOM = 3.0  # metres above ground
RADIUS = 5.4  # widest crown radius
WIDEST = 0.3  # widest point, as a fraction of crown height
ROWS = 32  # clump rings from crown bottom to top
CLUMPS_PER_METRE = 1.0  # clumps per metre of ring circumference
SPRITE = (1.1, 1.6)  # clump sprite size range, metres
TILE = 512

# Photo regions (pixels, top-left origin). The crown, then fully leafy interior patches.
CROWN_BOX = (210, 195, 810, 785)
PATCHES = [(380, 330, 640, 590), (290, 450, 550, 710), (500, 420, 760, 680)]

rng = random.Random(20261126)
bpy.ops.wm.read_factory_settings(use_empty=True)


# --- Atlas ------------------------------------------------------------------------------
def load_photo():
    im = bpy.data.images.load(str(PHOTO.resolve()))
    w, h = im.size
    return np.array(im.pixels[:], dtype=np.float32).reshape(h, w, 4)[::-1]  # top-down


def resize(px, size):
    """Resample an RGBA array with Blender's filtered image scaler."""
    h, w = px.shape[:2]
    im = bpy.data.images.new("tmp", w, h, alpha=True, float_buffer=True)
    im.pixels.foreach_set(np.ascontiguousarray(px[::-1]).ravel())
    im.scale(size, size)
    out = np.array(im.pixels[:], dtype=np.float32).reshape(size, size, 4)[::-1]
    bpy.data.images.remove(im)
    return out


def crop(px, box):
    x0, y0, x1, y1 = box
    return px[y0:y1, x0:x1]


photo = load_photo()
crown = resize(crop(photo, CROWN_BOX), TILE)
# The crown's own ragged silhouette becomes the mask of every interior patch, so each
# patch reads as a leafy clump instead of a square.
mask = crown[..., 3:4]
tiles = [crown] + [
    np.concatenate([resize(crop(photo, box), TILE)[..., :3], mask], axis=2) for box in PATCHES
]
atlas_px = np.zeros((TILE * 2, TILE * 2, 4), dtype=np.float32)
for i, tile in enumerate(tiles):
    r, c = divmod(i, 2)
    atlas_px[r * TILE : (r + 1) * TILE, c * TILE : (c + 1) * TILE] = tile
# The photo's cut-out edge keeps specks of sky; no leaf here is bluer than it is green.
atlas_px[..., 2] = np.minimum(atlas_px[..., 2], atlas_px[..., 1] * 0.75)
# Bleed leaf colour into transparent pixels so mipmaps do not fringe the clumps black.
solid = atlas_px[..., 3:4] > 0.05
fill = atlas_px[..., :3] * solid
weight = solid.astype(np.float32)
for _ in range(6):
    fill = (fill + np.roll(fill, 1, 0) + np.roll(fill, -1, 0) + np.roll(fill, 1, 1) + np.roll(fill, -1, 1))
    weight = (weight + np.roll(weight, 1, 0) + np.roll(weight, -1, 0) + np.roll(weight, 1, 1) + np.roll(weight, -1, 1))
bled = np.where(weight > 0, fill / np.maximum(weight, 1e-6), 0.1)
atlas_px[..., :3] = np.where(solid, atlas_px[..., :3], bled)
atlas = bpy.data.images.new("lone_tree_leaves", TILE * 2, TILE * 2, alpha=True)
atlas.pixels.foreach_set(np.ascontiguousarray(atlas_px[::-1]).ravel())
ATLAS.parent.mkdir(parents=True, exist_ok=True)
atlas.filepath_raw = str(ATLAS.resolve())
atlas.file_format = "WEBP"
atlas.save()


# --- Shape --------------------------------------------------------------------------
def profile(t):
    """Crown radius at height fraction t (0 = crown bottom, 1 = top)."""
    if t < WIDEST:
        u = (WIDEST - t) / WIDEST
        return RADIUS * math.sqrt(max(0.0, 1 - 0.36 * u * u))
    u = (t - WIDEST) / (1 - WIDEST)
    return RADIUS * max(0.0, 1 - u**1.8) ** 0.7


CROWN_H = HEIGHT - CROWN_BOTTOM


def crown_point(t, angle, depth=0.0):
    r = profile(t) * (1 - depth)
    return Vector((math.cos(angle) * r, math.sin(angle) * r, CROWN_BOTTOM + t * CROWN_H))


def srgb(hex_):
    c = [int(hex_[i : i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple((v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4) for v in c) + (1,)


def material(name, rgba):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Roughness"].default_value = 0.95
    shader.inputs["Base Color"].default_value = rgba
    return mat


def to_object(bm, name, mat):
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    mesh.materials.append(mat)
    return obj


# --- Trunk, limbs and stakes -----------------------------------------------------------
def limb(bm, start, end, r0, r1, segments=7):
    axis = end - start
    ret = bmesh.ops.create_cone(
        bm, cap_ends=False, segments=segments, radius1=r0, radius2=r1, depth=axis.length
    )
    rot = axis.normalized().to_track_quat("Z", "Y").to_matrix().to_4x4()
    bmesh.ops.transform(bm, verts=ret["verts"], matrix=Matrix.Translation((start + end) / 2) @ rot)


bm = bmesh.new()
limb(bm, Vector((0, 0, -0.3)), Vector((0, 0, 3.6)), 0.46, 0.3, 9)
for a in (0.4, 2.2, 3.9, 5.3):
    tip = Vector((math.cos(a) * 2.4, math.sin(a) * 2.4, 6.8 + rng.uniform(-0.6, 0.8)))
    limb(bm, Vector((0, 0, 3.2)), tip, 0.22, 0.08)
    limb(bm, tip, tip + Vector((math.cos(a) * 0.9, math.sin(a) * 0.9, 2.2)), 0.08, 0.03, 5)
trunk = to_object(bm, "lone_tree_trunk", material("lone_tree_bark", srgb("#3d3226")))

bm = bmesh.new()
for side in (-1, 1):
    foot, top = Vector((side * 1.7, -0.25, -0.2)), Vector((side * 0.34, -0.05, 2.7))
    limb(bm, foot, top, 0.055, 0.05, 6)
stakes = to_object(bm, "lone_tree_stakes", material("lone_tree_stake", srgb("#8a6a45")))

# --- Inner mass: shadowed foliage seen through gaps between clumps ------------------------
bm = bmesh.new()
ret = bmesh.ops.create_icosphere(bm, subdivisions=3, radius=1)
for v in ret["verts"]:
    n = v.co.normalized()
    v.co = crown_point((n.z + 1) / 2, math.atan2(n.y, n.x), 0.14 + rng.uniform(0, 0.06))
mass = to_object(bm, "lone_tree_mass", material("lone_tree_shade", srgb("#1a2e0e")))

# --- Leaf clumps ------------------------------------------------------------------------
def clumps():
    """Rings of clumps, spaced by circumference so the surface is evenly covered."""
    for row in range(ROWS):
        t = min(0.96, (row + rng.uniform(0.2, 0.8)) / ROWS)
        count = max(3, round(math.tau * profile(t) * CLUMPS_PER_METRE))
        offset = rng.uniform(0, math.tau)
        for k in range(count):
            angle = offset + (k + rng.uniform(-0.3, 0.3)) / count * math.tau
            yield t, angle, rng.uniform(-0.08, 0.06)
            if k % 2 == 0:  # an inner layer so gaps show leaves, not the dark mass
                yield t, angle + 0.5 / count * math.tau, rng.uniform(0.07, 0.14)
    for a in range(5):  # cap
        yield 0.99, a / 5 * math.tau, rng.uniform(-0.02, 0.05)


clumps_out = []
for t, angle, depth in clumps():
    c = crown_point(t, angle, depth)
    size = rng.uniform(*SPRITE) * (1.1 - 0.3 * t)
    tile = 0 if rng.random() < 0.4 else rng.randrange(1, 4)
    # Inner clumps sit in shadow; the photo's own light is baked into each sprite.
    shade = 0.62 if depth > 0.06 else rng.uniform(0.88, 1.0)
    # Blender Z-up to glTF/three Y-up: (x, y, z) -> (x, z, -y).
    clumps_out.append([round(c.x, 3), round(c.z, 3), round(-c.y, 3), round(size, 3), tile, round(shade, 2)])
    if rng.random() < 0.5:
        clumps_out[-1][3] = -clumps_out[-1][3]  # negative size: mirrored sprite
CLUMPS.write_text(json.dumps({"tiles": 2, "clumps": clumps_out}, separators=(",", ":")))

objs = [trunk, stakes, mass]
print("lone_tree clumps", len(clumps_out), "solid triangles",
      sum(len(p.vertices) - 2 for o in objs for p in o.data.polygons),
      "height", HEIGHT, "crown width", round(RADIUS * 2, 1))
DEST.parent.mkdir(parents=True, exist_ok=True)
bpy.ops.export_scene.gltf(filepath=str(DEST.resolve()), export_format="GLB", export_yup=True)
print("wrote", DEST, ATLAS, CLUMPS)
