"use client";
import dynamic from "next/dynamic";
import { useSyncExternalStore } from "react";
import { MobileApp } from "@/features/mobile/MobileApp";
import { PcSkeleton } from "@/components/PcSkeleton";
import type { LitePark } from "@/lib/park/lite";

const Explorer = dynamic(() => import("@/components/ui/Explorer"), {
  ssr: false,
  loading: () => <PcSkeleton />,
});

/**
 * 3D 지도를 여는 화면. 마우스를 쓰는 기기(PC·노트북)는 창 크기와 상관없이,
 * 터치 기기는 짧은 변이 600px 이상(아이패드·펼친 폴드·아이폰 듀오 안쪽)일 때.
 * 휴대폰(세로·가로 모두)과 듀오 바깥 화면은 지도 없는 모바일 화면을 쓴다.
 * 주소에 ?ui=3d / ?ui=mobile 을 붙이면 기기와 상관없이 고를 수 있다.
 */
const LARGE = "(pointer: fine), (min-width: 600px) and (min-height: 600px)";

type Ui = "3d" | "mobile";
function forced(): Ui | null {
  const value = new URLSearchParams(location.search).get("ui");
  return value === "3d" || value === "mobile" ? value : null;
}
function subscribe(change: () => void) {
  const media = matchMedia(LARGE);
  media.addEventListener("change", change);
  window.addEventListener("popstate", change);
  return () => {
    media.removeEventListener("change", change);
    window.removeEventListener("popstate", change);
  };
}
const snapshot = (): Ui =>
  forced() ?? (matchMedia(LARGE).matches ? "3d" : "mobile");

export function Home({
  lite,
  skeleton,
}: {
  lite: LitePark;
  /** 휴대폰에서 화면을 넘겨받기 전까지 덮어 두는 뼈대(서버에서 그린다) */
  skeleton?: React.ReactNode;
}) {
  // 서버는 화면 크기를 모르므로 모바일 화면을 그려 보낸다. 큰 화면에서는 CSS가
  // 이 첫 화면을 가리고(data-ui="pending"), 브라우저가 3D 지도로 바꾼다.
  const ui = useSyncExternalStore(subscribe, snapshot, () => null);
  if (ui === "3d") return <Explorer />;
  return (
    <div className="mRoot" data-ui={ui ?? "pending"}>
      <MobileApp lite={lite} />
      {skeleton}
      <PcSkeleton />
    </div>
  );
}
