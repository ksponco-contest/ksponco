import test from "node:test";
import assert from "node:assert/strict";
import {
  parseCitydata,
  parseDashboard,
  parsePrediction,
} from "../../src/server/park/crowd.ts";

// 2026-11-30 실제 응답에서 필요한 칸만 줄였다.
const citydata = {
  "SeoulRtd.citydata_ppltn": [
    {
      AREA_NM: "올림픽공원",
      AREA_CONGEST_LVL: "여유",
      AREA_PPLTN_MIN: "7500",
      AREA_PPLTN_MAX: "8000",
      RESNT_PPLTN_RATE: "18.7",
      NON_RESNT_PPLTN_RATE: "81.3",
      PPLTN_TIME: "2026-11-30 18:40",
    },
  ],
};

test("서울시 공식 API에서 인구 범위·단계·비주민 비율을 읽는다", () => {
  const e = parseCitydata(citydata);
  assert.equal(e.value, "여유");
  assert.equal(e.populationMin, 7500);
  assert.equal(e.populationMax, 8000);
  assert.equal(e.visitorShare, 0.813);
  assert.equal(e.observedAt, "2026-11-30T18:40:00+09:00");
});

test("서울시 공식 API 형식이 다르거나 오류 응답이면 예외", () => {
  assert.throws(() => parseCitydata({ RESULT: { "RESULT.CODE": "INFO-100" } }));
  const bad = structuredClone(citydata);
  bad["SeoulRtd.citydata_ppltn"][0].AREA_CONGEST_LVL = "알수없음";
  assert.throws(() => parseCitydata(bad));
  const noRate = structuredClone(citydata);
  delete noRate["SeoulRtd.citydata_ppltn"][0].NON_RESNT_PPLTN_RATE;
  assert.equal(parseCitydata(noRate).visitorShare, undefined);
});

test("키가 없을 때 쓰는 대시보드 응답도 현재 칸을 읽는다", () => {
  const e = parseDashboard([
    {
      hotspot_nm: "올림픽공원",
      time_cd: "17시|18시|현재|20시",
      congestion_label_list: "여유|여유|보통|여유",
      people_interval: "8/000~8/500명|8/000~8/500명|7/500~8/000명|8/000~8/500명",
    },
  ]);
  assert.deepEqual([e.value, e.populationMin, e.populationMax], ["보통", 7500, 8000]);
});

test("공단 예측은 % 대신 지금 이후 예상 인원이 가장 많은 시간을 고른다", () => {
  const e = parsePrediction({
    hours: [
      { hour: 10, predictedVisitor: 5274, congestionPercent: 30.7 },
      { hour: 19, predictedVisitor: 4938, congestionPercent: 92.6 },
      { hour: 20, predictedVisitor: 3538, congestionPercent: 86.9 },
    ],
  });
  assert.equal(e.peakHour, 10);
  assert.equal(e.peakVisitors, 5274);
  assert.equal(parsePrediction({ available: false }), null);
  // 지난 시간은 빼고 지금 이후에서 고른다.
  const later = parsePrediction(
    { hours: [{ hour: 10, predictedVisitor: 5274 }, { hour: 19, predictedVisitor: 4938 }, { hour: 20, predictedVisitor: 3538 }] },
    19,
  );
  assert.equal(later.peakHour, 19);
  assert.equal(parsePrediction({ hours: [{ hour: 10, predictedVisitor: 1 }] }, 23), null);
});
