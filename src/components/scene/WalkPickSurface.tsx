import { useLayoutEffect, useMemo, type RefObject } from "react";
import { useThree } from "@react-three/fiber";
import { Line } from "@react-three/drei";
import { Raycaster, Vector2, type Object3D } from "three";
import { getElevation } from "@/lib/geo/elevation";
import { walkingArea } from "@/lib/geo/walking";
import type { ParkData, Vec2 } from "@/types/park";

export type PickDeparture = (clientX: number, clientY: number) => Vec2 | null;

export function WalkPickSurface({
  park,
  resolveRef,
}: {
  park: ParkData;
  resolveRef: RefObject<PickDeparture | null>;
}) {
  const getScene = useThree((state) => state.get);
  const area = useMemo(() => walkingArea(park), [park]);
  const outline = useMemo(() => {
    const points: [number, number, number][] = [];
    for (let i = 0; i < park.boundary.length; i++) {
      const [x, z] = park.boundary[i];
      const [nextX, nextZ] = park.boundary[(i + 1) % park.boundary.length];
      const steps = Math.ceil(Math.hypot(nextX - x, nextZ - z) / 8);
      for (let j = 0; j < steps; j++) {
        const px = x + (nextX - x) * (j / steps);
        const pz = z + (nextZ - z) * (j / steps);
        points.push([px, getElevation(px, pz) + 0.5, pz]);
      }
    }
    if (points.length) points.push(points[0]);
    return points;
  }, [park]);

  useLayoutEffect(() => {
    const ray = new Raycaster();
    const pointer = new Vector2();
    let surfaces: Object3D[] | undefined;
    resolveRef.current = (x, y) => {
      const { scene, camera, gl } = getScene();
      const { left, top, width, height, right, bottom } =
        gl.domElement.getBoundingClientRect();
      if (!width || !height || x < left || x >= right || y < top || y >= bottom)
        return null;
      if (!surfaces) {
        const ground = scene.getObjectByName("walk-pick-ground");
        if (!ground) return null;
        surfaces = [
          ground,
          ...scene.getObjectsByProperty("name", "walk-pick-deck"),
        ];
      }
      pointer.set(((x - left) / width) * 2 - 1, 1 - ((y - top) / height) * 2);
      ray.setFromCamera(pointer, camera);
      const hit = ray.intersectObjects(surfaces, false)[0];
      return hit && area.allowed(hit.point.x, hit.point.z)
        ? [hit.point.x, hit.point.z]
        : null;
    };
    return () => {
      resolveRef.current = null;
    };
  }, [area, getScene, resolveRef]);

  return <Line points={outline} color="#1b1b1b" lineWidth={2.2} />;
}
