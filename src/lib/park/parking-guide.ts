// 한국체육산업개발 올림픽공원 주차 안내 페이지(2026-11-30 확인)를 옮겼다.
// https://www.ksponco.or.kr/olympicpark/parkingInfo?mid=a20111000000
export const parkingGuideUrl =
  "https://www.ksponco.or.kr/olympicpark/parkingInfo?mid=a20111000000";
export const monthlyParkingUrl = "https://www.ksponco.or.kr/online/parking/index.do";

// ── 공원 주차요금 ───────────────────────────────────────────────
export const parkingFees = { small: 600, smallDaily: 20000, large: 1200, largeDaily: 24000, freeMinutes: 10 };
export const parkingEntryHours = "06:00~22:00";
export const smallParkingFee = "소형 10분당 " + parkingFees.small.toLocaleString("ko-KR") + "원";

const won = (n: number) => n.toLocaleString("ko-KR") + "원";
/** 요금표(구분·요금·할인). 카드의 이용시간·요금 칸에 그대로 들어간다. */
export const parkingFeeRows: [string, string][] = [
  ["소형", `10분당 ${won(parkingFees.small)} · 일 최대 ${won(parkingFees.smallDaily)}`],
  ["대형", `10분당 ${won(parkingFees.large)} · 일 최대 ${won(parkingFees.largeDaily)} (24인승, 2.5톤 이상)`],
  ["무료", `${parkingFees.freeMinutes}분 이내 출차`],
  ["50% 할인", "경차, 장애인, 저공해, 국가유공자, 친환경 자동차, 기타 보훈대상자, 다자녀 우대카드(2자녀 이상)"],
  ["1시간 할인", "소마미술관 관람객(5천원 이상 유료)"],
  ["", "중복 할인 불가"],
];

/** 요금 안내 아래 유의 문구. */
export const parkingRules = [
  "대형 행사 때는 주차가 어렵습니다. 버스·지하철을 이용해 주세요",
  "대형 행사 때는 선불제, 사전정산, 일주차권이 없습니다",
  "공연·행사 관람 티켓으로는 요금 할인이 없습니다",
  "모든 차량은 당일(00시~24시) 기준이며, 다음 날이 되면 후불제로 요금을 받습니다",
  "정액제 전환 전 입차한 차량은 시간제(후불제) 요금이 적용됩니다",
  "출차 후 다시 들어오면 정상 요금을 받습니다",
  "특별한 사유 없이 72시간 이상 세워 두면 견인될 수 있습니다",
];

// ── 공원 월주차 ────────────────────────────────────────────────
export const monthlyParking = {
  fee: 180000,
  /** 출입문 → 월주차 구역 */
  areas: { 북2문: "P1A, P2", 동2문: "P1A, P2", 남2문: "P1A, P2", 남3문: "소마미술관 지하주차장", 남4문: "남4문 주차장" } as Record<string, string>,
  rules: [
    "주5일(월~금) 이용, 주말 주차 시 일반 요금",
    "1톤 화물 및 12인승 이하 승합·승용차만 등록",
    "경차, 장애인, 저공해, 국가유공자, 다자녀(2자녀 이상) 50% 할인. 서류를 주차관리 사무실에 내야 적용",
  ],
};

// ── 주차장별 이용 구역(출입문 → 주차구역, 이용 가능 시설) ─────────────
export const gateAreas: Record<string, { lots: string; facilities: string[]; note?: string }> = {
  북2문: {
    lots: "P4, P5",
    facilities: ["서울백제어린이박물관", "피크닉장", "올림픽수영장", "88호수 수변무대", "KSPO DOME", "백제집자리전시관·움집터전시관"],
  },
  동2문: {
    lots: "P1B, P2, P3, 테니스장, 그래피티의 벽 주차장",
    facilities: ["올림픽테니스경기장", "올림픽홀", "KSPO DOME", "티켓링크 라이브 아레나", "만남의 광장", "88마당", "K-아트홀 태권도공연장", "장미광장", "들꽃마루", "한얼광장", "자전거대여소(한얼광장)"],
  },
  남2문: {
    lots: "P1A, P6, P7",
    facilities: ["벨로드롬", "우리금융아트홀", "스포츠비즈홀", "티켓링크 라이브 아레나", "뮤즈라이브", "야생화단지", "자전거대여소(한얼광장)"],
  },
  남3문: {
    lots: "지상·지하(1~2) 주차장",
    facilities: ["소마미술관", "조각공원", "지구촌공원", "물레방아", "몽촌토성", "한성백제박물관"],
  },
  남4문: {
    lots: "그린존",
    note: "전기차 충전, 친환경",
    facilities: ["평화의 광장", "수변무대A", "수변무대B", "선린동산", "세계평화의문", "국민체력100 대표체력인증센터", "스포츠360", "만남의 광장", "자전거대여소(평화의 광장)", "평화의 광장 카페·음식점"],
  },
  서1문: {
    lots: "지상주차장",
    facilities: ["국립스포츠박물관", "수변무대A", "수변무대B", "안내센터", "국기광장", "평화의 광장", "자전거대여소(평화의 광장)"],
  },
  서2문: {
    lots: "올림픽파크텔, 지상·지하(1~2) 주차장",
    facilities: ["서울올림픽파크텔", "올림픽회관", "나홀로나무", "몽촌토성"],
  },
};

/** 만남의 광장 휠체어 진입로(동2문). */
export const wheelchairRoute =
  "만남의 광장 휠체어 진입로: 동2문으로 입차해 그래피티의 벽 주차장을 이용하고, 올림픽공원역 쪽 경사로로 이동하세요";

/** 실시간 집계(parking-summary)가 세는 출입문. */
export const countedGates = ["북2문", "동2문", "남2문"];

// ── 목적지별 주차장 안내 ─────────────────────────────────────────
interface ParkingDestination {
  name: string;
  groupName?: string;
  lots: { name: string; id?: string }[];
  walk: string;
  spaces: number;
  gates: string[];
}

/** 가장 가까운 지하철역은 모든 목적지가 5·9호선 올림픽공원역이다. */
export const parkingDestinations: Record<string, ParkingDestination> = {
  venue_kspodome: {
    name: "KSPO DOME",
    lots: [{ name: "P5", id: "parking_P5" }],
    walk: "1분",
    spaces: 176,
    gates: ["북2문", "동2문", "남2문"],
  },
  venue_hall: {
    name: "올림픽홀",
    lots: [{ name: "P2", id: "parking_P2" }, { name: "올림픽홀 지하주차장" }],
    walk: "1~2분",
    spaces: 320,
    gates: ["동2문", "남2문", "북2문"],
  },
  venue_handball: {
    name: "티켓링크 라이브 아레나",
    lots: [{ name: "P6", id: "parking_P6" }],
    walk: "1~2분",
    spaces: 167,
    gates: ["동2문", "북2문", "남2문"],
  },
  venue_art: {
    name: "우리금융아트홀",
    lots: [{ name: "P7", id: "parking_P7" }],
    walk: "1~2분",
    spaces: 137,
    gates: ["남2문", "동2문", "북2문"],
  },
  swimming: {
    name: "올림픽수영장",
    lots: [{ name: "P4", id: "parking_P4" }],
    walk: "1분",
    spaces: 117,
    gates: ["북2문", "동2문", "남2문"],
  },
  kArtHall: {
    name: "K-아트홀 태권도공연장",
    groupName: "P1 (P1A·P1B)",
    lots: [
      { name: "P1A", id: "parking_P1A" },
      { name: "P1B", id: "parking_P1B" },
    ],
    walk: "3~4분",
    spaces: 562,
    gates: ["남2문", "동2문", "북2문"],
  },
  tennis: {
    name: "올림픽테니스경기장",
    lots: [{ name: "P11", id: "parking_P11" }],
    walk: "1~2분",
    spaces: 190,
    gates: ["동2문", "남2문", "북2문"],
  },
};

// ── 지도 주차장 POI별 카드 ───────────────────────────────────────
export interface ParkingLot {
  /** 카드 큰 글씨 */
  short: string;
  /** 차로 들어오는 출입문(주차장별 이용 구역 안내). 서쪽 P8~P10은 안내에 번호가 없어 가장 가까운 문. */
  gate: string;
  /** 목적지별 안내의 가능 주차대수. 여러 주차장 합계면 spacesNote로 밝힌다. */
  spaces?: number;
  spacesNote?: string;
  /** 목적지별 안내의 가까운 시설과 소요시간. */
  near: { name: string; walk: string }[];
  /** 공식 안내에 이 주차장만의 이름이 있으면 */
  official?: string;
}

const near = (key: string) => {
  const d = parkingDestinations[key];
  return [{ name: d.name, walk: d.walk }];
};

/** 카드 줄 순서도 이 순서(출입문별)를 따른다. */
export const parkingLots: Record<string, ParkingLot> = {
  parking_P4: { short: "P4", gate: "북2문", spaces: 117, near: near("swimming") },
  parking_P5: { short: "P5", gate: "북2문", spaces: 176, near: near("venue_kspodome") },
  parking_P2: {
    short: "P2",
    gate: "동2문",
    spaces: 320,
    spacesNote: "올림픽홀 지하주차장 포함",
    near: near("venue_hall"),
  },
  parking_P11: { short: "P11", gate: "동2문", spaces: 190, near: near("tennis") },
  parking_P1B: { short: "P1B", gate: "동2문", spaces: 562, spacesNote: "P1A·P1B 합계", near: near("kArtHall") },
  parking_P1A: { short: "P1A", gate: "남2문", spaces: 562, spacesNote: "P1A·P1B 합계", near: near("kArtHall") },
  parking_P6: { short: "P6", gate: "남2문", spaces: 167, near: near("venue_handball") },
  parking_P7: { short: "P7", gate: "남2문", spaces: 137, near: near("venue_art") },
  parking_south3: { short: "남3문", gate: "남3문", near: [], official: "지상·지하(1~2) 주차장" },
  parking_P8: { short: "P8", gate: "남4문", near: [], official: "그린존(전기차 충전, 친환경)" },
  parking_P9: { short: "P9", gate: "서1문", near: [], official: "지상주차장" },
  parking_P10: { short: "P10", gate: "서2문", near: [], official: "올림픽파크텔, 지상·지하(1~2) 주차장" },
};

/** 이 주차장만 해당하는 참고 줄: 월주차 구역, 휠체어 진입로. */
export function lotNotes(id: string, lot: ParkingLot): string[] {
  const notes: string[] = [];
  const monthly =
    id === "parking_P1A" || id === "parking_P2" || id === "parking_south3" || id === "parking_P8";
  if (monthly)
    notes.push(`월주차 가능(${won(monthlyParking.fee)}, ${monthlyParking.areas[lot.gate]})`);
  if (lot.gate === "동2문") notes.push(wheelchairRoute);
  return notes;
}
