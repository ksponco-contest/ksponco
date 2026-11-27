import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  serviceDay,
  lastTrainFor,
  resolveDeadline,
  validateLastTrains,
  leaveBy,
  minutesOf,
  clockOf,
  PARK_WALK_CLOSES,
  KOREAN_PUBLIC_HOLIDAYS,
  TERMINAL_BUFFER,
  showEndsAt,
  showtimesOn,
  showDates,
  runMinutes,
  withoutBacktracks,
} from "../../src/lib/park/egress.ts";

const route = { meters: 800, ascent: 10, points: [] };

// A last train table shaped like the snapshot scripts/park/transit.mjs will write.
const table = {
  source: "서울교통공사 지하철 막차 시간표",
  checkedAt: "2026-11-26T12:00:00.000Z",
  trains: [
    { station: "station_6039313054", line: 5, direction: "군자", day: "weekday", destination: "군자", time: "23:49" },
    { station: "station_6039313054", line: 5, direction: "군자", day: "saturday", destination: "군자", time: "23:35" },
    { station: "station_6039313054", line: 5, direction: "군자", day: "holiday", destination: "군자", time: "23:20" },
    { station: "station_6039313054", line: 5, direction: "하남검단산", day: "weekday", destination: "마천", time: "00:12" },
    { station: "station_6039313054", line: 9, direction: "중앙보훈병원", day: "weekday", destination: "중앙보훈병원", time: "23:10" },
  ],
};

test("J4 — the weekday, Saturday and holiday timetables are told apart by date", () => {
  assert.equal(serviceDay("2026-11-27"), "weekday"); // 금요일
  assert.equal(serviceDay("2026-11-28"), "saturday");
  assert.equal(serviceDay("2026-11-29"), "holiday"); // 일요일
  // A public holiday runs the holiday timetable even on a weekday.
  assert.equal(serviceDay("2026-12-25"), "weekday");
  assert.equal(serviceDay("2026-12-25", ["2026-12-25"]), "holiday");
});

test("H3 — published Korean holidays select the holiday timetable automatically", () => {
  assert.equal(serviceDay("2026-12-25", KOREAN_PUBLIC_HOLIDAYS), "holiday");
  assert.equal(serviceDay("2027-01-01", KOREAN_PUBLIC_HOLIDAYS), "holiday");
  assert.equal(serviceDay("2026-11-28", KOREAN_PUBLIC_HOLIDAYS), "saturday");
});

test("J5 — a last train is looked up per direction, and a missing one is not invented", () => {
  const ask = (o) =>
    lastTrainFor(table, { station: "station_6039313054", line: 5, ...o });
  assert.equal(ask({ direction: "군자", day: "weekday" }), "23:49");
  assert.equal(
    ask({ direction: "군자", day: "weekday", destination: "군자" }),
    "23:49",
  );
  assert.equal(ask({ direction: "군자", day: "saturday" }), "23:35");
  // The other direction leaves at a different time; it must not be substituted.
  assert.equal(ask({ direction: "하남검단산", day: "weekday" }), "00:12");
  assert.equal(ask({ direction: "하남검단산", day: "holiday" }), null);
  assert.equal(ask({ direction: "없는방면", day: "weekday" }), null);
});

test("H1, H2 — an unknown line or direction falls back to the earliest last train", () => {
  const ask = (o) =>
    lastTrainFor(table, { station: "station_6039313054", day: "weekday", ...o });
  // Line 5 runs both ways: 23:49 one side, 00:12 the other. After midnight is
  // later in the service day, so the earliest train to leave for is 23:49.
  assert.equal(ask({ line: 5 }), "23:49");
  // With no line either, every line at the station is a candidate.
  assert.equal(ask({}), "23:10");
  // Knowing the direction still pins the exact train.
  assert.equal(ask({ line: 5, direction: "하남검단산" }), "00:12");
  // A station with nothing on this timetable yields nothing.
  assert.equal(lastTrainFor(table, { station: "없는역", day: "weekday" }), null);
});

test("H1, H2 — trains after midnight are not mistaken for the earliest", () => {
  const nightly = {
    ...table,
    trains: [
      { station: "s", line: 1, direction: "가", day: "weekday", destination: "끝", time: "00:30" },
      { station: "s", line: 1, direction: "나", day: "weekday", destination: "끝", time: "00:12" },
    ],
  };
  assert.equal(lastTrainFor(nightly, { station: "s", day: "weekday" }), "00:12");
});

test("J1, J2 — a given departure wins, and without one the last train becomes the deadline", () => {
  assert.deepEqual(resolveDeadline({ time: "22:45" }), {
    minutes: minutesOf("22:45"),
    source: "given",
  });
  assert.deepEqual(resolveDeadline({ lastTrain: "23:49" }), {
    minutes: minutesOf("23:49"),
    source: "lasttrain",
  });
  // A ticket time the visitor typed is more specific than the last train.
  assert.equal(
    resolveDeadline({ time: "22:45", lastTrain: "23:49" }).source,
    "given",
  );
  // Neither known means no answer, rather than a guessed one.
  assert.equal(resolveDeadline({}), null);
});

test("J3 — a show that ends after the last train reports the shortfall", () => {
  const ends = minutesOf("21:00");
  const comfortable = leaveBy({
    deadline: minutesOf("22:00"),
    homeMinutes: 20,
    route,
    endsAt: ends,
  });
  assert.equal(clockOf(comfortable.leaveAt), "21:14");
  assert.equal(comfortable.missed, false);

  const tooLate = leaveBy({
    deadline: minutesOf("21:30"),
    homeMinutes: 40,
    route,
    endsAt: ends,
  });
  assert.equal(tooLate.missed, true);
  assert.ok(tooLate.slack < 0);
});

test("J6 — walking out after the park closes to pedestrians is flagged", () => {
  const ends = minutesOf("21:00");
  assert.equal(PARK_WALK_CLOSES, "22:00");
  // Leaving at 21:54 reaches the exit at 22:15, after the gates close.
  const late = leaveBy({
    deadline: minutesOf("23:00"),
    homeMinutes: 40,
    route,
    endsAt: ends,
  });
  assert.equal(clockOf(late.leaveAt), "21:54");
  assert.equal(late.afterParkCloses, true);
  // Reaching the exit at 21:35 is inside opening hours.
  const early = leaveBy({
    deadline: minutesOf("22:00"),
    homeMinutes: 20,
    route,
    endsAt: ends,
  });
  assert.equal(early.afterParkCloses, false);
});

test("J7 — a malformed or duplicated last train snapshot is rejected, not shipped", () => {
  assert.deepEqual(validateLastTrains(table), table);
  assert.doesNotThrow(() =>
    validateLastTrains({
      ...table,
      trains: [
        table.trains[0],
        { ...table.trains[0], destination: "여의도", time: "23:40" },
      ],
    }),
  );
  const broken = (extra) => () =>
    validateLastTrains({ ...table, trains: [...table.trains, ...extra] });
  // A duplicate would make the answer depend on row order.
  assert.throws(broken([table.trains[0]]), /중복/);
  assert.throws(
    broken([{ ...table.trains[0], direction: "오류", time: "25:70" }]),
    /시각/,
  );
  assert.throws(
    broken([{ ...table.trains[0], direction: "오류", day: "monday" }]),
    /요일/,
  );
  assert.throws(broken([{ station: "station_6039313054", line: 5 }]), /필수/);
});

test("the generated destination snapshot passes the same browser boundary validation", () => {
  const snapshot = JSON.parse(readFileSync("public/data/lasttrain.json"));
  assert.equal(validateLastTrains(snapshot).trains.length, 411);
});

test("a terminal needs crossing, so a train deadline pulls the departure earlier", () => {
  const ask = (terminalBuffer) =>
    leaveBy({
      deadline: minutesOf("23:00"),
      homeMinutes: 20,
      route,
      endsAt: minutesOf("21:00"),
      terminalBuffer,
    }).leaveAt;
  assert.ok(TERMINAL_BUFFER > 0, "터미널 여유는 0이어서는 안 된다");
  // Concourse, gate and platform are not free: the same train means leaving
  // the seat exactly that many minutes sooner.
  assert.equal(ask(0) - ask(TERMINAL_BUFFER), TERMINAL_BUFFER);
  assert.equal(clockOf(ask(TERMINAL_BUFFER)), "22:07");
  // A subway deadline is the train leaving the platform they stand on.
  assert.equal(clockOf(ask(0)), "22:14");
});

test("the end time is derived only when the feed pins this date's showtime", () => {
  const ends = (time, duration, date) => showEndsAt({ time, duration }, date);
  // A month and day in the text wins: pick the showtime that names this date.
  assert.equal(
    ends(
      "2026년 10월 24일 토요일 오후 6시 2026년 10월 25일 일요일 오후 5시",
      "150분 (인터미션 15분 포함)",
      "2026-10-25",
    ),
    "19:30",
  );
  assert.equal(
    ends("2026년 11월 7일(토) 18:00 / 2026년 11월 8일(금) 17:00", "150분", "2026-11-07"),
    "20:30",
  );
  assert.equal(
    ends("11월 7일(토) 16시 / 11월 8일(일) 16시", "120분 (인터미션 20분 포함)", "2026-11-08"),
    "18:00",
  );
  // With only weekdays, the day of the chosen date picks the showtime.
  assert.equal(ends("토 오후 6시 / 일 오후 5시", "120분", "2026-11-29"), "19:00");
  assert.equal(
    ends("금 오후 7시 28분 / 토 오후 5시 / 일 오후 4시", "총 130분", "2026-11-27"),
    "21:38",
  );
  assert.equal(ends("11월 13일 금 7PM(KST) 11월 14일 토 6PM(KST)", "120분", "2026-11-14"),
    "20:00");

  // Nothing is invented. No duration, no showtime for this day, or two
  // showtimes on the same day all leave the visitor's own entry alone.
  assert.equal(ends("토 오후 6시 / 일 오후 5시", "", "2026-11-29"), null);
  assert.equal(ends("토 오후 6시 / 일 오후 5시", "120분", "2026-11-27"), null);
  assert.equal(ends("토 15시, 19시 / 일 14시", "120분", "2026-11-28"), null);
  assert.equal(ends("", "120분", "2026-11-28"), null);
});

test("start times are read from every shape the feed writes them in", () => {
  const on = (time, date) => showtimesOn({ time }, date).map(clockOf);
  // A run of weekdays shares the clock after it; two clocks on one day are both kept.
  const magic = "수목금 19시 30분 / 토 15시, 19시 / 일 14시 (일자별 공연 시간 변동 있으며)";
  assert.deepEqual(on(magic, "2026-12-02"), ["19:30"]);
  assert.deepEqual(on(magic, "2026-11-28"), ["15:00", "19:00"]);
  assert.deepEqual(on(magic, "2026-11-29"), ["14:00"]);
  assert.deepEqual(on(magic, "2026-12-01"), []);
  // A date range followed by weekday clocks answers by weekday, not by date.
  const range = "2026년 11월 14일(토) ~ 11월 15(일)   토 오후 6시 / 일 오후 4시";
  assert.deepEqual(on(range, "2026-11-14"), ["18:00"]);
  assert.deepEqual(on(range, "2026-11-15"), ["16:00"]);
  // "6시" with no 오후 is still an evening show, and "토요일" is not a Sunday.
  assert.deepEqual(on("2026년 12월 12일(토) 6시 / 2026년 12월 13() 5시", "2026-12-13"), ["17:00"]);
  assert.deepEqual(on("2026년 10월 25일 일요일 오후 5시", "2026-10-25"), ["17:00"]);
  // A mistyped month falls back to the weekday that follows it.
  assert.deepEqual(
    on("11월 13일 금 7PM(KST) 11월 14일 토 6PM(KST) 1월 15일 일 5PM(KST)", "2026-11-15"),
    ["17:00"],
  );
  assert.deepEqual(
    on("2026년 12월 31일(목) 9:00:00PM(KST) 2027년 1월 1일(금) 07:00:00PM(KST)", "2027-01-01"),
    ["19:00"],
  );
});

test("the evening assumption preserves 24-hour morning showtimes", () => {
  const date = "2026-11-28";
  const on = (time) => showtimesOn({ time: `11월 28일 ${time}` }, date).map(clockOf);

  assert.deepEqual(on("09:00"), ["09:00"]);
  assert.deepEqual(on("9:00"), ["09:00"]);
  assert.deepEqual(on("09시"), ["09:00"]);
  assert.deepEqual(on("09시 30분"), ["09:30"]);
  assert.deepEqual(on("오후 09시"), ["21:00"]);
  assert.deepEqual(on("6시"), ["18:00"]);
  assert.equal(showEndsAt({ time: "11월 28일 09:00", duration: "120분" }, date), "11:00");
});

test("a run lists only the dates it names a showtime for", () => {
  const dates = showDates({
    time: "수목금 19시 30분 / 토 15시, 19시 / 일 14시",
    start: "2026-11-28",
    end: "2026-12-02",
  }).map((d) => d.date + " " + d.starts.map(clockOf).join(","));
  assert.deepEqual(dates, ["2026-11-28 15:00,19:00", "2026-11-29 14:00", "2026-12-02 19:30"]);
  assert.equal(runMinutes({ duration: "약 120분 (인터미션 20분)" }), 120);
  assert.equal(runMinutes({ duration: "" }), null);
});

test("a ride that doubles back through a station we could have walked to is dropped", () => {
  const read = (plan) => plan;
  // Walking 1498 m to 한성백제 to ride one stop back to 올림픽공원 and board the
  // very train the 올림픽공원 plan boards is not an alternative, it is a detour.
  const plans = [
    { station: "올림픽공원", stops: ["올림픽공원", "군자"] },
    { station: "몽촌토성", stops: ["몽촌토성", "천호", "군자"] },
    { station: "한성백제", stops: ["한성백제", "올림픽공원", "군자"] },
  ];
  assert.deepEqual(
    withoutBacktracks(plans, read).map((plan) => plan.station),
    ["올림픽공원", "몽촌토성"],
  );
  // Order decides: only a plan already kept can rule another one out.
  assert.deepEqual(
    withoutBacktracks([plans[2], plans[0]], read).map((plan) => plan.station),
    ["한성백제", "올림픽공원"],
  );
  // A journey with no legs measured cannot be judged a detour.
  assert.deepEqual(
    withoutBacktracks([plans[0], { station: "한성백제", stops: [] }], read)
      .map((plan) => plan.station),
    ["올림픽공원", "한성백제"],
  );
});
