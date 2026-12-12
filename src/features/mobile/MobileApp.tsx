"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import { ChevronLeft } from "lucide-react";
import { usePark } from "@/stores/parkStore";
import {
  useVisit,
  subscribeFeeds,
  subscribeParkingSummary,
} from "@/features/visit/client";
import { EventDetail } from "@/features/visit/Panel";
import { PlaceCard } from "@/components/ui/PlaceCard";
import { places as placeInfo } from "@/lib/park/places";
import { brandIcon } from "@/lib/brand";
import { useBrandKind } from "@/components/ui/Brand";
import type { LitePark } from "@/lib/park/lite";
import type { ParkData } from "@/types/park";
import { FEATURES, featureFromUrl, type Feature } from "./features";
import { TabBar } from "./TabBar";
import { Landing } from "./Landing";
import { MobileEvents } from "./MobileEvents";
import { MobileLastRun } from "./MobileLastRun";
import { MobileParking } from "./MobileParking";
import { MobileCrowd } from "./MobileCrowd";
import { MobileCommunity } from "./MobileCommunity";

/** 기능 화면을 열 때 남기는 방문 기록 표시. 뒤로 가기가 소개 화면으로 돌아오게 한다. */
const PUSHED = "olpark-mobile";

/**
 * 휴대폰 화면. 처음에는 올팍 소개(랜딩)를 보여 주고, 아래 탭으로 지도 없이 쓰는
 * 다섯 기능(공연·막차런·주차·혼잡도·커뮤니티)을 연다. 주소는 3D 화면과 같은 ?mode= 를 써서
 * 같은 링크를 PC에서 열면 같은 탭이 3D로 열린다.
 */
export function MobileApp({ lite }: { lite: LitePark }) {
  const [feature, setFeature] = useState<Feature | null>(null);
  // 소개 화면을 떠날 때의 스크롤 위치. 기능 화면에서 돌아오면 그 자리에서 바로 다시 보인다.
  const landingY = useRef<number | null>(null);
  const [restoreY, setRestoreY] = useState<number | null>(null);
  const park = lite.park as unknown as ParkData;

  useEffect(() => {
    // 브라우저가 뒤로 가기 때 스크롤을 스스로 되돌리면, 소개 화면이 그려지기 전의
    // 짧은 기능 화면에서 위치를 맞추다가 맨 위부터 내려가는 모습이 보인다. 직접 되돌린다.
    const before = history.scrollRestoration;
    history.scrollRestoration = "manual";
    const sync = () => {
      const next = featureFromUrl();
      if (!next) setRestoreY(landingY.current);
      setFeature(next);
      usePark.getState().select(null);
    };
    sync();
    window.addEventListener("popstate", sync);
    return () => {
      window.removeEventListener("popstate", sync);
      history.scrollRestoration = before;
    };
  }, []);
  useEffect(subscribeFeeds, []);
  // 남은 주차 자리는 소개 화면의 "지금 올림픽공원"과 주차 탭에서 함께 쓴다.
  useEffect(subscribeParkingSummary, []);

  const open = useCallback((next: Feature) => {
    if (!featureFromUrl()) landingY.current = window.scrollY;
    const url = new URL(location.href);
    url.searchParams.set("mode", FEATURES[next].slug);
    // 소개 → 기능은 기록을 남겨 뒤로 가기로 돌아오고, 기능 ↔ 기능은 바꿔 쓴다.
    if (history.state?.[PUSHED])
      history.replaceState({ [PUSHED]: true }, "", url);
    else history.pushState({ [PUSHED]: true }, "", url);
    usePark.getState().select(null);
    setFeature(next);
    window.scrollTo({ top: 0, behavior: "instant" });
  }, []);
  const home = useCallback(() => {
    usePark.getState().select(null);
    if (history.state?.[PUSHED]) return history.back();
    const url = new URL(location.href);
    url.searchParams.delete("mode");
    history.replaceState(null, "", url);
    setRestoreY(null);
    setFeature(null);
  }, []);

  if (!feature) return <Landing open={open} restoreY={restoreY} />;
  return (
    <main className="atlas mApp" data-feature={FEATURES[feature].slug}>
      <FeatureBar feature={feature} home={home} />
      <div className="mBody">
        {feature === "공연" && <MobileEvents places={lite.places} />}
        {feature === "막차런" && (
          <MobileLastRun places={lite.places} close={home} />
        )}
        {feature === "주차" && <MobileParking places={lite.places} />}
        {feature === "혼잡도" && <MobileCrowd open={open} />}
        {feature === "커뮤니티" && (
          <MobileCommunity
            places={lite.places}
            ids={lite.community}
            close={home}
          />
        )}
      </div>
      <TabBar current={feature} open={open} shown />
      <Sheet park={park} lite={lite} />
    </main>
  );
}

function FeatureBar({ feature, home }: { feature: Feature; home: () => void }) {
  const kind = useBrandKind();
  const { lead } = FEATURES[feature];
  return (
    <header className="mBar">
      <button
        className="mHome"
        onClick={home}
        aria-label="올팍 소개로 돌아가기"
      >
        <ChevronLeft size={20} aria-hidden="true" />
        <Image src={brandIcon(kind, 96)} width={28} height={28} alt="" />
      </button>
      <div className="mBarTitle">
        <h1>{feature}</h1>
      </div>
      <p className="mBarLead">{lead}</p>
    </header>
  );
}

/** 공연·장소를 누르면 아래에서 올라오는 상세. 3D 화면과 같은 카드를 그대로 쓴다. */
function Sheet({ park, lite }: { park: ParkData; lite: LitePark }) {
  const selected = usePark((s) => s.selectedId),
    eventId = usePark((s) => s.eventId);
  const events = useVisit((s) => s.data.events);
  const event = events?.items.find((e) => e.id === eventId);
  const place = lite.places.find((p) => p.id === selected);
  const info = place && placeInfo[place.id];
  useEffect(() => {
    if (!event && !info) return;
    const close = (e: KeyboardEvent) =>
      e.key === "Escape" && usePark.getState().select(null);
    document.addEventListener("keydown", close);
    document.documentElement.dataset.sheet = "";
    return () => {
      document.removeEventListener("keydown", close);
      delete document.documentElement.dataset.sheet;
    };
  }, [event, info]);
  if (event)
    return (
      <EventDetail
        key={event.id}
        event={event}
        park={park}
        pois={lite.places}
        feed={events}
      />
    );
  if (place && info)
    return (
      <div
        className="mSheet"
        onPointerDown={(e) => {
          if (e.target === e.currentTarget) usePark.getState().select(null);
        }}
      >
        <PlaceCard key={place.id} p={place} park={park} info={info} />
      </div>
    );
  return null;
}
