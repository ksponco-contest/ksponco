import { feeds, type FeedName } from "@/features/visit/types";
import { readFeed } from "@/server/park/service";
export const dynamic = "force-dynamic";
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ feed: string }> },
) {
  const { feed } = await params;
  if (!feeds.includes(feed as FeedName))
    return Response.json(
      { message: "지원하지 않는 정보입니다." },
      { status: 404 },
    );
  const data = await readFeed(feed as FeedName);
  const failed = data.state === "error";
  if (feed === "parking-summary") {
    return Response.json(data, {
      status: failed ? 503 : 200,
      headers: data.state === "live"
        ? {
            "Cache-Control": "public, max-age=30",
            "CDN-Cache-Control": "public, s-maxage=60, stale-while-revalidate=30",
          }
        : { "Cache-Control": "no-store" },
    });
  }
  return Response.json(data, {
    status: failed ? 503 : 200,
    // 모든 방문객이 1분마다 같은 값을 묻는다. 서버도 30초~10분 캐시하므로
    // CDN이 30초 동안 대신 답하게 하면 사용자 수와 상관없이 함수 실행이
    // 피드마다 30초에 한 번 꼴로 줄어든다. 브라우저에는 저장하지 않는다.
    headers: {
      "Cache-Control": failed
        ? "no-store"
        : "public, max-age=0, s-maxage=30, stale-while-revalidate=30",
    },
  });
}
