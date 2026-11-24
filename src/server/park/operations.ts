import type { Feed, Entry } from "@/features/visit/types";
export function savedHours(): Feed {
  return {
    source: "올림픽공원 이용 안내",
    state: "published",
    updatedAt: "2026-11-24T00:00:00+09:00",
    items: [
      {
        id: "pedestrian",
        title: "도보·자전거",
        value: "05:00 – 22:00",
        url: "https://www.ksponco.or.kr/menu.es?mid=a20101000000",
      },
      { id: "plaza", title: "광장 구역", value: "05:00 – 24:00" },
    ],
  };
}
export async function operations(): Promise<Feed> {
  const url = process.env.PARK_OPERATIONS_URL;
  if (!url) return savedHours();
  const token = process.env.PARK_OPERATIONS_TOKEN;
  const res = await fetch(url, {
    headers: token ? { Authorization: "Bearer " + token } : {},
    signal: AbortSignal.timeout(5000),
    cache: "no-store",
  });
  if (!res.ok) throw Error("운영정보 수신 실패");
  const data = await res.json();
  if (
    typeof data.source !== "string" ||
    !Number.isFinite(Date.parse(data.updatedAt)) ||
    !Array.isArray(data.items)
  )
    throw Error("운영정보 형식 오류");
  const items = data.items.map((r: Entry) => {
    if (
      ![r.id, r.title, r.value].every((v) => typeof v === "string" && v.length)
    )
      throw Error("운영정보 누락");
    return { id: r.id, title: r.title, value: r.value };
  });
  return {
    items,
    source: data.source,
    updatedAt: data.updatedAt,
    state: "published",
  };
}
