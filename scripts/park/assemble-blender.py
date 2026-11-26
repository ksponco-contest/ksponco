"""Assemble the editable park scene. Run in a new factory-startup Blender session."""

import json
import math
from pathlib import Path
import bpy
from mathutils import Vector
from mathutils.geometry import tessellate_polygon

root = Path.cwd()
scene = bpy.context.scene
if scene.name != "OlympicPark_MCP_Workspace" and bpy.data.filepath:
    raise RuntimeError("Start in a new scene before assembling the park.")
bpy.ops.object.select_all(action="SELECT")
bpy.ops.object.delete()
park = json.loads((root / "public/data/park.json").read_text())
grid = json.loads((root / "src/lib/geo/park-heights.json").read_text())
assets = root / "public/materials/park"


def elevation(x, z):
    u = (x - grid["x0"]) / grid["step"]
    v = (z - grid["z0"]) / grid["step"]
    c = math.floor(u)
    r = math.floor(v)
    i = r * grid["cols"] + c
    a = u - c
    b = v - r
    h = grid["heights"]
    n = grid["cols"]
    if b < a:
        return (1 - a) * h[i] + (a - b) * h[i + 1] + b * h[i + n + 1]
    return (1 - b) * h[i] + (b - a) * h[i + n] + a * h[i + n + 1]


def collection(name):
    col = bpy.data.collections.new(name)
    scene.collection.children.link(col)
    return col


def material(name, color, photo=None, alpha=False):
    m = bpy.data.materials.new(name)
    m.diffuse_color = (*color, 1)
    m.use_nodes = True
    nodes = m.node_tree.nodes
    connect = m.node_tree.links.new
    shader = nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (*color, 1)
    if photo:
        tex = nodes.new("ShaderNodeTexImage")
        tex.image = bpy.data.images.load(
            str(assets / (photo + ".webp")), check_existing=True
        )
        connect(tex.outputs["Color"], shader.inputs["Base Color"])
        if alpha:
            connect(tex.outputs["Alpha"], shader.inputs["Alpha"])
        normal = assets / (photo + "-normal.webp")
        if normal.is_file():
            nt = nodes.new("ShaderNodeTexImage")
            nt.image = bpy.data.images.load(str(normal), check_existing=True)
            nt.image.colorspace_settings.name = "Non-Color"
            nm = nodes.new("ShaderNodeNormalMap")
            connect(nt.outputs["Color"], nm.inputs["Color"])
            connect(nm.outputs["Normal"], shader.inputs["Normal"])
    return m


def mesh_object(name, verts, faces, mat, col):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    mesh.materials.append(mat)
    o = bpy.data.objects.new(name, mesh)
    col.objects.link(o)
    return o


land = collection("01 · 지형과 수계")
venues = collection("02 · 건축")
grove = collection("03 · 수목")
street = collection("04 · 산책로 시설")
finishes = [
    ("ground", "grass", 5),
    ("grass", "grass", 5),
    ("plaza", "pavers", 1.65),
    ("path", "pavers", 1.65),
    ("parking", "asphalt", 4),
    ("court", "asphalt", 4),
    ("road", "asphalt", 4),
    ("footway", "pavers", 1.65),
    ("paint", None, 1),
    ("water", None, 5),
]
for level, (kind, texture, scale) in enumerate(finishes):
    data = park["terrainMeshes"][kind]
    xz = data["xz"]
    idx = data["index"]
    vertices = [
        (x, -z, elevation(x, z) + max(level - 1, 0) * 0.018)
        for x, z in zip(xz[::2], xz[1::2])
    ]
    faces = [idx[i : i + 3] for i in range(0, len(idx), 3)]
    mat = material(
        kind, (0.11, 0.29, 0.26) if kind == "water" else (0.68, 0.7, 0.62), texture
    )
    obj = mesh_object(kind, vertices, faces, mat, land)
    g = obj.data
    uv = g.uv_layers.new()
    for p in g.polygons:
        if p.normal.z < 0:
            p.flip()
        p.use_smooth = kind != "water"
    for loop in g.loops:
        x, y, _ = vertices[loop.vertex_index]
        uv.data[loop.index].uv = (x / scale, y / scale)

concrete = material("일반 건물", (0.54, 0.55, 0.48))
for b in park["buildings"]:
    x, z = b["center"]
    base = elevation(x, z)
    name = (b.get("name") or {}).get("ko", b["id"])
    if b.get("modelUrl"):
        bpy.ops.import_scene.gltf(filepath=str(root / ("public" + b["modelUrl"])))
        for obj in list(bpy.context.selected_objects):
            if obj.parent is None:
                obj.location += Vector((x, -z, base))
            for col in list(obj.users_collection):
                col.objects.unlink(obj)
            venues.objects.link(obj)
            obj.name = name
    else:
        rings = [
            [Vector((px, -pz, 0)) for px, pz in ring[:-1]] for ring in b["footprint"]
        ]
        points = [v for ring in rings for v in ring]
        n = len(points)
        vertices = [(v.x, v.y, base + h) for h in (0, b["height"]) for v in points]
        faces = [tuple(n + j for j in tri) for tri in tessellate_polygon(rings)]
        start = 0
        for ring in rings:
            for j in range(len(ring)):
                k = start + (j + 1) % len(ring)
                i = start + j
                faces.append((i, k, k + n, i + n))
            start += len(ring)
        mesh_object(name, vertices, faces, concrete, venues)


def repeated(name, mesh, col, pos, rot, scale):
    o = bpy.data.objects.new(name, mesh)
    col.objects.link(o)
    o.location = pos
    o.rotation_euler.z = rot
    o.scale = scale
    return o


foliage = [
    material("잎 " + str(s), (0.26, 0.37, 0.16), "canopy-" + str(s), True)
    for s in (17, 39)
]
wood = material("수피", (0.18, 0.13, 0.08))
profiles = []
for i, leaf in enumerate(foliage):
    verts = []
    faces = []
    for j in range(3):
        dx = 0.5 * math.cos(j * math.pi / 3)
        dy = 0.5 * math.sin(j * math.pi / 3)
        k = len(verts)
        verts.extend([(-dx, -dy, 0.23), (dx, dy, 0.23), (dx, dy, 1), (-dx, -dy, 1)])
        faces.append((k, k + 1, k + 2, k + 3))
    k = len(verts)
    for h, r in [(0, 0.032), (0.28, 0.021)]:
        for j in range(7):
            a = j * math.tau / 7
            verts.append((r * math.cos(a), r * math.sin(a), h))
    faces.extend(
        (k + j, k + (j + 1) % 7, k + (j + 1) % 7 + 7, k + j + 7) for j in range(7)
    )
    mesh = bpy.data.meshes.new("활엽수 " + str(i))
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    mesh.materials.append(leaf)
    mesh.materials.append(wood)
    uv = mesh.uv_layers.new()
    for p in mesh.polygons:
        if p.index >= 3:
            p.material_index = 1
        else:
            for j, li in enumerate(p.loop_indices):
                uv.data[li].uv = [(0, 0), (1, 0), (1, 1), (0, 1)][j]
    profiles.append(mesh)
for i, (x, z) in enumerate(park["decorativeTrees"]["points"]):
    w = 6.2 + i % 11 * 0.57
    h = w * (0.76 + i % 3 * 0.09) + 1.7 + i % 5 * 0.24
    repeated("수목", profiles[i % 2], grove, (x, -z, elevation(x, z)), i, (w, w, h))


# Use the same near-camera meshes as the pedestrian web renderer.
def detailed_trees():
    nearby = sorted(
        [o for o in grove.objects],
        key=lambda o: (o.location.x - 50) ** 2 + (o.location.y + 112) ** 2,
    )
    ids = {o.name: i for i, o in enumerate(grove.objects)}
    for parity, seed in enumerate((17, 39)):
        bpy.ops.import_scene.gltf(
            filepath=str(root / f"public/models/park/tree-{seed}.glb")
        )
        tree = next(o for o in bpy.context.selected_objects if o.type == "MESH")
        for o in nearby[:24]:
            if (
                ids[o.name] % 2 == parity
                and (o.location.x - 50) ** 2 + (o.location.y + 112) ** 2 < 65**2
            ):
                o.data = tree.data
        bpy.data.objects.remove(tree, do_unlink=True)


detailed_trees()

metal = material("시설 금속", (0.14, 0.17, 0.16))
timber = material("벤치 목재", (0.4, 0.24, 0.13))


def furniture(kind, boxes):
    verts = []
    faces = []
    for x, y, z, w, d, h in boxes:
        k = len(verts)
        verts.extend(
            (x + sx * w / 2, y + sy * d / 2, z + sz * h / 2)
            for sz in (-1, 1)
            for sx, sy in [(-1, -1), (1, -1), (1, 1), (-1, 1)]
        )
        faces.extend(
            tuple(k + j for j in face)
            for face in [
                (3, 2, 1, 0),
                (4, 5, 6, 7),
                (0, 1, 5, 4),
                (1, 2, 6, 5),
                (2, 3, 7, 6),
                (3, 0, 4, 7),
            ]
        )
    m = bpy.data.meshes.new(kind)
    m.from_pydata(verts, [], faces)
    m.update()
    m.materials.append(metal)
    m.materials.append(timber)
    if kind == "bench":
        for p in list(m.polygons)[:12]:
            p.material_index = 1
    return m


items = {
    "bench": furniture(
        "bench",
        [
            (0, 0, 0.47, 1.85, 0.48, 0.09),
            (0, -0.22, 0.77, 1.85, 0.06, 0.29),
            (-0.66, 0, 0.23, 0.09, 0.42, 0.46),
            (0.66, 0, 0.23, 0.09, 0.42, 0.46),
        ],
    ),
    "lamp": furniture(
        "lamp", [(0, 0, 2.15, 0.11, 0.11, 4.3), (0, -0.24, 4.25, 0.28, 0.62, 0.12)]
    ),
}
for f in park["fixtures"]:
    x, z = f["position"]
    repeated(
        f["kind"],
        items[f["kind"]],
        street,
        (x, -z, elevation(x, z) + 0.12),
        f["yaw"],
        (1, 1, 1),
    )

world = scene.world or bpy.data.worlds.new("Daylight")
scene.world = world
world.use_nodes = True
sky = world.node_tree.nodes.new("ShaderNodeTexEnvironment")
sky.image = bpy.data.images.load(str(assets / "daylight.hdr"))
world.node_tree.links.new(
    sky.outputs["Color"], world.node_tree.nodes.get("Background").inputs["Color"]
)
bpy.ops.object.camera_add(location=(50, -112, elevation(50, 112) + 1.78))
cam = bpy.context.object
cam.name = "KSPO DOME · 보행 시점"
cam.data.lens = 26
cam.data.clip_end = 5000
cam.rotation_euler = (
    (Vector((0, 0, 9)) - cam.location).to_track_quat("-Z", "Y").to_euler()
)
scene.camera = cam
for screen in bpy.data.screens:
    for a in screen.areas:
        if a.type == "VIEW_3D":
            r = a.spaces.active.region_3d
            r.view_distance = 2150
            r.view_location = (-390, 0, 0)
            a.spaces.active.clip_end = 10000
            a.spaces.active.overlay.show_overlays = False
            a.spaces.active.shading.color_type = "MATERIAL"
bpy.ops.file.pack_all()
bpy.ops.wm.save_as_mainfile(
    filepath=str(root / "data/park/olympic-park.blend"), compress=True
)
