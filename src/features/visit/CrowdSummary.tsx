import { describeGathering } from "@/lib/park/crowd-scenario";
import { useVisit } from "./client";
import { useCrowdScenario } from "./crowdScenario";
import type { Feed } from "./types";

/** 단계별 범례 위치(%)와 색. 지도 히트맵과 같은 색을 쓴다. */
const crowdLevels: Record<string, { position: number; color: string }> =
  {
    여유: { position: 12, color: "var(--crowd-teal)" },
    보통: { position: 38, color: "var(--crowd-yellow)" },
    "약간 붐빔": { position: 62, color: "var(--crowd-orange)" },
    붐빔: { position: 88, color: "var(--crowd-red)" },
  };

/** 실시간 인파 피드를 화면에 쓰기 좋은 값으로 푼다. 지도 화면과 모바일 화면이 같이 쓴다. */
export function crowdReading(crowd: Feed | undefined) {
  const population = crowd?.state === "live" ? crowd.items[0] : undefined;
  const level = crowdLevels[population?.value ?? ""];
  const { populationMin: min, populationMax: max } = population ?? {};
  const range =
    min !== undefined && max !== undefined
      ? `${min.toLocaleString("ko-KR")}~${max.toLocaleString("ko-KR")}명`
      : null;
  const visitors =
    range && population?.visitorShare !== undefined
      ? Math.round((((min! + max!) / 2) * population.visitorShare) / 100) * 100
      : null;
  const peak = crowd?.items.find((i) => i.id === "ksponco_prediction");
  return { population, level, range, visitors, peak };
}

/** 혼잡도 탭 위에 뜨는 요약 카드: 지금 단계, 인구, 범례, 오늘 가장 붐빌 때, 추정 근거. */
export function CrowdSummary({ enabled = true }: { enabled?: boolean }) {
  const crowd = useVisit((s) => s.data.crowd);
  const { population, level, range, visitors, peak } = crowdReading(crowd);
  // 범례에 붙이는 추정 근거. 보일 때만 계산한다(네트워크 없음).
  const heatBasis = useCrowdScenario(enabled && Boolean(range));
  return (
    <section
      className="modeSummary crowdSummary surface"
      aria-label="올림픽공원 실시간 인파"
    >
      <strong>올림픽공원 인파 혼잡도</strong>
      <b
        style={
          range && level
            ? { color: `color-mix(in srgb, ${level.color} 45%, #18251f)` }
            : undefined
        }
      >
        {range ? population?.value : crowd ? "현재 정보 미제공" : "조회 중…"}
      </b>
      {range && (
        <small>
          구역 인구 {range}
          {visitors !== null &&
            ` · 방문객 약 ${visitors.toLocaleString("ko-KR")}명`}
        </small>
      )}
      {range && (
        <div className="heatLegend">
          <div
            className="heatScale"
            role="img"
            aria-label={"지도 색: 한산에서 붐빔까지, 현재 " + population?.value}
          >
            <i style={{ left: (level?.position ?? 50) + "%" }} />
          </div>
          <span>한산</span>
          <span>붐빔</span>
          <p>
            단계는 공원 전체 밀도 기준 · 지도 분포는 공연 시각·동선 기반 추정
          </p>
          {peak?.peakHour !== undefined && (
            <p className="heatPeak">
              공단 예측 · 오늘 남은 시간 중 가장 붐빌 때 {peak.peakHour}시
              {peak.peakVisitors !== undefined &&
                ` (약 ${(Math.round(peak.peakVisitors / 100) * 100).toLocaleString("ko-KR")}명)`}
            </p>
          )}
          {heatBasis.gatherings.length > 0 && (
            <ul className="heatBasis">
              {heatBasis.gatherings.map((g) => (
                <li key={g.venue + g.startsAt}>
                  {describeGathering(g, heatBasis.routes)}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
