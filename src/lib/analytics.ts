import { sendGAEvent } from "@next/third-parties/google";

/**
 * GA4 측정 ID(G-로 시작). 빌드할 때 박히는 공개 값이라 비밀이 아니다.
 * 비워 두면 GA 스크립트를 싣지 않고 track()도 아무 일도 하지 않는다.
 * 그래서 로컬 개발과 미리보기 배포는 실서비스 통계를 더럽히지 않는다.
 */
export const gaId = process.env.NEXT_PUBLIC_GA_ID?.trim() ?? "";

/** 1이면 GA4 관리 > DebugView에서 이 브라우저의 이벤트를 실시간으로 본다. */
export const gaDebug = process.env.NEXT_PUBLIC_GA_DEBUG === "1";

/**
 * 보내는 이벤트와 그 파라미터. 새 이벤트는 여기에 먼저 적는다.
 * GA4 보고서에서 파라미터로 나눠 보려면 관리 > 맞춤 정의에 같은 이름으로 등록한다.
 */
export interface AnalyticsEvents {
  /** 지도나 목록에서 장소(공연장·시설)를 골랐다 */
  place_select: { place_id: string; event_id?: string };
  /** 공연장 실내 3D로 들어갔다 */
  venue_enter: { place_id: string };
  /** 지도 / 출발지 고르기 / 걷기 화면을 바꿨다 */
  view_change: { view: string };
  /** 지도 레이어(공연, 주차, 혼잡도 등)를 켜거나 껐다 */
  layer_toggle: { layer: string; enabled: boolean };
  /** 커뮤니티 글을 올렸다 */
  community_post: { board: string };
}

export function track<K extends keyof AnalyticsEvents>(
  name: K,
  params: AnalyticsEvents[K],
) {
  if (!gaId || typeof window === "undefined") return;
  sendGAEvent("event", name, params);
}
