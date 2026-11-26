import { useMemo, useState, useEffect } from "react";
import Image from "next/image";
import { poiIcon } from "@/lib/park/icons";
import {
  ArrowLeft,
  ArrowUpRight,
  ChevronRight,
  Footprints,
  Navigation,
  CalendarDays,
  Clock3,
  MapPin,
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
import { LayerSwitch, MapLayers } from "@/components/ui/MapLayers";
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
export type Mode = "탐색" | "공연" | "주차" | "혼잡도" | "레이어";
function Metadata({ feed, name }: { feed?: Feed; name: FeedName }) {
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
function ParkingSummary({ feed }: { feed?: Feed }) {
  const count = feed?.state === "live" ? feed.items[0]?.reportedCount : undefined;
  return (
    <>
      <p>
        {count === undefined
          ? feed
            ? "동2·남2·북2문 합계 확인 불가"
            : "주차 집계 불러오는 중…"
          : `동2·남2·북2문 실시간 집계 ${parkingNumber.format(count)}대`}
      </p>
      <p>공원 전체 수용 규모 약 2,800대</p>
      <p>공원 전체 실시간 잔여 면수 미제공</p>
      <Metadata name="parking-summary" feed={feed} />
    </>
  );
}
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
function EventRows({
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

function EventPoster({ event, detail = false }: { event: Entry; detail?: boolean }) {
  const [failed, setFailed] = useState(false);
  if (!event.imageUrl || failed) {
    return detail ? null : (
      <span className="eventThumb" aria-hidden="true"><CalendarDays size={20} /></span>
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
  changeMode,
  park,
  facilities,
  pois,
  query,
  clear,
}: {
  mode: Mode;
  changeMode: (m: Mode) => void;
  park: ParkData;
  facilities: FacilityData;
  pois: Poi[];
  query: string;
  clear: () => void;
}) {
  const data = useVisit((s) => s.data),
    id = usePark((s) => s.selectedId),
    eventId = usePark((s) => s.eventId);
  const [category, setCategory] = useState<Poi["kind"]>("venue"),
    [history, setHistory] = useState(false);
  const p = pois.find((q) => q.id === id),
    event = data.events?.items.find((e) => e.id === eventId);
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
  if (event)
    return (
      <>
        {back}
        <h2>{event.title}</h2>
        <p className="lead">
          <MapPin size={16} />
          {event.place}
        </p>
        <EventPoster key={event.imageUrl} event={event} detail />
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
        {event.description && (
          <section>
            <h3>공연 소개</h3>
            <p className="eventDescription">{event.description}</p>
          </section>
        )}
        {event.detailsUrl && (
          <a className="sourceLink" href={event.detailsUrl} target="_blank" rel="noreferrer">
            공연 상세 정보 <ArrowUpRight size={14} />
          </a>
        )}
        <a
          className="sourceLink"
          href={event.url}
          target="_blank"
          rel="noreferrer"
        >
          공식 공연 안내 <ArrowUpRight size={14} />
        </a>
        <Metadata feed={data.events} name="events" />
        {p && (
          <>
            <InteriorButton p={p} />
            <RoutePlanner key={p.id} park={park} p={p} />
            <button className="row" onClick={() => choose(p)}>
              공연장 정보
              <ChevronRight size={16} />
            </button>
          </>
        )}
      </>
    );
  const condition = p && (p.kind === "parking" ? data.parking : data.crowd);
  const reading = condition?.items.find((i) => i.facilityId === p?.id);
  if (p)
    return (
      <>
        {back}
        <h2>{p.name.ko}</h2>
        <p className="lead">{kinds[p.kind]}{p.subwayLines && " · " + p.subwayLines.map(line => line + "호선").join(" · ")}</p>
        <InteriorButton p={p} />
        {!p.subwayLines && <RoutePlanner key={p.id} p={p} park={park} />}
        {reading && condition && (
          <section>
            <h3>{p.kind === "parking" ? "주차 관측" : "구역 혼잡도"}</h3>
            <p>
              {condition.state === "stale" ? "이전 기록 · " : ""}
              {reading.method === "estimated" ? "예측" : "관측"} {reading.value}
              {reading.available !== undefined &&
                " · 주차 가능 " + parkingNumber.format(reading.available) + "대"}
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
    return (
      <>
        <button className="back" onClick={clear}>
          <ArrowLeft size={16} />
          탐색으로
        </button>
        <h2>검색 결과</h2>
        {found.map(row)}
        <EventRows items={shows} choose={chooseEvent} />
        {!found.length && !shows.length && (
          <p>일치하는 시설이나 공연이 없습니다.</p>
        )}
      </>
    );
  }
  if (mode === "공연") {
    const past = (data.events?.items ?? [])
        .filter((e) => e.end! < today)
        .reverse(),
      list = history ? past : upcoming;
    return (
      <>
        <h2>공연 일정</h2>
        <LayerSwitch layer="events" label="지도에 공연 표시" />
        <div className="segments">
          {["진행·예정", "지난 공연"].map((t, i) => (
            <button
              key={t}
              aria-pressed={history === Boolean(i)}
              onClick={() => setHistory(Boolean(i))}
            >
              {t}
            </button>
          ))}
        </div>
        <EventRows items={list} choose={chooseEvent} />
        {data.events && !list.length && <p>확인된 일정이 없습니다.</p>}
        <Metadata name="events" feed={data.events} />
      </>
    );
  }
  if (mode === "레이어") return <MapLayers />;
  if (mode === "주차" || mode === "혼잡도") {
    const parking = mode === "주차";
    const key = parking ? "parking" : "crowd";
    const f = data[key];
    const remainingLots = parking
      ? pois.filter(
          (q) => q.kind === "parking" && !f?.items.some((e) => e.facilityId === q.id),
        )
      : [];
    return (
      <>
        <h2>{parking ? "주차 현황" : "혼잡도"}</h2>
        <LayerSwitch
          layer={key}
          label={parking ? "지도에 주차장 표시" : "지도에 혼잡도 표시"}
        />
        {parking && (
          <section>
            <h3>실시간 주차 집계</h3>
            <ParkingSummary feed={data["parking-summary"]} />
          </section>
        )}
        <section>
          <h3>{parking ? "주차 구역" : "공원 구역"}</h3>
          {f?.items.length ? (
            f.items.map((e) => (
              <button
                className="observation row"
                key={e.id}
                onClick={() => {
                  const q = pois.find((x) => x.id === e.facilityId);
                  if (q) choose(q);
                }}
              >
                <span>
                  {e.title}
                  <small>
                    {e.observedAt && timestamp(e.observedAt)} ·{" "}
                    {e.method === "estimated" ? "예측" : "관측"}
                  </small>
                </span>
                <span>
                  {f.state === "stale" ? "당시 " : ""}
                  {e.value}
                  {e.available !== undefined && (
                    <small>주차 가능 {parkingNumber.format(e.available)}대</small>
                  )}
                  {e.capacity !== undefined && (
                    <small>전체 {parkingNumber.format(e.capacity)}면</small>
                  )}
                </span>
              </button>
            ))
          ) : (
            <p>
              {f?.message ??
                (f ? "표시할 관측값이 없습니다." : "불러오는 중…")}
            </p>
          )}
          {remainingLots.map(row)}
          <Metadata name={key} feed={f} />
        </section>
      </>
    );
  }
  return (
    <>
      <div className="today">
        <h2>오늘의 공원</h2>
        <time>
          {new Date().toLocaleDateString("ko-KR", {
            month: "long",
            day: "numeric",
            weekday: "short",
            timeZone: "Asia/Seoul",
          })}
        </time>
      </div>
      <section className="hours">
        <h3>
          <Clock3 size={17} />
          이용 시간
        </h3>
        {data.operations?.items.map((e) => (
          <div key={e.id}>
            <span>{e.title}</span>
            <strong>{e.value}</strong>
          </div>
        ))}
        {(!data.operations?.items.length ||
          data.operations?.state === "stale") && (
          <Metadata name="operations" feed={data.operations} />
        )}
        <a
          className="sourceLink"
          href="https://www.ksponco.or.kr/menu.es?mid=a20101000000"
          target="_blank"
          rel="noreferrer"
        >
          공원 이용 안내
          <ArrowUpRight size={13} />
        </a>
      </section>
      <section>
        <div className="sectionHead">
          <h3>
            <CalendarDays size={17} />
            다가오는 공연
          </h3>
          <button onClick={() => changeMode("공연")}>
            전체 보기 <ChevronRight size={13} />
          </button>
        </div>
        <EventRows items={upcoming.slice(0, 2)} choose={chooseEvent} />
        {!upcoming.length && (
          <p>
            {data.events
              ? "예정된 공연 정보가 없습니다."
              : "일정을 불러오는 중…"}
          </p>
        )}
        {data.events?.state === "stale" && (
          <Metadata name="events" feed={data.events} />
        )}
      </section>
      <section>
        <div className="sectionHead">
          <h3>주차 현황</h3>
          <button onClick={() => changeMode("주차")}>
            구역별 보기 <ChevronRight size={13} />
          </button>
        </div>
        <ParkingSummary feed={data["parking-summary"]} />
      </section>
      <section>
        <div className="sectionHead">
          <h3>주요 시설</h3>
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
        </div>
        {pois.filter((q) => q.kind === category).map(row)}
      </section>
    </>
  );
}
