import type { ParkBuilding, Poi } from "@/types/park";
export function buildingPoi(b: ParkBuilding): Poi {
  return {
    id: b.id,
    kind: "amenity",
    name: b.name ?? { ko: "이름 미확인 건물" },
    position: b.center,
    source: b.source,
    confidence: "measured",
  };
}
