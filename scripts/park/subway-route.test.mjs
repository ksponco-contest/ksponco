import test from "node:test";
import assert from "node:assert/strict";
import {
  findLatestSubwayPath,
  parseSubwayPath,
} from "../../src/server/park/subway.ts";

const body = (departAt, arriveAt, train = "5694") => ({
  totalReqHr: 2450,
  trsitNmtm: 1,
  trfstnNms: [
    { stnNm: "동대문역사문화공원", dptreLineNm: "5호선", arvlLineNm: "4호선" },
  ],
  paths: [
    {
      dptreStn: { stnNm: "올림픽공원", lineNm: "5호선" },
      arvlStn: { stnNm: "둔촌동", lineNm: "5호선" },
      upbdnbSe: "상행",
      trainno: train,
      trainDptreTm: departAt,
      trainArvlTm: "00:09:20",
      trsitYn: "N",
    },
    {
      dptreStn: { stnNm: "동대문역사문화공원", lineNm: "4호선" },
      arvlStn: { stnNm: "서울역", lineNm: "4호선" },
      upbdnbSe: "하행",
      trainno: "S4219",
      trainDptreTm: "00:34:30",
      trainArvlTm: arriveAt,
      trsitYn: "N",
    },
  ],
});

test("the official route response keeps the real departure, arrival and transfer", () => {
  assert.deepEqual(parseSubwayPath(body("00:01:10", "00:41:30")), {
    departAt: "00:01",
    arriveAt: "00:41",
    minutes: 40.8,
    transfers: ["동대문역사문화공원"],
    legs: [
      { from: "올림픽공원", to: "둔촌동", line: "5호선", direction: "상행", train: "5694", departAt: "00:01", arriveAt: "00:09" },
      { from: "동대문역사문화공원", to: "서울역", line: "4호선", direction: "하행", train: "S4219", departAt: "00:34", arriveAt: "00:41" },
    ],
  });
});

test("stops the operator leaves without an arrival time still belong to the ride", () => {
  // The live response fills trainArvlTm on only some rows. Dropping the rest
  // loses the stations the journey actually starts from.
  const station = (stnNm) => ({ stnNm, lineNm: "9호선" });
  const hop = (from, to, departAt, arriveAt) => ({
    dptreStn: station(from),
    arvlStn: station(to),
    trainno: "E9667",
    upbdnbSe: "하행",
    trainDptreTm: departAt,
    trainArvlTm: arriveAt,
  });
  const path = parseSubwayPath({
    totalReqHr: 1100,
    trfstnNms: [],
    paths: [
      hop("올림픽공원", "한성백제", "21:37:25", null),
      hop("한성백제", "송파나루", "21:38:33", null),
      hop("송파나루", "고속터미널", "21:39:41", "21:55:10"),
    ],
  });
  assert.equal(path.legs.length, 1);
  assert.equal(path.legs[0].from, "올림픽공원");
  assert.equal(path.legs[0].to, "고속터미널");
  assert.equal(path.departAt, "21:37");
  assert.equal(path.arriveAt, "21:55");
});

test("the search finds the latest route without walking the whole evening", () => {
  // The upstream answers with the earliest journey departing at or after the
  // time asked for, so "is there still a way home at T" only gets harder as T
  // grows. A descent minute by minute would cost dozens of calls; the boundary
  // can be cornered instead.
  const at = (url) => {
    const [, h, m] = url.match(/(\d{2}):(\d{2}):\d{2}/);
    return Number(h) * 60 + Number(m);
  };
  const seen = [];
  const serve = (lastDeparture) => async (url) => {
    const decoded = decodeURIComponent(url);
    seen.push(decoded);
    const asked = at(decoded);
    const found = asked <= lastDeparture;
    return {
      ok: true,
      json: async () => ({
        header: { resultCode: "00" },
        body: found
          ? body(`${String(Math.floor(lastDeparture / 60)).padStart(2, "0")}:${String(lastDeparture % 60).padStart(2, "0")}:00`, "23:40:00")
          : { paths: [] },
      }),
    };
  };
  const search = (lastDeparture) =>
    findLatestSubwayPath(
      "secret",
      { from: "올림픽공원", to: "서울역", date: "2026-11-27" },
      serve(lastDeparture),
    );
  return search(22 * 60 + 50)
    .then((route) => {
      assert.equal(route.departAt, "22:50");
      assert.ok(!JSON.stringify(route).includes("secret"));
      // Twenty-eight calls per origin is three times the daily quota away from
      // being usable; cornering the boundary has to stay in single figures.
      assert.ok(seen.length <= 9, `상류 호출 ${seen.length}회`);
      seen.length = 0;
      // Halving the evening must not overshoot a service that runs to the end.
      return search(23 * 60 + 55);
    })
    .then((route) => {
      assert.equal(route.departAt, "23:55");
      assert.ok(seen.length <= 9, `상류 호출 ${seen.length}회`);
    });
});

test("a destination with no night service at all gives up quickly", () => {
  const seen = [];
  const fetcher = async (url) => {
    seen.push(url);
    return {
      ok: true,
      json: async () => ({ header: { resultCode: "00" }, body: { paths: [] } }),
    };
  };
  return findLatestSubwayPath(
    "secret",
    { from: "올림픽공원", to: "없는역", date: "2026-11-27" },
    fetcher,
  ).then((route) => {
    assert.equal(route, null);
    assert.ok(seen.length <= 9, `상류 호출 ${seen.length}회`);
  });
});
