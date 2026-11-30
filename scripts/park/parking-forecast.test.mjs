import test from "node:test";
import assert from "node:assert/strict";
import { parseCapacity, parseDates, parseDay } from "../../src/server/park/parking-forecast.ts";

// 2026-11-30 공단 화면을 줄였다. 주석 속 예시 행은 읽으면 안 된다.
const html = `
<select name="selectdate"><option value="2026-12-05" selected>2026-12-05 (토요일)</option><option value="2026-12-06" >2026-12-06 (일요일)</option></select>
<h4 class="title_h3">실시간 주차대수(동2문·남2문·북2문): <strong class="point2">1,639 대</strong> 주차 중 / 2,200대 가능</h4>
<table><thead><tr><th>공연제목</th></tr>
<tr>
  <td>[서울] 2026 이승철 40주년 콘서트</td>
  <td>16:00 ~ 18:00</td>
  <td>KSPO DOME</td>
  <td>120</td>
</tr>
</thead>
<!-- tbody><tr><td>산타와 빈양말</td><td>14:00~15:00</td><td>체조경기장</td><td>120분</td></tr></tbody -->
</table>
<table class="parking_prediction"><tbody>
<tr><th>2026-12-05&nbsp;&nbsp;&nbsp;16:30:00</th><!-- td colspan="2"></td --><td class="smooth">69%</td></tr>
<tr><th>2026-12-05&nbsp;&nbsp;&nbsp;17:00:00</th><td class="full">90%</td></tr>
<tr><th>2026-12-05&nbsp;&nbsp;&nbsp;19:30:00</th></tr>
</tbody></table>`;

test("날짜 선택지와 주차 가능 대수를 읽는다", () => {
  assert.deepEqual(parseDates(html), ["2026-12-05", "2026-12-06"]);
  assert.equal(parseCapacity(html), 2200);
});

test("그날 공연과 30분 단위 예상 이용률을 읽고, 빈 칸은 null로 둔다", () => {
  const day = parseDay(html, "2026-12-05");
  assert.deepEqual(day.events, [{ title: "[서울] 2026 이승철 40주년 콘서트", time: "16:00 ~ 18:00", place: "KSPO DOME" }]);
  assert.deepEqual(day.slots, [
    { time: "16:30", rate: 69 },
    { time: "17:00", rate: 90 },
    { time: "19:30", rate: null },
  ]);
});
