import type { Entry, Feed } from "@/features/visit/types";

/**
 * 올림픽공원 인파.
 *
 * 1. 서울시 실시간 도시데이터(공식 OpenAPI citydata_ppltn): 휴대폰 신호로 센 그 구역의
 *    실측 인구. 주민도 들어 있어 비주민 비율을 함께 받아 방문객 몫을 계산한다.
 *    키(SEOUL_OPEN_API_KEY)가 없으면 같은 원천의 서울시 대시보드 화면 값을 쓴다.
 * 2. 한국체육산업개발 실시간 방문객 예측: 주차 대수·요일 평균·공연 일정으로 만든 예측.
 *    인원을 대체하지 않고 "오늘 가장 붐빌 시간"만 보조로 붙인다. 실패해도 1은 그대로 낸다.
 */
const area = "올림픽공원";
const levels = new Set(["여유", "보통", "약간 붐빔", "붐빔"]);
const dashboard = "https://data.seoul.go.kr/SeoulRtd";
const openApi = "http://openapi.seoul.go.kr:8088";
const prediction = "https://www.ksponco.or.kr/online/prediction/today.do";

const num = (value: unknown) => {
  const n = typeof value === "string" && value.trim() ? Number(value) : NaN;
  return Number.isFinite(n) ? n : undefined;
};

/** 서울시 공식 API 응답에서 현재 인구를 읽는다. 형식이 다르면 예외. */
export function parseCitydata(data: unknown): Entry {
  const rows = (data as Record<string, unknown> | null)?.["SeoulRtd.citydata_ppltn"];
  const row = Array.isArray(rows)
    ? (rows.find((r) => r?.AREA_NM === area) as Record<string, unknown> | undefined)
    : undefined;
  if (!row) throw Error("실시간 인파 형식 오류");
  const level = typeof row.AREA_CONGEST_LVL === "string" ? row.AREA_CONGEST_LVL.trim() : "";
  const populationMin = num(row.AREA_PPLTN_MIN),
    populationMax = num(row.AREA_PPLTN_MAX),
    nonResident = num(row.NON_RESNT_PPLTN_RATE);
  if (
    !levels.has(level) ||
    populationMin === undefined ||
    populationMax === undefined ||
    populationMin > populationMax
  )
    throw Error("현재 인파 정보 오류");
  const time = typeof row.PPLTN_TIME === "string" ? row.PPLTN_TIME : "";
  return {
    id: "olympic_park_crowd",
    title: area,
    value: level,
    populationMin,
    populationMax,
    visitorShare:
      nonResident !== undefined && nonResident >= 0 && nonResident <= 100
        ? nonResident / 100
        : undefined,
    observedAt: /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(time)
      ? time.replace(" ", "T") + ":00+09:00"
      : undefined,
    method: "measured",
  };
}

/** 서울시 대시보드 화면 응답. 공식 API 키가 없을 때만 쓴다(주민 비율 없음). */
export function parseDashboard(data: unknown): Entry {
  const row = Array.isArray(data)
    ? (data.find((item) => item?.hotspot_nm === area) as Record<string, unknown> | undefined)
    : undefined;
  if (
    typeof row?.time_cd !== "string" ||
    typeof row.congestion_label_list !== "string" ||
    typeof row.people_interval !== "string"
  )
    throw Error("실시간 인파 형식 오류");
  // The dashboard marks the current slot separately from earlier and forecast slots.
  const index = row.time_cd.split("|").indexOf("현재");
  const level = row.congestion_label_list.split("|")[index]?.trim();
  const interval = row.people_interval.split("|")[index]?.replace(/[/,\s]/g, "");
  const range = /^(\d+)~(\d+)명?$/.exec(interval ?? "");
  if (!range || !level || !levels.has(level)) throw Error("현재 인파 정보 오류");
  const populationMin = Number(range[1]);
  const populationMax = Number(range[2]);
  if (!Number.isSafeInteger(populationMax) || populationMin > populationMax)
    throw Error("실시간 인파 범위 오류");
  return { id: "olympic_park_crowd", title: area, value: level, populationMin, populationMax, method: "measured" };
}

/**
 * 공단 예측 응답에서 지금(fromHour) 이후 방문객이 가장 많은 시간을 고른다.
 * 공단의 혼잡 %는 인원에 비례하지 않는 시간대별 상대값이라 쓰지 않는다.
 */
export function parsePrediction(data: unknown, fromHour = 0): Entry | null {
  const hours = (data as { hours?: unknown } | null)?.hours;
  if (!Array.isArray(hours)) return null;
  let peak: { hour: number; visitors: number } | null = null;
  for (const h of hours) {
    const hour = Number(h?.hour),
      visitors = Number(h?.predictedVisitor);
    if (!Number.isInteger(hour) || hour < fromHour || hour > 23 || !Number.isFinite(visitors)) continue;
    if (!peak || visitors > peak.visitors) peak = { hour, visitors };
  }
  return peak
    ? {
        id: "ksponco_prediction",
        title: "공단 방문객 예측",
        value: `${peak.hour}시`,
        peakHour: peak.hour,
        peakVisitors: Math.round(peak.visitors),
        method: "estimated",
      }
    : null;
}

async function getJson(url: string, init: RequestInit = {}) {
  const response = await fetch(url, {
    ...init,
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw Error("실시간 인파 응답 오류");
  return response.json();
}

async function seoulCrowd(): Promise<Entry> {
  const key = process.env.SEOUL_OPEN_API_KEY;
  if (key)
    return parseCitydata(
      await getJson(`${openApi}/${encodeURIComponent(key)}/json/citydata_ppltn/1/5/${encodeURIComponent(area)}`),
    );
  const url = new URL(dashboard + "/api/ppltn_congest");
  url.searchParams.set("hotspotNm", area);
  return parseDashboard(
    await getJson(url.href, { headers: { Accept: "application/json", Referer: dashboard + "/map" } }),
  );
}

const seoulHour = () => new Date(Date.now() + 9 * 3600_000).getUTCHours();

// 공단 예측은 시간 단위라 30분 동안 다시 묻지 않는다. 고르는 기준(지금 시각)만 매번 바꾼다.
let predicted: { until: number; data: unknown } | undefined;
async function ksponcoPeak(): Promise<Entry | null> {
  if (!predicted || predicted.until <= Date.now()) {
    let data: unknown = null;
    try {
      data = await getJson(prediction, { headers: { Accept: "application/json" } });
    } catch {
      data = null;
    }
    // 실패하면 5분 뒤에 다시 시도한다.
    predicted = { until: Date.now() + (data ? 30 : 5) * 60_000, data };
  }
  return parsePrediction(predicted.data, seoulHour());
}

export async function parkCrowd(): Promise<Feed> {
  const [crowd, peak] = await Promise.all([seoulCrowd(), ksponcoPeak()]);
  return {
    items: peak ? [crowd, peak] : [crowd],
    source: "서울시 실시간 도시데이터",
    state: "live",
    updatedAt: new Date().toISOString(),
  };
}
