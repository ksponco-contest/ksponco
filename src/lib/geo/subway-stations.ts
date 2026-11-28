// 확장자까지 적어야 node --test 가 이 파일을 그대로 돌릴 수 있다.
import { project, type GeoPoint } from "./projection.ts";
import type { Poi } from "@/types/park";

const stations = [
  { osmId: 6094327368, name: "강동구청역", line: 8, lat: 37.5306708, lon: 127.1206472 },
  { osmId: 355173252, name: "둔촌동역", line: 5, lat: 37.5278104, lon: 127.1362083 },
  { osmId: 6102706369, name: "둔촌오륜역", line: 9, lat: 37.5198527, lon: 127.1383293 },
];

export function nearbySubwayStations(origin: GeoPoint): Poi[] {
  return stations.map(({ osmId, name, line, lat, lon }) => ({
    id: `station_${osmId}`,
    kind: "station",
    name: { ko: name },
    position: project({ lat, lon }, origin),
    subwayLines: [line],
    source: "osm",
    confidence: "measured",
  }));
}
