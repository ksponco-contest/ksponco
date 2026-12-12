import { buildingPoi, hasBuildingName } from "../geo/facility.ts";
import { nearbySubwayStations } from "../geo/subway-stations.ts";
import { communityPlaces } from "../community/places.ts";
import type { ParkBuilding, Poi } from "@/types/park";

/**
 * 지도 없이 쓰는 화면(휴대폰)이 받는 공원 장소. park.json(4MB, 대부분 지형 메시)을
 * 받지 않도록 서버에서 이름 있는 자리만 골라 보낸다. 3D 화면(Explorer)이 만드는 목록과 같다.
 * - park.pois: 공원 POI + 가까운 지하철역 (장소 카드가 역 노선을 여기서 찾는다)
 * - places: 위에 이름 있는 건물을 더한 전체. 공연장·주차장 카드가 찾는다.
 * - community: 글에 붙일 수 있는 장소 id (이름 중복을 뺀 목록)
 */
export interface LitePark {
  park: { pois: Poi[]; origin: { lat: number; lon: number } };
  places: Poi[];
  community: string[];
}

export function litePark(source: {
  pois: readonly unknown[];
  buildings: readonly unknown[];
  origin: { lat: number; lon: number };
}): LitePark {
  const pois = [
    ...(source.pois as Poi[]),
    ...nearbySubwayStations(source.origin),
  ];
  const places = [
    ...pois,
    ...(source.buildings as ParkBuilding[])
      .filter(hasBuildingName)
      .filter((b) => !pois.some((p) => p.id === b.id))
      .map(buildingPoi),
  ];
  return {
    park: { pois, origin: source.origin },
    places,
    community: communityPlaces(source).map((p) => p.id),
  };
}
