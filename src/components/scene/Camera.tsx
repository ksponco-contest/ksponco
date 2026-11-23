import { useEffect, useRef, useState } from "react";
import { CameraControls, Html } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import { Box3, Vector3 } from "three";
import type { ParkData, Poi } from "@/types/park";
import { usePark } from "@/stores/parkStore";
export function Camera({ park }: { park: ParkData }) {
  const ref = useRef<CameraControls>(null);
  const command = usePark((s) => s.cameraCommand),
    orbit = usePark((s) => s.orbit);
  const size = useThree((s) => s.size);
  const initial = useRef(true);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const { minX, maxX, minZ, maxZ } = park.bounds;
    c.setBoundary(
      new Box3(
        new Vector3(minX - 170, 0, minZ - 170),
        new Vector3(maxX + 170, 80, maxZ + 170),
      ),
    );
    const x = (minX + maxX) / 2,
      z = (minZ + maxZ) / 2;
    if (command.kind === "home") {
      const ratio = size.width / size.height;
      const dist = Math.max(2160, 1800 / ratio);
      c.setLookAt(
        x + dist * (ratio < 1 ? 0.55 : 0.22),
        dist * 0.74,
        z + dist * (ratio < 1 ? 0.42 : 0.68),
        x,
        0,
        z,
        !initial.current,
      );
    } else if (command.kind === "focus") {
      const [a, b] = command.position;
      c.setLookAt(a + 130, 235, b + 240, a, 0, b, true);
    } else if (command.kind === "north") c.rotateTo(0, c.polarAngle, true);
    else c.dolly(c.distance * (command.kind === "in" ? 0.3 : -0.42), true);
    initial.current = false;
  }, [command, park, size]);
  useFrame((_, dt) => {
    if (orbit) ref.current?.rotate(dt * 0.2, 0, false);
  });
  return (
    <CameraControls
      ref={ref}
      makeDefault
      smoothTime={0.34}
      minDistance={65}
      maxDistance={8000}
      minPolarAngle={0.12}
      maxPolarAngle={Math.PI * 0.455}
    />
  );
}
export function Labels({ park }: { park: ParkData }) {
  const enabled = usePark((s) => s.layers.pois),
    selected = usePark((s) => s.selectedId);
  const buildings = usePark((s) => s.layers.buildings);
  const [labels, setLabels] = useState<Poi[]>([]);
  const last = useRef(""),
    elapsed = useRef(0);
  const heights = new Map(
    park.buildings.filter((b) => b.venueId).map((b) => [b.id, b.height]),
  );
  useFrame(({ camera, size }, dt) => {
    elapsed.current += dt;
    if (elapsed.current < 0.14) return;
    elapsed.current = 0;
    const boxes: { x: number; y: number; w: number }[] = [];
    const list: Poi[] = [];
    const order = [...park.pois].sort(
      (a, b) =>
        Number(b.id === selected) - Number(a.id === selected) ||
        Number(b.id === "venue_kspodome") - Number(a.id === "venue_kspodome") ||
        Number(b.kind === "venue") - Number(a.kind === "venue"),
    );
    for (const p of order) {
      if (
        !enabled ||
        (p.kind === "venue" && !buildings) ||
        (camera.position.y > 650 && p.kind !== "venue" && p.id !== selected)
      )
        continue;
      const v = new Vector3(
        p.position[0],
        (heights.get(p.id) ?? 0) + 8,
        p.position[1],
      ).project(camera);
      if (Math.abs(v.x) > 0.98 || Math.abs(v.y) > 0.95 || Math.abs(v.z) > 1)
        continue;
      const x = (v.x * size.width) / 2,
        y = (v.y * size.height) / 2,
        w = 18 + p.name.ko.length * 5.5;
      if (
        boxes.some((b) => Math.abs(b.x - x) < w + b.w && Math.abs(b.y - y) < 32)
      )
        continue;
      boxes.push({ x, y, w });
      list.push(p);
      if (list.length >= 19) break;
    }
    const key = list.map((p) => p.id).join("|");
    if (key !== last.current) {
      last.current = key;
      setLabels(list);
    }
  });
  const focus = park.pois.find((p) => p.id === selected);
  return (
    <>
      {focus && (
        <mesh
          position={[
            focus.position[0],
            (heights.get(focus.id) ?? 0) + 0.5,
            focus.position[1],
          ]}
          rotation-x={-Math.PI / 2}
        >
          <ringGeometry args={[10, 13, 36]} />
          <meshBasicMaterial color="#b15e2f" />
        </mesh>
      )}
      {enabled &&
        labels.map((p) => (
          <Html
            key={p.id}
            center
            zIndexRange={[8, 1]}
            position={[
              p.position[0],
              (heights.get(p.id) ?? 0) + 8,
              p.position[1],
            ]}
          >
            <button
              className={"maplabel " + (p.kind === "venue" ? "venue" : "")}
              onClick={() => usePark.getState().select(p.id, p.position)}
            >
              {p.name.ko}
            </button>
          </Html>
        ))}
    </>
  );
}
