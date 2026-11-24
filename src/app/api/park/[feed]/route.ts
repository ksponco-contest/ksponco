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
  return Response.json(data, {
    status: data.state === "error" ? 503 : 200,
    headers: { "Cache-Control": "no-store" },
  });
}
