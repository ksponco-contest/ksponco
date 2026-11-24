import { useLayoutEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import { Color, InstancedMesh, Matrix4, Mesh, Object3D } from "three";
import { getElevation } from "@/lib/geo/elevation";
import { usePark } from "@/stores/parkStore";
import type { Vec2 } from "@/types/park";

const CROWNS = "/models/park/crowns.glb";
const VARIANTS = ["crown_round", "crown_cluster", "crown_pine"] as const;
const NEAR = 24;
const DARK = new Color("#03462E"),
  LIGHT = new Color("#27824A");

/** Deterministic per-tree shape: variant, crown width and total height (metres). */
function shapeOf(i: number) {
  const r = ((i * 2654435761) >>> 0) % 100;
  const variant = r < 55 ? 0 : r < 85 ? 1 : 2;
  const w = 6.2 + (i % 11) * 0.57;
  const h = w * (0.76 + (i % 3) * 0.09) + 1.7 + (i % 5) * 0.24;
  return variant === 2
    ? { variant, w: w * 0.72, h: h * 1.18 }
    : { variant, w, h: h * 0.92 };
}

export function Trees({ points }: { points: Vec2[] }) {
  const walking = usePark((s) => s.view === "walk");
  return walking ? (
    <WalkingTrees points={points} />
  ) : (
    <TreeInstances points={points} />
  );
}

function WalkingTrees({ points }: { points: Vec2[] }) {
  const assets = useGLTF([
    "/models/park/tree-17.glb",
    "/models/park/tree-39.glb",
  ]);
  const models = assets.map(
    (g) => g.scene.getObjectByProperty("isMesh", true) as Mesh,
  );
  return <TreeInstances points={points} models={models} />;
}

function TreeInstances({
  points,
  models,
}: {
  points: Vec2[];
  models?: Mesh[];
}) {
  const { nodes } = useGLTF(CROWNS);
  const crowns = VARIANTS.map((n) => nodes[n] as Mesh);
  const refs = useRef<(InstancedMesh | null)[]>([]);
  const closeA = useRef<InstancedMesh>(null),
    closeB = useRef<InstancedMesh>(null);
  const visible = usePark((s) => s.layers.grass || s.view === "walk");
  // Which variant mesh and slot each tree occupies.
  const layout = useMemo(() => {
    const counts = [0, 0, 0];
    const slots = points.map((_, i) => {
      const { variant } = shapeOf(i);
      return { variant, index: counts[variant]++ };
    });
    return { counts, slots };
  }, [points]);
  const state = useRef({
    x: Infinity,
    z: Infinity,
    hidden: new Set<number>(),
    original: [] as Float32Array[],
  });

  useLayoutEffect(() => {
    const o = new Object3D();
    const tint = new Color();
    points.forEach(([x, z], i) => {
      const { w, h } = shapeOf(i);
      const { variant, index } = layout.slots[i];
      o.position.set(x, getElevation(x, z) - 0.15, z);
      o.rotation.set(0, i * 2.39996, 0);
      o.scale.set(w, h, w);
      o.updateMatrix();
      const mesh = refs.current[variant]!;
      mesh.setMatrixAt(index, o.matrix);
      // Leaf colour: a per-tree mix of the two greens; pines lean darker.
      const r = ((i * 7919) % 101) / 100;
      tint.copy(DARK).lerp(LIGHT, variant === 2 ? r * 0.45 : r);
      mesh.setColorAt(index, tint);
    });
    for (const m of refs.current) {
      if (!m) continue;
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
      m.computeBoundingSphere();
    }
    state.current.original = refs.current.map(
      (m) => new Float32Array(m!.instanceMatrix.array),
    );
    state.current.x = Infinity;
    state.current.hidden.clear();
  }, [points, layout]);

  // Pedestrian level of detail: swap the nearest crowns for branching meshes.
  useFrame(({ camera }) => {
    if (!models || !closeA.current || !closeB.current) return;
    const { x, z } = camera.position,
      cache = state.current;
    if (Math.hypot(x - cache.x, z - cache.z) < 3) return;
    cache.x = x;
    cache.z = z;
    const ids = points
      .map(([px, pz], i) => ({ i, d: (x - px) ** 2 + (z - pz) ** 2 }))
      .filter((v) => v.d < 65 ** 2)
      .sort((a, b) => a.d - b.d)
      .slice(0, NEAR)
      .map((v) => v.i);
    const next = new Set(ids),
      obj = new Object3D(),
      hidden = new Matrix4().makeScale(0, 0, 0);
    for (const i of new Set([...cache.hidden, ...next])) {
      if (cache.hidden.has(i) === next.has(i)) continue;
      const { variant, index } = layout.slots[i];
      refs.current[variant]!.setMatrixAt(
        index,
        next.has(i)
          ? hidden
          : obj.matrix.fromArray(cache.original[variant], index * 16),
      );
    }
    cache.hidden = next;
    refs.current.forEach((m) => {
      if (m) m.instanceMatrix.needsUpdate = true;
    });
    const close = [closeA.current, closeB.current],
      counts = [0, 0];
    for (const i of ids) {
      const [px, pz] = points[i],
        w = 6.2 + (i % 11) * 0.57,
        h = w * (0.76 + (i % 3) * 0.09) + 1.7 + (i % 5) * 0.24;
      obj.position.set(px, getElevation(px, pz), pz);
      obj.scale.set(w, h, w);
      obj.rotation.set(0, i, 0);
      obj.updateMatrix();
      close[i % 2].setMatrixAt(counts[i % 2]++, obj.matrix);
    }
    close.forEach((m, i) => {
      m.count = counts[i];
      m.instanceMatrix.needsUpdate = true;
    });
  });

  return (
    <group visible={visible}>
      {crowns.map((crown, v) => (
        <instancedMesh
          key={VARIANTS[v]}
          ref={(m) => {
            refs.current[v] = m;
          }}
          args={[crown.geometry, undefined, Math.max(1, layout.counts[v])]}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial vertexColors roughness={0.88} flatShading />
        </instancedMesh>
      ))}
      {models && (
        <>
          <instancedMesh
            ref={closeA}
            args={[models[0].geometry, models[0].material, NEAR]}
            frustumCulled={false}
            castShadow
            receiveShadow
          />
          <instancedMesh
            ref={closeB}
            args={[models[1].geometry, models[1].material, NEAR]}
            frustumCulled={false}
            castShadow
            receiveShadow
          />
        </>
      )}
    </group>
  );
}

useGLTF.preload(CROWNS);
