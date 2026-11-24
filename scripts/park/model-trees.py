"""Grow two metre-scale broadleaf meshes for the pedestrian level of detail."""

import bpy, math, random
from mathutils import Vector
from pathlib import Path


def grow(seed):
    rng = random.Random(seed)
    vertices = []
    faces = []
    colors = []

    def face(points, color):
        k = len(vertices)
        vertices.extend(tuple(p) for p in points)
        faces.append(tuple(range(k, len(vertices))))
        colors.append(color)

    def beam(a, b, r0, r1):
        axis = (b - a).normalized()
        side = axis.cross(Vector((0.9, 0.2, 0))).normalized()
        up = axis.cross(side)
        ring = [
            math.cos(i * math.tau / 6) * side + math.sin(i * math.tau / 6) * up
            for i in range(6)
        ]
        for i, v in enumerate(ring):
            w = ring[(i + 1) % 6]
            t = rng.uniform(0.78, 1.09)
            face(
                [a + r0 * v, a + r0 * w, b + r1 * w, b + r1 * v],
                (0.17 * t, 0.125 * t, 0.084 * t),
            )

    def shoot(a, angle, elev, length, radius, depth):
        direction = Vector(
            (
                math.cos(angle) * math.cos(elev),
                math.sin(angle) * math.cos(elev),
                math.sin(elev),
            )
        )
        b = a + direction * length
        beam(a, b, radius, radius * 0.68)
        if depth:
            for sign in (-1, 1):
                shoot(
                    b,
                    angle + sign * rng.uniform(0.35, 0.91),
                    max(0.04, min(1.4, elev + rng.uniform(-0.32, 0.31))),
                    length * rng.uniform(0.58, 0.82),
                    radius * 0.63,
                    depth - 1,
                )
        else:
            # Leaf sprays face different directions and enclose a volume.
            for j in range(58):
                t = rng.random() * math.tau
                v = rng.uniform(-1, 1)
                rad = rng.random() ** (1 / 3)
                p = b + Vector(
                    (
                        math.cos(t) * math.sqrt(1 - v * v) * rad * 0.78,
                        math.sin(t) * math.sqrt(1 - v * v) * rad * 0.78,
                        v * rad * 0.56,
                    )
                )
                drift = rng.random() * math.tau
                d = Vector(
                    (math.cos(drift), math.sin(drift), rng.uniform(-0.55, 0.8))
                ) * rng.uniform(0.10, 0.23)
                cross = Vector(
                    (-math.sin(drift), math.cos(drift), rng.uniform(-1, 1))
                ) * rng.uniform(0.045, 0.09)
                light = rng.uniform(0.68, 1.23) * (0.8 + 0.038 * p.z)
                color = (0.115 * light, 0.235 * light, 0.044 * light)
                face([p - d, p + cross, p + d, p - cross], color)

    old = Vector((0, 0, -0.12))
    for i in range(7):
        top = Vector((0.09 * math.sin(i), 0.05 * math.cos(i), 1.5 + i * 0.7))
        beam(old, top, 0.25 - i * 0.026, 0.22 - i * 0.027)
        if i:
            for j in range(2):
                angle = i * 2.39 + j * math.pi + rng.uniform(-0.25, 0.25)
                shoot(top, angle, 0.54 + i * 0.055, 1.95 - i * 0.09, 0.13 - i * 0.01, 3)
        old = top
    xs = [p[0] for p in vertices]
    ys = [p[1] for p in vertices]
    zs = [p[2] for p in vertices]
    width = max(max(xs) - min(xs), max(ys) - min(ys))
    height = max(zs)
    vertices = [(x / width, y / width, z / height) for x, y, z in vertices]
    mesh = bpy.data.meshes.new("Broadleaf")
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    obj = bpy.data.objects.new("Broadleaf", mesh)
    bpy.context.collection.objects.link(obj)
    attr = mesh.color_attributes.new(name="Tint", type="FLOAT_COLOR", domain="CORNER")
    for poly, c in zip(mesh.polygons, colors):
        for idx in poly.loop_indices:
            attr.data[idx].color = (*c, 1)
    mat = bpy.data.materials.new("Bark and leaf")
    mat.use_nodes = True
    bs = mat.node_tree.nodes.get("Principled BSDF")
    node = mat.node_tree.nodes.new("ShaderNodeVertexColor")
    node.layer_name = "Tint"
    mat.node_tree.links.new(node.outputs["Color"], bs.inputs["Base Color"])
    bs.inputs["Roughness"].default_value = 0.94
    obj.data.materials.append(mat)
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=str(Path(f"public/models/park/tree-{seed}.glb").resolve()),
        use_selection=True,
        export_format="GLB",
    )
    bpy.data.objects.remove(obj, do_unlink=True)


for seed in (17, 39):
    grow(seed)
