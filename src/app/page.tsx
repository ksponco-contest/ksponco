import park from "../../public/data/park.json";
import { Home } from "@/components/Home";
import { litePark } from "@/lib/park/lite";
import { MobileSkeleton } from "@/features/mobile/Skeleton";

/**
 * 큰 화면(PC·태블릿·펼친 폴드)은 3D 지도, 휴대폰은 소개 + 지도 없는 기능 화면.
 * 휴대폰 화면은 서버에서 그려 두어 바로 보이고, 큰 화면이면 브라우저가 3D 지도로 바꾼다.
 */
export default function Page() {
  return <Home lite={litePark(park)} skeleton={<MobileSkeleton />} />;
}
