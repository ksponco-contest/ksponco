import { usePark } from "@/stores/parkStore";
import { useVisit } from "@/features/visit/client";
import { EgressPlanner } from "@/features/visit/Egress";
import { seoulDate } from "@/features/visit/types";
import type { Poi } from "@/types/park";

/**
 * 막차런 탭. 3D 화면의 단계별 창을 그대로 쓰되 지도 길 안내만 뺀다.
 * 공연장 객석에서 휴대폰으로 "몇 시에 어느 문으로"를 확인하는 화면이다.
 */
export function MobileLastRun({
  places,
  close,
}: {
  places: Poi[];
  close: () => void;
}) {
  const events = useVisit((s) => s.data.events);
  const today = seoulDate();
  return (
    <EgressPlanner
      mapless
      venues={places.filter((q) => q.kind === "venue")}
      places={places}
      upcoming={(events?.items ?? []).filter((e) => e.end! >= today)}
      choose={(e) => {
        const q = places.find((p) => p.id === e.facilityId);
        usePark.getState().select(q?.id ?? null, undefined, e.id);
      }}
      close={close}
    />
  );
}
