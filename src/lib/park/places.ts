/**
 * 지도 요소 옆에 뜨는 장소 카드의 내용.
 * 카드는 모든 장소가 같은 네 칸(장소 정보, 오는 길, 이용시간, 주의사항)으로 보인다.
 *
 * 출처: 올림픽공원 홈페이지 공연장안내·9경·잔디시설안내·장미광장소개·몽촌역사이야기·
 * 소마미술관·한성백제박물관 페이지(2026-11-27 확인), 한국체육산업개발 자주 묻는 질문정보 CSV,
 * 기관 종합안내도(2026년 8월판) 범례(존 구분, 영문명), 서울시 미디어허브(서울백제어린이박물관).
 * 한 줄 소개와 이야기는 직접 썼다.
 */
export type Zone = "올림픽존" | "익사이팅존" | "문화역사존" | "자연생태존";
export type PlaceType =
  | "venue"
  | "lawn"
  | "nature"
  | "heritage"
  | "plaza"
  | "garden"
  | "museum"
  | "parking";

export const typeLabels: Record<PlaceType, string> = {
  venue: "공연장",
  lawn: "잔디마당",
  nature: "호수와 자연",
  heritage: "역사 유적",
  plaza: "광장과 조형물",
  garden: "꽃 정원",
  museum: "박물관과 미술관",
  parking: "주차장",
};

export interface PlacePhoto {
  src: string;
  alt: string;
  /** 기관 사진 가장자리에 둥근 모서리가 이미 그려져 있으면 true. 살짝 확대해 잘라낸다. */
  rounded?: boolean;
  /** 사진 출처. 없으면 기관 홈페이지 사진(PHOTO_CREDIT)으로 표시한다. 빈 문자열이면 표시하지 않는다. */
  credit?: string;
}

/** "HH:MM" 두 개. 끝이 "24:00"이면 자정까지. */
export type Hours = [from: string, to: string];
export type Row = [label: string, value: string];

export interface PlaceInfo {
  type: PlaceType;
  zone: Zone;
  en?: string;
  intro: string;
  /** 장소 정보 칸 맨 위의 짧은 이야기(두 문장 이내). */
  story?: string;
  photos: PlacePhoto[];
  /** 기관 시설 안내 페이지 */
  page?: string;
  /** 장소 정보: 규모, 연혁 같은 변하지 않는 사실 */
  facts: Row[];
  /** 이용시간 칸에 더할 줄. 매일 개방 시간(hours)은 자동으로 맨 앞에 붙는다. */
  times?: Row[];
  /** 매일 개방 시간. 지금 열려 있는지 계산한다. */
  hours?: Hours;
  /** 요일별로 시간이 다르면 이 함수가 우선한다(0 일요일 ~ 6 토요일, month 1~12). */
  hoursOn?: (weekday: number, month: number) => Hours | null;
  /** 개방 기간("MM-DD"). 밖이면 출입 통제로 표시한다(잔디 보호). */
  season?: [from: string, to: string];
  /** 꽃이 피는 달과 만개 시기 */
  bloom?: { months: number[]; peak: string };
  /** 분수 가동 달과 시간 */
  fountain?: { months: number[]; hours: Hours };
  /** 장소에만 적용되는 주의사항 */
  rules?: string[];
  /** 걸어서 오는 기준 출입문 POI id. 없으면 경로가 이어지는 가장 가까운 출입문 */
  gate?: string;
  /** 지하철 출구 POI id. 없으면 가장 가까운 출구 */
  exit?: string;
  /** 지붕 없는 장소면 가까운 공중화장실을 함께 보여 준다. */
  outdoor?: boolean;
}

import {
  gateAreas,
  lotNotes,
  parkingEntryHours,
  parkingFeeRows,
  parkingGuideUrl,
  parkingLots,
  parkingRules,
} from "./parking-guide.ts";

const site = "https://www.ksponco.or.kr/olympicpark";
const img = (name: string, alt: string): PlacePhoto => ({
  src: `${site}/img/sub/${name}.jpg`,
  alt,
  rounded: true,
});
/** 9경 대표 사진(1100px)은 모서리가 그려져 있지 않다. */
const wide = (name: string, alt: string): PlacePhoto => ({
  src: `${site}/img/sub/${name}.jpg`,
  alt,
});
/** 저장소에 담아 둔 사진(public/images/places). 기관 서버가 막혀도 보인다. */
const local = (file: string, alt: string, credit = ""): PlacePhoto => ({
  src: `/images/places/${file}`,
  alt,
  credit,
});
const page = (mid: string) => `${site}/menu.es?mid=${mid}`;

export const PHOTO_CREDIT = "사진 올림픽공원 홈페이지";
/** 기관 FAQ와 잔디시설안내에서 공원 전역에 적용되는 수칙 */
export const PARK_RULES = [
  "공원 전역 금연",
  "개인 드론 비행 금지",
  "차도 밖 전동 킥보드 탑승 금지",
];
/** 공원 도보 출입 시간(FAQ). 평화의광장·만남의광장은 자정까지. */
const PARK_HOURS: Hours = ["05:00", "22:00"];
const LATE_HOURS: Hours = ["05:00", "24:00"];
const LAWN_RULES = [
  "잔디밭에 반려동물 출입 불가",
  "텐트와 그늘막 설치 금지",
  "취사와 음주 금지",
];
const LAWN_SEASON: [string, string] = ["06-01", "10-31"];
const FOUNTAIN = {
  months: [5, 6, 7, 8, 9, 10],
  hours: ["11:00", "17:00"] as Hours,
};
const VENUE_TIMES: Row[] = [["입장", "공연마다 다르며 예매처 안내를 따릅니다"]];

export const places: Record<string, PlaceInfo> = {
  // ── 공연장 ──────────────────────────────────────────────────
  venue_kspodome: {
    type: "venue",
    zone: "익사이팅존",
    en: "KSPO DOME",
    intro: "국내외 대형 콘서트가 열리는 공원에서 가장 큰 공연장",
    photos: [
      img("s3_01_03_pic1", "KSPO DOME 전경"),
      img("s3_01_03_pic2", "KSPO DOME 내부"),
    ],
    page: page("a20301030800"),
    facts: [
      ["수용 인원", "15,000석"],
      ["규모", "지하 1층, 지상 3층"],
      ["연면적", "30,548㎡"],
    ],
    times: VENUE_TIMES,
    gate: "gate_동2문",
    exit: "exit_3401446009",
  },
  venue_handball: {
    type: "venue",
    zone: "익사이팅존",
    en: "ticketLINK Live Arena",
    intro: "옛 펜싱경기장을 리모델링한 5천 석 규모 콘서트홀",
    photos: [
      img("s3_01_03_02_pic1", "티켓링크 라이브 아레나 전경"),
      img("s3_01_03_02_pic2", "티켓링크 라이브 아레나 전경"),
    ],
    page: page("a20301030900"),
    facts: [
      ["수용 인원", "5,003석 (고정 2,903석, 이동 2,100석)"],
      ["보조경기장", "250석"],
      ["규모", "지하 2층, 지상 3층"],
    ],
    times: VENUE_TIMES,
    gate: "gate_동2문",
    exit: "exit_3401446009",
  },
  venue_hall: {
    type: "venue",
    zone: "익사이팅존",
    en: "Olympic Hall",
    intro: "대중음악 전문 공연장, 소공연장 뮤즈라이브와 같은 건물",
    photos: [
      img("s3_01_03_03_pic1", "올림픽홀 전경"),
      img("s3_01_03_03_pic2", "올림픽홀 전경"),
    ],
    page: page("a20301031000"),
    facts: [
      ["객석", "고정 2,432석, 플로어 500~600석"],
      ["무대", "폭 23.1m, 깊이 18.5m, 높이 8.5m"],
      ["규모", "지하 1층, 지상 2층"],
    ],
    times: VENUE_TIMES,
    gate: "gate_동2문",
    exit: "exit_3401446009",
  },
  facility_muse_live: {
    type: "venue",
    zone: "익사이팅존",
    en: "Muse Live",
    intro: "올림픽홀 안의 소규모 라이브 콘서트홀",
    photos: [
      img("s3_01_03_06_pic1", "뮤즈라이브 전경"),
      img("s3_01_03_06_pic2", "뮤즈라이브 전경"),
    ],
    page: page("a20301031300"),
    facts: [["객석", "237석 (가변석 제외 198석)"]],
    times: VENUE_TIMES,
    gate: "gate_동2문",
    exit: "exit_3401446009",
  },
  venue_art: {
    type: "venue",
    zone: "익사이팅존",
    en: "Woori Art Hall",
    intro: "옛 역도경기장을 바꾼 뮤지컬 전문 공연장",
    photos: [
      img("s3_01_03_04_pic1", "우리금융아트홀 전경"),
      img("s3_01_03_04_pic2", "우리금융아트홀 전경"),
    ],
    page: page("a20301031100"),
    facts: [
      ["객석", "1,184석 (1층 832석, 2층 352석)"],
      ["무대", "폭 15.8m, 깊이 13.3m, 높이 8.7m"],
    ],
    times: VENUE_TIMES,
    gate: "gate_남2문",
    exit: "exit_3401446009",
  },
  venue_stage: {
    type: "venue",
    zone: "자연생태존",
    en: "88 Lake Stage",
    intro: "88호수 풍경을 배경으로 야외 공연이 열리는 물가 무대",
    photos: [
      wide("s1_07_view7_pic01", "88호수와 오륜정"),
      img("s1_07_view7_pic02", "88호수 전경"),
    ],
    page: page("a20301031400"),
    facts: [
      ["형태", "야외 무대"],
      ["주요 용도", "야외 공연, 연주회, 촬영"],
    ],
    hours: PARK_HOURS,
    outdoor: true,
  },

  // ── A급 명소 ────────────────────────────────────────────────
  lawn_tree: {
    type: "lawn",
    zone: "자연생태존",
    en: "One Tree Hill",
    intro: "넓은 잔디 언덕에 홀로 선 측백나무, 공원 대표 사진 명소",
    story:
      "1985년 몽촌토성 안 민가를 철거하면서 크고 모양 좋은 나무 한 그루만 남겨 지금의 모습이 됐습니다. 영화와 드라마, 광고 배경으로 자주 등장합니다.",
    photos: [
      wide("s1_07_view6_pic01", "잔디 언덕 위 나홀로나무"),
      img("s4_02_pic1", "나홀로나무와 잔디 언덕"),
    ],
    page: page("a20107010000"),
    facts: [
      ["수종", "측백나무"],
      ["높이", "약 10m"],
    ],
    times: [["잔디 개방", "연중 상시"]],
    hours: PARK_HOURS,
    rules: LAWN_RULES,
    outdoor: true,
  },
  lawn_피크닉장: {
    type: "lawn",
    zone: "자연생태존",
    en: "Picnic Area",
    intro: "숲에 둘러싸인 잔디밭, 아이들 소풍 장소로 인기",
    photos: [local("lawn_picnic.webp", "피크닉장 안내판과 잔디밭에서 쉬는 사람들")],
    page: page("a20402000000"),
    facts: [
      ["면적", "약 5,950㎡"],
      ["주요 용도", "어린이와 청소년 소풍, 사생대회"],
    ],
    times: [["잔디 개방", "연중 상시"]],
    hours: PARK_HOURS,
    rules: LAWN_RULES,
    outdoor: true,
  },
  lawn_88잔디마당: {
    type: "lawn",
    zone: "자연생태존",
    en: "88 Lawn Field",
    intro: "가운데 노천무대가 있는 공원에서 가장 넓은 잔디광장",
    story:
      "대형 야외 콘서트와 어린이 사생대회가 열리고, 둘레의 느티나무 숲은 가족 쉼터가 됩니다.",
    photos: [local("lawn_88.webp", "공연 객석이 깔린 88마당 항공 사진")],
    page: page("a20402000000"),
    facts: [
      ["면적", "약 33,000㎡"],
      ["시설", "노천무대"],
    ],
    times: [
      ["잔디 개방", "6월 1일 ~ 10월 31일"],
      ["출입 통제", "11월 1일 ~ 이듬해 5월 31일"],
    ],
    hours: PARK_HOURS,
    season: LAWN_SEASON,
    rules: LAWN_RULES,
    outdoor: true,
  },
  landmark_moat: {
    type: "nature",
    zone: "자연생태존",
    en: "Mong Chon Moat",
    intro: "몽촌토성 바깥을 두른 백제 해자를 되살린 호수",
    story:
      "1983년 발굴 때 성벽 아래에서 찾은 도랑 흔적을 바탕으로 만든 인공호수입니다. 인공 식물섬 6곳에 희귀 동식물이 살아 생태 학습장으로도 쓰입니다.",
    photos: [
      img("s5_01_pic4", "몽촌해자 수변 전경"),
      img("s1_07_view3_pic02", "몽촌해자 호수 전경"),
    ],
    page: page("a20107010000"),
    facts: [
      ["둘레", "1,800m"],
      ["면적", "53,500㎡"],
      ["수심", "1.4~2m"],
    ],
    times: [["몽촌분수", "5월 ~ 10월, 11:00 ~ 17:00"]],
    hours: PARK_HOURS,
    outdoor: true,
  },
  landmark_fort: {
    type: "heritage",
    zone: "자연생태존",
    en: "Mongchontoseong Fortress",
    intro: "한성백제 시대 흙으로 쌓은 성, 성벽 위가 산책로",
    story:
      "1983년부터 1988년까지 서울대학교 박물관 발굴로 움집터와 목책 자리, 백제토기가 확인됐습니다.",
    photos: [
      wide("s1_07_view5_pic01", "몽촌토성 산책로"),
      img("s5_02_pic2", "복원된 몽촌토성 목책"),
      img("s5_02_pic1", "몽촌토성 성벽 숲길"),
    ],
    page: page("a20502000000"),
    facts: [
      ["지정", "사적 제297호"],
      ["성벽 둘레", "2,285m"],
      ["산책 코스", "토성의 길 2.21km, 약 30분"],
    ],
    hours: PARK_HOURS,
    rules: ["토성 산책로 자전거와 인라인 통행 제한"],
    outdoor: true,
  },
  landmark_lake: {
    type: "nature",
    zone: "자연생태존",
    en: "88 Lake",
    intro: "팔각정 오륜정과 물 위 조각이 어우러진 호수",
    story:
      "성내천 유수지 역할을 하는 인공호수로, 물 위의 날개 17개가 바람에 움직이는 조각 '날갯짓'이 떠 있습니다.",
    photos: [
      img("s1_07_view7_pic03", "88호수 팔각정 오륜정"),
      wide("s1_07_view7_pic01", "88호수와 오륜정"),
    ],
    page: page("a20107010000"),
    facts: [
      ["면적", "12,700㎡"],
      ["수심", "약 2m"],
      ["볼거리", "오륜정, 조각 '날갯짓'"],
    ],
    hours: PARK_HOURS,
    outdoor: true,
  },
  landmark_peace: {
    type: "plaza",
    zone: "올림픽존",
    en: "Peace Plaza",
    intro: "세계평화의문이 선 대리석 광장, 몽촌토성역 바로 앞",
    story:
      "기념행사와 야외공연, 건강달리기 대회가 열리는 공원의 서쪽 관문입니다.",
    photos: [
      wide("s1_07_view1_pic01", "평화의 광장과 세계평화의문"),
      img("s3_01_03_07_thumb1", "평화의 광장 전경"),
    ],
    page: page("a20301031400"),
    facts: [
      ["면적", "약 28,000㎡"],
      ["주요 용도", "기념행사, 야외공연, 건강달리기"],
    ],
    hours: LATE_HOURS,
    outdoor: true,
  },
  gate_peace: {
    type: "plaza",
    zone: "올림픽존",
    en: "World Peace Gate",
    intro: "88서울올림픽을 기념해 세운 높이 24m의 상징 조형물",
    story:
      "날개 아래에는 고구려 벽화 사신도가, 앞쪽에는 열주탈 60개가 늘어서 있습니다.",
    photos: [
      img("s1_07_view1_pic02", "세계평화의문"),
      wide("s1_07_view1_pic01", "평화의 광장에서 본 세계평화의문"),
    ],
    page: page("a20107010000"),
    facts: [
      ["설계", "김중업, 1988년"],
      ["규모", "폭 62m, 깊이 37m, 높이 24m"],
      ["장식", "사신도(백금남), 열주탈(이승택)"],
    ],
    hours: LATE_HOURS,
    outdoor: true,
  },
  landmark_fountain: {
    type: "plaza",
    zone: "문화역사존",
    en: "Music Fountain",
    intro: "평화의 광장 옆 몽촌해자 물 위로 솟는 분수",
    photos: [wide("s1_07_view3_pic01", "몽촌해자 분수")],
    page: page("a20107010000"),
    facts: [["위치", "몽촌해자, 평화의 광장 옆"]],
    times: [
      ["가동 기간", "5월 ~ 10월"],
      ["가동 시간", "11:00 ~ 17:00"],
    ],
    fountain: FOUNTAIN,
    rules: ["행사와 날씨에 따라 가동이 바뀔 수 있음"],
    outdoor: true,
  },
  landmark_sculpture: {
    type: "plaza",
    zone: "문화역사존",
    en: "Sculpture Park",
    intro: "소마미술관과 이어지는 야외 조각 산책길",
    story:
      "공원 곳곳에 국내외 작가 조각 약 211점이 놓여 있습니다. 세자르의 '엄지손가락'과 모한 아마라의 '대화'가 대표 작품입니다.",
    photos: [
      img("s3_03_02_pic2", "조각공원의 조각과 벤치"),
      wide("s1_07_view2_pic01", "조각 '엄지손가락'"),
    ],
    page: page("a20303020000"),
    facts: [
      ["조각 작품", "약 211점 (해외 177점, 국내 34점)"],
      ["대표 작품", "엄지손가락, 대화, 하늘기둥"],
    ],
    hours: PARK_HOURS,
    outdoor: true,
  },
  landmark_flower: {
    type: "garden",
    zone: "문화역사존",
    en: "Flower Garden",
    intro: "언덕 경사로를 따라 계절 들꽃이 피는 야생화 단지",
    story: "언덕 꼭대기에 원두막이 있어 꽃밭 전체를 내려다볼 수 있습니다.",
    photos: [
      wide("s1_07_view8_pic01", "꽃양귀비가 핀 들꽃마루"),
      img("s5_01_pic5", "들꽃마루 꽃양귀비"),
    ],
    page: page("a20107010000"),
    facts: [["면적", "2,800㎡"]],
    times: [
      ["봄꽃", "5월 ~ 6월, 꽃양귀비와 유채"],
      ["가을꽃", "9월 ~ 10월, 노랑코스모스"],
    ],
    hours: PARK_HOURS,
    bloom: { months: [5, 6, 9, 10], peak: "5월 ~ 6월, 9월 ~ 10월" },
    outdoor: true,
  },
  landmark_rose: {
    type: "garden",
    zone: "문화역사존",
    en: "Rose Plaza",
    intro: "165종 18,500주 장미가 피는 '올림푸스 12신의 정원'",
    story:
      "그리스 신 12명의 이름을 딴 화단과 열주로 꾸몄고, 5월과 10월에 장미축제가 열립니다.",
    photos: [
      wide("s1_07_view9_pic01", "장미광장 화단과 조형물"),
      img("s4_03_pic2", "장미광장 열주"),
      img("s4_03_pic1", "장미광장 장미 화단"),
    ],
    page: page("a20403010000"),
    facts: [
      ["면적", "13,260㎡"],
      ["개장", "2010년 6월"],
      ["장미", "165종 18,500주"],
    ],
    times: [
      ["만개", "5월 말 ~ 6월 초, 9월 말 ~ 10월 초"],
      ["꽃 없는 때", "8월 초 ~ 9월 중순"],
    ],
    hours: LATE_HOURS,
    bloom: { months: [5, 6, 9, 10], peak: "5월 말, 9월 말" },
    rules: ["반려동물 입장 제한", "상업 촬영은 대관 신청 필요"],
    outdoor: true,
  },
  osm_relation_6185424: {
    type: "museum",
    zone: "문화역사존",
    en: "SOMA Museum of Art",
    intro: "조각공원 안에 자리한 미술관, 백남준 비디오아트 상설 전시",
    story:
      "1관은 창밖으로 조각공원이 펼쳐지는 전시실 5곳, 2관은 지하철 9호선과 이어진 전시실 4곳입니다.",
    photos: [
      img("s3_03_02_pic1", "소마미술관 외관"),
      img("s3_03_02_pic2", "소마미술관 앞 조각과 벤치"),
    ],
    page: page("a20303020000"),
    facts: [
      ["전시실", "1관 5실, 2관 4실, 비디오아트홀"],
      ["편의시설", "카페, 아트숍, 주차장 277대"],
    ],
    times: [["관람 시간", "전시마다 다르며 미술관 누리집에서 확인"]],
  },
  osm_way_415026027: {
    type: "museum",
    zone: "문화역사존",
    en: "Hansung Baekje Museum",
    intro: "몽촌토성이 보이는 자리에 세운 백제 한성기 전문 박물관",
    story:
      "서울이 백제의 수도였던 493년의 역사와 풍납토성, 몽촌토성 출토 유물을 전시합니다.",
    photos: [
      img("s5_03_pic2", "한성백제박물관 외관"),
      img("s5_03_pic1", "한성백제박물관 전시실"),
    ],
    page: page("a20503010000"),
    facts: [
      ["개관", "2012년 4월"],
      ["관람료", "상설전시실 무료"],
    ],
    times: [
      ["평일과 주말", "09:00 ~ 19:00"],
      ["금요일", "09:00 ~ 21:00"],
      ["겨울 주말", "11월 ~ 2월 토, 일, 공휴일 18:00까지"],
      ["휴관", "월요일(공휴일이면 개관), 1월 1일"],
    ],
    hoursOn: (weekday, month) => {
      if (weekday === 1) return null;
      if (weekday === 5) return ["09:00", "21:00"];
      if ((weekday === 0 || weekday === 6) && [11, 12, 1, 2].includes(month))
        return ["09:00", "18:00"];
      return ["09:00", "19:00"];
    },
    exit: "exit_5873076167",
  },
  osm_way_75956850: {
    type: "museum",
    zone: "자연생태존",
    intro: "놀이로 백제 역사를 배우는 어린이 체험 박물관",
    photos: [local("seoul-baekje-childrens-museum.jpg", "서울백제어린이박물관 입구 전경")],
    facts: [["관람료", "무료"]],
    times: [
      ["평일", "09:00 ~ 18:00 (17:30 입장 마감)"],
      ["주말과 공휴일", "09:30 ~ 17:30"],
    ],
    // 사용자 제공(2026-11-28). 공휴일은 요일만으로 알 수 없어 평일 시간으로 계산된다.
    hoursOn: (weekday) =>
      weekday === 0 || weekday === 6 ? ["09:30", "17:30"] : ["09:00", "18:00"],
  },
};

// 소마미술관은 건물이 둘이다. 어느 쪽을 눌러도 같은 카드를 띄운다.
places.osm_relation_6185424_1 = places.osm_relation_6185424;

// ── 주차장 ──────────────────────────────────────────────────
// 내용은 parking-guide.ts(공식 주차 안내 페이지) 하나에서 만든다. 사진이 없어
// 카드 머리에는 사진 대신 면수와 출입문이 들어간다(PlaceCard ParkingHero).
const parkingZone = (gate: string): Zone =>
  gate === "남3문" ? "문화역사존" : ["남4문", "서1문", "서2문"].includes(gate) ? "올림픽존" : "익사이팅존";
for (const [id, lot] of Object.entries(parkingLots)) {
  const area = gateAreas[lot.gate];
  const notes = lotNotes(id, lot);
  places[id] = {
    type: "parking",
    zone: parkingZone(lot.gate),
    intro: lot.near.length
      ? lot.near.map((n) => `${n.name}까지 도보 ${n.walk}`).join(" · ")
      : `${area.facilities.slice(0, 3).join(" · ")} 방면`,
    photos: [],
    page: parkingGuideUrl,
    facts: [
      ["가능 주차대수", lot.spaces ? `${lot.spaces.toLocaleString("ko-KR")}대${lot.spacesNote ? ` (${lot.spacesNote})` : ""}` : "공식 안내 없음"],
      ["차량 출입문", `${lot.gate} · ${lot.official ?? `${area.lots}${area.note ? ` (${area.note})` : ""}`}`],
      ["이용 가능 시설", area.facilities.join(", ")],
      ...(lot.near.length ? [["지하철역", "5·9호선 올림픽공원역"] as Row] : []),
    ],
    hours: [parkingEntryHours.slice(0, 5), parkingEntryHours.slice(-5)] as Hours,
    times: [...parkingFeeRows, ...notes.map((n, i): Row => [i ? "" : "참고", n])],
    rules: parkingRules,
  };
}

export const zoneColors: Record<Zone, string> = {
  올림픽존: "#2f6fd0",
  익사이팅존: "#e0761f",
  문화역사존: "#c99a06",
  자연생태존: "#5a9a2a",
};
