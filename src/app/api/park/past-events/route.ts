import { pastEvents } from "@/server/park/events";

export const dynamic = "force-dynamic";

/**
 * 지난 3개월 안에 끝난 공연(인연 글에서 고른다). 지난 일정은 바뀌지 않아
 * 서버는 12시간, CDN도 12시간 동안 같은 목록을 낸다. 글쓰기에서 인연을 고를 때만 부른다.
 */
export async function GET() {
  const items = await pastEvents();
  return Response.json(
    { items },
    {
      headers: {
        "Cache-Control": items.length
          ? "public, max-age=0, s-maxage=43200, stale-while-revalidate=43200"
          : "no-store",
      },
    },
  );
}
