import {
  AudioLines,
  MessagesSquare,
  SquareParking,
  Ticket,
} from "lucide-react";
import { RunningPerson } from "@/components/ui/RunningPerson";

export type Feature = "공연" | "막차런" | "주차" | "혼잡도" | "커뮤니티";

/** 휴대폰에서 쓰는 다섯 기능. slug는 3D 화면의 ?mode= 값과 같다. */
export const FEATURES: Record<
  Feature,
  {
    slug: string;
    icon: React.ComponentType<{ size?: number }>;
    /** 기능 화면 머리말 한 줄 */
    lead: string;
    /** 소개 화면 기능 카드 설명 */
    pitch: string;
  }
> = {
  공연: {
    slug: "events",
    icon: Ticket,
    lead: "오늘과 다가오는 올림픽공원 공연",
    pitch: "오늘 공연 회차와 공연장, 다가오는 공연을 포스터로 한눈에",
  },
  막차런: {
    slug: "lastrun",
    icon: RunningPerson,
    lead: "공연 끝나고 막차까지, 나갈 시각과 출구",
    pitch: "공연장에서 몇 시에, 어느 문으로 나가야 막차를 타는지 계산",
  },
  주차: {
    slug: "parking",
    icon: SquareParking,
    lead: "남은 자리와 공연장 가까운 주차장",
    pitch: "실시간 남은 자리, 공연일 예상 이용률, 공연장 가까운 주차장",
  },
  혼잡도: {
    slug: "crowd",
    icon: AudioLines,
    lead: "지금 공원 인파와 붐비는 시간",
    pitch: "서울시 실시간 인파와 공연 입·퇴장으로 붐비는 시간 예측",
  },
  커뮤니티: {
    slug: "community",
    icon: MessagesSquare,
    lead: "동행 · 꿀팁 · 분실물을 나누는 게시판",
    pitch: "같이 갈 사람, 줄 서기 꿀팁, 잃어버린 물건을 함께 찾기",
  },
};
export const FEATURE_ORDER = Object.keys(FEATURES) as Feature[];

export function featureFromUrl(): Feature | null {
  const slug = new URLSearchParams(location.search).get("mode");
  return FEATURE_ORDER.find((f) => FEATURES[f].slug === slug) ?? null;
}
