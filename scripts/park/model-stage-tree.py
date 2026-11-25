"""Aerial-view broadleaf tree derived from the lakeside stage model (KSPO immersive GLB).

The stage GLB carries a detailed broadleaf (about 20,000 single-triangle leaves and a
2,000-triangle trunk). Instanced thousands of times that is far too heavy, so this keeps
a deterministic subset of the leaves, enlarges each kept leaf around its own centre so
the crown keeps its volume, and decimates the trunk.

Output follows crowns.glb: a unit tree with its base at the origin, height 1 and
horizontal extent about -0.5..0.5, with per-corner shading in COLOR_0 that the web
scene multiplies by each tree's leaf colour. The trunk is a second mesh
(tree_stage_bark) drawn in a fixed brown.

Run from the repository root (optional leaf count after --, default 1500):
  blender --background --factory-startup --python-exit-code 1 --python scripts/park/model-stage-tree.py
  blender --background --factory-startup --python-exit-code 1 --python scripts/park/model-stage-tree.py -- 1000
"""

import sys, math
import bpy, bmesh
from mathutils import Vector
from pathlib import Path

SOURCE = Path("public/models/immersive/OlympicPark_LakeSideStage.glb")
DEST = Path("public/models/park/stage-tree.glb")
LEAF_NODE, BARK_NODE = "3DGeom-645", "3DGeom-644"
args = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
LEAVES = int(args[0]) if args else 1500
# 1.8x makes the full-density crown read as dense (see comparison renders);
# thinning by k scales leaf area by about sqrt(k) to keep the same coverage.
SOURCE_LEAVES = 20000
ENLARGE = 1.8 * math.sqrt(SOURCE_LEAVES / LEAVES) ** 0.8
BARK_RATIO = 0.12
BARK = (0.5, 0.32, 0.2, 1)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(SOURCE.resolve()))
leaf, bark = bpy.data.objects[LEAF_NODE], bpy.data.objects[BARK_NODE]
for o in list(bpy.context.scene.objects):
    if o not in (leaf, bark):
        bpy.data.objects.remove(o)
for o in (leaf, bark):
    world = o.matrix_world.copy()
    o.parent = None
    o.data = o.data.copy()
    o.data.transform(world)
    o.matrix_world.identity()

# Leaves: keep an evenly spread subset, enlarge each kept leaf in place.
bm = bmesh.new()
bm.from_mesh(leaf.data)
faces = list(bm.faces)
step = len(faces) / LEAVES
keep = {int(i * step) for i in range(LEAVES)}
bmesh.ops.delete(bm, geom=[f for i, f in enumerate(faces) if i not in keep], context="FACES")
for f in bm.faces:
    c = f.calc_center_median()
    for v in f.verts:
        v.co = c + (v.co - c) * ENLARGE
bm.to_mesh(leaf.data)
bm.free()

# Trunk: collapse to a handful of triangles.
mod = bark.modifiers.new("decimate", "DECIMATE")
mod.ratio = BARK_RATIO
bpy.context.view_layer.objects.active = bark
bpy.ops.object.modifier_apply(modifier=mod.name)

# Normalise to the crowns.glb convention (Blender Z-up, exported Y-up).
pts = [v.co for o in (leaf, bark) for v in o.data.vertices]
lo = Vector([min(p[i] for p in pts) for i in range(3)])
hi = Vector([max(p[i] for p in pts) for i in range(3)])
base = Vector(((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, lo.z))
width = max(hi.x - lo.x, hi.y - lo.y)
height = hi.z - lo.z
crown_bottom = (min(v.co.z for v in leaf.data.vertices) - lo.z) / height


def normalise(o):
    for v in o.data.vertices:
        p = v.co - base
        v.co = Vector((p.x / width, p.y / width, p.z / height))


def paint(o, colour):
    me = o.data
    layer = me.color_attributes.new("Color", "FLOAT_COLOR", "CORNER")
    for poly in me.polygons:
        for li in poly.loop_indices:
            layer.data[li].color = colour(me.vertices[me.loops[li].vertex_index].co)


normalise(leaf)
normalise(bark)
# Same shading as crowns.glb: darker underneath, full brightness at the top.
paint(leaf, lambda co: (lambda k: (k, k, k, 1))(
    0.5 + 0.5 * max(0.0, min(1.0, (co.z - crown_bottom) / (1 - crown_bottom))) ** 0.8))

# Leaves and trunk stay separate meshes: the web scene tints only the leaves per tree.
def finish(o, name, colour_node):
    o.name = o.data.name = name
    o.data.materials.clear()
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get("Principled BSDF")
    if colour_node:
        node = mat.node_tree.nodes.new("ShaderNodeVertexColor")
        node.layer_name = "Color"
        mat.node_tree.links.new(node.outputs["Color"], shader.inputs["Base Color"])
    else:
        shader.inputs["Base Color"].default_value = BARK
    shader.inputs["Roughness"].default_value = 0.9
    o.data.materials.append(mat)


finish(leaf, "tree_stage", True)
finish(bark, "tree_stage_bark", False)

print(
    "tree_stage leaves", LEAVES, "enlarge", round(ENLARGE, 2),
    "triangles", sum(len(p.vertices) - 2 for o in (leaf, bark) for p in o.data.polygons),
    "size m", round(width, 1), "x", round(height, 1),
)
DEST.parent.mkdir(parents=True, exist_ok=True)
bpy.ops.export_scene.gltf(
    filepath=str(DEST.resolve()),
    export_format="GLB",
    export_yup=True,
    export_apply=True,
)
print("wrote", DEST)
