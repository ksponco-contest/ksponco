import type { Metadata } from "next";
import park from "../../../../public/data/park.json";
import { ComposePage } from "@/features/community/ComposePage";
import { placeOptions } from "@/lib/community/places";
import { BOARDS, TOPICS, type Board, type Topic } from "@/lib/community/post";

export const metadata: Metadata = { title: "글 남기기 | 올림픽공원 커뮤니티" };

type Props = { searchParams: Promise<{ board?: string; topic?: string }> };

/** 주소(/community/new?board=동행)로 바로 연 글쓰기. 지도 없이 단독 페이지로 그린다. */
export default async function NewPostPage({ searchParams }: Props) {
  const { board, topic } = await searchParams;
  return (
    <ComposePage
      places={placeOptions(park)}
      initialBoard={BOARDS.includes(board as Board) ? (board as Board) : undefined}
      initialTopic={TOPICS.includes(topic as Topic) ? (topic as Topic) : undefined}
    />
  );
}
