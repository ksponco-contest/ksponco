import { RotateCw } from "lucide-react";
import { unproject } from "@/lib/geo/projection";
import { usePark } from "@/stores/parkStore";
import type { Poi, ParkData, FacilityData } from "@/types/park";
const kinds = {
  venue: "공연장",
  gate: "출입문",
  parking: "주차장",
  station: "지하철역",
  lawn: "잔디마당",
  plaza: "랜드마크",
  amenity: "편의시설",
};
const sources = {
  osm: "OpenStreetMap",
  "guide-map": "올림픽공원 종합안내도",
  "kspo-csv": "한국체육산업개발 CSV",
  manual: "직접 입력",
};
const confidence = {
  measured: "원본 좌표",
  aligned: "안내도 정렬",
  estimated: "위치 추정",
};
export function FacilityInfo({
  p,
  park,
  data,
}: {
  p: Poi;
  park: ParkData;
  data: FacilityData;
}) {
  const b = park.buildings.find((b) => b.id === p.id),
    d = data.details[p.id],
    coords = unproject(p.position, park.origin),
    spin = usePark((s) => s.orbit),
    inside = usePark((s) => s.interior !== null);
  return (
    <>
      <details>
        <summary>지도 위치와 모델 정보</summary>
        <dl>
          <dt>분류</dt>
          <dd>
            {b
              ? {
                  concert: "공연장",
                  sports: "체육시설",
                  facility: "시설 건물",
                  other: "일반 건물",
                }[b.category]
              : kinds[p.kind]}
          </dd>
          <dt>위치</dt>
          <dd>
            {coords.lat.toFixed(5)}, {coords.lon.toFixed(5)}
          </dd>
          <dt>좌표 출처</dt>
          <dd>
            {sources[p.source]} · {confidence[p.confidence]}
          </dd>
          {b && (
            <>
              <dt>건물 높이</dt>
              <dd>
                {b.height} m ·{" "}
                {b.confidence === "estimated" ? "높이 추정" : "OSM 기록"}
                {b.heightSource === "levels"
                  ? " (층수 기준)"
                  : b.heightSource === "default"
                    ? " (용도 기준)"
                    : ""}
              </dd>
            </>
          )}
        </dl>
      </details>
      <dl>
        {Object.entries({ ...p.info, ...d?.info }).map(([k, v]) => (
          <div className="dlrow" key={k}>
            <dt>{k}</dt>
            <dd>
              {v.startsWith("https://") ? (
                <a href={v} target="_blank" rel="noreferrer">
                  기관 페이지 ↗
                </a>
              ) : (
                v
              )}
            </dd>
          </div>
        ))}
      </dl>
      {d && <small>시설 정보 · 한국체육산업개발 CSV</small>}
      {d?.faq.map((f) => (
        <details key={f.question}>
          <summary>{f.question}</summary>
          <p>{f.answer}</p>
        </details>
      ))}
      {!inside && (
        <button
          className="orbit"
          aria-pressed={spin}
          onClick={usePark.getState().spin}
        >
          <RotateCw size={15} /> {spin ? "회전 멈추기" : "시설 주변 회전"}
        </button>
      )}
    </>
  );
}
