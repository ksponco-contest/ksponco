import { buildingPoi } from "../geo/facility.ts";
import { nearbySubwayStations } from "../geo/subway-stations.ts";
import { hasPlaceName } from "./post.ts";
import type { ParkBuilding, Poi } from "@/types/park";

/**
 * park.json 에서 바로 읽은 모양. 그 추론 타입은 Poi 보다 넓어서
 * (예: kind 가 그냥 string) 호출처마다 캐스팅이 생기던 것을 여기 한 곳으로 모은다.
 */
interface PlaceSource {
  pois: readonly unknown[];
  buildings: readonly unknown[];
  origin: { lat: number; lon: number };
}

/**
 * 글에 붙일 수 있는 장소.
 *
 * 화면의 선택지와 서버의 허용 목록이 **모두 이 함수에서 나온다.**
 * 둘을 따로 만들면 사용자가 고른 장소를 서버가 거부하는 일이 생긴다.
 * 이름이 없는 지도 도형은 글에서 가리킬 방법이 없으므로 뺀다.
 * 이름이 같은 것도 하나만 남긴다 — 고르는 사람이 구별할 수 없으면 선택지가 아니다.
 * 여기서 빠진 자리는 글쓴이가 placeName 에 직접 적는다.
 */
export function communityPlaces(park: PlaceSource): Poi[] {
  const byName = new Map<string, Poi>();
  for (const place of [
    ...(park.pois as Poi[]),
    // buildingPoi 는 이름 없는 건물에 "이름 미확인 건물"을 채워 넣는다.
    // 그 자리 채우기 이름도 hasPlaceName 을 통과하므로 그 전에 걸러낸다.
    ...(park.buildings as ParkBuilding[]).filter(hasPlaceName).map(buildingPoi),
    ...nearbySubwayStations(park.origin),
  ]) {
    // 먼저 들어온 쪽이 이긴다. pois 의 이름이 건물 이름보다 정확하다.
    const name = place.name?.ko?.trim();
    if (name && !byName.has(name)) byName.set(name, place);
  }
  return [...byName.values()];
}

/** 화면으로 보내는 장소 한 칸. 글 화면은 이름과 종류만 쓰므로 좌표·모양은 보내지 않는다. */
export type PlaceOption = Pick<Poi, "id" | "kind"> & { name: { ko: string } };
export function placeOptions(park: PlaceSource): PlaceOption[] {
  return communityPlaces(park).map((p) => ({ id: p.id, kind: p.kind, name: { ko: p.name.ko } }));
}
