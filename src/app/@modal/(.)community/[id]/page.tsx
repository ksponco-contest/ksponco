import park from "../../../../../public/data/park.json";
import { PostPage } from "@/features/community/PostPage";
import { placeOptions } from "@/lib/community/places";

export const dynamic = "force-dynamic";

/**
 * 지도 화면 안에서 글 카드를 누르면 이 경로가 /community/[id]를 가로챈다.
 * 지도(3D 장면, 탭, 카메라)는 그대로 두고 글만 위에 띄운다.
 */
export default async function CommunityPostModal({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <PostPage id={id} places={placeOptions(park)} overlay />;
}
