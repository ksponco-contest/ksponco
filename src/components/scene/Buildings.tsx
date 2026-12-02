import type { ThreeEvent } from "@react-three/fiber";
import { useMemo, useEffect } from "react";
import { Html, useGLTF } from "@react-three/drei";
import { Mesh, MeshStandardMaterial } from "three";
import { getElevation } from "@/lib/geo/elevation";
import { hasBuildingName } from "@/lib/geo/facility";
import { building, merge } from "@/lib/geometry/park";
import { usePark } from "@/stores/parkStore";
import type { ParkBuilding } from "@/types/park";
// labeled: 시설 라벨(Labels)이 따로 그려지는 건물. 이 건물은 hover 라벨을 띄우지 않는다.
function Landmark({ b, labeled, night }: { night: boolean; b: ParkBuilding; labeled: boolean }) {
  const { scene } = useGLTF(b.modelUrl!);
  const walk = usePark((s) => s.view === "walk");
  const receiveShadow = walk || b.id !== "osm_relation_9229376";
  const model = useMemo(() => {
    const copy = scene.clone(true);
    copy.traverse((part) => {
      if (part instanceof Mesh) {
        part.castShadow = true;
        if (part.material instanceof MeshStandardMaterial)
          part.material = part.material.clone();
      }
    });
    return copy;
  }, [scene]);
  useEffect(() => {
    // The overview shadow map produces stripes on the velodrome's shallow bowl.
    model.traverse((part) => {
      if (part instanceof Mesh) part.receiveShadow = receiveShadow;
    });
  }, [model, receiveShadow]);
  const named = hasBuildingName(b);
  const selected = usePark((s) => named && s.selectedId === b.id),
    hovered = usePark((s) => named && s.hoveredId === b.id);
  useEffect(() => {
    model.traverse((part) => {
      if (
        part instanceof Mesh &&
        part.material instanceof MeshStandardMaterial
      ) {
        part.material.emissive.set(
          selected ? "#47240d" : hovered ? "#332c19" : night && /glazing/i.test(part.material.name) ? "#795837" : "#000000",
        );
      }
    });
  }, [model, selected, hovered, night]);
  useEffect(
    () => () =>
      model.traverse((part) => {
        if (
          part instanceof Mesh &&
          part.material instanceof MeshStandardMaterial
        )
          part.material.dispose();
      }),
    [model],
  );
  return (
    <group
      position={[b.center[0], getElevation(...b.center), b.center[1]]}
      onPointerOver={(e) => {
        if (usePark.getState().view !== "map" || usePark.getState().interior)
          return;
        e.stopPropagation();
        if (e.pointerType !== "touch") usePark.getState().hover(named ? b.id : null);
      }}
      onPointerOut={() => usePark.getState().hover(null)}
      onClick={(e) => {
        if (usePark.getState().view !== "map" || usePark.getState().interior)
          return;
        e.stopPropagation();
        if (e.delta < 5) {
          if (named) usePark.getState().select(b.id, b.center);
          else usePark.getState().select(null);
        }
      }}
    >
      <primitive object={model} />
      {hovered && !labeled && (
        <Html
          position={[0, b.height + 9, 0]}
          center
          zIndexRange={[8, 1]}
          style={{ pointerEvents: "none" }}
        >
          <span className="maplabel">{b.name?.ko}</span>
        </Html>
      )}
    </group>
  );
}
export function Buildings({
  buildings,
  labeled,
  night,
}: {
  night: boolean;
  buildings: ParkBuilding[];
  labeled: ReadonlySet<string>;
}) {
  const shown = usePark((s) => s.layers.buildings || s.view === "walk");
  const items = useMemo(
    () => buildings.filter((b) => !b.modelUrl),
    [buildings],
  );
  const batch = useMemo(() => {
    const ends: number[] = [];
    const geometry = merge(
      items.map((b) => {
        const g = building(b);
        ends.push((ends.at(-1) ?? 0) + g.attributes.position.count / 3);
        return g;
      }),
    );
    return { geometry, ends };
  }, [items]);
  useEffect(() => () => batch.geometry?.dispose(), [batch]);
  const picked = usePark((s) => s.hoveredId ?? s.selectedId);
  const pickedBuilding = items.find((b) => b.id === picked);
  const active = pickedBuilding && hasBuildingName(pickedBuilding) ? pickedBuilding : undefined;
  const overlay = useMemo(() => (active ? building(active) : null), [active]);
  useEffect(() => () => overlay?.dispose(), [overlay]);
  function hit(e: ThreeEvent<PointerEvent | MouseEvent>) {
    if (e.faceIndex == null) return;
    const face = e.faceIndex;
    return items[batch.ends.findIndex((end) => end > face)];
  }
  return (
    <group visible={shown}>
      {batch.geometry && (
        <mesh
          castShadow
          receiveShadow
          geometry={batch.geometry}
          onPointerMove={(e) => {
            if (
              usePark.getState().view !== "map" ||
              usePark.getState().interior
            )
              return;
            e.stopPropagation();
            const b = hit(e);
            if (e.pointerType !== "touch")
              usePark.getState().hover(b && hasBuildingName(b) ? b.id : null);
          }}
          onPointerOut={() => usePark.getState().hover(null)}
          onClick={(e) => {
            if (
              usePark.getState().view !== "map" ||
              usePark.getState().interior
            )
              return;
            e.stopPropagation();
            const b = hit(e);
            if (b && e.delta < 5) {
              if (hasBuildingName(b)) usePark.getState().select(b.id, b.center);
              else usePark.getState().select(null);
            }
          }}
        >
          <meshStandardMaterial vertexColors roughness={0.82} />
        </mesh>
      )}
      {overlay && active && (
        <mesh geometry={overlay} raycast={() => null}>
          <meshStandardMaterial
            vertexColors={active.id === "osm_relation_8679966"}
            color={active.id === "osm_relation_8679966" ? "#ffecd7" : "#c09b77"}
            polygonOffset
            polygonOffsetFactor={-2}
          />
          {/* 지도 라벨(POI)이 있는 건물은 Labels가 이름을 그린다. */}
          {!labeled.has(active.id) && (
            <Html
              center
              position={[
                active.center[0],
                getElevation(...active.center) + active.height + 8,
                active.center[1],
              ]}
              zIndexRange={[8, 1]}
              style={{ pointerEvents: "none" }}
            >
              <span className="maplabel">{active.name.ko}</span>
            </Html>
          )}
        </mesh>
      )}
      {buildings
        .filter((b) => b.modelUrl && b.id !== "venue_stage")
        .map((b) => (
          <Landmark night={night} key={b.id} b={b} labeled={labeled.has(b.id)} />
        ))}
    </group>
  );
}
