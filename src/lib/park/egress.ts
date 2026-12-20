import type { Vec2 } from "@/types/park";

/** A walk measured at build time by scripts/park/egress.mjs. */
export interface EgressRoute {
  venue: string;
  venueName: string;
  target: string;
  targetName: string;
  kind: "exit" | "parking";
  station?: string;
  lines?: number[];
  via: { id: string; name: string } | null;
  meters: number;
  ascent: number;
  points: Vec2[];
}

// ponytail: all four are untested estimates, so they stay named constants the
// panel can expose as dials rather than numbers buried in the arithmetic.
/** Relaxed pace, metres per minute (4.8 km/h). */
export const WALK_SPEED = 80;
/** Minutes added per metre climbed — Naismith's rule, 10 m to the minute. */
export const ASCENT_PENALTY = 0.1;
/** Minutes spent on the platform waiting for a train. */
export const TRAIN_WAIT = 5;
/** Minutes lost leaving the hall itself: aisles, stairs, the crowd at the door. */
export const EGRESS_DELAY = 10;
/**
 * Minutes between reaching the terminal station and the train or coach leaving.
 * Arriving as the doors close is missing it: there is still a concourse to
 * cross, a gate to pass and a platform to find.
 * ponytail: an estimate, like the others — tune it, do not bury it.
 */
export const TERMINAL_BUFFER = 7;

/** The park closes to pedestrians here — see the operations feed, 05:00–22:00. */
export const PARK_WALK_CLOSES = "22:00";

/** Which timetable runs on a given date. Last trains differ across all three. */
export const SERVICE_DAYS = ["weekday", "saturday", "holiday"] as const;
export type ServiceDay = (typeof SERVICE_DAYS)[number];

// Source: 우주항공청 월력요항(2026-06-29 발표), as listed on KASI 천문우주지식정보
// calendarData?year=2026·2027. 임시공휴일 is not in the 월력요항 and is added
// by decree later, so a date can still be a holiday this list does not know.
export const KOREAN_PUBLIC_HOLIDAYS = [
  "2026-01-01",
  "2026-02-16", "2026-02-17", "2026-02-18",
  "2026-03-01", "2026-03-02",
  "2026-05-05", "2026-05-24", "2026-05-25",
  "2026-06-03", "2026-06-06",
  "2026-08-15", "2026-08-17",
  "2026-09-24", "2026-09-25", "2026-09-26",
  "2026-10-03", "2026-10-05", "2026-10-09", "2026-12-25",
  "2027-01-01",
  "2027-02-06", "2027-02-07", "2027-02-08", "2027-02-09",
  "2027-03-01",
  "2027-05-01", "2027-05-03", "2027-05-05", "2027-05-13",
  "2027-06-06",
  "2027-07-17", "2027-07-19",
  "2027-08-15", "2027-08-16",
  "2027-09-14", "2027-09-15", "2027-09-16",
  "2027-10-03", "2027-10-04", "2027-10-09", "2027-10-11",
  "2027-12-25", "2027-12-27",
] as const;
/** The last date the list above speaks for. Past it, a weekday may be a holiday we cannot see. */
export const HOLIDAYS_KNOWN_THROUGH = "2027-12-31";

/**
 * How long a stored timetable snapshot is trusted. Seoul Metro revises its
 * timetable a few times a year with notice, so a snapshot checked within this
 * window is taken to still describe the date asked about.
 * ponytail: a chosen policy, not a measured one; shorten it if revisions bite.
 */
export const TIMETABLE_VALID_DAYS = 60;

/**
 * Whether a snapshot checked at `checkedAt` can stand for the timetable on
 * `date`: checked no more than TIMETABLE_VALID_DAYS before it, and the date's
 * weekday-or-holiday status is one the holiday list knows.
 */
export function timetableCovers(checkedAt: string, date: string) {
  const checked = Date.parse(checkedAt.slice(0, 10) + "T00:00:00Z");
  const day = Date.parse(date + "T00:00:00Z");
  if (!Number.isFinite(checked) || !Number.isFinite(day)) return false;
  return (
    date <= HOLIDAYS_KNOWN_THROUGH &&
    day - checked <= TIMETABLE_VALID_DAYS * 86_400_000
  );
}

export function serviceDay(date: string, holidays: string[] = []): ServiceDay {
  if (holidays.includes(date)) return "holiday";
  // Parsed as UTC so the weekday is the one on the calendar, whatever the host.
  const weekday = new Date(date + "T00:00:00Z").getUTCDay();
  return weekday === 6 ? "saturday" : weekday === 0 ? "holiday" : "weekday";
}

/** One last train, as scripts/park/transit.mjs records it. */
export interface LastTrain {
  station: string;
  line: number;
  direction: string;
  day: ServiceDay;
  destination: string;
  time: string;
}
export interface LastTrainTable {
  source: string;
  checkedAt: string;
  trains: LastTrain[];
}

/** What makes one last train distinct from another. */
type TrainKey = Omit<LastTrain, "time">;
const identity = (t: TrainKey) =>
  [t.station, t.line, t.direction, t.day, t.destination].join("|");

/**
 * Minutes on the service day. A clock before 03:00 belongs to the evening that
 * preceded it — the timetable files a 00:12 last train under the day before —
 * so it runs later than 23:49 even though the clock reads a smaller number.
 */
export const SERVICE_DAY_ROLLOVER = 180;
export const serviceMinutesOf = (minutes: number) =>
  minutes < SERVICE_DAY_ROLLOVER ? minutes + 1440 : minutes;
const serviceMinutes = (clock: string) => serviceMinutesOf(minutesOf(clock));

/**
 * The last train to leave for. Line and direction are optional because the
 * visitor may not have told us: with either missing, every train that still
 * matches is a candidate and the earliest one wins, so the advice errs towards
 * leaving too soon rather than too late. Returns null when nothing matches —
 * never a neighbouring train instead.
 */
export function lastTrainFor(
  table: LastTrainTable,
  where: Partial<TrainKey> & Pick<TrainKey, "station" | "day">,
) {
  const candidates = table.trains.filter(
    (t) =>
      t.station === where.station &&
      t.day === where.day &&
      (where.line === undefined || t.line === where.line) &&
      (where.direction === undefined || t.direction === where.direction) &&
      (where.destination === undefined || t.destination === where.destination),
  );
  if (!candidates.length) return null;
  return candidates.reduce((earliest, t) =>
    serviceMinutes(t.time) < serviceMinutes(earliest.time) ? t : earliest,
  ).time;
}

/**
 * A ticket time the visitor typed beats the last train, because it is the train
 * they actually have to catch. With neither, there is no deadline to work from.
 */
export function resolveDeadline({
  time,
  lastTrain,
}: {
  time?: string;
  lastTrain?: string | null;
}) {
  const clock = time || lastTrain;
  if (!clock) return null;
  return {
    minutes: minutesOf(clock),
    source: time ? ("given" as const) : ("lasttrain" as const),
  };
}

/**
 * Rejects a snapshot rather than letting a wrong last train reach a visitor who
 * will act on it. Duplicates matter most: they make the answer depend on order.
 */
export function validateLastTrains(table: LastTrainTable) {
  const seen = new Set<string>();
  for (const t of table.trains) {
    if (
      typeof t.line !== "number" ||
      !t.station ||
      !t.direction ||
      !t.day ||
      !t.destination ||
      !t.time
    )
      throw Error("막차 항목에 필수 값이 없습니다.");
    if (!SERVICE_DAYS.includes(t.day))
      throw Error("막차 요일 구분을 알 수 없습니다.");
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(t.time))
      throw Error("막차 시각 형식이 올바르지 않습니다.");
    const key = identity(t);
    if (seen.has(key)) throw Error("막차 항목이 중복됩니다.");
    seen.add(key);
  }
  return table;
}

/**
 * Drops journeys that ride back through a station the visitor could simply
 * have walked to. Reaching 한성백제 on foot to take one stop to 올림픽공원 and
 * board the same train the 올림픽공원 plan boards is longer on foot and longer
 * underground; it is a detour wearing the clothes of an alternative. Plans
 * arrive best first, so only one already kept can rule another out.
 */
export function withoutBacktracks<T>(
  plans: T[],
  read: (plan: T) => { station: string; stops: string[] },
): T[] {
  const kept: T[] = [];
  for (const plan of plans) {
    const { stops } = read(plan);
    if (!kept.some((other) => stops.includes(read(other).station)))
      kept.push(plan);
  }
  return kept;
}

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];

/** Minutes a show runs, from the feed's free-text duration ("총 130분", "약 120분 (인터미션 20분)"). */
export function runMinutes(event: { duration?: string }): number | null {
  const runs = Number(event.duration?.match(/(\d+)\s*분/)?.[1]);
  return Number.isFinite(runs) && runs > 0 ? runs : null;
}

/** What the planner assumes when the feed gives a start but no duration. */
export const ASSUMED_RUN = 120;

/**
 * The feed writes every showtime of a run into one free-text line, in whatever
 * shape the promoter sent — "11월 8일(일) 16시", "토 오후 5시", "수목금 19시 30분",
 * "6PM". This reads the start times that line gives for one date, earliest
 * first. A date the line does not mention returns none rather than a guess.
 */
export function showtimesOn(event: { time?: string }, date: string): number[] {
  const raw = event.time;
  if (!raw) return [];
  // "토요일" → "토  " keeps every index where it was while leaving one
  // weekday character to match, so "일요일" is not also read as a Sunday.
  const text = raw.replace(/([월화수목금토일])요일/g, "$1  ");
  const [, month, dayOfMonth] = date.split("-").map(Number);
  const weekday = WEEKDAYS[new Date(date + "T00:00:00Z").getUTCDay()];

  // Every clock in the line, with where it sits, so each can be attributed to
  // whichever date or weekday was named most recently before it.
  const clocks = [
    ...text.matchAll(
      // The minutes are optional because "6PM" and "오후 6시" both occur, and a
      // bare number with neither marker is a date fragment the guard drops.
      /(오전|오후)?\s*(\d{1,2})\s*(?::\s*(\d{2})(?::\d{2})?|시\s*(?:(\d{1,2})\s*분)?)?\s*(AM|PM)?/gi,
    ),
  ].flatMap((match) => {
    const [whole, half, rawHour, colon, korean, meridiem] = match;
    // A bare number is part of a date, not a time of day.
    if (!half && !colon && !whole.includes("시") && !meridiem) return [];
    let hour = Number(rawHour);
    const minute = Number(colon ?? korean ?? 0);
    if (hour > 23 || minute > 59) return [];
    if ((half === "오후" || /pm/i.test(meridiem ?? "")) && hour < 12) hour += 12;
    if ((half === "오전" || /am/i.test(meridiem ?? "")) && hour === 12) hour = 0;
    // Only a single-digit Korean hour such as "6시" gets the evening default.
    if (!half && !meridiem && !colon && rawHour.length === 1 && hour >= 1 && hour <= 9)
      hour += 12;
    return [{ at: match.index, minutes: hour * 60 + minute }];
  });
  if (!clocks.length) return [];

  const marks = (pattern: RegExp) => [...text.matchAll(pattern)].map((m) => m.index);
  // A weekday right after a digit is the 일 of "14일" or the 월 of "11월".
  const groups = [...text.matchAll(/(?<!\d)[월화수목금토일]+/g)];
  const between = (from: number, to: number) =>
    groups.filter((g) => g.index > from && g.index < to).length;
  // A clock belongs to the last marker before it, and only if no other marker
  // of the same kind sits in between. A date may carry its own weekday
  // ("11월 7일(토) 18:00"), but a second one means the clock answers to a
  // weekday list after a date range ("11월 14일(토) ~ 11월 15(일) 토 오후 6시").
  const owned = (owners: number[], every: number[], weekdays = Infinity) =>
    clocks
      .filter((clock) => {
        const owner = owners.filter((index) => index < clock.at).at(-1);
        return (
          owner !== undefined &&
          !every.some((index) => index > owner && index < clock.at) &&
          between(owner, clock.at) <= weekdays
        );
      })
      .map((clock) => clock.minutes);

  // An explicit month and day wins over a weekday, which can repeat across a
  // multi-week run.
  const byDate = owned(
    marks(new RegExp(`${month}\\s*[월.]\\s*${dayOfMonth}(?!\\d)`, "g")),
    marks(/\d{1,2}\s*[월.]\s*\d{1,2}(?!\d)/g),
    1,
  );
  // Otherwise a run of weekdays ("수목금") shares the clocks that follow it.
  const byWeekday = owned(
    groups.filter((g) => g[0].includes(weekday)).map((g) => g.index),
    groups.map((g) => g.index),
  );
  const starts = byDate.length ? byDate : byWeekday;
  return [...new Set(starts)].sort((a, b) => a - b);
}

/** Check the published performance window, including a show that runs past midnight. */
export function isShowInProgress(
  event: { start?: string; end?: string; duration?: string; time?: string },
  now: Date,
) {
  if (!event.start || !event.time) return false;
  const lastDay = event.end ?? event.start;
  const singleDay = event.start === lastDay;
  const duration = runMinutes(event);
  const range = singleDay && event.time.match(
    /^\s*([01]?\d|2[0-3]):([0-5]\d)\s*[~–-]\s*([01]?\d|2[0-3]):([0-5]\d)\s*$/,
  );
  if (!duration && !range) return false;

  const kst = new Date(now.getTime() + 9 * 3600000);
  const currentMinute = kst.getUTCHours() * 60 + kst.getUTCMinutes();
  for (const daysAgo of [0, 1]) {
    const day = new Date(kst.getTime() - daysAgo * 86400000).toISOString().slice(0, 10);
    if (day < event.start || day > lastDay) continue;

    const minute = currentMinute + daysAgo * 1440;
    if (range) {
      const start = Number(range[1]) * 60 + Number(range[2]);
      const end = Number(range[3]) * 60 + Number(range[4]);
      return start <= minute && minute < (end < start ? end + 1440 : end);
    }

    let starts = showtimesOn(event, day);
    if (
      singleDay && !starts.length &&
      /^\s*(?:오전|오후)?\s*\d{1,2}(?::\d{2}|시(?:\s*\d{1,2}분)?|\s*[AP]M)\s*$/i.test(event.time)
    ) {
      // Attribute a bare clock to the only date in the listing.
      const monthDay = day.slice(5).split("-").map(Number).join(".");
      starts = showtimesOn({ time: monthDay + " " + event.time }, day);
    }
    if (duration && starts.some((start) => start <= minute && minute < start + duration))
      return true;
  }
  return false;
}

/**
 * The end time for one date, only when the feed pins exactly one showtime and
 * gives a duration. A wrong end time becomes a wrong departure time and a
 * missed last train, so anything less returns null.
 */
export function showEndsAt(
  event: { time?: string; duration?: string },
  date: string,
): string | null {
  const runs = runMinutes(event);
  const starts = showtimesOn(event, date);
  return runs && starts.length === 1 ? clockOf(starts[0] + runs) : null;
}

/** Every date of a run the feed names a showtime for, with its start times. */
export function showDates(event: {
  time?: string;
  start?: string;
  end?: string;
}): { date: string; starts: number[] }[] {
  if (!event.start || !event.end) return [];
  const out: { date: string; starts: number[] }[] = [];
  const day = new Date(event.start + "T00:00:00Z");
  const last = new Date(event.end + "T00:00:00Z");
  for (let i = 0; i < 120 && day <= last; i++) {
    const date = day.toISOString().slice(0, 10);
    const starts = showtimesOn(event, date);
    if (starts.length) out.push({ date, starts });
    day.setUTCDate(day.getUTCDate() + 1);
  }
  return out;
}

export const walkMinutes = (route: EgressRoute) =>
  route.meters / WALK_SPEED + route.ascent * ASCENT_PENALTY;

/** "21:40" to minutes past midnight. */
export const minutesOf = (clock: string) => {
  const [h, m] = clock.split(":").map(Number);
  return h * 60 + m;
};

export const clockOf = (minutes: number) => {
  const m = ((Math.round(minutes) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
};

/**
 * Works backwards from the train the visitor has to catch to the moment they
 * have to be out of their seat. `slack` is how long they can linger after the
 * show ends; negative means this route does not make the train.
 */
export function leaveBy({
  deadline,
  homeMinutes,
  route,
  endsAt,
  closes = PARK_WALK_CLOSES,
  terminalBuffer = 0,
  egressDelay = EGRESS_DELAY,
}: {
  /** Minutes past midnight of the train or last service. */
  deadline: number;
  /** Minutes from the station to home, which only the visitor knows. */
  homeMinutes: number;
  route: EgressRoute;
  /** Minutes past midnight the performance ends. */
  endsAt: number;
  /** When the park shuts to pedestrians, if the operations feed says. */
  closes?: string;
  /** Time needed inside the terminal once the subway ride is over. */
  terminalBuffer?: number;
  /** Minutes from seat to park path; more when other shows let out with this one. */
  egressDelay?: number;
}) {
  // Both clocks are read on the same service day: a 00:30 last train comes
  // after a 23:00 curtain, but a 23:40 one before a 23:50 curtain is missed,
  // not tomorrow's. Adding a day whenever the deadline reads smaller turned a
  // missed train into a day of slack.
  const due = serviceMinutesOf(deadline);
  const end = serviceMinutesOf(endsAt);
  const walk = walkMinutes(route);
  const leaveAt =
    due - terminalBuffer - homeMinutes - TRAIN_WAIT - walk - egressDelay;
  return {
    leaveAt,
    walk,
    slack: leaveAt - end,
    /** The show runs too late for this train. */
    missed: leaveAt < end,
    /** They would still be in the park after it closes to pedestrians. */
    afterParkCloses: leaveAt + egressDelay + walk > minutesOf(closes),
  };
}
