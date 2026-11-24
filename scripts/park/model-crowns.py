"""Low-poly tree crowns for the aerial map view (instanced thousands of times).

Each variant is a unit tree: base at the origin, height 1, crown radius about 0.5.
The web scene scales it per tree. Vertex colours darken the underside of the crown
so the canopy reads as a tree from above instead of a flat card.

Run from the repository root:
  blender --background --factory-startup --python-exit-code 1 --python scripts/park/model-crowns.py
"""

import bpy, bmesh, math, random
from mathutils import Vector
from pathlib import Path

DEST = Path("public/models/park/crowns.glb")


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def shade(bm, base, trunk_top):
    """Per-corner shading only: the web scene multiplies in each tree's leaf colour."""
    layer = bm.loops.layers.float_color.new("Color")
    for face in bm.faces:
        for loop in face.loops:
            y = loop.vert.co.z  # Blender is Z-up; exported as Y-up.
            if y < trunk_top * 0.98 and abs(loop.vert.co.x) < 0.09 and abs(loop.vert.co.y) < 0.09:
                loop[layer] = (0.5, 0.32, 0.2, 1)
                continue
            t = max(0.0, min(1.0, (y - trunk_top) / (1 - trunk_top)))
            k = 0.5 + 0.5 * t**0.8
            loop[layer] = (base[0] * k, base[1] * k, base[2] * k, 1)


def trunk(bm, top, radius=0.045):
    ret = bmesh.ops.create_cone(
        bm, cap_ends=False, segments=5, radius1=radius, radius2=radius * 0.7, depth=top
    )
    bmesh.ops.translate(bm, verts=ret["verts"], vec=(0, 0, top / 2))


def lump(bm, rng, centre, size, subdiv=1, jitter=0.13):
    ret = bmesh.ops.create_icosphere(bm, subdivisions=subdiv, radius=1)
    for v in ret["verts"]:
        n = v.co.normalized()
        r = 1 + rng.uniform(-jitter, jitter)
        # Flatten the bottom like a real canopy.
        if n.z < -0.2:
            r *= 0.72
        v.co = Vector((n.x * size[0] * r, n.y * size[1] * r, n.z * size[2] * r)) + Vector(centre)


def build(name, maker, seed, base, trunk_top):
    rng = random.Random(seed)
    bm = bmesh.new()
    maker(bm, rng)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    shade(bm, base, trunk_top)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    for p in mesh.polygons:
        p.use_smooth = False
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    mat = bpy.data.materials.new(name + " leaves")
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get("Principled BSDF")
    node = mat.node_tree.nodes.new("ShaderNodeVertexColor")
    node.layer_name = "Color"
    mat.node_tree.links.new(node.outputs["Color"], shader.inputs["Base Color"])
    shader.inputs["Roughness"].default_value = 0.9
    mesh.materials.append(mat)
    return obj


def round_tree(bm, rng):
    trunk(bm, 0.36)
    lump(bm, rng, (0, 0, 0.64), (0.5, 0.5, 0.37), subdiv=2, jitter=0.1)


def cluster_tree(bm, rng):
    trunk(bm, 0.3)
    lump(bm, rng, (0, 0, 0.6), (0.36, 0.36, 0.3), subdiv=1, jitter=0.1)
    for a in (0.3, 2.4, 4.4):
        lump(
            bm,
            rng,
            (math.cos(a) * 0.2, math.sin(a) * 0.2, 0.56 + rng.uniform(-0.04, 0.08)),
            (0.27, 0.27, 0.24),
            subdiv=1,
            jitter=0.1,
        )


def pine_tree(bm, rng):
    trunk(bm, 0.22, 0.04)
    for z, r, h in ((0.18, 0.42, 0.45), (0.42, 0.33, 0.38), (0.64, 0.21, 0.36)):
        ret = bmesh.ops.create_cone(
            bm, cap_ends=True, segments=7, radius1=r, radius2=0.02, depth=h
        )
        for v in ret["verts"]:
            v.co.x *= 1 + rng.uniform(-0.08, 0.08)
            v.co.y *= 1 + rng.uniform(-0.08, 0.08)
        bmesh.ops.translate(bm, verts=ret["verts"], vec=(0, 0, z + h / 2))


reset()
objs = [
    build("crown_round", round_tree, 7, (1, 1, 1), 0.36),
    build("crown_cluster", cluster_tree, 11, (1, 1, 1), 0.3),
    build("crown_pine", pine_tree, 5, (1, 1, 1), 0.2),
]
for o in objs:
    print(o.name, "triangles", sum(len(p.vertices) - 2 for p in o.data.polygons))
DEST.parent.mkdir(parents=True, exist_ok=True)
bpy.ops.export_scene.gltf(
    filepath=str(DEST.resolve()),
    export_format="GLB",
    export_yup=True,
    export_apply=True,
)
print("wrote", DEST)
