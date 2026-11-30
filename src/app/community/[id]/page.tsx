import type { Metadata } from "next";
import park from "../../../../public/data/park.json";
import { PostPage } from "@/features/community/PostPage";
import { placeOptions } from "@/lib/community/places";
import { communityRuntime } from "@/server/community/runtime";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

/** 공유된 글 링크의 미리보기(카카오톡·SNS)에 글 제목과 첫 줄이 뜨게 한다. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const post = await communityRuntime().db.get(id);
  if (!post) return { title: "커뮤니티 | 올림픽공원 3D" };
  const description = post.body.replace(/\s+/g, " ").slice(0, 90);
  return {
    title: `${post.title} | 올림픽공원 커뮤니티`,
    description,
    openGraph: { title: post.title, description },
  };
}

export default async function CommunityPostPage({ params }: Props) {
  const { id } = await params;
  return <PostPage id={id} places={placeOptions(park)} />;
}
