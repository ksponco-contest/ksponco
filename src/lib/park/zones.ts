import type { Zone } from "./places";

/**
 * 기관 종합안내도(2026년 8월판, 11월 26일 수정본 범례 동일) 4개 존과 번호 순서.
 * id는 지도에 있는 POI 또는 건물 id다. 아직 지도에 없는 장소는 id가 없다.
 * 몽촌토성은 범례 번호는 없지만 안내도 지도 위 자연생태존 한가운데에 표기돼 있어 넣었다.
 */
export interface ZonePlace {
  name: string;
  id?: string | string[];
}

export const zones: { zone: Zone; en: string; places: ZonePlace[] }[] = [
  {
    zone: "올림픽존",
    en: "Olympic zone",
    places: [
      { name: "서울올림픽파크텔", id: "osm_way_682920471" },
      { name: "국민체육진흥공단·대한체육회" },
      { name: "수변무대B" },
      { name: "수변무대A" },
      { name: "국기광장" },
      { name: "평화의 광장", id: "landmark_peace" },
      { name: "올림픽스포츠콤플렉스 홍보관" },
      { name: "국민체력100 대표체력인증센터" },
      { name: "세계평화의문", id: "gate_peace" },
    ],
  },
  {
    zone: "익사이팅존",
    en: "Exciting zone",
    places: [
      { name: "올림픽수영장", id: "osm_way_75956856" },
      { name: "KSPO DOME", id: "venue_kspodome" },
      { name: "한얼광장" },
      { name: "한얼교" },
      { name: "티켓링크 라이브 아레나", id: "venue_handball" },
      { name: "우리금융아트홀", id: "venue_art" },
      { name: "벨로드롬", id: "osm_relation_9229376" },
      { name: "스포츠비즈홀" },
      { name: "지샘터도서관", id: "facility_jisaem" },
      { name: "한국스포츠과학원·올림픽문화센터" },
      { name: "K-아트홀 태권도공연장" },
      { name: "올림픽홀·뮤즈라이브", id: ["venue_hall", "facility_muse_live"] },
      { name: "실내테니스장", id: "osm_way_75956848" },
      { name: "올림픽테니스경기장", id: "osm_relation_8679966" },
      { name: "백호다리" },
      { name: "3대3 농구장" },
      { name: "국민체력센터", id: "osm_way_76425878" },
      { name: "만남의 광장" },
      { name: "그래피티의 벽" },
    ],
  },
  {
    zone: "문화역사존",
    en: "Culture zone",
    places: [
      { name: "선린동산" },
      { name: "음악분수", id: "landmark_fountain" },
      { name: "몽촌폭포" },
      { name: "물레방아" },
      { name: "소마미술관", id: "osm_relation_6185424" },
      { name: "조각공원", id: "landmark_sculpture" },
      { name: "지구촌공원", id: "lawn_지구촌공원" },
      { name: "한성백제박물관", id: "osm_way_415026027" },
      { name: "원두막" },
      { name: "들꽃마루", id: "landmark_flower" },
      { name: "장미광장", id: "landmark_rose" },
    ],
  },
  {
    zone: "자연생태존",
    en: "Picnic zone",
    places: [
      { name: "몽촌해자", id: "landmark_moat" },
      { name: "곰말다리" },
      { name: "몽촌정" },
      { name: "구중교" },
      { name: "성내천" },
      { name: "나홀로나무", id: "lawn_tree" },
      { name: "피크닉장", id: "lawn_피크닉장" },
      { name: "무지개다리" },
      { name: "몽촌역사관", id: "osm_way_75956850" },
      { name: "청룡교" },
      { name: "까치다리" },
      { name: "오륜정" },
      { name: "서울역사편찬원", id: "osm_way_76425872" },
      { name: "88호수", id: "landmark_lake" },
      { name: "88호수 수변무대", id: "venue_stage" },
      { name: "백제집자리전시관·움집터전시관", id: "osm_way_76425868" },
      { name: "88마당", id: "lawn_88잔디마당" },
      { name: "야생화학습장" },
      { name: "가족놀이동산", id: "lawn_가족놀이동산" },
      { name: "몽촌토성", id: "landmark_fort" },
    ],
  },
];

/** 존 안에서 지도에 있는 장소 id 목록 */
export const zoneIds = (zone: Zone) =>
  zones
    .find((z) => z.zone === zone)!
    .places.flatMap((p) => (p.id === undefined ? [] : [p.id].flat()));

/** 존을 고른 동안 지도 라벨에 쓸 안내도 표기. 여러 건물을 묶은 항목은 각자 이름을 쓴다. */
export const zoneNames = new Map(
  zones.flatMap((z) =>
    z.places.flatMap((p) =>
      typeof p.id === "string" ? [[p.id, p.name] as const] : [],
    ),
  ),
);
