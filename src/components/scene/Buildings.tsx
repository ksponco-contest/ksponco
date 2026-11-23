import type { ThreeEvent } from "@react-three/fiber";
import { useMemo, useEffect } from "react";
import { Edges, Html } from "@react-three/drei";
import { building, merge } from "@/lib/geometry/park";
import { usePark } from "@/stores/parkStore";
import type { ParkBuilding } from "@/types/park";
function Venue({ b }: { b: ParkBuilding }) {
  const geo = useMemo(() => building(b), [b]);
  useEffect(() => () => geo.dispose(), [geo]);
  const selected = usePark((s) => s.selectedId === b.id),
    hovered = usePark((s) => s.hoveredId === b.id);
  return (
    <mesh
      castShadow
      receiveShadow
      geometry={geo}
      onPointerOver={(e) => {
        e.stopPropagation();
        if (e.pointerType !== "touch") usePark.getState().hover(b.id);
      }}
      onPointerOut={() => usePark.getState().hover(null)}
      onClick={(e) => {
        e.stopPropagation();
        if (e.delta < 5) usePark.getState().select(b.id, b.center);
      }}
    >
      <meshStandardMaterial
        color={selected ? "#d58045" : hovered ? "#f0ab72" : "#ce916c"}
      />
      <Edges threshold={24} color="#a87551" />
      {hovered && (
        <Html
          position={[b.center[0], b.height + 9, b.center[1]]}
          center
          style={{ pointerEvents: "none" }}
        >
          <span className="maplabel">{b.name?.ko}</span>
        </Html>
      )}
    </mesh>
  );
}
export function Buildings({ buildings }: { buildings: ParkBuilding[] }) {
  const shown = usePark((s) => s.layers.buildings);
  const items = useMemo(() => buildings.filter((b) => !b.venueId), [buildings]);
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
  const active = items.find((b) => b.id === picked);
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
            e.stopPropagation();
            const b = hit(e);
            if (b && e.pointerType !== "touch") usePark.getState().hover(b.id);
          }}
          onPointerOut={() => usePark.getState().hover(null)}
          onClick={(e) => {
            e.stopPropagation();
            const b = hit(e);
            if (b && e.delta < 5) usePark.getState().select(b.id, b.center);
          }}
        >
          <meshStandardMaterial color="#cfccbc" />
        </mesh>
      )}
      {overlay && active && (
        <mesh geometry={overlay} raycast={() => null}>
          <meshStandardMaterial
            color="#c09b77"
            polygonOffset
            polygonOffsetFactor={-2}
          />
          <Html
            center
            position={[active.center[0], active.height + 8, active.center[1]]}
            style={{ pointerEvents: "none" }}
          >
            <span className="maplabel">
              {active.name?.ko ?? "이름 미확인 건물"}
            </span>
          </Html>
        </mesh>
      )}
      {buildings
        .filter((b) => b.venueId)
        .map((b) => (
          <Venue key={b.id} b={b} />
        ))}
    </group>
  );
}
