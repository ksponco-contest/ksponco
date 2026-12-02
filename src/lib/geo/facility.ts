import type { ParkBuilding, Poi } from "@/types/park";

type NamedBuilding = ParkBuilding & Required<Pick<ParkBuilding, "name">>;

export function hasBuildingName(b: ParkBuilding): b is NamedBuilding {
  return typeof b.name?.ko === "string" && Boolean(b.name.ko.trim());
}

export function buildingPoi(b: NamedBuilding): Poi {
  return {
    id: b.id,
    kind: "amenity",
    name: b.name,
    position: b.center,
    source: b.source,
    confidence: "measured",
  };
}
