"use client";
import { useEffect } from "react";
import { GoogleAnalytics, sendGAEvent } from "@next/third-parties/google";
import { useReportWebVitals } from "next/web-vitals";
import { gaDebug, gaId, track } from "@/lib/analytics";
import { usePark } from "@/stores/parkStore";

/**
 * GA4 연결. 루트 레이아웃에 한 번만 둔다.
 * - 페이지뷰: gtag가 주소 변경(커뮤니티 글 열기 등)을 스스로 잡는다.
 * - 3D 지도 안의 행동: 주소가 바뀌지 않으므로 parkStore 변화를 이벤트로 보낸다.
 * - Core Web Vitals: 실제 방문자 기기에서 잰 LCP·INP·CLS를 보낸다.
 */
export function Analytics() {
  if (!gaId) return null;
  return (
    <>
      <GoogleAnalytics gaId={gaId} debugMode={gaDebug} />
      <ParkEvents />
      <WebVitals />
    </>
  );
}

function ParkEvents() {
  useEffect(
    () =>
      usePark.subscribe((now, before) => {
        if (now.selectedId && now.selectedId !== before.selectedId) {
          track("place_select", {
            place_id: now.selectedId,
            ...(now.eventId ? { event_id: now.eventId } : {}),
          });
        }
        if (now.interior && now.interior !== before.interior) {
          track("venue_enter", { place_id: now.interior });
        }
        if (now.view !== before.view) {
          track("view_change", { view: now.view });
        }
        if (now.layers !== before.layers) {
          for (const layer of Object.keys(now.layers) as (keyof typeof now.layers)[]) {
            if (now.layers[layer] !== before.layers[layer]) {
              track("layer_toggle", { layer, enabled: now.layers[layer] });
            }
          }
        }
      }),
    [],
  );
  return null;
}

function WebVitals() {
  useReportWebVitals((metric) => {
    // GA4 web-vitals 권장 형식: 이벤트 이름이 지표 이름(LCP, INP, CLS 등)이다.
    // gtag는 배열이 아니라 arguments 형태를 읽으므로 sendGAEvent로 넣는다.
    sendGAEvent("event", metric.name, {
      value: Math.round(metric.name === "CLS" ? metric.value * 1000 : metric.value),
      metric_id: metric.id,
      metric_value: metric.value,
      metric_rating: metric.rating,
      non_interaction: true,
    });
  });
  return null;
}
