import { useMemo, useState, useEffect, useRef } from "react";
import Image from "next/image";
import { BorderBeam } from "border-beam";
import { poiIcon } from "@/lib/park/icons";
import {
  ArrowLeft,
  ArrowUpRight,
  ChevronRight,
  Footprints,
  Navigation,
  CalendarDays,
  MapPin,
  X,
} from "lucide-react";
import { useVisit, refresh } from "./client";
import {
  seoulDate,
  timestamp,
  type Feed,
  type FeedName,
  type Entry,
} from "./types";
import { usePark } from "@/stores/parkStore";

import { FacilityInfo } from "@/components/ui/FacilityInfo";
import { InteriorButton } from "@/components/ui/InteriorControls";
import { EgressPlanner } from "./Egress";
import type { ParkData, FacilityData, Poi, Vec2 } from "@/types/park";
export const kinds = {
  venue: "공연장",
  parking: "주차장",
  gate: "출입문",
  amenity: "편의시설",
  plaza: "랜드마크",
  lawn: "잔디마당",
  station: "지하철역",
};
export type Mode = "탐색" | "공연" | "막차런" | "주차" | "혼잡도";
export function Metadata({ feed, name }: { feed?: Feed; name: FeedName }) {
  if (!feed)
    return (
      <p role="status" className="meta">
        불러오는 중…
      </p>
    );
  const state = {
    published: "",
    live: "실시간",
    stale: "이전 자료",
    error: "연결 오류",
    unavailable: "미연결",
  }[feed.state];
  return (
    <div className="meta">
      {[
        feed.source,
        state,
        feed.updatedAt &&
          new Date(feed.updatedAt).toLocaleString("ko-KR", {
            timeZone: "Asia/Seoul",
            year: "numeric",
            month: "numeric",
            day: "numeric",
            hour: "2-digit",
            minute: "2-digit",
          }),
      ]
        .filter(Boolean)
        .join(" · ")}
      {(feed.state === "error" || feed.message?.includes("실패")) && (
        <button onClick={() => refresh(name)}>다시 확인</button>
      )}
    </div>
  );
}
const parkingNumber = new Intl.NumberFormat("ko-KR");
function RoutePlanner({ park, p }: { park: ParkData; p: Poi }) {
  const gates = useMemo(
    () =>
      park.pois
        .filter((q) => q.kind === "gate" && q.id !== p.id)
        .sort(
          (a, b) =>
            Math.hypot(
              a.position[0] - p.position[0],
              a.position[1] - p.position[1],
            ) -
            Math.hypot(
              b.position[0] - p.position[0],
              b.position[1] - p.position[1],
            ),
        ),
    [park, p],
  );
  const [origin, setOrigin] = useState("auto"),
    [open, setOpen] = useState(false);
  const [status, setStatus] = useState<"loading" | "ready" | "error">(
    "loading",
  );
  const [startName, setStartName] = useState("");
  const [route, setRoute] = useState<Vec2[]>([]);
  useEffect(() => {
    if (!open || !origin) return;
    const ctrl = new AbortController();
    fetch("/api/park/walk?" + new URLSearchParams({ from: origin, to: p.id }), {
      signal: ctrl.signal,
    })
      .then(async (res) => {
        if (!res.ok) throw Error();
        return res.json();
      })
      .then(({ points, from }) => {
        if (ctrl.signal.aborted) return;
        setStartName(park.pois.find((q) => q.id === from)?.name.ko ?? "");
        if (points.length > 1)
          usePark.getState().command({ kind: "route", points });
        setRoute(points);
        setStatus("ready");
        useVisit.getState().setRoute(points);
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setStatus("error");
      });
    return () => {
      ctrl.abort();
      useVisit.getState().setRoute([]);
    };
  }, [p.id, origin, open, park]);
  const meters = Math.round(
    route.reduce(
      (v, pt, i) =>
        v +
        (i ? Math.hypot(pt[0] - route[i - 1][0], pt[1] - route[i - 1][1]) : 0),
      0,
    ),
  );
  return (
    <section className="directions">
      <button
        className="action"
        aria-expanded={open}
        onClick={() => {
          setStatus("loading");
          setOpen(!open);
          if (!open && !usePark.getState().layers.route)
            usePark.getState().toggle("route");
        }}
      >
        <Navigation size={16} />
        {open ? "경로 닫기" : "도보 경로"}
      </button>
      <button
        className="action secondaryAction"
        onClick={() => usePark.getState().changeView("walk", p.position)}
      >
        <Footprints size={16} />
        보행 시점
      </button>
      {open && (
        <div className="routeInput">
          <label>
            출발지{" "}
            <select
              value={origin}
              onChange={(e) => {
                setStatus("loading");
                setOrigin(e.target.value);
              }}
            >
              <option value="auto">가까운 출입문</option>
              {gates.map((q) => (
                <option key={q.id} value={q.id}>
                  {q.name.ko}
                </option>
              ))}
            </select>
          </label>
          <p role="status">
            {status === "loading"
              ? "산책로 확인 중…"
              : status === "error"
                ? "경로를 불러오지 못했습니다."
                : meters
                  ? `${startName} 인근 → 목적지 인근 · 약 ${meters}m · 도보 ${Math.max(1, Math.ceil(meters / 70))}분 예상`
                  : "연결된 산책로를 찾지 못했습니다."}
          </p>
        </div>
      )}
    </section>
  );
}
export function EventRows({
  items,
  choose,
}: {
  items: Entry[];
  choose: (e: Entry) => void;
}) {
  return (
    <div>
      {items.map((e) => (
        <button className="eventRow" key={e.id} onClick={() => choose(e)}>
          <EventPoster key={e.imageUrl} event={e} />
          <span className="eventRowInfo">
            <small>{eventDates(e)}</small>
            <strong>{e.title}</strong>
            <small>{e.place}</small>
          </span>
          <ChevronRight size={15} />
        </button>
      ))}
    </div>
  );
}

/** 진행 중이면 "진행 중", 예정이면 "D-n", 끝났으면 "종료". */
function eventStatus(event: Entry, today: string) {
  if (event.end! < today) return "종료";
  if (event.start! <= today) return "진행 중";
  const days = Math.round(
    (Date.parse(event.start!) - Date.parse(today)) / 86400000,
  );
  return days === 1 ? "내일" : "D-" + days;
}

/** 포스터 색이 옅게 비치는 글래스 카드 목록. */
export function EventCards({
  items,
  choose,
}: {
  items: Entry[];
  choose: (e: Entry) => void;
}) {
  const today = seoulDate();
  return (
    <div className="eventCards">
      {items.map((e) => (
        <EventCard key={e.id} event={e} today={today} choose={choose} />
      ))}
    </div>
  );
}

/** 가리키거나 포커스한 카드에만 border-beam 빛이 테두리를 따라 돈다. */
function EventCard({
  event: e,
  today,
  choose,
}: {
  event: Entry;
  today: string;
  choose: (e: Entry) => void;
}) {
  const [lit, setLit] = useState(false);
  const status = eventStatus(e, today);
  return (
    <BorderBeam
      className="eventBeam"
      size="pulse-inner"
      colorVariant="mono"
      active={lit}
    >
      <button
        className="eventCard"
        onClick={() => choose(e)}
        onPointerEnter={() => setLit(true)}
        onPointerLeave={() => setLit(false)}
        onFocus={() => setLit(true)}
        onBlur={() => setLit(false)}
      >
        <PosterTint event={e} />
        <span className="eventCardTop">
          <EventPoster key={e.imageUrl} event={e} />
          <span className="eventCardMeta">
            <b data-live={status === "진행 중" || undefined}>{status}</b>
            <small>{e.place}</small>
          </span>
        </span>
        <strong>{e.title}</strong>
        <small className="eventCardDate">
          <CalendarDays size={13} />
          {eventDates(e)}
        </small>
      </button>
    </BorderBeam>
  );
}

/** 카드·상세 뒤에 깔리는 흐린 포스터. 공식 이미지 서버가 리퍼러를 막아 img로 그린다. */
function PosterTint({ event }: { event: Entry }) {
  const [failed, setFailed] = useState(false);
  if (!event.imageUrl || failed) return null;
  return (
    <Image
      className="posterTint"
      src={event.imageUrl}
      fill
      sizes="250px"
      alt=""
      aria-hidden="true"
      unoptimized
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
    />
  );
}

/** 화면 가운데에 뜨는 공연 상세. 바깥을 누르거나 Esc로 닫는다. */
export function EventDetail({
  event,
  park,
  pois,
  feed,
}: {
  event: Entry;
  park: ParkData;
  pois: Poi[];
  feed?: Feed;
}) {
  const p = pois.find((q) => q.id === event.facilityId);
  const close = useRef<HTMLButtonElement>(null);
  const today = seoulDate();
  const [lit, setLit] = useState(false);
  useEffect(() => close.current?.focus(), [event.id]);
  return (
    <div
      className="eventStage"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) usePark.getState().select(null);
      }}
    >
      <BorderBeam
        className="eventDetailBeam"
        size="pulse-inner"
        colorVariant="mono"
        active={lit}
        onPointerEnter={() => setLit(true)}
        onPointerLeave={() => setLit(false)}
      >
        <article
          className="eventDetail"
          role="dialog"
          aria-modal="true"
          aria-labelledby="event-title"
        >
          <PosterTint event={event} />
          <div className="eventDetailPoster">
            <EventPoster key={event.imageUrl} event={event} detail />
          </div>
          <div className="eventDetailBody contextScroll">
            <header>
              <b
                className="eventStatus"
                data-live={eventStatus(event, today) === "진행 중" || undefined}
              >
                {eventStatus(event, today)}
              </b>
              <button
                ref={close}
                className="eventClose"
                aria-label="공연 상세 닫기"
                onClick={() => usePark.getState().select(null)}
              >
                <X size={18} />
              </button>
            </header>
            <h2 id="event-title">{event.title}</h2>
            <p className="lead">
              <MapPin size={16} />
              {event.place}
            </p>
            <dl>
              {Object.entries({
                기간: event.start + " – " + event.end,
                "공연 시간": event.time,
                "관람 연령": event.age,
                "소요 시간": event.duration,
                "티켓 가격": event.price,
                주최: event.organizer,
                문의: event.contact,
              })
                .filter(([, v]) => v)
                .map(([k, v]) => (
                  <div className="dlrow" key={k}>
                    <dt>{k}</dt>
                    <dd>{v}</dd>
                  </div>
                ))}
            </dl>
            {p && (
              <div className="eventActions">
                <InteriorButton p={p} />
                <RoutePlanner key={p.id} park={park} p={p} />
              </div>
            )}
            {event.description && (
              <section>
                <h3>공연 소개</h3>
                <p className="eventDescription">{event.description}</p>
              </section>
            )}
            <nav className="eventLinks">
              {event.detailsUrl && (
                <a href={event.detailsUrl} target="_blank" rel="noreferrer">
                  공연 상세 정보 <ArrowUpRight size={14} />
                </a>
              )}
              {event.url && (
                <a href={event.url} target="_blank" rel="noreferrer">
                  공식 공연 안내 <ArrowUpRight size={14} />
                </a>
              )}
              {p && (
                <button
                  onClick={() => usePark.getState().select(p.id, p.position)}
                >
                  공연장 정보 <ChevronRight size={14} />
                </button>
              )}
            </nav>
            <Metadata feed={feed} name="events" />
          </div>
        </article>
      </BorderBeam>
    </div>
  );
}

function eventDates(event: Entry) {
  const compact = (date: string) => date.slice(5).replace("-", ".");
  const start = event.start!;
  const end = event.end!;
  return start === end
    ? compact(start)
    : start.slice(0, 4) === end.slice(0, 4)
      ? compact(start) + "–" + compact(end)
      : start + " – " + end;
}

function EventPoster({
  event,
  detail = false,
}: {
  event: Entry;
  detail?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  if (!event.imageUrl || failed) {
    return detail ? null : (
      <span className="eventThumb" aria-hidden="true">
        <CalendarDays size={20} />
      </span>
    );
  }
  return (
    <Image
      className={detail ? "eventPoster" : "eventThumb"}
      src={event.imageUrl}
      width={detail ? 360 : 56}
      height={detail ? 480 : 74}
      alt={detail ? event.title + " 포스터" : ""}
      unoptimized
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
    />
  );
}
export function VisitPanel({
  mode,

  park,
  facilities,
  pois,
  query,
  listOnly = false,
}: {
  mode: Mode;

  park: ParkData;
  facilities: FacilityData;
  pois: Poi[];
  query: string;
  listOnly?: boolean;
}) {
  const data = useVisit((s) => s.data),
    id = usePark((s) => s.selectedId);
  const [category, setCategory] = useState<Poi["kind"]>("venue");
  const p = pois.find((q) => q.id === id);
  const today = seoulDate(),
    upcoming = (data.events?.items ?? []).filter((e) => e.end! >= today);
  const choose = (q: Poi) => usePark.getState().select(q.id, q.position);
  const chooseEvent = (e: Entry) => {
    const q = pois.find((p) => p.id === e.facilityId);
    usePark.getState().select(q?.id ?? null, q?.position, e.id);
  };
  const row = (q: Poi) => (
    <button key={q.id} className="row result" onClick={() => choose(q)}>
      <span className="poiName">
        {poiIcon(q) && (
          <Image src={poiIcon(q)!} width={20} height={20} alt="" />
        )}
        {q.name.ko}
      </span>
      <ChevronRight size={15} />
    </button>
  );
  const back = (
    <button
      className="back"
      aria-label="선택 해제"
      onClick={() => usePark.getState().select(null)}
    >
      <ArrowLeft size={16} />
      돌아가기
    </button>
  );
  const condition = p && (p.kind === "parking" ? data.parking : data.crowd);
  const reading = condition?.items.find((i) => i.facilityId === p?.id);
  if (p && !listOnly)
    return (
      <>
        {back}
        <h2>{p.name.ko}</h2>
        <p className="lead">
          {kinds[p.kind]}
          {p.subwayLines &&
            " · " + p.subwayLines.map((line) => line + "호선").join(" · ")}
        </p>
        {p.kind === "parking" && reading?.available === undefined && (
          <p>실시간 잔여 면수 미제공</p>
        )}
        <InteriorButton p={p} />
        {!p.subwayLines && <RoutePlanner key={p.id} p={p} park={park} />}
        {reading && condition && (
          <section>
            <h3>{p.kind === "parking" ? "주차 관측" : "구역 혼잡도"}</h3>
            <p>
              {condition.state === "stale" ? "이전 기록 · " : ""}
              {reading.method === "estimated" ? "예측" : "관측"} {reading.value}
              {reading.available !== undefined &&
                " · 주차 가능 " +
                  parkingNumber.format(reading.available) +
                  "대"}
              {reading.capacity !== undefined &&
                " · 전체 " + parkingNumber.format(reading.capacity) + "면"}
            </p>
            {reading.observedAt && (
              <small>{timestamp(reading.observedAt)} 기준</small>
            )}
            <Metadata
              feed={condition}
              name={p.kind === "parking" ? "parking" : "crowd"}
            />
          </section>
        )}
        {upcoming.some((e) => e.facilityId === p.id) && (
          <section>
            <h3>이곳의 공연</h3>
            <EventRows
              items={upcoming.filter((e) => e.facilityId === p.id)}
              choose={chooseEvent}
            />
          </section>
        )}
        <FacilityInfo p={p} data={facilities} park={park} />
      </>
    );
  const norm = (v: string) => v.toLowerCase().replace(/\s+/g, "");
  if (query.trim()) {
    const term = norm(query),
      found = pois.filter((q) =>
        [q.name.ko, q.name.en, ...(q.name.aliases ?? [])].some(
          (n) => n && norm(n).includes(term),
        ),
      ),
      shows = (data.events?.items ?? []).filter((e) =>
        norm(e.title).includes(term),
      );
    if (!found.length && !shows.length)
      return (
        <span className="sr-only" role="status">
          검색 결과 없음
        </span>
      );
    return (
      <div className="surface searchResults" aria-label="검색 결과">
        {found.map(row)}
        <EventRows items={shows} choose={chooseEvent} />
      </div>
    );
  }
  if (mode === "공연")
    return (
      <>
        <div className="stripHead">
          <h2>다가오는 공연</h2>
        </div>
        <div className="eventTrack">
          <EventCards items={upcoming} choose={chooseEvent} />
        </div>
        {!upcoming.length && (
          <p className="notice">
            {data.events ? "확인된 공연이 없습니다." : "공연 불러오는 중…"}
          </p>
        )}
        {data.events?.state !== "live" &&
          data.events?.state !== "published" && (
            <Metadata name="events" feed={data.events} />
          )}
      </>
    );
  if (mode === "막차런")
    return (
      <EgressPlanner
        venues={pois.filter((q) => q.kind === "venue")}
        upcoming={upcoming}
        choose={chooseEvent}
      />
    );
  return (
    <>
      <h2>시설 탐색</h2>
      <select
        aria-label="시설 분류"
        value={category}
        onChange={(e) => setCategory(e.target.value as Poi["kind"])}
      >
        {Object.entries(kinds).map(([k, v]) => (
          <option key={k} value={k}>
            {v}
          </option>
        ))}
      </select>
      {pois.filter((q) => q.kind === category).map(row)}
    </>
  );
}
