import type { Feed } from "@/features/visit/types";

// The provider publishes this endpoint and its key in its public data catalog.
const url =
  "https://www.ksponco.or.kr/online/main/parkingorsApi.do?apiKey=PARKING21803504";
const source = "한국체육산업개발 실시간 주차 API";

export async function parkingSummary(): Promise<Feed> {
  const response = await fetch(url, {
    cache: "no-store",
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw Error("실시간 주차 응답 오류");

  // The upstream returns a JSON array with a text/html Content-Type.
  const data = await response.json();
  const count: unknown =
    Array.isArray(data) && data.length === 1 ? data[0]?.parking_sum : undefined;
  if (
    typeof count !== "number" ||
    !Number.isSafeInteger(count) ||
    count < 0 ||
    count === 9999
  )
    throw Error("실시간 주차 대수 오류");

  return {
    items: [
      { id: "parking_summary", title: "동2·남2·북2문 합계", reportedCount: count },
    ],
    source,
    updatedAt: new Date().toISOString(),
    state: "live",
  };
}
