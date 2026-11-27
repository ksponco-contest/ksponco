// Rides from the park's own stations to the stations people leave Seoul from,
// timed with the operator's own figures rather than a guess. Running the file
// writes the snapshot; importing it exposes the maths for tests.
//
// The distance files stop at line 8 and leave out the time a train stands at
// each platform, so rides are measured against the operator's own journey
// planner and fall back to the files only when no key is configured.
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { loadEnvFile } from "node:process";
import { parseSubwayPath } from "../../src/server/park/subway.ts";

const SEGMENTS = "data/subway/서울교통공사 역간거리 및 소요시간_240810.csv";
const TRANSFERS = "data/subway/서울교통공사_환승역거리 소요시간 정보_20260831.csv";
const SAMPLE_DATE = "2026-11-28";
const SOURCE =
  "서울교통공사 최단경로이동정보 · 역간거리 및 소요시간 · 환승역거리 소요시간 정보";

/** Stations inside the park's reach, as named in the operator's files. */
export const PARK_STATIONS = ["올림픽공원", "몽촌토성", "한성백제"];

export const DIRECT_SERVICES = [
  { station: "올림픽공원", line: 5, direction: "상행·내선", pathEnd: "방화", apiEnd: "방화" },
  { station: "올림픽공원", line: 5, direction: "하행·외선", pathEnd: "마천", apiEnd: "마천" },
  { station: "올림픽공원", line: 9, direction: "상행·내선", pathEnd: "중앙보훈병원", apiEnd: "중앙보훈병원" },
  { station: "올림픽공원", line: 9, direction: "하행·외선", pathEnd: "개화", apiEnd: "개화" },
  { station: "몽촌토성", line: 8, direction: "상행·내선", pathEnd: "암사역사공원", apiEnd: "별내" },
  { station: "몽촌토성", line: 8, direction: "하행·외선", pathEnd: "모란", apiEnd: "모란" },
  { station: "한성백제", line: 9, direction: "상행·내선", pathEnd: "중앙보훈병원", apiEnd: "중앙보훈병원" },
  { station: "한성백제", line: 9, direction: "하행·외선", pathEnd: "개화", apiEnd: "개화" },
];

/**
 * Where people leave the city from. The terminal names were checked against
 * the terminals' own listings; the station column is what these files call it.
 */
export const TERMINALS = [
  { id: "seoul", station: "서울역", label: "서울역", kind: "train" },
  { id: "suseo", station: "수서", label: "수서역", kind: "train" },
  { id: "cheongnyangni", station: "청량리", label: "청량리역", kind: "train" },
  {
    id: "express",
    station: "고속터미널",
    label: "고속터미널역",
    note: "서울고속버스터미널 · 센트럴시티",
    kind: "bus",
  },
  {
    id: "dongseoul",
    station: "강변",
    label: "강변역",
    note: "동서울터미널",
    kind: "bus",
  },
  { id: "nambu", station: "남부터미널", label: "남부터미널역", kind: "bus" },
];

/**
 * Minutes spent waiting for the train on the far platform. The operator's
 * transfer figures time the walk between platforms at 1.2 m/s and stop there,
 * so without this the search treats a change as nearly free and hops between
 * lines to save seconds. Late in the evening the wait is the larger half.
 * ponytail: an estimate, not a measurement — the headway data would replace it.
 */
export const TRANSFER_WAIT = 5;

/** The files write durations as minutes and seconds: "02:13" is 2m 13s. */
export function durationMinutes(clock) {
  const [m, s] = clock.split(":").map(Number);
  return m + s / 60;
}

// The exports are encoded for Korean Windows rather than UTF-8.
function parse(path) {
  const text = new TextDecoder("euc-kr").decode(readFileSync(path));
  const [head, ...body] = text.trim().split(/\r?\n/);
  const keys = head.split(",").map((k) => k.trim());
  return body.map((line) =>
    Object.fromEntries(line.split(",").map((v, i) => [keys[i], v.trim()])),
  );
}

/** Each row is a station and the time to reach it from the previous one. */
export function readSegments(path = SEGMENTS) {
  return parse(path).map((r) => ({
    line: Number(r["호선"]),
    station: r["역명"],
    minutes: durationMinutes(r["소요시간"]),
  }));
}

/** Line 9 publishes distance but not time, so its local ride is estimated. */
export function readLine9() {
  const name = readdirSync("data/subway").find(
    (file) => file.includes("9") && file.toLowerCase().endsWith(".csv"),
  );
  if (!name) return [];
  const rows = parse("data/subway/" + name).map((r) => ({
    station: r["역명"].replace(/\(.+\)/, ""),
    distance: Number(r["역간거리"]),
  }));
  // shortcut: line 9 has no time column; 30 km/h is used only for a displayed
  // estimate, never to choose its last train. Replace when official times land.
  return rows.map((row, index) => ({
    line: 9,
    station: row.station,
    minutes: index ? rows[index - 1].distance * 2 : 0,
  }));
}

/** Only changes between lines these files cover can be timed. */
export function readTransfers(path = TRANSFERS) {
  return parse(path)
    .map((r) => ({
      line: Number(r["호선"]),
      station: r["환승역명"],
      to: Number(r["환승노선"].replace("호선", "")),
      minutes: durationMinutes(r["환승소요시간"]),
    }))
    .filter((t) => Number.isFinite(t.to));
}

/**
 * The operator's own journey planner, which unlike the distance files covers
 * line 9 and counts the time a train stands at each platform. Called once at
 * build time so no visitor request ever waits on it.
 */
export async function measureRide(key, from, to, when, fetcher = fetch) {
  const values = [from, to, when, "duration", "", "", "Y"]
    .map(encodeURIComponent)
    .join("/");
  const response = await fetcher(
    `http://openapi.seoul.go.kr:8088/${encodeURIComponent(key)}/json/getShtrmPath/1/200/${values}`,
    { signal: AbortSignal.timeout(20000) },
  );
  if (!response.ok) throw Error(`경로 API HTTP ${response.status}`);
  const data = await response.json();
  if (data.header?.resultCode !== "00")
    throw Error(`경로 API 오류 ${data.header?.resultCode ?? "응답 없음"}`);
  const path = parseSubwayPath(data.body);
  if (!path) return null;
  // The journey we show is the one we must count. The API's own total differs
  // from the span of the legs it returns, and quoting one while drawing the
  // other would tell a visitor they arrive a minute after their train leaves.
  const span = (clock) => {
    const [h, m] = clock.split(":").map(Number);
    return h * 60 + m;
  };
  const first = span(path.legs[0].departAt);
  const last = span(path.legs.at(-1).arriveAt);
  return path
    ? {
        minutes: last >= first ? last - first : last + 1440 - first,
        transfers: path.transfers.length,
        transferStations: path.transfers,
        legs: path.legs,
        via: "api",
      }
    : null;
}

const node = (line, station) => line + "|" + station;

/**
 * Riding joins neighbours on a line; changing joins two lines at one station.
 * A station served by two lines stays split unless the operator records a
 * change there, so the network never invents one.
 */
export function buildNetwork(
  segments,
  transfers,
  { transferWait = TRANSFER_WAIT } = {},
) {
  const edges = new Map();
  const touch = (key) => edges.set(key, edges.get(key) ?? []);
  const link = (a, b, minutes, kind = "ride") => {
    edges.set(a, [...(edges.get(a) ?? []), { to: b, minutes, kind }]);
    edges.set(b, [...(edges.get(b) ?? []), { to: a, minutes, kind }]);
  };
  let previous = null;
  for (const s of segments) {
    const key = node(s.line, s.station);
    touch(key);
    if (previous?.line === s.line) {
      if (s.line === 5 && previous.station === "하남검단산" && s.station === "둔촌동")
        link(node(5, "강동"), key, s.minutes);
      else link(node(previous.line, previous.station), key, s.minutes);
    }
    previous = s;
  }
  for (const t of transfers) {
    const [a, b] = [node(t.line, t.station), node(t.to, t.station)];
    if (edges.has(a) && edges.has(b))
      link(a, b, t.minutes + transferWait, "transfer");
  }
  return edges;
}

function directPath(edges, { station, line, pathEnd }) {
  const start = node(line, station), end = node(line, pathEnd);
  if (!edges.has(start) || !edges.has(end)) return [];
  const queue = [start], came = new Map([[start, null]]);
  while (queue.length) {
    const current = queue.shift();
    if (current === end) break;
    for (const edge of edges.get(current) ?? [])
      if (
        edge.kind === "ride" &&
        lineOf(edge.to) === String(line) &&
        !came.has(edge.to)
      ) {
        came.set(edge.to, { from: current, minutes: edge.minutes });
        queue.push(edge.to);
      }
  }
  if (!came.has(end)) return [];
  const path = [];
  for (let key = end; came.get(key); key = came.get(key).from)
    path.push({ key, minutes: came.get(key).minutes });
  return path.reverse();
}

/** Direct destinations whose last train can be proven from the official rows. */
export function directJourneys(edges) {
  return DIRECT_SERVICES.flatMap((service) => {
    let minutes = 0;
    return directPath(edges, service).map((step) => {
      minutes += step.minutes;
      return {
        station: service.station,
        destination: step.key.slice(step.key.indexOf("|") + 1),
        minutes: Math.round(minutes * 10) / 10,
        transfers: 0,
        line: service.line,
        direction: service.direction,
      };
    });
  });
}

const lineOf = (key) => key.slice(0, key.indexOf("|"));

/**
 * Shortest ride between two stations, over whichever lines serve them, with
 * the number of changes it makes. The count matters because these files time
 * the walk between platforms but not the wait for the train on the other side,
 * and at night that wait is the larger of the two.
 */
export function travelMinutes(edges, from, to) {
  const starts = [...edges.keys()].filter((k) => k.endsWith("|" + from));
  const ends = new Set([...edges.keys()].filter((k) => k.endsWith("|" + to)));
  if (!starts.length || !ends.size) return null;
  // ponytail: a few hundred nodes, so the frontier is scanned rather than
  // heaped. Swap in a priority queue if this ever grows a real timetable.
  const best = new Map(starts.map((k) => [k, 0]));
  const came = new Map();
  const settled = new Set();
  for (;;) {
    let current = null;
    for (const [key, cost] of best)
      if (!settled.has(key) && (current === null || cost < best.get(current)))
        current = key;
    if (current === null) return null;
    if (ends.has(current)) {
      let transfers = 0;
      for (let key = current; came.has(key); key = came.get(key))
        if (lineOf(key) !== lineOf(came.get(key))) transfers++;
      return { minutes: Math.round(best.get(current) * 10) / 10, transfers };
    }
    settled.add(current);
    for (const edge of edges.get(current) ?? []) {
      const cost = best.get(current) + edge.minutes;
      if (cost < (best.get(edge.to) ?? Infinity)) {
        best.set(edge.to, cost);
        came.set(edge.to, current);
      }
    }
  }
}

if (import.meta.filename === process.argv[1]) {
  const segments = readSegments(), transfers = readTransfers();
  const edges = buildNetwork(segments, transfers);
  if (existsSync(".env")) loadEnvFile(".env");
  const key = process.env.SUBWAY_KEY || process.env.SEOUL_OPEN_API_KEY;
  // A late evening sample: what matters is the shape of the journey, not which
  // individual train is caught.
  const when = `${SAMPLE_DATE} 21:30:00`;
  const rides = [];
  let measured = 0;
  for (const station of PARK_STATIONS)
    for (const terminal of TERMINALS) {
      let ride = key
        ? await measureRide(key, station, terminal.station, when).catch(
            (error) => {
              console.warn(`  ${station} → ${terminal.station}: ${error.message}`);
              return null;
            },
          )
        : null;
      if (ride) measured++;
      else {
        const estimate = travelMinutes(edges, station, terminal.station);
        ride = estimate ? { ...estimate, legs: [], via: "estimate" } : null;
      }
      if (ride) rides.push({ station, terminal: terminal.id, ...ride });
    }
  const allSegments = [...segments, ...readLine9()];
  const journeys = directJourneys(buildNetwork(allSegments, transfers));
  writeFileSync(
    "public/data/transit.json",
    JSON.stringify({
      source: SOURCE,
      checkedAt: new Date().toISOString(),
      terminals: TERMINALS,
      rides,
      stations: [...new Set(allSegments.map((row) => row.station))].sort(),
      journeys,
    }),
  );
  console.log(
    `transit.json: ${rides.length}/${PARK_STATIONS.length * TERMINALS.length} rides` +
      ` (공식 시간표 ${measured} · 거리 추정 ${rides.length - measured})`,
  );
}
