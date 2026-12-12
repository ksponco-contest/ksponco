import { useMemo } from "react";
import { useVisit } from "@/features/visit/client";
import { CommunityBoard } from "@/features/community/Board";
import type { Poi } from "@/types/park";

/** 커뮤니티 탭. 3D 화면의 게시판 창을 지도 없이 한 페이지로 쓴다. 글은 /community/[id] 로 열린다. */
export function MobileCommunity({
  places,
  ids,
  close,
}: {
  places: Poi[];
  ids: string[];
  close: () => void;
}) {
  const events = useVisit((s) => s.data.events);
  const named = useMemo(() => {
    const set = new Set(ids);
    return places.filter((p) => set.has(p.id));
  }, [places, ids]);
  return (
    <CommunityBoard
      embedded
      hidden={false}
      places={named}
      events={events?.items ?? []}
      close={close}
    />
  );
}
