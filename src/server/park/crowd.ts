import type { Feed } from "@/features/visit/types";

const dashboard = "https://data.seoul.go.kr/SeoulRtd";
const area = "올림픽공원";
const levels = new Set(["여유", "보통", "약간 붐빔", "붐빔"]);

type PopulationRow = {
  time_cd?: unknown;
  congestion_label_list?: unknown;
  people_interval?: unknown;
};

export async function parkCrowd(): Promise<Feed> {
  const url = new URL(dashboard + "/api/ppltn_congest");
  url.searchParams.set("hotspotNm", area);
  const response = await fetch(url, {
    headers: { Accept: "application/json", Referer: dashboard + "/map" },
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw Error("실시간 인파 응답 오류");

  const data: unknown = await response.json();
  const row: PopulationRow | undefined = Array.isArray(data)
    ? data.find((item) => item?.hotspot_nm === area)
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

  return {
    items: [
      { id: "olympic_park_crowd", title: area, value: level, populationMin, populationMax },
    ],
    source: "서울시 열린데이터광장",
    state: "live",
    updatedAt: new Date().toISOString(),
  };
}
