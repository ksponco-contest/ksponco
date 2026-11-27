import type { Poi } from "@/types/park";

export const subwayLineColors: Readonly<Partial<Record<number, string>>> = {
  5: "#996cac",
  8: "#e6186c",
  9: "#bdb092",
};

// 시설 종류별 아이콘. 파일은 public/icons/에 있다.
// 공중화장실은 OSM amenity=toilets에서 이름 "화장실"로 만들어진다(assemble.py).
export function poiIcon(p: Poi): string | null {
  if (p.kind === "amenity" && p.name.ko === "화장실")
    return "/icons/restroom.avif";
  return null;
}
