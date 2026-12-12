import { useMemo, useState } from "react";
import { CalendarDays, Clock3, MapPin } from "lucide-react";
import { clockOf, runMinutes, showtimesOn } from "@/lib/park/egress";
import { usePark } from "@/stores/parkStore";
import { useVisit } from "@/features/visit/client";
import {
  EventCards,
  EventPoster,
  Metadata,
  PosterTint,
} from "@/features/visit/Panel";
import { seoulDate, type Entry } from "@/features/visit/types";
import type { Poi } from "@/types/park";

/**
 * 공연 탭. 공연장에 와 있거나 오늘 갈 사람이 먼저 찾는 "오늘 몇 시, 어디"를 맨 위에 두고,
 * 그 아래 다가오는 공연을 3D 화면과 같은 포스터 유리 카드로 2열로 놓는다.
 */
export function MobileEvents({ places }: { places: Poi[] }) {
  const feed = useVisit((s) => s.data.events);
  const today = seoulDate();
  const upcoming = useMemo(
    () => (feed?.items ?? []).filter((e) => e.end! >= today),
    [feed, today],
  );
  const tonight = upcoming
    .map((e) => ({ e, starts: showtimesOn(e, today) }))
    .filter((x) => x.e.start! <= today && x.starts.length)
    .sort((a, b) => a.starts[0] - b.starts[0]);
  const venues = [
    ...new Set(upcoming.map((e) => e.place).filter(Boolean)),
  ] as string[];
  const [venue, setVenue] = useState<string | null>(null);
  const shown = venue ? upcoming.filter((e) => e.place === venue) : upcoming;
  const choose = (e: Entry) => {
    const q = places.find((p) => p.id === e.facilityId);
    usePark.getState().select(q?.id ?? null, undefined, e.id);
  };

  return (
    <>
      {tonight.length > 0 && (
        <section className="mSection" aria-labelledby="m-tonight">
          <h2 id="m-tonight" className="mHeading">
            오늘 공연 <b>{tonight.length}</b>
          </h2>
          <div className="mTonight">
            {tonight.map(({ e, starts }) => {
              const run = runMinutes(e);
              return (
                <button
                  key={e.id}
                  className="mTonightCard"
                  onClick={() => choose(e)}
                >
                  <PosterTint event={e} />
                  <EventPoster key={e.imageUrl} event={e} />
                  <span className="mTonightInfo">
                    <strong>{e.title}</strong>
                    <small>
                      <MapPin size={12} />
                      {e.place}
                    </small>
                    <span className="mTimes">
                      {starts.map((s) => (
                        <time key={s}>
                          <Clock3 size={12} />
                          {clockOf(s)}
                          {run ? `–${clockOf(s + run)}` : ""}
                        </time>
                      ))}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}
      <section className="mSection" aria-labelledby="m-upcoming">
        <h2 id="m-upcoming" className="mHeading">
          다가오는 공연 <b>{upcoming.length || ""}</b>
        </h2>
        {venues.length > 1 && (
          <div className="mChips" role="group" aria-label="공연장으로 거르기">
            {[null, ...venues].map((v) => (
              <button
                key={v ?? "all"}
                aria-pressed={venue === v}
                onClick={() => setVenue(v)}
              >
                {v ?? "전체"}
              </button>
            ))}
          </div>
        )}
        {shown.length ? (
          <EventCards items={shown} choose={choose} />
        ) : (
          <p className="notice">
            <CalendarDays size={16} />
            {feed ? "확인된 공연이 없습니다." : "공연 불러오는 중…"}
          </p>
        )}
        <Metadata name="events" feed={feed} />
      </section>
    </>
  );
}
