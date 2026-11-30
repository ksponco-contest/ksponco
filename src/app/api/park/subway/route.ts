import transit from "../../../../../public/data/transit.json";
import { findLatestSubwayPath } from "@/server/park/subway";

export const dynamic = "force-dynamic";
const origins = ["올림픽공원", "몽촌토성", "한성백제"];
const stations = new Set(transit.stations);
const cache = new Map<string, { at: number; value: Promise<unknown> }>();

export async function GET(request: Request) {
  const query = new URL(request.url).searchParams;
  const input = (query.get("to") ?? "").trim();
  // The station list is what we can offer as suggestions, not what the upstream
  // knows: it answers for 판교, 수원 and 인천 too. So the list only normalises a
  // name it recognises, and anything else that looks like a station is passed
  // through for the operator to answer or refuse.
  const to = stations.has(input)
    ? input
    : input.endsWith("역") && stations.has(input.slice(0, -1))
      ? input.slice(0, -1)
      : input;
  const date = query.get("date") ?? "";
  if (!/^[가-힣A-Za-z0-9·]{1,20}$/.test(to) || !/^\d{4}-\d{2}-\d{2}$/.test(date))
    return Response.json({ message: "목적역과 날짜를 확인하세요." }, { status: 400 });
  const key = process.env.SUBWAY_KEY || process.env.SEOUL_OPEN_API_KEY;
  if (!key)
    return Response.json({ message: "지하철 API 키가 없습니다." }, { status: 503 });

  const cacheKey = date + "|" + to;
  const saved = cache.get(cacheKey);
  let pending = saved && Date.now() - saved.at < 21_600_000 ? saved.value : null;
  if (!pending) {
    pending = Promise.allSettled(
      origins.map(async (from) => ({
        from,
        path: await findLatestSubwayPath(key, { from, to, date }),
      })),
    ).then((results) => {
      const successful = results.filter(
        (result) => result.status === "fulfilled",
      );
      if (!successful.length) throw Error("지하철 경로 API 오류");
      return successful.flatMap((result) =>
        result.status === "fulfilled" && result.value.path ? [result.value] : [],
      );
    });
    cache.set(cacheKey, { at: Date.now(), value: pending });
    pending.catch(() => cache.delete(cacheKey));
  }
  try {
    return Response.json(
      { source: "서울교통공사 OA-22724 최단경로이동정보", routes: await pending },
      { headers: { "Cache-Control": "public, max-age=21600, s-maxage=21600" } },
    );
  } catch {
    return Response.json({ message: "지하철 경로를 불러오지 못했습니다." }, { status: 502 });
  }
}
