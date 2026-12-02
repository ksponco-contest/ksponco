"""Run with Blender --background --factory-startup --python scripts/park/model-venues.py."""

import json
import sys
from math import atan2, cos, sin, sqrt, tau
from pathlib import Path

import bpy
from mathutils import Vector
from mathutils.geometry import tessellate_polygon

park = json.loads(Path("public/data/park.json").read_text())
destination = Path("public/models/park")
destination.mkdir(parents=True, exist_ok=True)

# Rings specify fractions of footprint and of the estimated building height.
profiles = {
    "kspodome": [
        (1, 0.0),
        (1, 0.16),
        (0.97, 0.18),
        (0.97, 0.47),
        (1.03, 0.49),
        (1.03, 0.56),
        (0.93, 0.67),
        (0.72, 0.84),
        (0.44, 0.96),
        (0.15, 1),
    ],
    "handball": [
        (1, 0),
        (1, 0.15),
        (0.97, 0.18),
        (0.97, 0.55),
        (1.03, 0.58),
        (1.03, 0.68),
        (0.82, 0.84),
        (0.38, 1),
    ],
    "hall": [
        (1, 0),
        (1, 0.18),
        (0.98, 0.2),
        (0.98, 0.69),
        (1.02, 0.72),
        (1.02, 0.81),
        (0.88, 0.82),
        (0.88, 0.96),
    ],
    "art": [
        (1, 0),
        (1, 0.17),
        (0.98, 0.2),
        (0.98, 0.62),
        (1.015, 0.66),
        (1.015, 0.76),
        (0.80, 0.77),
        (0.80, 0.97),
    ],
    "swimming": [(1, 0), (1, 0.15), (0.98, 0.18), (0.98, 0.53), (1, 0.56), (1, 0.60)],
    "velodrome": [
        (1, 0),
        (1, 0.17),
        (0.97, 0.21),
        (0.97, 0.85),
        (1, 0.91),
        (0.99, 0.99),
        (0.89, 0.94),
        (0.88, 0.79),
        (0.81, 0.72),
        (0.79, 0.55),
        (0.72, 0.39),
        # Keep the infield above the baked park terrain and its court markings.
        (0.60, 0.20),
    ],
    "stage": [
        (1, 0),
        (1, 0.18),
        (0.96, 0.20),
        (0.96, 0.56),
        (1.09, 0.63),
        (1.09, 0.78),
        (0.82, 0.93),
        (0.48, 1),
    ],
}


# Convert sRGB paint swatches to linear vertex colours used by glTF.
def paint(hexcode):
    values = [int(hexcode[i : i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(
        v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in values
    ) + (1,)


for building in park["buildings"]:
    if not building.get("modelUrl"):
        continue
    key = Path(building["modelUrl"]).stem
    if "--" in sys.argv and key not in sys.argv[sys.argv.index("--") + 1:]:
        continue
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete()
    cx, cz = building["center"]
    height = building["height"]
    outline = [Vector((x - cx, cz - z)) for x, z in building["footprint"][0][:-1]]
    if (
        sum(a.x * b.y - b.x * a.y for a, b in zip(outline, outline[1:] + outline[:1]))
        < 0
    ):
        outline.reverse()
    verts = []
    faces = []
    colors = []

    def face(ids, color):
        faces.append(ids)
        colors.append(paint(color))

    # Principal axes orient the gate wings and pool roof to the OSM footprint.
    theta = 0.5 * atan2(
        2 * sum(p.x * p.y for p in outline), sum(p.x * p.x - p.y * p.y for p in outline)
    )
    axis = Vector((cos(theta), sin(theta)))
    cross = Vector((-axis.y, axis.x))

    def point(u, v, h):
        p = axis * u + cross * v
        return (p.x, p.y, h)

    def quad(points, tint):
        start = len(verts)
        verts.extend(points)
        face(tuple(range(start, start + len(points))), tint)

    if key == "peace-gate":
        span = max(p.dot(axis) for p in outline) - min(p.dot(axis) for p in outline)
        depth = max(p.dot(cross) for p in outline) - min(p.dot(cross) for p in outline)
        for sign in (-1, 1):
            u = sign * span * 0.22
            for bottom, top in [(0, height * 0.78)]:
                corners = [
                    (u - span * 0.04, -depth * 0.24),
                    (u + span * 0.04, -depth * 0.24),
                    (u + span * 0.04, depth * 0.24),
                    (u - span * 0.04, depth * 0.24),
                ]
                for a, b in zip(corners, corners[1:] + corners[:1]):
                    quad(
                        [
                            point(*a, bottom),
                            point(*b, bottom),
                            point(*b, top),
                            point(*a, top),
                        ],
                        "ddcbb1",
                    )

        def wing(t, side, lower=False):
            w = depth * (0.30 + 0.16 * (1 - abs(t)))
            return point(
                t * span * 0.5,
                side * w + depth * 0.08 * t * t,
                height * (0.76 + 0.24 * t * t) - (0.95 if lower else 0),
            )

        for i in range(20):
            a, b = i / 10 - 1, (i + 1) / 10 - 1
            quad([wing(a, -1), wing(b, -1), wing(b, 1), wing(a, 1)], "f5e9d4")
            quad(
                [
                    wing(a, 1, True),
                    wing(b, 1, True),
                    wing(b, -1, True),
                    wing(a, -1, True),
                ],
                ["a45b45", "638c88", "c9aa61"][i % 3],
            )
            for side in (-1, 1):
                quad(
                    [
                        wing(a, side),
                        wing(b, side),
                        wing(b, side, True),
                        wing(a, side, True),
                    ],
                    "be9168",
                )
    elif key != "kspodome":
        rings = profiles[key]
        roofs = {
            "kspodome": ("c6cac9", "aeb8bb"),
            "handball": ("eaede9", "d6dbd9"),
            "hall": ("f0d1a9", "dab691"),
            "art": ("cc9f8b", "b18a79"),
            "stage": ("e5c590", "c9a971"),
        }
        panels = roofs.get(key, ("e0dfcd", "c2c6b8"))
        for scale, level in rings:
            for p in outline:
                verts.append((p.x * scale, p.y * scale, height * level))
        n = len(outline)
        for j in range(len(rings) - 1):
            for i in range(n):
                k = (i + 1) % n
                ids = (j * n + i, j * n + k, (j + 1) * n + k, (j + 1) * n + i)
                if j == 2:
                    # Glazing bays and stone piers along the exact exterior edge.
                    bottom, right, topright, top = (Vector(verts[idx]) for idx in ids)
                    bays = max(1, round((right - bottom).length / 7))
                    for bay in range(bays):
                        for lo, hi, color in [
                            (bay / bays, (bay + 0.8) / bays, "507478"),
                            ((bay + 0.8) / bays, (bay + 1) / bays, "d5c2a5"),
                        ]:
                            start = len(verts)
                            verts.extend(
                                [
                                    bottom.lerp(right, lo),
                                    bottom.lerp(right, hi),
                                    top.lerp(topright, hi),
                                    top.lerp(topright, lo),
                                ]
                            )
                            face(tuple(range(start, start + 4)), color)
                else:
                    color = (
                        ("c8b799", "f0e1c7", "", "f4e7cf", "b4a18b")[j]
                        if j < 5
                        else panels[i % 2]
                    )
                    if key == "velodrome" and j >= 5:
                        color = [
                            "a8b3a0",
                            "f4e5cc",
                            "a8b3a0",
                            "f4e5cc",
                            "bc9070",
                            "bb7958",
                        ][j - 5]
                    face(ids, color)
        last = (len(rings) - 1) * n
        cap = [Vector(verts[last + i]) for i in range(n)]
        if key == "swimming":
            # Intersect the roof outline with narrow strips to form a barrel vault.
            extent = max(abs(p.dot(axis)) for p in outline)

            def clip(poly, edge, sign):
                result = []
                for a, b in zip(poly, poly[1:] + poly[:1]):
                    da = (a.dot(axis) - edge) * sign
                    db = (b.dot(axis) - edge) * sign
                    if da >= 0:
                        result.append(a)
                    if (da >= 0) != (db >= 0):
                        result.append(a.lerp(b, da / (da - db)))
                return result

            for j in range(16):
                a, b = extent * (j / 8 - 1), extent * ((j + 1) / 8 - 1)
                poly = clip(clip(outline, a, 1), b, -1)
                if len(poly) < 3:
                    continue
                za = height * (0.6 + 0.4 * sqrt(max(0, 1 - (a / extent) ** 2)))
                zb = height * (0.6 + 0.4 * sqrt(max(0, 1 - (b / extent) ** 2)))
                pts = [
                    (p.x, p.y, za + (zb - za) * (p.dot(axis) - a) / (b - a))
                    for p in poly
                ]
                roofcolor = "739a9e" if j in (4, 8, 12) else "e9e8d8"
                for tri in tessellate_polygon([[Vector(pt) for pt in pts]]):
                    quad([pts[k] for k in tri], roofcolor)
                for k, (p, q) in enumerate(zip(poly, poly[1:] + poly[:1])):
                    if abs((p - q).dot(axis)) > 0.001:
                        quad(
                            [
                                (*p, height * 0.6),
                                (*q, height * 0.6),
                                pts[(k + 1) % len(pts)],
                                pts[k],
                            ],
                            "aebbb2",
                        )
        else:
            for tri in tessellate_polygon([cap]):
                face(
                    tuple(last + i for i in tri),
                    "79a279" if key == "velodrome" else panels[0],
                )

    def beam(a, b, radius, tint, sides=6):
        a, b = Vector(a), Vector(b)
        along = (b - a).normalized()
        tangent = along.cross(Vector((0, 0, 1)))
        if tangent.length < 0.01:
            tangent = along.cross(Vector((0, 1, 0)))
        tangent.normalize()
        bitangent = along.cross(tangent)
        offsets = [
            radius * (cos(tau * k / sides) * tangent + sin(tau * k / sides) * bitangent)
            for k in range(sides)
        ]
        for k, off in enumerate(offsets):
            nxt = offsets[(k + 1) % sides]
            quad([a + off, a + nxt, b + nxt, b + off], tint)

    if key in ("handball", "art", "hall", "swimming"):
        for i, p in enumerate(outline):
            q = outline[(i + 1) % len(outline)]
            span = (q - p).length
            if span < 0.5:
                continue
            along = (q - p).normalized()
            outward = Vector((along.y, -along.x))

            def facade(u, offset, z):
                site = p + u * along + offset * outward
                return (site.x, site.y, z)

            # Concrete piers and two levels of glazing, built in metre units.
            bays = max(1, round(span / 4.8))
            for k in range(bays):
                left = span * k / bays
                right = span * (k + 1) / bays
                if right - left < 1.1:
                    continue
                for bottom, top in [(0.18, 2.5), (2.6, 3.1)]:
                    quad(
                        [
                            facade(left + 0.22, 0.10, bottom),
                            facade(right - 0.22, 0.10, bottom),
                            facade(right - 0.22, 0.10, top),
                            facade(left + 0.22, 0.10, top),
                        ],
                        "385762",
                    )
                beam(
                    facade(left, 0.38, 0),
                    facade(left, 0.38, height * 0.47),
                    0.19,
                    "acafa9",
                )
                if k % 3 == 0:
                    mid = (left + right) / 2
                    beam(
                        facade(mid, 0.14, 0.18), facade(mid, 0.14, 2.5), 0.04, "bdc8c7"
                    )
            if span > 3:
                quad(
                    [
                        facade(0, 0.05, 3.35),
                        facade(span, 0.05, 3.35),
                        facade(span, 1.65, 3.22),
                        facade(0, 1.65, 3.22),
                    ],
                    "bac3c3",
                )
                quad(
                    [
                        facade(0, 1.65, 3.22),
                        facade(span, 1.65, 3.22),
                        facade(span, 1.65, 3.06),
                        facade(0, 1.65, 3.06),
                    ],
                    "666f71",
                )
            if key in ("kspodome", "handball"):
                for (sr, sh), (er, eh) in zip(rings[5:], rings[6:]):
                    beam(
                        (sr * p.x, sr * p.y, sh * height + 0.12),
                        (er * p.x, er * p.y, eh * height + 0.12),
                        0.18,
                        "e5e9e6",
                    )
                if i % 2 == 0:
                    beam(
                        facade(0, 0.65, 0.2),
                        (1.025 * p.x, 1.025 * p.y, height * 0.52),
                        0.32,
                        "c6c6bd",
                    )

    if key == "kspodome":
        rx = max(abs(p.dot(axis)) for p in outline)
        ry = max(abs(p.dot(cross)) for p in outline)

        def shell(angle, radius, level):
            return Vector(point(rx * radius * cos(angle), ry * radius * sin(angle), height * level))

        # Orient the signed entrance toward the southern approach. The outer bays
        # are straight chords; the inner membrane creases turn toward the hub.
        bays = 16
        step = tau / bays
        start = -tau / 4 - theta - step / 2
        screen_faces = []
        text_material = bpy.data.materials.new("Enamel lettering")
        text_material.use_nodes = True
        text_material.node_tree.nodes.get("Principled BSDF").inputs["Base Color"].default_value = paint("143875")

        def lettering(body, position, angle, size, font=None):
            bpy.ops.object.text_add(location=position, rotation=(tau / 4, 0, angle))
            obj = bpy.context.object
            obj.data.body = body
            obj.data.size = size
            obj.data.align_x = "CENTER"
            obj.data.extrude = 0.036
            obj.data.shear = 0.13
            if font:
                obj.data.font = font
            obj.data.materials.append(text_material)
            bpy.ops.object.convert(target="MESH")

        for bay in range(bays):
            a = start + step * bay
            b = a + step
            left, right = shell(a, 1.015, .71), shell(b, 1.015, .71)
            foot = shell(b, .975, .018)
            inner, end = shell(a, .78, .82), shell(b, .78, .82)
            fold, next_fold = shell(a+.13, .31, .945), shell(b+.13, .31, .945)
            hub, next_hub = shell(a, .021, 1), shell(b, .021, 1)
            quad([hub, fold, next_fold], "d8dad7")
            quad([hub, next_fold, next_hub], "dddeda")
            quad([fold, inner, end], "d8d9d5")
            quad([fold, end, next_fold], "d4d6d3")
            quad([shell(a, 0, 1.012), hub, next_hub], "b9bdbb")
            for i in range(1, 7):
                t = i/7
                beam(inner.lerp(end,t), fold.lerp(next_fold,t), .035, "b8bcb9", 4)
            beam(inner,fold,.22,"a6aba9")
            for p, q, r in [(inner,fold,.12),(fold,hub,.14),(hub,next_hub,.10),
                            (left,right,.36),(left,inner,.34),(left,foot,.42),(right,foot,.36)]:
                beam(p,q,r,"e7e7e3")
            # Layered space frame with radial rafters, transverse chords and X webs.
            for j in range(8):
                lo, hi = j/8, (j+1)/8
                outer = left.lerp(right,lo)
                inward = inner.lerp(end,lo)
                beam(outer,inward,.16,"e9e9e4")
                for k in range(3):
                    f, g = k/3, (k+1)/3
                    p = outer.lerp(inward,f)
                    q = left.lerp(right,hi).lerp(inner.lerp(end,hi),f)
                    s = outer.lerp(inward,g)
                    lower = p.lerp(q,.5).lerp(s,.34) - Vector((0,0,.95))
                    beam(p,q,.12,"d3d4cf")
                    beam(q,s,.09,"e1e1dc")
                    beam(p,lower,.10,"b9bcb8")
                    beam(lower,s,.10,"c9ccc8")
            # Recessed stadium drum, deep horizontal louvres and glazed door bays.
            for lo, hi, tint in [(0,.19,"385762"),(.19,.25,"434745"),(.25,.68,"353a3b")]:
                quad([shell(a,.86,lo),shell(b,.86,lo),shell(b,.86,hi),shell(a,.86,hi)],tint)
            for band in range(9):
                z = .26 + band*.044
                quad([shell(a,.86,z),shell(b,.86,z),shell(b,.88,z+.012),shell(a,.88,z+.012)],"90918c")
            for j in range(9):
                t = j/9
                beam(shell(a,.866,0).lerp(shell(b,.866,0),t),
                     shell(a,.866,.18).lerp(shell(b,.866,.18),t),.11,"afb1ac",4)
            quad([shell(a,.87,.68),shell(b,.87,.68),end,inner],"646865")
            for j in range(4):
                t = (j+1)/5
                beam(left.lerp(right,t),left.lerp(foot,t),.15,"d7d9d4")
            screen_faces.append(len(faces))
            quad([left,foot,right],"dcddd8")
            if bay == 0:
                tangent = (right-left).normalized()
                angle = atan2(tangent.y,tangent.x)
                normal = Vector((tangent.y,-tangent.x,0))
                anchor = left.lerp(right,.64).lerp(foot,.24) + normal*.28
                lettering("KSPO DOME", anchor, angle, 2.05)
                font_path = Path("/System/Library/Fonts/AppleSDGothicNeo.ttc")
                if font_path.exists():
                    lettering("올림픽체조경기장", anchor + tangent*1.5 - Vector((0,0,.82)),
                              angle,.74,bpy.data.fonts.load(str(font_path)))
    mesh = bpy.data.meshes.new(key)
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(key, mesh)
    bpy.context.collection.objects.link(obj)
    attr = mesh.color_attributes.new(name="Color", type="FLOAT_COLOR", domain="CORNER")
    for poly, color in zip(mesh.polygons, colors):
        for idx in poly.loop_indices:
            attr.data[idx].color = color
    glass = bpy.data.materials.new(key + " glazing")
    glass.use_nodes = True
    glass_shader = glass.node_tree.nodes.get("Principled BSDF")
    glass_shader.inputs["Base Color"].default_value = paint("476977")
    glass_shader.inputs["Metallic"].default_value = 0.52
    glass_shader.inputs["Roughness"].default_value = 0.22
    mat = bpy.data.materials.new(key + " paint")
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get("Principled BSDF")
    node = mat.node_tree.nodes.new("ShaderNodeVertexColor")
    node.layer_name = "Color"
    mat.node_tree.links.new(node.outputs["Color"], shader.inputs["Base Color"])
    shader.inputs["Roughness"].default_value = 0.85
    obj.data.materials.append(mat)
    obj.data.materials.append(glass)
    glazing = {paint("385762"), paint("507478"), paint("739a9e")}
    for poly, color in zip(mesh.polygons, colors):
        if color in glazing:
            poly.material_index = 1
    if key == "kspodome":
        # A repeating punched-metal sheet with alternating open inspection slots.
        # Alpha masking retains parallax against the structural steel behind it.
        tile = bpy.data.images.new("Perforated aluminium", width=128, height=128, alpha=True)
        pixels = []
        for y in range(128):
            for x in range(128):
                hole = ((x % 8)-3.5)**2 + ((y % 8)-3.5)**2 < 7
                slot = (22 < (x - y // 3) % 128 < 61 and 32 < y < 58)
                pixels.extend((.78,.79,.77,0 if hole or slot else 1))
        tile.pixels[:] = pixels
        tile.pack()
        sheet = bpy.data.materials.new("Punched aluminium")
        sheet.use_nodes = True
        sheet.alpha_threshold = .5
        tex = sheet.node_tree.nodes.new("ShaderNodeTexImage")
        tex.image = tile
        bsdf = sheet.node_tree.nodes.get("Principled BSDF")
        sheet.node_tree.links.new(tex.outputs["Color"],bsdf.inputs["Base Color"])
        cutout = sheet.node_tree.nodes.new("ShaderNodeMath")
        cutout.operation = "GREATER_THAN"
        cutout.inputs[1].default_value = .48
        sheet.node_tree.links.new(tex.outputs["Alpha"],cutout.inputs[0])
        sheet.node_tree.links.new(cutout.outputs[0],bsdf.inputs["Alpha"])
        bsdf.inputs["Metallic"].default_value = .48
        bsdf.inputs["Roughness"].default_value = .46
        sheet.use_backface_culling = False
        mesh.materials.append(sheet)
        uv = mesh.uv_layers.new(name="Sheet repeat")
        for index in screen_faces:
            poly = mesh.polygons[index]
            poly.material_index = 2
            for loop, coord in zip(poly.loop_indices, [(0,6),(10,0),(10,6)]):
                uv.data[loop].uv = coord
    bpy.ops.export_scene.gltf(
        filepath=str((destination / (key + ".glb")).resolve()),
        export_format="GLB",
        export_yup=True,
    )
