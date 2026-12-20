import type { Metadata } from "next";
import park from "../../public/data/park.json";
import { Home } from "@/components/Home";
import { litePark } from "@/lib/park/lite";
import { MobileSkeleton } from "@/features/mobile/Skeleton";

export const metadata: Metadata = {
  title: "올림픽공원 공연 일정과 공연장 3D 지도 | 올팍",
  description:
    "올림픽공원 공연 일정을 확인하고, 3D 지도에서 공연장 가는 길과 지원 공연장의 대표 좌석 시야를 미리 보세요. 막차런으로 목적지에 맞춰 공연장에서 나설 시각과 역 출구를 확인할 수 있어요.",
  alternates: { canonical: "https://www.ol-park.online/" },
};

/**
 * 큰 화면(PC·태블릿·펼친 폴드)은 3D 지도, 휴대폰은 소개 + 지도 없는 기능 화면.
 * 휴대폰 화면은 서버에서 그려 두어 바로 보이고, 큰 화면이면 브라우저가 3D 지도로 바꾼다.
 */
export default function Page() {
  return <Home lite={litePark(park)} skeleton={<MobileSkeleton />} />;
}
