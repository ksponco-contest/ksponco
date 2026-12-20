import { useEffect, useMemo, useRef, useState } from "react";
import { scrollX } from "@/lib/scrollX";
import Image from "next/image";
import {
  ArrowLeft,
  BusFront,
  CalendarDays,
  Check,
  Clock3,
  ChevronRight,
  ChevronUp,
  Navigation,
  Pause,
  Play,
  RotateCcw,
  Route as RouteIcon,
  TrainFront,
  TrainFrontTunnel,
  TriangleAlert,
  X,
} from "lucide-react";
import {
  clockOf,
  lastTrainFor,
  leaveBy,
  minutesOf,
  resolveDeadline,
  serviceDay,
  serviceMinutesOf,
  showDates,
  showtimesOn,
  runMinutes,
  ASSUMED_RUN,
  EGRESS_DELAY,
  withoutBacktracks,
  validateLastTrains,
  KOREAN_PUBLIC_HOLIDAYS,
  PARK_WALK_CLOSES,
  TERMINAL_BUFFER,
  TRAIN_WAIT,
  type EgressRoute,
  type LastTrainTable,
} from "@/lib/park/egress";
import {
  boardingQueries,
  parkStationName,
  planLastRun,
  type Boarding,
  type PlanInput,
  type Leg,
  type OfficialSubwayRoute,
  type Plan,
  type TransitTable,
} from "@/lib/park/plan";
import { showingsOn } from "@/lib/park/crowd-scenario";
import { usePark } from "@/stores/parkStore";
import { crowdReading } from "./CrowdSummary";
import { useVisit } from "./client";
import { useEgressNav } from "./egressNav";
import { EventPoster, PosterTint, eventDates } from "./Panel";
import { seoulDate, type Entry } from "./types";
import { poiIcon } from "@/lib/park/icons";
import { RunningPerson } from "@/components/ui/RunningPerson";
import type { Poi, Vec2 } from "@/types/park";

/** How the visitor is getting home, and what their deadline is called. */
const modes = [
  { id: "기차", deadline: "기차 출발", kind: "train", Icon: TrainFront, hint: "KTX·SRT 역까지" },
  { id: "고속버스", deadline: "버스 출발", kind: "bus", Icon: BusFront, hint: "터미널까지" },
  { id: "지하철", deadline: "목적역행 막차 출발", kind: null, Icon: TrainFrontTunnel, hint: "막차 시간표로" },
] as const;
type Mode = (typeof modes)[number]["id"];

const FOCUSABLE = "a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled])";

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
  plan: { leaveAt: number; walk: number; egress: number; route: EgressRoute; due: { minutes: number } };
  legs: Leg[];
  absolute: boolean;
  destination: string;
}) {
  const { route } = plan;
  const atExit = plan.leaveAt + plan.egress + plan.walk;
  const steps = [
    { at: clockOf(plan.leaveAt), title: "객석에서 나오기", note: `공연장 퇴장 ${plan.egress}분` },
    {
      at: clockOf(plan.leaveAt + plan.egress),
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
    <div className="egressInput">
      <span className="egressInputLabel">
        {label}
        {badge && <small className="egressBadge">{badge}</small>}
      </span>
      <span className="egressClock" data-empty={!hour || undefined}>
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
        <b aria-hidden="true">:</b>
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

const WEEKDAY_NAMES = ["일", "월", "화", "수", "목", "금", "토"];
/** "2026-11-28" → "11.28 (토)" */
const shortDate = (date: string) =>
  `${Number(date.slice(5, 7))}.${Number(date.slice(8, 10))} (${
    WEEKDAY_NAMES[new Date(date + "T00:00:00Z").getUTCDay()]
  })`;
/** 오늘 이후 가장 가까운 공연일과 그날의 시작 시각. 시각을 못 읽으면 없음. */
const nextShow = (event: Entry) => {
  const dates = showDates(event);
  return dates.find((d) => d.date >= seoulDate()) ?? null;
};

/** 공연 포스터 썸네일. 공식 이미지 서버가 리퍼러를 막아 원본을 그대로 쓴다. */
function Poster({ event }: { event: Entry }) {
  const [failed, setFailed] = useState(false);
  if (!event.imageUrl || failed)
    return (
      <span className="egressPoster egressPosterEmpty" aria-hidden="true">
        <CalendarDays size={22} />
      </span>
    );
  return (
    <Image
      className="egressPoster"
      src={event.imageUrl}
      width={120}
      height={160}
      alt=""
      unoptimized
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
    />
  );
}

/** 경로 위에서 경유 출입문이 놓인 지점(0~1). 안내 문구를 바꿀 때 쓴다. */
function fractionNear(points: Vec2[], target?: Vec2) {
  if (!target || points.length < 2) return null;
  const lengths = [0];
  for (let i = 1; i < points.length; i++)
    lengths.push(
      lengths[i - 1] +
        Math.hypot(
          points[i][0] - points[i - 1][0],
          points[i][1] - points[i - 1][1],
        ),
    );
  let best = Infinity,
    at = 0;
  points.forEach(([x, z], i) => {
    const d = Math.hypot(x - target[0], z - target[1]);
    if (d < best) {
      best = d;
      at = lengths[i];
    }
  });
  const total = lengths.at(-1)!;
  return total ? at / total : null;
}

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

/** 공식 시간표로 확인된, 이 계획이 실제로 타는 열차의 구간들. */
const officialLegs = (plan: Plan) =>
  plan.subway?.path.legs ??
  (plan.subwayCheck !== "ok"
    ? undefined
    : plan.binding === "lastSubway"
      ? plan.lastSubway?.path.legs
      : plan.boarded?.path?.legs);

/** 시각 "HH:MM"에 운행일 표기. 자정을 넘기면 "다음날"을 붙인다. */
const nightClock = (minutes: number) =>
  clockOf(minutes) + (minutes >= 1440 ? " (다음날)" : "");

/**
 * 나올 시각을 이루는 항목. 평소와 달라진 줄(혼잡으로 늘어난 퇴장, 표보다 먼저
 * 끊기는 지하철 막차)은 data-changed로 드러낸다.
 */
function Factors({
  plan,
  endsAt,
  endSource,
  deadlineName,
  terminal,
  checkedAt,
}: {
  plan: Plan;
  endsAt: string;
  endSource: string;
  deadlineName: string;
  terminal?: string;
  checkedAt?: string;
}) {
  const crowded = plan.egress - EGRESS_DELAY;
  const path =
    plan.subway?.path ??
    (plan.binding === "lastSubway" ? plan.lastSubway?.path : plan.boarded?.path ?? undefined);
  const transfers = path?.transfers ?? plan.ride?.transferStations ?? [];
  const basis =
    plan.binding === "lastSubway"
      ? `${terminal ?? "터미널"}행 지하철 막차가 먼저 끊겨요 · 공식 시간표`
      : plan.basis === "official"
        ? "그 날짜 공식 시간표"
        : plan.basis === "snapshot"
          ? `저장된 막차 시간표(${checkedAt ?? "확인일 미상"} 확인)`
          : "입력한 표 시각";
  return (
    <dl className="egressFactors" aria-label="나올 시각을 정한 항목">
      <div className="dlrow"><dt>공연 종료</dt><dd>{endsAt} · {endSource}</dd></div>
      <div className="dlrow" data-changed={crowded > 0 || undefined}>
        <dt>퇴장</dt>
        <dd>
          {plan.egress}분
          {plan.crowd === null
            ? " · 다른 공연 혼잡 미반영"
            : crowded > 0
              ? ` · 함께 끝나는 공연 때문에 +${crowded}분`
              : " · 평소"}
        </dd>
      </div>
      <div className="dlrow"><dt>공원 보행</dt><dd>{Math.ceil(plan.walk)}분 · {plan.route.meters}m</dd></div>
      <div className="dlrow"><dt>역사 안 이동</dt><dd>{TRAIN_WAIT}분 · 개찰구·승강장</dd></div>
      <div className="dlrow">
        <dt>환승</dt>
        <dd>
          {transfers.length ? `${transfers.length}회 · ${transfers.join(" → ")}` : "없음"}
          {terminal && ` · ${terminal} 도착 후 ${TERMINAL_BUFFER}분`}
        </dd>
      </div>
      <div className="dlrow" data-changed={plan.binding === "lastSubway" || undefined}>
        <dt>{plan.binding === "lastSubway" ? "지하철 막차" : deadlineName}</dt>
        <dd>{nightClock(plan.binding === "lastSubway" && path ? serviceMinutesOf(minutesOf(path.departAt)) : plan.due.minutes)} · {basis}</dd>
      </div>
    </dl>
  );
}

/** 혼잡 때문에 나올 시각이 당겨졌을 때 그 이유 한 문장. */
function crowdReason(plan: Plan) {
  const top = plan.crowd?.sources[0];
  if (!top || plan.egress <= EGRESS_DELAY) return null;
  const more = plan.crowd!.sources.length - 1;
  const station = parkStationName(plan.route.targetName);
  return (
    `${top.name}${top.title ? `(${top.title})` : ""} ${clockOf(top.endsAt)} 종료 관객 약 ` +
    `${(Math.round(top.people / 100) * 100).toLocaleString("ko-KR")}명${more > 0 ? ` 외 ${more}곳` : ""}이 ` +
    `${station}역으로 함께 나와요. 퇴장을 ${plan.egress}분으로 잡아 평소보다 ` +
    `${plan.egress - EGRESS_DELAY}분 일찍 나오도록 했어요. 공연 일정과 좌석 수로 낸 추정입니다.`
  );
}

/** 기차·버스 계획에서 터미널행 지하철을 확인하지 못한 이유. */
function terminalNote(plan: Plan, terminal: string) {
  switch (plan.subwayCheck) {
    case "pending":
      return `${terminal}행 지하철 연결을 확인하는 중이에요`;
    case "none":
      return `이 역에서 ${terminal}까지 이어지는 저녁 경로를 공식 시간표에서 찾지 못했어요`;
    case "late":
      return plan.boarded?.path
        ? `표 기준 ${plan.boarded.at}에 타도 ${terminal}에 ${plan.boarded.path.arriveAt} 도착이라 늦어요 · 더 일찍 나와야 해요`
        : `표 기준 시각엔 ${terminal}까지 이어지는 지하철이 없어요 · 더 일찍 나와야 해요`;
    case "midnight":
      return "탑승이 자정을 넘어 공식 시간표로 확인할 수 없어요 · 탑승 가능 여부 확인 불가";
    default:
      return `${terminal}행 지하철 경로를 조회하지 못해 탑승 가능 여부는 확인 불가예요`;
  }
}

/**
 * Works out when to leave a performance to catch a train. The walk across the
 * park is the leg no transit app measures, and every route offered here was
 * measured at build time, so an exit the pedestrian network cannot reach never
 * appears as an option.
 */
export function EgressPlanner({
  venues,
  places,
  upcoming,
  choose,
  hidden = false,
  close,
  mapless = false,
}: {
  venues: Poi[];
  /** 경유 출입문 위치를 찾을 공원 장소 전체. */
  places: Poi[];
  upcoming: Entry[];
  choose: (e: Entry) => void;
  hidden?: boolean;
  close: () => void;
  /** 지도 없이 페이지로 그린다(휴대폰). 대화상자 포커스 가두기와 지도 길 안내를 뺀다. */
  mapless?: boolean;
}) {
  const dialog = useRef<HTMLElement>(null);
  const closeRef = useRef(close);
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
    // 하루에 회차가 여럿일 때 고른 시작 시각. 공연·날짜가 바뀌면 무효가 된다.
    [pickedStart, setPickedStart] = useState<{ key: string; minutes: number } | null>(null),
    [mode, setMode] = useState<Mode>("기차"),
    [departure, setDeparture] = useState(""),
    [terminal, setTerminal] = useState<string | null>(null),
    [eventId, setEventId] = useState<string | null>(null),
    [destination, setDestination] = useState(""),
    [picked, setPicked] = useState<string | null>(null),
    [showAll, setShowAll] = useState(false),
    // 화면만의 상태: 보고 있는 단계, 길 안내 중 창을 접었는지.
    [step, setStep] = useState<0 | 1 | 2 | 3>(0),
    [collapsed, setCollapsed] = useState(false);
  // 기차·버스 표 시각에 맞춰 탄 열차의 공식 경로. 키는 날짜|목적역|출발역|탑승시각.
  const [boardResults, setBoardResults] = useState<Record<string, Boarding>>({});
  const [subwayResult, setSubwayResult] = useState<{
    key: string;
    routes: OfficialSubwayRoute[];
    failed: boolean;
  } | null>(null);

  useEffect(() => {
    closeRef.current = close;
  }, [close]);
  useEffect(() => {
    if (hidden || collapsed || mapless || !dialog.current) return;
    const element = dialog.current;
    const previous = document.activeElement;
    const focusable = () =>
      [...element.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
        (item) => item.getClientRects().length > 0,
      );
    focusable()[0]?.focus();
    const keydown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopImmediatePropagation();
        closeRef.current();
        return;
      }
      if (event.key !== "Tab") return;
      const items = focusable();
      if (!items.length) return;
      const first = items[0], last = items.at(-1)!;
      if (event.shiftKey && (document.activeElement === first || !element.contains(document.activeElement))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (document.activeElement === last || !element.contains(document.activeElement))) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", keydown, true);
    return () => {
      document.removeEventListener("keydown", keydown, true);
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
  }, [hidden, collapsed, mapless]);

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
  useEffect(
    () => () => {
      useVisit.getState().setRoute([]);
      useEgressNav.getState().stop();
    },
    [],
  );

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
  // The start the feed names for this date, and how long the show runs. With
  // several showtimes nothing is assumed: a wrong showtime is a wrong
  // departure, so the visitor picks one before anything is worked out.
  const endKey = (eventId ?? "") + "|" + date;
  const runs = event ? runMinutes(event) : null;
  const showDays = event ? showDates(event) : [];
  const starts = event ? showtimesOn(event, date) : [];
  const start =
    pickedStart?.key === endKey && starts.includes(pickedStart.minutes)
      ? pickedStart.minutes
      : starts.length === 1
        ? starts[0]
        : null;
  const runAssumed = start !== null && !runs;
  const feedEndsAt =
    start === null ? null : clockOf(start + (runs ?? ASSUMED_RUN));
  const typed = typedEndKey === endKey ? typedEnd : "";
  // No end time, no advice: an assumed curtain is an assumed departure.
  const endsAt = typed || feedEndsAt || "";
  const endsFromFeed = Boolean(feedEndsAt) && !typed;
  const day = serviceDay(date, [...KOREAN_PUBLIC_HOLIDAYS]);
  const destinationStation = destinationName(destination, transit?.stations);
  // The same official lookup serves both ways home: for the subway it is the
  // deadline itself, for a train or coach it proves the subway to the terminal
  // still runs (transfers included) when the visitor reaches the platform.
  const subwayTo = mode === "지하철" ? destinationStation : chosen?.station;
  const subwayKey = subwayTo ? date + "|" + subwayTo : null;
  useEffect(() => {
    if (!subwayKey || !subwayTo) return;
    const ctrl = new AbortController();
    fetch(
      `/api/park/subway?to=${encodeURIComponent(subwayTo)}&date=${date}`,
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
  }, [subwayKey, subwayTo, date]);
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

  // Other shows letting out tonight, from the same feed the heatmap reads. A
  // saved copy of the schedule cannot know a show added or cancelled since,
  // so only the live schedule is trusted to move the advice.
  const schedule = useVisit((s) => s.data.events);
  const crowd =
    routes && (schedule?.state === "published" || schedule?.state === "live")
      ? { routes, showings: showingsOn(schedule.items, date) }
      : null;
  // The park-wide count is measured, but only for the park as a whole and only
  // now. It never becomes an exit's wait; on the night itself it is context.
  const crowdFeed = useVisit((s) => s.data.crowd);
  const { population: parkNow } = crowdReading(crowdFeed);
  const observedFresh =
    parkNow?.observedAt && crowdFeed?.updatedAt
      ? Date.parse(crowdFeed.updatedAt) - Date.parse(parkNow.observedAt) <= 15 * 60_000
      : false;
  const parkNote =
    date === seoulDate() && parkNow?.value && observedFresh
      ? `지금 공원 전체는 ‘${parkNow.value}’이에요(서울시 실시간 ${parkNow.observedAt!.slice(11, 16)} 기준). 공원 전체 값이라 출구 대기시간 계산에는 쓰지 않아요.`
      : null;
  const endSource = typed
    ? "직접 입력"
    : runAssumed
      ? `길이 미확인 · ${ASSUMED_RUN}분 가정`
      : `공연 정보 ${runs}분`;
  const planInput: PlanInput | null = endsAt
    ? {
        mode,
        date,
        candidates,
        transit,
        trains,
        subwayRoutes,
        subwayPending: subwayLoading,
        subwayFailed,
        terminal: chosen,
        departure,
        destinationStation,
        day,
        endsAt: minutesOf(endsAt),
        closes,
        crowd,
      }
    : null;
  const queries = planInput ? boardingQueries(planInput) : [];
  const boardKey = queries.map((q) => q.from + "@" + q.at).join(",");
  const boardings = Object.fromEntries(
    queries.map((q) => [
      q.from,
      boardResults[[date, subwayTo, q.from, q.at].join("|")] ?? ("pending" as const),
    ]),
  );
  useEffect(() => {
    if (!subwayTo || !boardKey) return;
    const ctrl = new AbortController();
    for (const query of boardKey.split(",")) {
      const [from, at] = query.split("@");
      const key = [date, subwayTo, from, at].join("|");
      const params = new URLSearchParams({ to: subwayTo, date, from, at });
      fetch(`/api/park/subway?${params}`, { signal: ctrl.signal })
        .then((response) => {
          if (!response.ok) throw Error("subway");
          return response.json();
        })
        .then((data) =>
          setBoardResults((saved) => ({
            ...saved,
            [key]: { at, path: data.routes?.[0]?.path ?? null },
          })),
        )
        .catch(() => {
          if (!ctrl.signal.aborted)
            setBoardResults((saved) => ({ ...saved, [key]: "failed" }));
        });
    }
    return () => ctrl.abort();
  }, [boardKey, subwayTo, date]);
  const { plans, alternatives: sensible, unconfirmed } = planInput
    ? planLastRun({ ...planInput, boardings })
    : { plans: [], alternatives: [], unconfirmed: null };
  const shown = showAll ? plans : sensible.slice(0, 2);
  const best = plans[0];
  const selectedPlan =
    plans.find((plan) => plan.route.target === picked) ?? best;
  const deadlineName =
    (modes.find((m) => m.id === mode) ?? modes[0]).deadline + " 시각";

  const venuePoi = venues.find((v) => v.id === venue);
  const modeInfo = modes.find((m) => m.id === mode) ?? modes[0];
  // A result exists when a deadline was confirmed, or when it could not be and
  // there is still the walk to the station to tell.
  const ready = Boolean(best || unconfirmed);
  const view: 0 | 1 | 2 | 3 = !venue ? 0 : step === 3 && !ready ? 2 : step;
  const destinationLabel = chosen
    ? chosen.label
    : destinationStation
      ? stationLabel(destinationStation)
      : "목적지";

  const pickVenue = (v: Poi) => {
    const events = upcoming.filter((e) => e.facilityId === v.id);
    if (v.id !== venue) {
      const first = events[0];
      setVenue(v.id);
      setEventId(first?.id ?? null);
      const day = first && (nextShow(first)?.date ?? first.start);
      if (day) setDate(day);
      setPicked(null);
      useVisit.getState().setRoute([]);
      useEgressNav.getState().stop();
    }
    setStep(events.length ? 1 : 2);
  };
  const pickEvent = (next: Entry | null) => {
    setEventId(next?.id ?? null);
    const day = next && (nextShow(next)?.date ?? next.start);
    if (day) setDate(day);
    setStep(2);
  };
  const showRoute = (plan: (typeof plans)[number]) => {
    setPicked(plan.route.target);
    useEgressNav.getState().stop();
    usePark.getState().command({ kind: "route", points: plan.route.points });
    useVisit.getState().setRoute(plan.route.points);
  };
  const startNav = () => {
    if (!selectedPlan) return;
    setPicked(selectedPlan.route.target);
    useVisit.getState().setRoute(selectedPlan.route.points);
    useEgressNav
      .getState()
      .start(
        selectedPlan.route.points,
        venuePoi?.name.ko ?? selectedPlan.route.venueName,
        selectedPlan.route.targetName,
      );
    setCollapsed(true);
  };

  const hint =
    !endsAt
      ? starts.length > 1
        ? "회차를 골라주세요. 끝나는 시각을 알아야 나올 시각을 계산할 수 있어요."
        : "끝나는 시각을 넣어주세요. 모르는 채로는 계산하지 않아요."
      : !candidates.length
      ? routes
        ? "걸어갈 수 있는 역 출구가 없습니다."
        : "퇴장 경로를 불러오는 중…"
      : best
        ? null
        : mode === "지하철" && !destination.trim()
          ? "목적역을 입력하고 목록에서 선택해주세요."
          : mode === "지하철" && !destinationStation
            ? "역 이름만 넣어주세요."
            : mode === "지하철" && subwayLoading
              ? "공식 시간표에서 마지막 환승 경로를 찾는 중입니다."
              : mode === "지하철" && subwayFailed && !trains
                ? "지하철 경로 API와 막차 시간표를 불러오지 못했습니다."
                : mode === "지하철" && !subwayFailed
                  ? `${stationLabel(destinationStation!)}까지 운행하는 심야 경로를 찾지 못했습니다.`
                  : mode !== "지하철"
                    ? `${deadlineName}을 넣어주세요.`
                    : null;

  const titles = [
    "어느 공연장인가요?",
    "어떤 공연인가요?",
    "언제, 어떻게 가세요?",
    "추천 동선",
  ];
  const stepNames = ["공연장", "공연", "귀가", "동선"];
  const canOpen = (n: number) =>
    n === 0 || (Boolean(venue) && (n < 3 || ready));

  const summary = [
    { step: 0, label: "공연장", value: venuePoi?.name.ko },
    {
      step: 1,
      label: "공연",
      value: venue ? (event?.title ?? "날짜 직접 입력") : undefined,
    },
    { step: 2, label: "날짜", value: venue ? date : undefined },
    {
      step: 2,
      label: "시간",
      value: venue
        ? start !== null && !typed
          ? `${clockOf(start)}–${endsAt}`
          : endsAt
            ? `${endsAt} 종료`
            : "종료 시각 미정"
        : undefined,
    },
    {
      step: 2,
      label: "귀가",
      value: venue
        ? mode + (chosen ? ` · ${chosen.label}` : destinationStation ? ` · ${stationLabel(destinationStation)}` : "")
        : undefined,
    },
  ];

  const body = failed ? (
    <p className="egressHint">퇴장 경로 데이터를 불러오지 못했습니다.</p>
  ) : view === 0 ? (
    <>
      <p className="egressLead">
        공연이 끝나고 열차를 타려면 몇 시에 어느 문으로 나가야 하는지
        계산합니다.
      </p>
      <div className="egressVenues">
        {venues.map((v) => {
          const count = upcoming.filter((e) => e.facilityId === v.id).length;
          return (
            <button
              key={v.id}
              className="egressOption egressVenue"
              aria-pressed={venue === v.id}
              onClick={() => pickVenue(v)}
            >
              <span className="egressVenueIcon">
                {poiIcon(v) ? (
                  <Image src={poiIcon(v)!} width={26} height={26} alt="" />
                ) : (
                  <RunningPerson size={20} />
                )}
              </span>
              <span className="egressOptionText">
                <strong>{v.name.ko}</strong>
                <small>{count ? `예정 공연 ${count}개` : "날짜 직접 입력"}</small>
              </span>
              <ChevronRight size={16} />
            </button>
          );
        })}
      </div>
    </>
  ) : view === 1 ? (
    <div className="egressEvents">
      {venueEvents.map((item) => (
        <button
          key={item.id}
          className="egressOption egressEvent"
          aria-pressed={eventId === item.id}
          onClick={() => pickEvent(item)}
        >
          <Poster event={item} />
          <span className="egressOptionText">
            <strong>{item.title}</strong>
            <small>
              <CalendarDays size={13} />
              {eventDates(item)}
            </small>
            {(() => {
              const next = nextShow(item);
              return next ? (
                <small>
                  <Clock3 size={13} />
                  {shortDate(next.date)} {next.starts.map(clockOf).join(" · ")}
                </small>
              ) : null;
            })()}
          </span>
        </button>
      ))}
      <button
        className="egressOption egressEvent egressManual"
        aria-pressed={!eventId}
        onClick={() => pickEvent(null)}
      >
        <span className="egressPoster egressPosterEmpty" aria-hidden="true">
          <CalendarDays size={22} />
        </span>
        <span className="egressOptionText">
          <strong>공연 없이 날짜 직접 입력</strong>
          <small>목록에 없는 공연이면 날짜와 시각만 넣어요</small>
        </span>
      </button>
    </div>
  ) : view === 2 ? (
    <>
      <section className="egressCard">
        <header className="egressCardHead">
          <h3>공연 시간</h3>
          {event && (
            <button className="egressLink" onClick={() => choose(event)}>
              공연 정보 <ChevronRight size={14} />
            </button>
          )}
        </header>
        {showDays.length ? (
          <div className="egressGroup egressGroupFirst">
            <span className="egressInputLabel">공연 날짜</span>
            <div className="egressChips egressDates" ref={scrollX} role="group" aria-label="공연 날짜">
              {showDays.map((d) => (
                <button
                  key={d.date}
                  className="egressChip egressDate"
                  aria-pressed={d.date === date}
                  onClick={() => setDate(d.date)}
                >
                  <strong>{shortDate(d.date)}</strong>
                  <small>{d.starts.map(clockOf).join(" · ")}</small>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="egressInputs egressInputsOne egressGroupFirst">
            <label className="egressInput">
              <span className="egressInputLabel">공연 날짜</span>
              <input
                type="date"
                value={date}
                min={event?.start}
                max={event?.end}
                onChange={(e) => setDate(e.target.value || date)}
              />
            </label>
          </div>
        )}
        {starts.length > 1 && (
          <div className="egressGroup">
            <span className="egressInputLabel">회차</span>
            <div className="egressChips" role="group" aria-label="회차">
              {starts.map((minutes, index) => (
                <button
                  key={minutes}
                  className="egressChip"
                  aria-pressed={start === minutes}
                  onClick={() => setPickedStart({ key: endKey, minutes })}
                >
                  {index + 1}회 {clockOf(minutes)}
                </button>
              ))}
            </div>
          </div>
        )}
        <div className="egressInputs egressTimes">
          <div className="egressInput">
            <span className="egressInputLabel">
              시작 시각
              {start !== null && <small className="egressBadge">공연 정보</small>}
            </span>
            <span className="egressClock egressClockStatic">
              {start !== null ? clockOf(start) : "--:--"}
            </span>
          </div>
          <TimeField
            label="끝나는 시각"
            value={endsAt}
            badge={
              typed
                ? "직접 입력"
                : endsFromFeed
                  ? runAssumed
                    ? `${ASSUMED_RUN}분 가정`
                    : `${runs}분 공연`
                  : undefined
            }
            onChange={(next) => {
              setTypedEnd(next);
              setTypedEndKey(endKey);
            }}
          />
        </div>
        {!typed && (
          <p className="egressFieldHelp egressTimesHelp">
            {start === null
              ? starts.length > 1
                ? "이 날짜에 회차가 여러 개예요. 보실 회차를 고르거나 끝나는 시각을 직접 넣어주세요."
                : event
                  ? "이 날짜의 시작 시각을 공연 정보에서 찾지 못했어요. 끝나는 시각을 직접 넣어주세요."
                  : "끝나는 시각을 넣어주세요."
              : runAssumed
                ? `공연 정보에 소요 시간이 없어 ${ASSUMED_RUN}분으로 가정했어요. 다르면 끝나는 시각을 고쳐주세요.`
                : `${clockOf(start)} 시작 + ${runs}분 공연으로 계산했어요.`}
          </p>
        )}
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
      </section>
      <section className="egressCard">
        <header className="egressCardHead">
          <h3>집에 어떻게 가세요?</h3>
        </header>
        <div className="egressModes" role="group" aria-label="귀가 수단">
          {modes.map((m) => (
            <button
              key={m.id}
              className="egressMode"
              aria-pressed={mode === m.id}
              onClick={() => setMode(m.id)}
            >
              <m.Icon size={20} />
              <strong>{m.id}</strong>
              <small>{m.hint}</small>
            </button>
          ))}
        </div>
        {!!terminals.length && (
          <div className="egressGroup">
            <span className="egressInputLabel">어디로 가세요</span>
            <div className="egressChips" role="group" aria-label="목적지">
              {terminals.map((t) => (
                <button
                  key={t.id}
                  className="egressChip"
                  aria-pressed={chosen?.id === t.id}
                  onClick={() => setTerminal(t.id)}
                >
                  {t.label}
                  {t.note && <small>{t.note}</small>}
                </button>
              ))}
            </div>
          </div>
        )}
        {mode === "지하철" ? (
          <div className="egressGroup">
            <label className="egressInput">
              <span className="egressInputLabel">목적역</span>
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
          </div>
        ) : (
          <div className="egressInputs egressInputsOne">
            <TimeField
              label={deadlineName}
              value={departure}
              onChange={setDeparture}
            />
          </div>
        )}
      </section>
      {hint && (
        <p className="egressHint" role="status">
          {hint}
        </p>
      )}
    </>
  ) : !best && unconfirmed ? (
    <>
      <div className="egressHero" data-status="unknown" role="status">
        <small>막차 탑승 가능 여부</small>
        <strong>확인 불가</strong>
        <span className="egressSlack">{unconfirmed.reason}</span>
      </div>
      <h3 className="egressSubhead">공연이 끝나고 바로 나오면</h3>
      <p className="egressRouteIntro">
        확인된 것은 공원 안 이동뿐입니다. 열차 시각은 역 전광판이나 공식
        앱에서 확인하세요.
      </p>
      <ol className="egressTimeline">
        {unconfirmed.exits.map((exit) => (
          <li key={exit.route.target}>
            <time>{clockOf(exit.reachExitAt)}</time>
            <span>
              <strong>{exit.route.targetName}</strong>
              <small>
                퇴장 {exit.egress}분 · 도보 {Math.ceil(exit.walk)}분
                {exit.route.via ? ` · ${exit.route.via.name} 경유` : ""}
              </small>
            </span>
          </li>
        ))}
      </ol>
    </>
  ) : best && selectedPlan ? (
    <>
      <div
        className="egressHero"
        data-status={best.status}
        data-missed={best.status === "early" || undefined}
        role="status"
      >
        <small>
          객석에서 나올 시각{best.status === "unknown" && " · 표 기준"}
        </small>
        <strong>{clockOf(best.leaveAt)}</strong>
        <span className="egressSlack">
          {best.status === "unknown"
            ? terminalNote(best, chosen?.label ?? "터미널")
            : best.status === "early"
            ? `공연이 ${endsAt}에 끝나기 ${Math.round(-best.slack)}분 전에 나와야 해요`
            : best.status === "tight"
              ? `끝나면 바로 나오세요 · 여유 ${Math.round(best.slack)}분`
              : `공연 후 ${Math.round(best.slack)}분 여유`}
        </span>
        {best.route.via && (
          <em>
            {best.route.via.name} → {best.route.targetName}
          </em>
        )}
      </div>
      <Factors
        plan={best}
        endsAt={endsAt}
        endSource={endSource}
        deadlineName={modeInfo.deadline}
        terminal={chosen?.label}
        checkedAt={trains?.checkedAt.slice(0, 10)}
      />
      {crowdReason(best) && (
        <p className="egressWarning" role="status">
          <TriangleAlert size={15} />
          {crowdReason(best)}
        </p>
      )}
      {parkNote && <p className="egressHint">{parkNote}</p>}
      {best.basis === "snapshot" && trains && (
        <p className="egressHint">
          {subwayLoading
            ? "공식 경로를 확인하는 중이라 우선"
            : subwayFailed
              ? "공식 경로를 조회하지 못해"
              : "공식 경로를 찾지 못해"}{" "}
          저장된 막차 시간표({trains.checkedAt.slice(0, 10)} 확인)로 계산했어요.
        </p>
      )}
      {best.binding === "lastSubway" && best.lastSubway && chosen && (
        <p className="egressHint">
          <span>
            <strong>
              {best.lastSubway.path.departAt} 지하철 막차가 먼저 끊겨요
            </strong>
            {departure} {modeInfo.deadline}보다 {best.route.targetName}에서{" "}
            {chosen.label}까지 이어지는 마지막 지하철
            {best.lastSubway.path.transfers.length > 0 &&
              `(${best.lastSubway.path.transfers.join(" → ")} 환승)`}
            이 먼저 떠나서, 그 열차 기준으로 계산했어요. 공식 시간표의 그날
            마지막 연결입니다.
          </span>
        </p>
      )}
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
            <strong>
              {best.subway.path.departAt} 출발 · {best.subway.path.arriveAt} 도착
            </strong>
            {best.route.targetName}에서 {best.subway.path.legs[0].line}{" "}
            {best.subway.path.legs[0].direction} 열차를 탑니다.{" "}
            {stationLabel(destinationStation)}까지 약{" "}
            {Math.ceil(best.subway.path.minutes)}분
            {best.subway.path.transfers.length > 0 &&
              ` · ${best.subway.path.transfers.join(" → ")} 환승`}
            입니다. 공식 시간표에서 목적역까지 연결되는 가장 늦은 경로입니다.
          </span>
        </p>
      )}
      {best.afterParkCloses && (
        <p className="egressWarning" role="status">
          <TriangleAlert size={15} />
          일반 도보 이용은 {closes}까지입니다. 심야 공연 때는 출입문 개방이
          조정될 수 있으니 공연 당일 현장 안내를 우선하세요.
        </p>
      )}
      {chosen && plans.length < candidates.length && (
        <p className="egressHint">
          {chosen.label}까지 가는 시간을 실제로 잰 역의 출구만 나옵니다.
          측정하지 못한 역은 추천에서 제외했습니다.
        </p>
      )}
      <h3 className="egressSubhead">출구 고르기</h3>
      <p className="egressRouteIntro">
        늦게 나와도 되는 순서입니다. 역마다 가장 가까운 출구 하나씩만
        보여드립니다.{" "}
        {mapless
          ? "누르면 아래 단계별 시각이 그 출구 기준으로 바뀝니다."
          : "누르면 지도에 공원 안 보행 경로가 나옵니다."}
      </p>
      <div className="egressRoutes">
        {shown.map((plan) => (
          <button
            key={plan.route.target}
            className="egressOption egressRouteCard"
            aria-pressed={selectedPlan.route.target === plan.route.target}
            onClick={() => showRoute(plan)}
          >
            <span className="egressRouteIcon">
              <TrainFront size={17} />
            </span>
            <span className="egressOptionText">
              <strong>
                {plan.route.targetName}
                {plan === best && <b className="egressBest">추천</b>}
              </strong>
              <small>
                {plan.route.via ? plan.route.via.name + " 경유 · " : ""}
                {plan.route.meters}m · 오르막 {plan.route.ascent}m · 도보{" "}
                {Math.ceil(plan.walk)}분
              </small>
            </span>
            <span className="egressRouteTime">
              <small>나오기</small>
              <time>{clockOf(plan.leaveAt)}</time>
            </span>
          </button>
        ))}
      </div>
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
      <h3 className="egressSubhead">단계별 시각</h3>
      <ol className="egressTimeline">
        {timeline({
          plan: selectedPlan,
          // The last subway to a terminal is the very train they take when it
          // binds, so its official clock stands; otherwise the measured ride
          // is shifted to when they reach the platform.
          // A train the official planner confirmed for this night keeps its
          // own clock; only the measured sample ride is shifted.
          legs: officialLegs(selectedPlan) ?? selectedPlan.ride?.legs ?? [],
          absolute: Boolean(officialLegs(selectedPlan)),
          destination: destinationLabel,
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
      <details className="egressMethod">
        <summary>선택 경로의 계산 근거와 정확도</summary>
        <dl>
          <div className="dlrow"><dt>객석 출발</dt><dd>{clockOf(selectedPlan.leaveAt)}</dd></div>
          <div className="dlrow"><dt>공연장 퇴장</dt><dd>+{selectedPlan.egress}분</dd></div>
          <div className="dlrow"><dt>공원 안 보행</dt><dd>{selectedPlan.route.meters}m · 오르막 {selectedPlan.route.ascent}m · 약 {Math.ceil(selectedPlan.walk)}분</dd></div>
          <div className="dlrow"><dt>역 출구 도착</dt><dd>{clockOf(selectedPlan.leaveAt + selectedPlan.egress + selectedPlan.walk)} · {selectedPlan.route.via?.name ?? "연결 산책로"} 경유</dd></div>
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
          일반 지도에 없는 공연장→공원 출입문→역 출구 구간을 보행망과 지형
          고도로 비교합니다. 공원 지도에 연결된 길만 쓰지만 실시간 통제·공사·혼잡은
          반영하지 않으므로 현장 안내가 우선입니다.
        </p>
      </details>
    </>
  ) : null;

  const foot =
    failed || view === 0 ? null : view === 1 ? (
      <button className="egressBack" onClick={() => setStep(0)}>
        <ArrowLeft size={16} /> 공연장
      </button>
    ) : view === 2 ? (
      <>
        <button
          className="egressBack"
          onClick={() => setStep(venueEvents.length ? 1 : 0)}
        >
          <ArrowLeft size={16} /> {venueEvents.length ? "공연" : "공연장"}
        </button>
        <button
          className="egressPrimary"
          disabled={!ready}
          onClick={() => setStep(3)}
        >
          <RouteIcon size={17} />
          {ready
            ? "추천 동선 보기"
            : mode === "지하철" && subwayLoading
              ? "경로 찾는 중…"
              : "정보를 넣어주세요"}
        </button>
      </>
    ) : (
      <>
        <button className="egressBack" onClick={() => setStep(2)}>
          <ArrowLeft size={16} /> 조건 바꾸기
        </button>
        {!mapless && best && (
          <button className="egressPrimary" onClick={startNav}>
            <Navigation size={17} /> 지도에서 길 안내
          </button>
        )}
      </>
    );

  return (
    <>
      <div className="egressStage" hidden={hidden || collapsed}>
        <div className="egressBeam">
          <article
            ref={dialog}
            className="egressModal"
            role={mapless ? "region" : "dialog"}
            aria-modal={mapless ? undefined : true}
            aria-labelledby="egress-title"
          >
            {event && venue && <PosterTint event={event} />}
            <aside className="egressAside">
              {event && venue ? (
                <EventPoster key={event.imageUrl} event={event} detail />
              ) : (
                <div className="egressBrand">
                  <span>
                    <RunningPerson size={34} />
                  </span>
                  <strong>막차런</strong>
                  <small>공연 끝나고 막차까지, 나갈 시각과 출구를 알려드려요</small>
                </div>
              )}
              <dl className="egressSummary">
                {summary.map((row) => (
                  <div key={row.label} data-empty={!row.value || undefined}>
                    <dt>{row.label}</dt>
                    <dd>
                      {row.value && canOpen(row.step) ? (
                        <button onClick={() => setStep(row.step as 0 | 1 | 2)}>
                          {row.value}
                        </button>
                      ) : (
                        (row.value ?? "—")
                      )}
                    </dd>
                  </div>
                ))}
              </dl>
            </aside>
            <div className="egressMain">
              <header className="egressHead">
                <div>
                  <small>
                    <RunningPerson size={14} /> 막차런
                  </small>
                  <h2 id="egress-title">{titles[view]}</h2>
                </div>
                <button
                  className="eventClose"
                  aria-label="막차런 닫기"
                  onClick={close}
                >
                  <X size={18} />
                </button>
              </header>
              <ol className="egressSteps">
                {stepNames.map((name, n) => (
                  <li key={name}>
                    <button
                      disabled={!canOpen(n)}
                      aria-current={view === n ? "step" : undefined}
                      data-done={n < view || undefined}
                      onClick={() => setStep(n as 0 | 1 | 2 | 3)}
                    >
                      <i>{n < view ? <Check size={12} /> : n + 1}</i>
                      {name}
                    </button>
                  </li>
                ))}
              </ol>
              <div className="egressBody" key={view}>
                {body}
              </div>
              {foot && <div className="egressFoot">{foot}</div>}
            </div>
          </article>
        </div>
      </div>
      {collapsed && !hidden && selectedPlan && (
        <NavCard
          plan={selectedPlan}
          via={places.find((p) => p.id === selectedPlan.route.via?.id)?.position}
          expand={() => {
            useEgressNav.getState().pause();
            setCollapsed(false);
          }}
        />
      )}
    </>
  );
}

/** 길 안내 중 지도 아래에 떠 있는 작은 내비게이션 카드. */
function NavCard({
  plan,
  via,
  expand,
}: {
  plan: {
    leaveAt: number;
    walk: number;
    egress: number;
    route: EgressRoute;
  };
  via?: Vec2;
  expand: () => void;
}) {
  const progress = useEgressNav((s) => s.progress),
    playing = useEgressNav((s) => s.playing);
  const { route } = plan;
  const viaAt = useMemo(
    () => fractionNear(route.points, via),
    [route.points, via],
  );
  const done = progress >= 1;
  const walkStart = plan.leaveAt + plan.egress;
  const now = walkStart + plan.walk * progress;
  const left = Math.max(0, Math.ceil(plan.walk * (1 - progress)));
  const meters = Math.round(route.meters * (1 - progress));
  const instruction = done
    ? // The train boarded here, not the KTX or coach at the terminal: in
      // subway mode this is the last train itself, otherwise the subway ride.
      `승강장 이동·대기 ${TRAIN_WAIT}분 → ${clockOf(walkStart + plan.walk + TRAIN_WAIT)} 승차`
    : route.via && viaAt !== null && progress < viaAt
      ? `${route.via.name} 방향으로 걸어가세요`
      : `${route.targetName}(으)로 걸어가세요`;
  return (
    <section className="egressNav" aria-label="막차런 길 안내">
      <div className="egressNavTop">
        <span className="egressNavAvatar" data-playing={playing || undefined}>
          <RunningPerson size={22} />
        </span>
        <div className="egressNavText">
          <small>{instruction}</small>
          <strong>
            {done ? `${route.targetName} 도착` : `${left}분 · ${meters}m 남음`}
          </strong>
        </div>
        <button
          className="egressNavIcon"
          aria-label="막차런 창 펼치기"
          onClick={expand}
        >
          <ChevronUp size={18} />
        </button>
      </div>
      <div className="egressNavTrack" aria-hidden="true">
        <i style={{ width: `${progress * 100}%` }} />
        {viaAt !== null && route.via && (
          <b style={{ left: `${viaAt * 100}%` }} data-passed={progress >= viaAt || undefined} />
        )}
        <span style={{ left: `${progress * 100}%` }} />
      </div>
      <div className="egressNavTimes">
        <span>
          <small>퇴장 후 출발</small>
          {clockOf(walkStart)}
        </span>
        <span className="egressNavNow">
          <small>예상 시각</small>
          {clockOf(now)}
        </span>
        <span>
          <small>출구 도착</small>
          {clockOf(walkStart + plan.walk)}
        </span>
      </div>
      <div className="egressNavActions">
        <button onClick={() => useEgressNav.getState().toggle()}>
          {playing ? <Pause size={16} /> : <Play size={16} />}
          {playing ? "일시정지" : done ? "다시 보기" : "계속 걷기"}
        </button>
        <button onClick={() => useEgressNav.getState().restart()}>
          <RotateCcw size={16} /> 처음부터
        </button>
        <button
          onClick={() => {
            useEgressNav.getState().pause();
            usePark.getState().command({ kind: "route", points: route.points });
          }}
        >
          <RouteIcon size={16} /> 전체 경로
        </button>
      </div>
    </section>
  );
}
