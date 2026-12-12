import { ChevronRight, DoorOpen, LogIn } from "lucide-react";
import { clockOf, runMinutes, showtimesOn } from "@/lib/park/egress";
import { useVisit } from "@/features/visit/client";
import { CrowdSummary } from "@/features/visit/CrowdSummary";
import { Metadata } from "@/features/visit/Panel";
import { seoulDate } from "@/features/visit/types";
import type { Feature } from "./features";

/** 회차 시작 전 이만큼은 입장 줄이 생긴다고 본다. 지도 히트맵 추정과 같은 가정이다. */
const ARRIVE_BEFORE = 60;
/** 공연 시간이 공지에 없을 때 쓰는 길이. 막차런과 같다. */
const ASSUMED_RUN = 150;

/**
 * 혼잡도 탭. 지도 히트맵 대신 지금 단계와 오늘 공연 회차로 만든 붐비는 시간표를 보인다.
 */
export function MobileCrowd({ open }: { open: (f: Feature) => void }) {
  const crowd = useVisit((s) => s.data.crowd);
  const events = useVisit((s) => s.data.events);
  const today = seoulDate();
  const now = (() => {
    const [h, m] = new Date()
      .toLocaleTimeString("en-GB", {
        timeZone: "Asia/Seoul",
        hour: "2-digit",
        minute: "2-digit",
      })
      .split(":")
      .map(Number);
    return h * 60 + m;
  })();
  const slots = (events?.items ?? [])
    .filter((e) => e.start! <= today && e.end! >= today)
    .flatMap((e) =>
      showtimesOn(e, today).map((start) => ({
        id: e.id + start,
        place: e.place ?? "공연장",
        title: e.title,
        start,
        end: start + (runMinutes(e) ?? ASSUMED_RUN),
      })),
    )
    .sort((a, b) => a.start - b.start);
  return (
    <>
      <section className="mSection">
        <CrowdSummary />
        <Metadata name="crowd" feed={crowd} timeLabel="조회" />
      </section>
      <section className="mSection" aria-labelledby="m-crowd-times">
        <h2 id="m-crowd-times" className="mHeading">
          오늘 붐비는 시간
        </h2>
        {slots.length ? (
          <ol className="mCrowdTimes">
            {slots.map((s) => {
              const phase =
                now >= s.end + 40
                  ? "done"
                  : now >= s.start - ARRIVE_BEFORE
                    ? "now"
                    : undefined;
              return (
                <li key={s.id} data-phase={phase}>
                  <strong>{s.place}</strong>
                  <small>{s.title}</small>
                  <span>
                    <LogIn size={13} />
                    입장 {clockOf(s.start - ARRIVE_BEFORE)}–{clockOf(s.start)}
                  </span>
                  <span>
                    <DoorOpen size={13} />
                    퇴장 {clockOf(s.end)}–{clockOf(s.end + 40)}
                  </span>
                </li>
              );
            })}
          </ol>
        ) : (
          <p className="notice">
            {events
              ? "오늘은 공연이 없어 공연 입·퇴장 혼잡이 없습니다."
              : "공연 불러오는 중…"}
          </p>
        )}
        <p className="mNote">
          공연 시작 {ARRIVE_BEFORE}분 전부터 입장 줄, 끝난 뒤 40분까지 역 방향
          퇴장 인파를 예상합니다. 현장 안내가 우선입니다.
        </p>
      </section>
      <nav className="mLinks" aria-label="함께 보기">
        <button onClick={() => open("막차런")}>
          퇴장 인파를 피해 막차 타기 <ChevronRight size={16} />
        </button>
        <button onClick={() => open("주차")}>
          지금 주차 남은 자리 <ChevronRight size={16} />
        </button>
      </nav>
    </>
  );
}
