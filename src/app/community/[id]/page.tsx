import park from "../../../../public/data/park.json";
import { PostPage } from "@/features/community/PostPage";
import { readFeed } from "@/server/park/service";
import type { Poi } from "@/types/park";

export const dynamic = "force-dynamic";

export default async function CommunityPostPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const events = await readFeed("events").catch(() => null);
  return (
    <PostPage
      id={id}
      places={park.pois as unknown as Poi[]}
      events={events?.items ?? []}
    />
  );
}
