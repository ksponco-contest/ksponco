import test from "node:test";
import assert from "node:assert/strict";
import { lastTrainTo, normalizeApiTime } from "./lasttrain-api.mjs";

test("서울 API의 24시대와 초를 안전한 HH:mm으로 줄인다", () => {
  assert.equal(normalizeApiTime("24:58:00"), "00:58");
  assert.equal(normalizeApiTime("23:49:40"), "23:49");
});

test("목적역에 닿는 열차 중 가장 늦은 편을 고른다", () => {
  const rows = [
    { SUBWAYENAME: "왕십리", LEFTTIME: "24:38:10" },
    { SUBWAYENAME: "왕십리", LEFTTIME: "23:10:00" },
    { SUBWAYENAME: "여의도", LEFTTIME: "24:22:40" },
    { SUBWAYENAME: "화곡", LEFTTIME: "22:41:00" },
    { SUBWAYENAME: "방화", LEFTTIME: "24:07:50" },
    { SUBWAYENAME: "방화", LEFTTIME: "05:40:10" },
  ];
  const stops = ["올림픽공원", "강동", "여의도", "화곡", "방화"];
  assert.equal(lastTrainTo(rows, stops, "강동"), "00:22");
  assert.equal(lastTrainTo(rows, stops, "여의도"), "00:22");
  assert.equal(lastTrainTo(rows, stops, "방화"), "00:07");
  assert.throws(() => lastTrainTo(rows, stops, "없는역"), /목적역/);
});
