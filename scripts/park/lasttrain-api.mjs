// Fetches a small, checked snapshot at build time. The key never reaches the
// browser or the generated JSON.
import { existsSync, renameSync, writeFileSync } from "node:fs";
import { loadEnvFile } from "node:process";
import {
  buildNetwork,
  directJourneys,
  readLine9,
  readSegments,
  readTransfers,
  DIRECT_SERVICES,
} from "./transit.mjs";

const SERVICE = "SearchLastTrainTimeByIDService";
const OUTPUT = "public/data/lasttrain.json";
const DAYS = [
  ["weekday", "1"],
  ["saturday", "2"],
  ["holiday", "3"],
];
const DIRECTIONS = [
  ["상행·내선", "1"],
  ["하행·외선", "2"],
];

// One physical station may have a different operator code on each line.
export const STATIONS = [
  {
    station: "station_6039313054",
    name: "올림픽공원",
    line: 5,
    code: "2556",
  },
  {
    station: "station_6039313054",
    name: "올림픽공원",
    line: 9,
    code: "4136",
  },
  {
    station: "station_6094326941",
    name: "몽촌토성",
    line: 8,
    code: "2814",
  },
  {
    station: "station_6102706380",
    name: "한성백제",
    line: 9,
    code: "4135",
  },
];

const serviceMinutes = (clock) => {
  const [h, m, s = 0] = clock.split(":").map(Number);
  return h * 60 + m + s / 60;
};

/** Seoul writes after-midnight service as 24:xx and includes seconds. */
export function normalizeApiTime(clock) {
  const minutes = Math.floor(serviceMinutes(clock));
  const h = Math.floor(minutes / 60) % 24;
  return `${String(h).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

/** Latest departure whose terminus is at or beyond the requested direct stop. */
export function lastTrainTo(rows, stops, destination) {
  const destinationIndex = stops.indexOf(destination);
  if (destinationIndex < 1) throw Error(`목적역 ${destination}을 찾지 못했습니다.`);
  const candidates = rows.filter(
    (row) => stops.indexOf(row.SUBWAYENAME) >= destinationIndex,
  );
  const row = candidates.reduce(
    (latest, current) =>
      !latest || serviceMinutes(current.LEFTTIME) > serviceMinutes(latest.LEFTTIME)
        ? current
        : latest,
    null,
  );
  if (!row) throw Error(`목적역 ${destination} 막차가 없습니다.`);
  return normalizeApiTime(row.LEFTTIME);
}

export async function fetchLastTrains(key, fetcher = fetch) {
  const trains = [];
  let workDate = "";
  const journeys = directJourneys(
    buildNetwork(
      [...readSegments(), ...readLine9()],
      readTransfers(),
    ),
  );
  for (const place of STATIONS)
    for (const [day, dayCode] of DAYS)
      for (const [direction, directionCode] of DIRECTIONS) {
        // Official endpoint only serves HTTP on port 8088. This runs locally;
        // never move the call into client code or expose the key in its output.
        const url = `http://openapi.seoul.go.kr:8088/${encodeURIComponent(key)}/json/${SERVICE}/1/1000/${place.code}/${dayCode}/${directionCode}/`;
        const response = await fetcher(url);
        if (!response.ok) throw Error(`막차 API HTTP ${response.status}`);
        const body = (await response.json())[SERVICE];
        if (body?.RESULT?.CODE !== "INFO-000" || !body.row?.length)
          throw Error(`막차 API 오류: ${body?.RESULT?.CODE ?? "응답 없음"}`);
        if (body.row.some((r) => r.STATION_CD !== place.code))
          throw Error(`막차 API 역코드가 일치하지 않습니다: ${place.name}`);
        workDate = body.row[0].WORK_DTTM || workDate;
        const service = DIRECT_SERVICES.find(
          (item) =>
            item.station === place.name &&
            item.line === place.line &&
            item.direction === direction,
        );
        const destinations = journeys.filter(
          (item) =>
            item.station === place.name &&
            item.line === place.line &&
            item.direction === direction,
        );
        const stops = [place.name, ...destinations.map((item) => item.destination)];
        if (service && !stops.includes(service.apiEnd)) stops.push(service.apiEnd);
        for (const destination of destinations)
          trains.push({
            station: place.station,
            line: place.line,
            direction,
            day,
            destination: destination.destination,
            time: lastTrainTo(body.row, stops, destination.destination),
          });
      }
  return {
    source: "서울 열린데이터광장 OA-109 역코드별 지하철 막차시간표",
    checkedAt: workDate || new Date().toISOString(),
    trains,
  };
}

if (import.meta.filename === process.argv[1]) {
  if (existsSync(".env")) loadEnvFile(".env");
  const key = process.env.SUBWAY_KEY || process.env.SEOUL_OPEN_API_KEY;
  if (!key) throw Error("SUBWAY_KEY 또는 SEOUL_OPEN_API_KEY가 필요합니다.");
  const table = await fetchLastTrains(key);
  const temp = OUTPUT + ".tmp";
  writeFileSync(temp, JSON.stringify(table));
  renameSync(temp, OUTPUT);
  console.log(`lasttrain.json: ${table.trains.length} cutoffs`);
}
