import { Lawn88 } from "./Lawn88";
import { useMemo, Suspense } from "react";
import { useGLTF } from "@react-three/drei";
import { Box3, Vector3 } from "three";
import { getElevation } from "@/lib/geo/elevation";
import { usePark } from "@/stores/parkStore";
import type { ParkData, Poi } from "@/types/park";

const sites: Record<string, [string, number]> = {
  "lawn_88잔디마당": ["88JandiMadang.glb", 125],
  venue_stage: ["OlympicPark_LakeSideStage.glb", 48],
};

function Landmark({ poi }: { poi: Poi }) {
  const [file, width] = sites[poi.id];
  const { scene } = useGLTF("/models/immersive/" + file);
  const model = useMemo(() => {
    const copy = scene.clone(true);
    const bounds = new Box3().setFromObject(copy, true);
    const center = bounds.getCenter(new Vector3());
    const size = bounds.getSize(new Vector3());
    const scale = width / Math.max(size.x, size.z);
    copy.scale.multiplyScalar(scale);
    copy.position.set(-center.x * scale, -bounds.min.y * scale, -center.z * scale);
    return copy;
  }, [scene, width]);
  const [x, z] = poi.position;
  return <group position={[x, getElevation(x, z) + 0.45, z]} dispose={null}
    onClick={event => {
      if (event.delta > 4 || usePark.getState().view === "walk") return;
      event.stopPropagation();
      usePark.getState().select(poi.id);
    }}>
    <primitive object={model} />
  </group>;
}

export function ImmersiveLandmarks({ park }: { park: ParkData }) {
  return park.pois.filter(poi => sites[poi.id]).map(poi =>
    <Suspense key={poi.id} fallback={null}>{poi.id === "lawn_88잔디마당" ? (
      <group position={[poi.position[0], getElevation(...poi.position) + 0.18, poi.position[1]]} onClick={e => { if (e.delta <= 4) { e.stopPropagation(); usePark.getState().select(poi.id); } }}>
        <Lawn88 overview />
      </group>
    ) : <Landmark poi={poi} />}</Suspense>
  );
}
