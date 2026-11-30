import park from "../../../../../public/data/park.json";
import { ComposePage } from "@/features/community/ComposePage";
import { placeOptions } from "@/lib/community/places";
import { BOARDS, TOPICS, type Board, type Topic } from "@/lib/community/post";

type Props = { searchParams: Promise<{ board?: string; topic?: string }> };

/** 지도 화면에서 연 글쓰기. 지도는 뒤에 그대로 두고 화면 전체를 덮는다. */
export default async function NewPostModal({ searchParams }: Props) {
  const { board, topic } = await searchParams;
  return (
    <ComposePage
      overlay
      places={placeOptions(park)}
      initialBoard={BOARDS.includes(board as Board) ? (board as Board) : undefined}
      initialTopic={TOPICS.includes(topic as Topic) ? (topic as Topic) : undefined}
    />
  );
}
