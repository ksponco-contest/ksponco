import { parkingForecast } from "@/server/park/parking-forecast";

export const dynamic = "force-dynamic";

/** 공연일 주차장 예상 이용률. 하루에 몇 번 바뀌지 않아 CDN이 1시간 동안 대신 답한다. */
export async function GET() {
  const data = await parkingForecast();
  if (!data)
    return Response.json(
      { message: "주차장 예상 이용률을 불러오지 못했습니다." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  return Response.json(data, {
    headers: { "Cache-Control": "public, max-age=0, s-maxage=3600, stale-while-revalidate=3600" },
  });
}
