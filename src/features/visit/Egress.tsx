import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, ChevronRight, TrainFront, TriangleAlert } from "lucide-react";
import {
  clockOf,
  lastTrainFor,
  leaveBy,
  minutesOf,
  resolveDeadline,
  serviceDay,
  showEndsAt,
  withoutBacktracks,
  validateLastTrains,
  EGRESS_DELAY,
  KOREAN_PUBLIC_HOLIDAYS,
  PARK_WALK_CLOSES,
  TERMINAL_BUFFER,
  TRAIN_WAIT,
  type EgressRoute,
  type LastTrainTable,
} from "@/lib/park/egress";
import { usePark } from "@/stores/parkStore";
import { useVisit } from "./client";
import { seoulDate, type Entry } from "./types";
import type { Poi } from "@/types/park";

/** How the visitor is getting home, and what their deadline is called. */
const modes = [
  { id: "기차", deadline: "기차 출발", kind: "train" },
  { id: "고속버스", deadline: "버스 출발", kind: "bus" },
  { id: "지하철", deadline: "목적역행 막차 출발", kind: null },
] as const;
type Mode = (typeof modes)[number]["id"];

/** Rides to the city's departure points, measured by scripts/park/transit.mjs. */
interface TransitTable {
  source: string;
  checkedAt: string;
  terminals: {
    id: string;
    station: string;
    label: string;
    note?: string;
    kind: "train" | "bus";
  }[];
  rides: {
    station: string;
    terminal: string;
    minutes: number;
    transfers: number;
    transferStations?: string[];
    via?: "api" | "estimate";
    legs?: Leg[];
  }[];
  stations: string[];
  journeys: {
    station: string;
    destination: string;
    minutes: number;
    transfers: 0;
    line: number;
    direction: string;
  }[];
}

interface Leg {
  from: string;
  to: string;
  line: string;
  direction: string;
  train: string;
  departAt: string;
  arriveAt: string;
}

interface OfficialSubwayRoute {
  from: string;
  path: {
    departAt: string;
    arriveAt: string;
    minutes: number;
    transfers: string[];
    legs: Leg[];
  };
}

/**
 * The one line a visitor acts on, step by step. Rides measured at build time
 * carry the clock of the sample journey, so only their gaps between stations
 * are reused and the clock is rebuilt from when this visitor reaches the
 * platform. A subway route was looked up for this very date, so its own times
 * are the real ones.
 */
function timeline({
  plan,
  legs,
  absolute,
  destination,
}: {
  plan: { leaveAt: number; walk: number; route: EgressRoute; due: { minutes: number } };
  legs: Leg[];
  absolute: boolean;
  destination: string;
}) {
  const { route } = plan;
  const atExit = plan.leaveAt + EGRESS_DELAY + plan.walk;
  const steps = [
    { at: clockOf(plan.leaveAt), title: "객석에서 나오기", note: `공연장 퇴장 ${EGRESS_DELAY}분` },
    {
      at: clockOf(plan.leaveAt + EGRESS_DELAY),
      title: route.via?.name ?? "공원 출입문",
      note: `${route.meters}m · 오르막 ${route.ascent}m · 도보 ${Math.ceil(plan.walk)}분`,
    },
    {
      at: clockOf(atExit),
      title: route.targetName,
      note: `승강장 이동·대기 ${TRAIN_WAIT}분`,
    },
  ];
  if (!legs.length)
    return [...steps, { at: clockOf(plan.due.minutes), title: destination, note: "도착" }];
  const start = minutesOf(legs[0].departAt);
  const shift = absolute ? 0 : atExit + TRAIN_WAIT - start;
  for (const leg of legs)
    steps.push({
      at: clockOf(minutesOf(leg.departAt) + shift),
      title: `${leg.from} 승차`,
      note: `${leg.line} ${leg.direction}`,
    });
  const last = legs.at(-1)!;
  steps.push({
    at: clockOf(minutesOf(last.arriveAt) + shift),
    title: `${stationLabel(last.to)} 도착`,
    note: absolute ? "공식 시간표" : "측정 소요시간 기준 예상",
  });
  return steps;
}

const pad = (value: number) => String(value).padStart(2, "0");
const HOURS = Array.from({ length: 24 }, (_, hour) => pad(hour));
const MINUTES = Array.from({ length: 60 }, (_, minute) => pad(minute));

/**
 * A 24 hour clock the page controls. The native time input is rendered in the
 * browser's own locale, which puts 오후 11:28 next to our own 23:28 and leaves
 * the visitor converting between them — and this is a tool whose answers cross
 * midnight, where 00:02 after 23:49 has to read as later at a glance.
 */
function TimeField({
  label,
  value,
  badge,
  onChange,
}: {
  label: string;
  value: string;
  badge?: string;
  onChange: (next: string) => void;
}) {
  // An unset field stays visibly unset rather than pretending to a default.
  const [hour, minute] = /^\d{2}:\d{2}$/.test(value)
    ? value.split(":")
    : ["", ""];
  return (
    <div className="egressField">
      <span className="egressTimeLabel">{label}</span>
      <span className="egressTime">
        {badge && <small>{badge}</small>}
        <select
          aria-label={label}
          value={hour}
          onChange={(e) =>
            onChange(e.target.value ? `${e.target.value}:${minute || "00"}` : "")
          }
        >
          {!hour && <option value="">--</option>}
          {HOURS.map((h) => (
            <option key={h} value={h}>
              {h}
            </option>
          ))}
        </select>
        <b>:</b>
        <select
          aria-label={`${label} 분`}
          value={minute}
          onChange={(e) => onChange(`${hour || "23"}:${e.target.value}`)}
        >
          {!minute && <option value="">--</option>}
          {MINUTES.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>
      </span>
    </div>
  );
}

/** "올림픽공원역 3번 출구" is a way into 올림픽공원, the station transit names. */
const parkStationName = (exitName: string) => exitName.split("역")[0];
const stationLabel = (name: string) => (name.endsWith("역") ? name : name + "역");
/**
 * The suggestion list covers lines 1 to 9, but the operator's planner answers
 * for the wider network, so a name it does not list is still worth asking
 * about rather than refusing outright.
 */
const destinationName = (value: string, stations: string[] = []) => {
  const input = value.trim();
  const known = stations.find(
    (station) => station === input || stationLabel(station) === input,
  );
  if (known) return known;
  const bare = input.replace(/역$/, "");
  return /^[가-힣A-Za-z0-9·]{1,20}$/.test(bare) ? bare : undefined;
};

/**
 * Works out when to leave a performance to catch a train. The walk across the
 * park is the leg no transit app measures, and every route offered here was
 * measured at build time, so an exit the pedestrian network cannot reach never
 * appears as an option.
 */
export function EgressPlanner({
  venues,
  upcoming,
  choose,
}: {
  venues: Poi[];
  upcoming: Entry[];
  choose: (e: Entry) => void;
}) {
  const [routes, setRoutes] = useState<EgressRoute[] | null>(null),
    [trains, setTrains] = useState<LastTrainTable | null>(null),
    [transit, setTransit] = useState<TransitTable | null>(null),
    [failed, setFailed] = useState(false);
  const [venue, setVenue] = useState<string | null>(null),
    [date, setDate] = useState(seoulDate),
    // Empty until the visitor overrides the feed. The key records which show
    // and date it was typed for, so picking another goes back to the feed.
    [typedEnd, setTypedEnd] = useState(""),
    [typedEndKey, setTypedEndKey] = useState(""),
    [mode, setMode] = useState<Mode>("기차"),
    [departure, setDeparture] = useState(""),
    [terminal, setTerminal] = useState<string | null>(null),
    [eventId, setEventId] = useState<string | null>(null),
    [destination, setDestination] = useState(""),
    [picked, setPicked] = useState<string | null>(null),
    [showAll, setShowAll] = useState(false);
  const [subwayResult, setSubwayResult] = useState<{
    key: string;
    routes: OfficialSubwayRoute[];
    failed: boolean;
  } | null>(null);

  useEffect(() => {
    const ctrl = new AbortController();
    const load = (name: string) =>
      fetch("/data/" + name + ".json", { signal: ctrl.signal }).then((res) =>
        res.ok ? res.json() : null,
      );
    load("egress")
      .then((d) => {
        if (!d) throw Error("egress");
        setRoutes(d.routes);
        // The last train snapshot needs an API key, so it may not exist yet.
        return Promise.all([
          load("lasttrain").then(
            (data) => setTrains(data ? validateLastTrains(data) : null),
            () => {},
          ),
          load("transit").then(setTransit, () => {}),
        ]);
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setFailed(true);
      });
    return () => ctrl.abort();
  }, []);
  useEffect(() => () => useVisit.getState().setRoute([]), []);

  // The park's own opening hours, so the warning cannot drift from the feed.
  const operations = useVisit((s) => s.data.operations);
  const closes = useMemo(
    () =>
      operations?.items
        .find((i) => i.title?.includes("도보"))
        ?.value?.match(/(\d{1,2}:\d{2})\s*$/)?.[1] ?? PARK_WALK_CLOSES,
    [operations],
  );

  /** Terminals this way home can use, as measured from the park's stations. */
  const terminals = useMemo(
    () => {
      const kind = (modes.find((m) => m.id === mode) ?? modes[0]).kind;
      return kind ? (transit?.terminals ?? []).filter((t) => t.kind === kind) : [];
    },
    [transit, mode],
  );
  const chosen = terminals.find((t) => t.id === terminal) ?? terminals[0];

  const venueEvents = upcoming.filter((e) => e.facilityId === venue);
  const event = venueEvents.find((e) => e.id === eventId);
  // The showtime the feed names for this very date, when it names exactly one.
  const feedEndsAt = event ? showEndsAt(event, date) : null;
  const endKey = (eventId ?? "") + "|" + date;
  const typed = typedEndKey === endKey ? typedEnd : "";
  const endsAt = typed || feedEndsAt || "21:00";
  const endsFromFeed = Boolean(feedEndsAt) && !typed;
  const day = serviceDay(date, [...KOREAN_PUBLIC_HOLIDAYS]);
  const destinationStation = destinationName(destination, transit?.stations);
  const subwayKey =
    mode === "지하철" && destinationStation
      ? date + "|" + destinationStation
      : null;
  useEffect(() => {
    if (!subwayKey || !destinationStation) return;
    const ctrl = new AbortController();
    fetch(
      `/api/park/subway?to=${encodeURIComponent(destinationStation)}&date=${date}`,
      { signal: ctrl.signal },
    )
      .then(async (response) => {
        if (!response.ok) throw Error("subway");
        const data = await response.json();
        if (!ctrl.signal.aborted)
          setSubwayResult({ key: subwayKey, routes: data.routes, failed: false });
      })
      .catch(() => {
        if (!ctrl.signal.aborted)
          setSubwayResult({ key: subwayKey, routes: [], failed: true });
      });
    return () => ctrl.abort();
  }, [subwayKey, destinationStation, date]);
  const subwayRoutes =
      subwayResult?.key === subwayKey ? subwayResult.routes : null,
    subwayLoading = Boolean(subwayKey && subwayResult?.key !== subwayKey),
    subwayFailed = subwayResult?.key === subwayKey && subwayResult.failed;
  const candidates = useMemo(
    () =>
      (routes ?? []).filter(
        (r) => r.venue === venue && r.kind === "exit",
      ),
    [routes, venue],
  );

  // A route with no deadline to work back from is dropped rather than carried
  // along half-filled, so everything below has a departure time to show.
  // The React compiler memoizes this; a manual dependency list here only went
  // stale as the inputs changed shape.
  const plans = (() => {
    if (mode === "지하철" && !destinationStation) return [];
    return candidates
      .flatMap((route) => {
        const subway =
          mode === "지하철" && route.station
            ? subwayRoutes?.find(
                (item) => item.from === parkStationName(route.targetName),
              )
            : undefined;
        const journey =
          mode === "지하철" && route.station && !subway
            ? transit?.journeys.find(
                (item) =>
                  item.station === parkStationName(route.targetName) &&
                  item.destination === destinationStation,
              )
            : undefined;
        if (mode === "지하철" && !subway && !journey) return [];
        const lastTrain =
          mode === "지하철" && trains && route.station && journey
            ? lastTrainFor(trains, {
                station: route.station,
                day,
                line: journey.line,
                direction: journey.direction,
                destination: journey.destination,
              })
            : null;
        // Train and coach deadlines are at their terminal. A subway deadline
        // is already the departure time at this park station.
        const ride =
          chosen && route.station
            ? transit?.rides.find(
                (r) =>
                  r.terminal === chosen.id &&
                  parkStationName(route.targetName) === r.station,
              )
            : undefined;
        if (chosen && !ride) return [];
        const beyondPark = ride?.minutes ?? 0;
        const due = resolveDeadline({
          time: mode === "지하철" ? undefined : departure || undefined,
          lastTrain: subway?.path.departAt ?? lastTrain,
        });
        return due
          ? [
              {
                route,
                due,
                ride,
                journey,
                subway,
                ...leaveBy({
                  deadline: due.minutes,
                  homeMinutes: beyondPark,
                  route,
                  endsAt: minutesOf(endsAt),
                  closes,
                  // Only a terminal needs crossing; a subway deadline is the
                  // train leaving the platform they are already standing on.
                  terminalBuffer: chosen ? TERMINAL_BUFFER : 0,
                }),
              },
            ]
          : [];
      })
      // The exit you can leave latest for is the one with time to spare.
      .sort((a, b) => b.leaveAt - a.leaveAt);
  })();

  // Two exits of the same station are the same journey with a different door,
  // not a choice. One per station makes each suggestion a real alternative,
  // and a station the journey only rides back through is no alternative at all.
  const perStation = plans.filter(
    (plan, index) =>
      plans.findIndex(
        (other) =>
          parkStationName(other.route.targetName) ===
          parkStationName(plan.route.targetName),
      ) === index,
  );
  const sensible = withoutBacktracks(perStation, (plan) => ({
    station: parkStationName(plan.route.targetName),
    stops: (plan.subway?.path.legs ?? plan.ride?.legs ?? []).flatMap((leg) => [
      leg.from,
      leg.to,
    ]),
  }));
  const shown = showAll ? plans : sensible.slice(0, 2);
  const best = plans[0];
  const selectedPlan =
    plans.find((plan) => plan.route.target === picked) ?? best;
  const deadlineName =
    (modes.find((m) => m.id === mode) ?? modes[0]).deadline + " 시각";

  if (failed)
    return (
      <>
        <h2>막차런</h2>
        <p>퇴장 경로 데이터를 불러오지 못했습니다.</p>
      </>
    );
  if (!venue)
    return (
      <>
        <h2>막차런</h2>
        <p className="lead">
          공연이 끝나고 열차를 타려면 몇 시에 어느 문으로 나가야 하는지
          계산합니다.
        </p>
        <h3>어느 공연장인가요?</h3>
        {venues.map((v) => (
          <button
            key={v.id}
            className="row"
            onClick={() => {
              const first = upcoming.find((e) => e.facilityId === v.id);
              setVenue(v.id);
              setEventId(first?.id ?? null);
              if (first?.start) setDate(first.start);
              setPicked(null);
            }}
          >
            <span>
              {v.name.ko}
              <small>
                {upcoming.filter((e) => e.facilityId === v.id).length
                  ? `예정 공연 ${upcoming.filter((e) => e.facilityId === v.id).length}개`
                  : "날짜 직접 입력"}
              </small>
            </span>
            <ChevronRight size={15} />
          </button>
        ))}
      </>
    );
  return (
    <>
      <button
        className="back"
        onClick={() => {
          setVenue(null);
          setPicked(null);
          useVisit.getState().setRoute([]);
        }}
      >
        <ArrowLeft size={16} />
        공연장 다시 고르기
      </button>
      <h2>막차런</h2>
      <p className="lead">{venues.find((v) => v.id === venue)?.name.ko}</p>
      <h3>어떤 공연인가요?</h3>
      <div className="egressEventPicker">
        <select
          aria-label="공연 선택"
          value={eventId ?? ""}
          onChange={(e) => {
            const next = venueEvents.find((item) => item.id === e.target.value);
            setEventId(next?.id ?? null);
            if (next?.start) setDate(next.start);
          }}
        >
          <option value="">공연 없이 날짜 직접 입력</option>
          {venueEvents.map((item) => (
            <option key={item.id} value={item.id}>
              {item.start} · {item.title}
            </option>
          ))}
        </select>
        {event && (
          <button className="secondaryAction" onClick={() => choose(event)}>
            공연 정보
          </button>
        )}
      </div>
      <label className="egressField">
        공연 날짜
        <input
          type="date"
          value={date}
          min={event?.start}
          max={event?.end}
          onChange={(e) => setDate(e.target.value || date)}
        />
      </label>
      <TimeField
        label="공연이 끝나는 시각"
        value={endsAt}
        badge={endsFromFeed ? "공연 정보에서" : undefined}
        onChange={(next) => {
          setTypedEnd(next);
          setTypedEndKey(endKey);
        }}
      />
      {(event?.time || event?.duration) && (
        // The feed writes every showtime into one run-on string, so it stays
        // out of the way until someone needs it to work out the end time.
        <details className="egressShowtimes">
          <summary>이 공연의 회차 안내</summary>
          <dl>
            {[
              ["공연 시간", event.time],
              ["소요 시간", event.duration],
            ]
              .filter(([, v]) => v)
              .map(([k, v]) => (
                <div className="dlrow" key={k}>
                  <dt>{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
          </dl>
        </details>
      )}
      <h3 className="egressSection">집에 어떻게 가세요?</h3>
      <div className="segments">
        {modes.map((m) => (
          <button
            key={m.id}
            aria-pressed={mode === m.id}
            onClick={() => setMode(m.id)}
          >
            {m.id}
          </button>
        ))}
      </div>
      {!!terminals.length && (
        <label className="egressField">
          어디로 가세요
          <select
            aria-label="목적지"
            value={chosen?.id ?? ""}
            onChange={(e) => setTerminal(e.target.value)}
          >
            {terminals.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
                {t.note ? ` (${t.note})` : ""}
              </option>
            ))}
          </select>
        </label>
      )}
      {mode === "지하철" && (
        <>
          <label className="egressField egressDestination">
            목적역
            <input
              type="text"
              list="egress-stations"
              value={destination}
              placeholder="역 이름을 입력하세요"
              autoComplete="off"
              onChange={(e) => setDestination(e.target.value)}
            />
            <datalist id="egress-stations">
              {transit?.stations.map((station) => (
                <option key={station} value={stationLabel(station)} />
              ))}
            </datalist>
          </label>
          <p className="egressFieldHelp">
            목적역을 넣으면 공식 시간표에서 환승이 연결되는 마지막 경로와 가장
            유리한 공원역을 찾습니다. 목록에 없는 수도권 역도 넣어보세요.
          </p>
        </>
      )}
      {mode !== "지하철" && (
        <TimeField
          label={deadlineName}
          value={departure}
          onChange={setDeparture}
        />
      )}
      {!candidates.length ? (
        <p>
          {routes
            ? "걸어갈 수 있는 역 출구가 없습니다."
            : "퇴장 경로를 불러오는 중…"}
        </p>
      ) : !best ? (
        <p className="egressHint">
          {mode === "지하철" && !destination.trim()
            ? "목적역을 입력하고 목록에서 선택해주세요."
            : null}
          {mode === "지하철" && destination.trim() && !destinationStation
            ? "역 이름만 넣어주세요."
            : null}
          {mode === "지하철" && destinationStation && subwayLoading
            ? "공식 시간표에서 마지막 환승 경로를 찾는 중입니다."
            : null}
          {mode === "지하철" && destinationStation && !subwayLoading && subwayFailed && !trains
            ? "지하철 경로 API와 막차 시간표를 불러오지 못했습니다."
            : null}
          {mode === "지하철" && destinationStation && !subwayLoading && !subwayFailed
            ? `${stationLabel(destinationStation)}까지 운행하는 심야 경로를 찾지 못했습니다.`
            : null}
          {mode !== "지하철" ? `${deadlineName}을 넣어주세요.` : null}
        </p>
      ) : (
        <>
          <p className="egressAnswer" role="status">
            <strong>{clockOf(best.leaveAt)}</strong>
            {best.missed
              ? `에 나와야 하는데 공연이 ${endsAt}에 끝납니다 · ${Math.round(-best.slack)}분 부족`
              : `에는 나오세요 · 공연 후 ${Math.round(best.slack)}분 여유`}
            {best.route.via && (
              <em>
                {best.route.via.name} → {best.route.targetName}
              </em>
            )}
          </p>
          {best.ride && chosen && (
            <p className="egressHint">
              {best.route.targetName}에서 {chosen.label}까지 지하철{" "}
              {Math.round(best.ride.minutes)}분
              {best.ride.transfers > 0 &&
                ` · ${(best.ride.transferStations ?? []).join(" → ")} 환승`}
              .{" "}
              {best.ride.via === "api"
                ? "서울교통공사 최단경로이동정보에서 잰 실제 운행 시간입니다."
                : "서울교통공사 역간·환승 소요시간에 환승 대기를 더한 추정입니다."}
            </p>
          )}
          {mode === "지하철" && best.journey && destinationStation && (
            <p className="egressHint">
              <span>
                <strong>{clockOf(best.due.minutes)} 막차</strong>
                {best.route.targetName}에서 {best.journey.line}호선{" "}
                {best.journey.direction}을 타면 {stationLabel(destinationStation)}까지
                약 {Math.ceil(best.journey.minutes)}분입니다. 이 목적역에 실제로
                도착하는 가장 늦은 직통 열차를 기준으로 계산했습니다.
              </span>
            </p>
          )}
          {mode === "지하철" && best.subway && destinationStation && (
            <p className="egressHint">
              <span>
                <strong>{best.subway.path.departAt} 출발 · {best.subway.path.arriveAt} 도착</strong>
                {best.route.targetName}에서 {best.subway.path.legs[0].line}{" "}
                {best.subway.path.legs[0].direction} 열차를 탑니다. {stationLabel(destinationStation)}까지
                약 {Math.ceil(best.subway.path.minutes)}분
                {best.subway.path.transfers.length > 0 &&
                  ` · ${best.subway.path.transfers.join(" → ")} 환승`}
                입니다. 공식 시간표에서 목적역까지 연결되는 가장 늦은 경로입니다.
              </span>
            </p>
          )}
          {best.afterParkCloses && (
            <p className="egressWarning" role="status">
              <TriangleAlert size={15} />
              일반 도보 이용은 {closes}까지입니다. 심야 공연 때는 출입문
              개방이 조정될 수 있으니 공연 당일 현장 안내를 우선하세요.
            </p>
          )}
          {chosen && plans.length < candidates.length && (
            <p className="egressHint">
              {chosen.label}까지 가는 시간을 실제로 잰 역의 출구만 나옵니다.
              측정하지 못한 역은 추천에서 제외했습니다.
            </p>
          )}
          <h3 className="egressSection">추천 동선</h3>
          <p className="egressRouteIntro">
            늦게 나와도 되는 순서입니다. 역마다 가장 가까운 출구 하나씩만
            보여드립니다. 누르면 단계별 시각과 공원 안 보행 경로가 나옵니다.
          </p>
          {shown.map((plan) => (
            <button
              key={plan.route.target}
              className="row egressRoute"
              aria-pressed={picked === plan.route.target}
              onClick={() => {
                setPicked(plan.route.target);
                usePark
                  .getState()
                  .command({ kind: "route", points: plan.route.points });
                useVisit.getState().setRoute(plan.route.points);
              }}
            >
              <span className="eventRowInfo">
                <strong>
                  <TrainFront size={14} /> {plan.route.targetName}
                </strong>
                <small>
                  {plan.route.via ? plan.route.via.name + " 경유 · " : ""}
                  {plan.route.meters}m · 오르막 {plan.route.ascent}m · 도보{" "}
                  {Math.ceil(plan.walk)}분
                </small>
              </span>
              <time>{clockOf(plan.leaveAt)}</time>
            </button>
          ))}
          {plans.length > shown.length && (
            <button className="egressMore" onClick={() => setShowAll(true)}>
              모든 출구 {plans.length}곳 비교하기
            </button>
          )}
          {showAll && (
            <button className="egressMore" onClick={() => setShowAll(false)}>
              추천만 보기
            </button>
          )}
          {selectedPlan && (
            <ol className="egressTimeline">
              {timeline({
                plan: selectedPlan,
                legs:
                  selectedPlan.subway?.path.legs ?? selectedPlan.ride?.legs ?? [],
                absolute: Boolean(selectedPlan.subway),
                destination: chosen
                  ? chosen.label
                  : destinationStation
                    ? stationLabel(destinationStation)
                    : "목적지",
              }).map((step, index, all) => (
                <li
                  key={step.at + step.title}
                  className={index === all.length - 1 ? "egressArrival" : undefined}
                >
                  <time>{step.at}</time>
                  <span>
                    <strong>{step.title}</strong>
                    <small>{step.note}</small>
                  </span>
                </li>
              ))}
            </ol>
          )}
          {selectedPlan && (
            <details className="egressMethod">
              <summary>선택 경로의 계산 근거와 정확도</summary>
              <dl>
                <div className="dlrow"><dt>객석 출발</dt><dd>{clockOf(selectedPlan.leaveAt)}</dd></div>
                <div className="dlrow"><dt>공연장 퇴장</dt><dd>+{EGRESS_DELAY}분</dd></div>
                <div className="dlrow"><dt>공원 안 보행</dt><dd>{selectedPlan.route.meters}m · 오르막 {selectedPlan.route.ascent}m · 약 {Math.ceil(selectedPlan.walk)}분</dd></div>
                <div className="dlrow"><dt>역 출구 도착</dt><dd>{clockOf(selectedPlan.leaveAt + EGRESS_DELAY + selectedPlan.walk)} · {selectedPlan.route.via?.name ?? "연결 산책로"} 경유</dd></div>
                <div className="dlrow"><dt>승강장 여유</dt><dd>+{TRAIN_WAIT}분</dd></div>
                <div className="dlrow"><dt>{deadlineName}</dt><dd>{clockOf(selectedPlan.due.minutes)}</dd></div>
                {selectedPlan.journey && destinationStation && (
                  <div className="dlrow"><dt>목적역 도착 예상</dt><dd>{clockOf(selectedPlan.due.minutes + selectedPlan.journey.minutes)} · {stationLabel(destinationStation)}</dd></div>
                )}
                {selectedPlan.subway && destinationStation && (
                  <>
                    {selectedPlan.subway.path.legs.map((leg) => (
                      <div className="dlrow" key={leg.train}>
                        <dt>{leg.line} {leg.direction}</dt>
                        <dd>{leg.departAt} {stationLabel(leg.from)} → {leg.arriveAt} {stationLabel(leg.to)} · {leg.train}</dd>
                      </div>
                    ))}
                    <div className="dlrow"><dt>목적역 도착</dt><dd>{selectedPlan.subway.path.arriveAt} · {stationLabel(destinationStation)} · 환승 {selectedPlan.subway.path.transfers.length}회</dd></div>
                  </>
                )}
              </dl>
              <p>
                일반 지도에 없는 공연장→공원 출입문→역 출구 구간을 보행망과
                지형 고도로 비교합니다. 공원 지도에 연결된 길만 쓰지만 실시간
                통제·공사·혼잡은 반영하지 않으므로 현장 안내가 우선입니다.
              </p>
            </details>
          )}
        </>
      )}
    </>
  );
}
