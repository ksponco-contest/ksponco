import park from "../../../../public/data/park.json";
import { PostPage } from "@/features/community/PostPage";
import { communityPlaces } from "@/lib/community/places";

export const dynamic = "force-dynamic";

export default async function CommunityPostPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <PostPage id={id} places={communityPlaces(park)} />;
}
