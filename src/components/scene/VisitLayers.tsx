import { useEffect, useMemo } from "react";
import { Line } from "@react-three/drei";
import { DoubleSide, Shape, ShapeGeometry } from "three";
import { getElevation } from "@/lib/geo/elevation";
import { surfaceHeight } from "@/lib/geo/bridges";
import { useVisit } from "@/features/visit/client";
import { seoulDate } from "@/features/visit/types";
import { CrowdHeatmap } from "./CrowdHeatmap";
import { usePark } from "@/stores/parkStore";
import type { ParkData, Vec2 } from "@/types/park";
function Zone({
  ring,
  color,
  select,
}: {
  ring: Vec2[];
  color: string;
  select: () => void;
}) {
  const geometry = useMemo(() => {
    const shape = new Shape();
    ring.forEach(([x, z], i) =>
      i ? shape.lineTo(x, -z) : shape.moveTo(x, -z),
    );
    shape.closePath();
    const g = new ShapeGeometry(shape).rotateX(-Math.PI / 2),
      p = g.getAttribute("position");
    for (let i = 0; i < p.count; i++)
      p.setY(i, getElevation(p.getX(i), p.getZ(i)) + 1.2);
    g.computeBoundingSphere();
    return g;
  }, [ring]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <mesh
      geometry={geometry}
      onClick={(e) => {
        if (e.delta < 5) {
          e.stopPropagation();
          select();
        }
      }}
    >
      <meshBasicMaterial
        color={color}
        transparent
        opacity={0.32}
        depthWrite={false}
        side={DoubleSide}
      />
    </mesh>
  );
}
export function VisitLayers({ park }: { park: ParkData }) {
  const route = usePark((s) => s.layers.route),
    crowd = usePark((s) => s.layers.crowd),
    path = useVisit((s) => s.route),
    feed = useVisit((s) => s.data.crowd),
    events = useVisit((s) => s.data.events);
  // 공원 전체 실측 인원. 추정 분포의 합계로 쓴다.
  const whole = feed?.items.find(
    (e) => e.populationMin !== undefined && e.populationMax !== undefined,
  );
  const population = whole
    ? (whole.populationMin! + whole.populationMax!) / 2
    : 0;
  const today = seoulDate();
  const showKey = (events?.items ?? [])
    .filter((e) => e.facilityId && e.start! <= today && e.end! >= today)
    .map((e) => e.facilityId!)
    .sort()
    .join(",");
  const showVenues = useMemo(
    () => new Set(showKey ? showKey.split(",") : []),
    [showKey],
  );
  const points = useMemo(
    () =>
      path.map(([x, z]): [number, number, number] => [
        x,
        surfaceHeight(park, x, z) + 0.65,
        z,
      ]),
    [path, park],
  );
  return (
    <>
      {crowd && population > 0 && (
        <CrowdHeatmap
          park={park}
          population={population}
          showVenues={showVenues}
        />
      )}
      {route && points.length > 1 && (
        <Line points={points} color="#3182f6" lineWidth={4} />
      )}
      {crowd &&
        feed?.items.map((e) => {
          const p = park.pois.find((p) => p.id === e.facilityId);
          if (!p) return null;
          const select = () => usePark.getState().select(p.id, p.position),
            color = e.value?.includes("혼잡") ? "#cf5934" : "#427ba5";
          if (e.polygon)
            return (
              <Zone key={e.id} ring={e.polygon} color={color} select={select} />
            );
          return (
            <mesh
              key={e.id}
              position={[
                p.position[0],
                getElevation(...p.position) + 1,
                p.position[1],
              ]}
              rotation-x={-Math.PI / 2}
              onClick={(ev) => {
                ev.stopPropagation();
                select();
              }}
            >
              <ringGeometry args={[7, 11, 24]} />
              <meshBasicMaterial color={color} transparent opacity={0.8} />
            </mesh>
          );
        })}
    </>
  );
}
