/**
 * 서비스 아이콘은 요일에 따라 바뀐다. 공연이 몰리는 주말(서울 기준 토·일)에는
 * 티켓을 든 밤 공연 아이콘을, 평일에는 나침반을 든 공원 산책 아이콘을 쓴다.
 */
export type BrandKind = "weekday" | "weekend";
export type BrandSize = 48 | 96 | 180;

const weekday = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Seoul",
  weekday: "short",
});

export function brandKind(now: Date = new Date()): BrandKind {
  const day = weekday.format(now);
  return day === "Sat" || day === "Sun" ? "weekend" : "weekday";
}

export const brandIcon = (kind: BrandKind, size: BrandSize) =>
  `/brand/${kind}-${size}.png`;
