import { useLayoutEffect, useMemo } from "react";
import { useLoader } from "@react-three/fiber";
import { useGLTF, useTexture } from "@react-three/drei";
import {
  Color,
  FileLoader,
  InstancedBufferAttribute,
  type InstancedMesh,
  type Mesh,
  PlaneGeometry,
  RepeatWrapping,
  SRGBColorSpace,
  type Texture,
} from "three";
import { leafSpriteDepthMaterial, leafSpriteMaterial } from "./leafSprite";

// 공원 활엽수: 껍질을 입힌 줄기·가지(GLB)와 카메라를 향하는 사진 잎 뭉치(JSON)
// (scripts/park/model-park-tree.py). 장식용 수목과 나홀로나무가 같이 쓴다.
// 모델은 밑동이 원점, 높이 1·폭 1인 단위 나무이고 나무마다 (폭, 높이, 폭)으로 늘린다.
const BASE = "/models/park/park-tree";

/** [x, y, z, 지름(음수면 좌우 반전), 타일, 밝기] — 단위 나무 기준, Y-up */
type Clump = [number, number, number, number, number, number];

/** 껍질: glTF UV(위가 0)에 맞춰 뒤집지 않고, 줄기를 따라 반복한다. */
function prepareBark(textures: Texture | Texture[]) {
  for (const t of Array.isArray(textures) ? textures : [textures]) {
    t.flipY = false;
    t.colorSpace = SRGBColorSpace;
    t.wrapS = t.wrapT = RepeatWrapping;
    t.anisotropy = 4;
  }
}
function prepareLeaves(textures: Texture | Texture[]) {
  for (const t of Array.isArray(textures) ? textures : [textures]) {
    t.colorSpace = SRGBColorSpace;
    t.anisotropy = 4;
  }
}

export function useParkTree() {
  const wood = useGLTF(BASE + ".glb").nodes.park_tree_wood as Mesh;
  const leafMap = useTexture(BASE + "-leaves.webp", prepareLeaves);
  const barkMap = useTexture(BASE + "-bark.webp", prepareBark);
  const raw = useLoader(FileLoader, BASE + ".json") as string;
  const clumps = useMemo(
    () => (JSON.parse(raw) as { clumps: Clump[] }).clumps,
    [raw],
  );
  return { wood, leafMap, barkMap, clumps };
}

/** 나무 trees그루의 잎 뭉치 스프라이트(나무마다 clumps.length개). 위치는 placeLeaves로 채운다. */
export function useLeafSprites(
  clumps: Clump[],
  trees: number,
  leafMap: Texture,
) {
  const sprites = useMemo(() => {
    const per = clumps.length,
      count = Math.max(1, trees * per);
    const tile = new Float32Array(count * 2),
      flip = new Float32Array(count);
    for (let t = 0; t < trees; t++)
      clumps.forEach(([, , , size, index], k) => {
        // 나무마다 타일과 좌우를 돌려 같은 모양이 줄지어 보이지 않게 한다.
        const j = t * per + k,
          n = (index + t) % 4;
        tile[j * 2] = (n % 2) / 2;
        tile[j * 2 + 1] = 1 - (Math.floor(n / 2) + 1) / 2;
        flip[j] = Math.sign(size) * (t % 2 ? -1 : 1);
      });
    const geometry = new PlaneGeometry(1, 1);
    geometry.setAttribute("aTile", new InstancedBufferAttribute(tile, 2));
    geometry.setAttribute("aFlip", new InstancedBufferAttribute(flip, 1));
    return {
      geometry,
      count,
      material: leafSpriteMaterial(leafMap),
      depth: leafSpriteDepthMaterial(leafMap),
    };
  }, [clumps, trees, leafMap]);
  useLayoutEffect(
    () => () => {
      sprites.geometry.dispose();
      sprites.material.dispose();
      sprites.depth.dispose();
    },
    [sprites],
  );
  return sprites;
}

const shaded = new Color();

/**
 * slot번째 나무의 잎 뭉치를 놓는다. (x, y, z)는 밑동, angle은 Y축 회전, tint는 나무 잎 색.
 * 행렬에는 위치와 크기만 담는다(스프라이트라 회전은 쓰지 않는다).
 */
export function placeLeaves(
  mesh: InstancedMesh,
  clumps: Clump[],
  slot: number,
  [x, y, z]: [number, number, number],
  w: number,
  h: number,
  angle: number,
  tint: Color,
) {
  const array = mesh.instanceMatrix.array as Float32Array,
    cos = Math.cos(angle),
    sin = Math.sin(angle),
    base = slot * clumps.length;
  clumps.forEach(([cx, cy, cz, size, , shade], k) => {
    const m = (base + k) * 16,
      lx = cx * w,
      lz = cz * w;
    array.fill(0, m, m + 16);
    array[m] = array[m + 5] = array[m + 10] = Math.abs(size) * w;
    array[m + 12] = x + lx * cos + lz * sin;
    array[m + 13] = y + cy * h;
    array[m + 14] = z - lx * sin + lz * cos;
    array[m + 15] = 1;
    mesh.setColorAt(base + k, shaded.copy(tint).multiplyScalar(shade));
  });
}

useGLTF.preload(BASE + ".glb");
useTexture.preload(BASE + "-leaves.webp");
useTexture.preload(BASE + "-bark.webp");
