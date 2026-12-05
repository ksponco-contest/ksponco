import { Group, Matrix4, Mesh, type BufferGeometry, type Material, type Object3D } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/**
 * 움직이지 않는 모델의 메시를 재질별로 하나씩 합친다. 드로우콜은 메시 수만큼 들기 때문에,
 * 수백 조각으로 나뉜 실감형 모델(수변무대 650조각)을 재질 수(21)만큼으로 줄인다.
 * 결과는 `root` 기준 좌표의 새 Group이고, 재질은 원본과 공유한다.
 */
export function mergeByMaterial(root: Object3D): Group {
  root.updateMatrixWorld(true);
  const toRoot = root.matrixWorld.clone().invert();
  const groups = new Map<string, { material: Material; parts: BufferGeometry[] }>();
  const keep: Mesh[] = [];
  const matrix = new Matrix4();
  root.traverse((object) => {
    const mesh = object as Mesh;
    if (!mesh.isMesh) return;
    if (Array.isArray(mesh.material)) {
      keep.push(mesh);
      return;
    }
    matrix.multiplyMatrices(toRoot, mesh.matrixWorld);
    const geometry = mesh.geometry.clone().applyMatrix4(matrix);
    // 거울 변환(행렬식 < 0)은 삼각형 감기 방향이 뒤집혀 앞뒤가 바뀌므로 되돌린다.
    if (matrix.determinant() < 0 && geometry.index) {
      const index = geometry.index.array;
      for (let i = 0; i < index.length; i += 3) {
        const a = index[i + 1];
        index[i + 1] = index[i + 2];
        index[i + 2] = a;
      }
    }
    const key = [
      mesh.material.uuid,
      Object.keys(geometry.attributes).sort().join(","),
      geometry.index ? "indexed" : "flat",
    ].join("|");
    const group = groups.get(key) ?? { material: mesh.material, parts: [] };
    group.parts.push(geometry);
    groups.set(key, group);
  });

  const merged = new Group();
  for (const { material, parts } of groups.values()) {
    const geometry = parts.length > 1 ? mergeGeometries(parts) : parts[0];
    if (!geometry) {
      // 속성 형식이 달라 합칠 수 없으면 조각 그대로 둔다.
      for (const part of parts) merged.add(new Mesh(part, material));
      continue;
    }
    if (geometry !== parts[0]) for (const part of parts) part.dispose();
    merged.add(new Mesh(geometry, material));
  }
  for (const mesh of keep) {
    const copy = mesh.clone(false);
    matrix
      .multiplyMatrices(toRoot, mesh.matrixWorld)
      .decompose(copy.position, copy.quaternion, copy.scale);
    merged.add(copy);
  }
  return merged;
}
