"""공원 활엽수: 껍질 텍스처를 입힌 저폴리 줄기·가지 + 카메라를 향하는 사진 잎 스프라이트.

장식용 수목과 나홀로나무가 같이 쓴다. 이전 활엽수(수변무대 모델에서 뽑은 한 그루 1,500 삼각형)는
5,400그루를 그림자까지 그리면
프레임당 삼각형이 1,900만 개에 이르러, 줄기·가지는 각기둥(130 삼각형)으로, 잎은
나홀로나무처럼 항상 카메라를 향하는 사진 잎 뭉치(뭉치당 2 삼각형)로 그린다.
고정 방향 카드는 옆으로 서면 가시 같은 선이 되고 교차선이 드러나 쓰지 않는다.

- 잎 텍스처: 참고 사진(data/park/leaf-reference.webp, 배경 투명)에서 수관 전체와 잎이 빽빽한
  안쪽 세 곳을 잘라 2x2 아틀라스를 만든다. 안쪽 조각에는 수관 윤곽을 마스크로 씌우고, 네 타일
  모두 울퉁불퉁한 둥근 마스크를 더 씌운다. 사진에서 자른 아래쪽이 일자로 남으면 스프라이트
  모서리가 드러나기 때문이다.
- 껍질 텍스처: 주기 경계 잡음(FFT)으로 세로 골을 만들어, 줄기를 감아도 이음매가 없다.

crowns.glb와 같은 규격: 밑동이 원점, 높이 1, 가로 약 -0.5..0.5(Y 위). 웹 장면이 나무마다
(폭, 높이, 폭)으로 늘린다. 뭉치 위치도 같은 단위 공간이고, 지름은 폭에 대한 비율이다.

출력:
  public/models/park/park-tree.glb          줄기·가지(park_tree_wood)
  public/models/park/park-tree.json         뭉치: [x, y, z, 지름(음수면 좌우 반전), 타일, 밝기]
  public/models/park/park-tree-leaves.webp  잎 아틀라스 2x2
  public/models/park/park-tree-bark.webp    껍질(가로 한 바퀴, 세로 BARK_TILE m)

저장소 루트에서 실행:
  blender --background --factory-startup --python-exit-code 1 --python scripts/park/model-park-tree.py
"""

import json, math, random
import bpy, bmesh
import numpy as np
from mathutils import Vector, Matrix
from pathlib import Path

PHOTO = Path("data/park/leaf-reference.webp")
DEST = Path("public/models/park/park-tree.glb")
LEAF_TEX = Path("public/models/park/park-tree-leaves.webp")
CLUMPS = Path("public/models/park/park-tree.json")
BARK_TEX = Path("public/models/park/park-tree-bark.webp")
SEED = 7
CROWN_R = 3.9          # 수관 가로 반지름(m)
CROWN_RZ = 2.9         # 수관 세로 반지름
CROWN_Z = 5.6          # 수관 중심 높이
SHELL = 34             # 수관 겉 뭉치 수(가지 끝 뭉치 8개와 별도)
INNER = 6              # 수관 속을 메우는 어두운 뭉치 수
BARK_TILE = 3.8        # 껍질 텍스처 한 장이 덮는 길이(m)
BARK_SIZE = (256, 512)
TILE = 512
# 사진 영역(픽셀, 왼쪽 위 원점): 수관 전체, 그리고 잎이 빽빽한 안쪽 조각들.
CROWN_BOX = (210, 195, 810, 785)
PATCHES = [(380, 330, 640, 590), (290, 450, 550, 710), (500, 420, 760, 680)]

bpy.ops.wm.read_factory_settings(use_empty=True)


def save(pixels, size, path, alpha):
    """pixels: 위가 0행인 (H, W, 4) 배열."""
    w, h = size
    img = bpy.data.images.new(path.stem, w, h, alpha=alpha)
    img.pixels.foreach_set(np.ascontiguousarray(pixels[::-1], dtype=np.float32).ravel())
    path.parent.mkdir(parents=True, exist_ok=True)
    img.filepath_raw = str(path.resolve())
    img.file_format = "WEBP"
    img.save()


# --- 잎 아틀라스 ---------------------------------------------------------------------
def resize(px, size):
    """RGBA 배열을 Blender의 필터 축소로 다시 표본화한다."""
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


photo_image = bpy.data.images.load(str(PHOTO.resolve()))
pw, ph = photo_image.size
photo = np.array(photo_image.pixels[:], dtype=np.float32).reshape(ph, pw, 4)[::-1]  # 위가 0행
crown = resize(crop(photo, CROWN_BOX), TILE)
# 수관의 들쭉날쭉한 윤곽을 안쪽 조각의 마스크로 써서, 조각도 네모가 아니라 잎 뭉치로 보이게 한다.
tiles = [crown] + [
    np.concatenate([resize(crop(photo, box), TILE)[..., :3], crown[..., 3:4]], axis=2) for box in PATCHES
]
W = H = TILE * 2
atlas = np.zeros((H, W, 4), dtype=np.float32)
yy, xx = np.mgrid[0:TILE, 0:TILE].astype(np.float32)
centre = (TILE - 1) / 2
angle = np.arctan2(yy - centre, xx - centre)
wobble_rng = np.random.default_rng(3)
for i, tile in enumerate(tiles):
    row, col = divmod(i, 2)
    k = wobble_rng.uniform(0, 2 * math.pi, 3)
    wobble = 1 + 0.07 * np.sin(3 * angle + k[0]) + 0.05 * np.sin(5 * angle + k[1]) + 0.04 * np.sin(9 * angle + k[2])
    d = np.hypot(xx - centre, yy - centre) / (TILE * 0.47 * wobble)
    tile = tile.copy()
    tile[..., 3] *= np.clip((1 - d) / 0.12, 0, 1)
    atlas[row * TILE:(row + 1) * TILE, col * TILE:(col + 1) * TILE] = tile
# 오려 낸 가장자리에 하늘빛이 남아 있다. 초록보다 파란 잎은 없다.
atlas[..., 2] = np.minimum(atlas[..., 2], atlas[..., 1] * 0.75)
# 투명한 곳에 잎 색을 번지게 해 밉맵에서 뭉치 가장자리가 검게 물들지 않게 한다.
solid = atlas[..., 3:4] > 0.05
fill = atlas[..., :3] * solid
weight = solid.astype(np.float32)
for _ in range(6):
    fill = fill + np.roll(fill, 1, 0) + np.roll(fill, -1, 0) + np.roll(fill, 1, 1) + np.roll(fill, -1, 1)
    weight = weight + np.roll(weight, 1, 0) + np.roll(weight, -1, 0) + np.roll(weight, 1, 1) + np.roll(weight, -1, 1)
atlas[..., :3] = np.where(solid, atlas[..., :3], np.where(weight > 0, fill / np.maximum(weight, 1e-6), 0.1))
save(atlas, (W, H), LEAF_TEX, alpha=True)


# --- 껍질 텍스처 ---------------------------------------------------------------------
BW, BH = BARK_SIZE
fx = np.fft.fftfreq(BW)[None, :] * BW
fy = np.fft.fftfreq(BH)[:, None] * BH


def field(sx, sy, seed):
    """주기 경계 잡음: 가로 sx, 세로 sy 주파수까지 남긴다(평균 0, 표준편차 1)."""
    spectrum = np.fft.fft2(np.random.default_rng(seed).standard_normal((BH, BW)))
    f = np.real(np.fft.ifft2(spectrum * np.exp(-((fx / sx) ** 2 + (fy / sy) ** 2))))
    return (f - f.mean()) / f.std()


crack = np.clip(np.abs(field(10, 2.2, 1) + 0.45 * field(3, 3, 2)) / 1.1, 0, 1) ** 0.55
value = 0.55 * crack + 0.25 * np.clip(field(6, 5, 3) * 0.5 + 0.5, 0, 1) + 0.07 * field(60, 30, 4)
t = ((value - value.min()) / np.ptp(value))[..., None]
dark, mid, light = np.array([0.045, 0.032, 0.024]), np.array([0.20, 0.15, 0.11]), np.array([0.42, 0.37, 0.31])
bark_rgb = np.where(t < 0.5, dark + (mid - dark) * (t / 0.5), mid + (light - mid) * ((t - 0.5) / 0.5))
moss = np.clip(field(4, 4, 5) - 0.6, 0, 1)[..., None] * 0.35
bark_rgb = bark_rgb * (1 - moss) + np.array([0.12, 0.15, 0.07]) * moss
save(np.concatenate([bark_rgb, np.ones((BH, BW, 1))], axis=2), BARK_SIZE, BARK_TEX, alpha=False)


# --- 줄기·가지 -----------------------------------------------------------------------
def tube(bm, uv, path, radii, sides):
    """경로를 따라 가늘어지는 관(옆면만). 껍질 UV: u는 한 바퀴, v는 길이."""
    rings, vs = [], [0.0]
    for k in range(1, len(path)):
        vs.append(vs[-1] + (path[k] - path[k - 1]).length / BARK_TILE)
    for k, (c, r) in enumerate(zip(path, radii)):
        axis = (path[min(k + 1, len(path) - 1)] - path[max(k - 1, 0)]).normalized()
        helper = Vector((0, 0, 1)) if abs(axis.z) < 0.9 else Vector((1, 0, 0))
        u = axis.cross(helper).normalized()
        w = axis.cross(u)
        rings.append([bm.verts.new(c + (u * math.cos(a) + w * math.sin(a)) * r)
                      for a in (2 * math.pi * i / sides for i in range(sides))])
    for k in range(len(rings) - 1):
        for i in range(sides):
            j = (i + 1) % sides
            f = bm.faces.new((rings[k][i], rings[k][j], rings[k + 1][j], rings[k + 1][i]))
            us = (i / sides, (i + 1) / sides)
            for loop, co in zip(f.loops, ((us[0], vs[k]), (us[1], vs[k]), (us[1], vs[k + 1]), (us[0], vs[k + 1]))):
                loop[uv].uv = co


rng = random.Random(SEED)
bm = bmesh.new()
uv = bm.loops.layers.uv.new("UVMap")
fork = Vector((0.12, 0.05, 3.2))
# 줄기: 밑동을 살짝 벌리고 땅 아래로 묻어, 경사지에서도 뜨지 않게 한다.
tube(bm, uv, [Vector((0, 0, -0.2)), Vector((0, 0, 0.5)), Vector((0.05, 0.02, 1.9)), fork],
     [0.44, 0.31, 0.27, 0.22], 7)
tips = []
for k in range(4):
    a = k * (2 * math.pi / 4) + rng.uniform(-0.35, 0.35)
    out = Vector((math.cos(a), math.sin(a), 0))
    reach = rng.uniform(2.3, 3.1)
    mid_pt = fork + out * reach * 0.45 + Vector((0, 0, rng.uniform(1.1, 1.5)))
    tip = fork + out * reach + Vector((0, 0, rng.uniform(2.3, 3.0)))
    tube(bm, uv, [fork, mid_pt, tip], [0.16, 0.10, 0.045], 4)
    # 곁가지 하나: 중간에서 옆으로 갈라진다.
    side = out.cross(Vector((0, 0, 1))) * rng.choice((-1, 1))
    twig = mid_pt + (out * 0.5 + side * 0.9).normalized() * rng.uniform(1.4, 1.9) + Vector((0, 0, 0.9))
    tube(bm, uv, [mid_pt, twig], [0.075, 0.03], 3)
    tips += [tip, twig]
wood_mesh = bpy.data.meshes.new("park_tree_wood")
bm.to_mesh(wood_mesh)
bm.free()
for p in wood_mesh.polygons:
    p.use_smooth = True


# --- 잎 뭉치(스프라이트) -------------------------------------------------------------
# 웹에서 각 뭉치를 카메라를 향하는 사진 스프라이트로 그린다. 고정 방향 카드는 옆으로 서면
# 가시 같은 선이 되고, 카드끼리 교차하는 직선이 드러나기 때문이다.
centre = Vector((0, 0, CROWN_Z))
clumps = []                                       # (중심, 지름 m, 속 깊이 0~1)
for t in tips:                                    # 가지 끝에 잎을 달아 가지와 수관을 잇는다
    clumps.append((t + Vector((0, 0, 0.25)), rng.uniform(2.0, 2.5), 0.2))
golden = math.pi * (3 - math.sqrt(5))
for i in range(SHELL):                            # 수관 겉: 울퉁불퉁한 둥근 윤곽을 만든다
    z = 1 - (i + 0.5) / SHELL * 1.7               # 1 → -0.7, 수관 아래는 성기게
    r = math.sqrt(max(0.0, 1 - z * z))
    a = i * golden + rng.uniform(-0.2, 0.2)
    d = rng.uniform(0.78, 0.95)
    p = Vector((math.cos(a) * r * CROWN_R * d, math.sin(a) * r * CROWN_R * d, z * CROWN_RZ * d))
    clumps.append((centre + p, rng.uniform(1.7, 2.3) * (1.05 - 0.15 * z), 0.0))
for i in range(INNER):                            # 수관 속: 겉 뭉치 사이로 하늘이 보이지 않게 메운다
    a, z = rng.uniform(0, 2 * math.pi), rng.uniform(-0.4, 0.8)
    d = rng.uniform(0.25, 0.55)
    p = Vector((math.cos(a) * CROWN_R * d, math.sin(a) * CROWN_R * d, z * CROWN_RZ * d))
    clumps.append((centre + p, rng.uniform(2.6, 3.2), 1.0))


# --- 단위 크기로 맞추고 내보내기 ----------------------------------------------------
xy = [c.x + sgn * size / 2 for c, size, _ in clumps for sgn in (-1, 1)]
xy += [c.y + sgn * size / 2 for c, size, _ in clumps for sgn in (-1, 1)]
width = max(xy) - min(xy)
height = max(c.z + size / 2 for c, size, _ in clumps)
wood_mesh.transform(Matrix.Diagonal((1 / width, 1 / width, 1 / height, 1)))
out = []
for c, size, depth in clumps:
    # 속 뭉치는 그늘이 져 어둡다. 사진에 빛이 이미 들어 있어 겉은 거의 그대로 둔다.
    shade = round(0.6 if depth > 0.5 else rng.uniform(0.86, 1.0) - 0.08 * depth, 2)
    size_unit = round(size / width, 4) * (1 if rng.random() < 0.5 else -1)  # 음수: 좌우 반전
    # Blender Z 위 → glTF/three Y 위: (x, y, z) → (x, z, -y)
    out.append([round(c.x / width, 4), round(c.z / height, 4), round(-c.y / width, 4),
                size_unit, rng.choice((0, 1, 2, 3)), shade])
CLUMPS.write_text(json.dumps({"tiles": 2, "clumps": out}, separators=(",", ":")))

o = bpy.data.objects.new(wood_mesh.name, wood_mesh)
bpy.context.scene.collection.objects.link(o)
wood_tris = sum(len(p.vertices) - 2 for p in wood_mesh.polygons)
print("park_tree triangles: wood", wood_tris, "leaf sprites", len(out), "->", len(out) * 2,
      "total", wood_tris + len(out) * 2, "size m", round(width, 1), "x", round(height, 1))
DEST.parent.mkdir(parents=True, exist_ok=True)
bpy.ops.export_scene.gltf(filepath=str(DEST.resolve()), export_format="GLB", export_yup=True,
                          export_materials="NONE")
print("wrote", DEST, CLUMPS, LEAF_TEX, BARK_TEX)
