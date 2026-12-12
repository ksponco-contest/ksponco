import "@seed-design/css/base.css";
import "@seed-design/css/recipes/switch.css";
import "@seed-design/css/recipes/switchmark.css";
import "./globals.css";
// 다크 모드 보정(npm run css:night로 생성). atlas.css 끝의 손본 다크 모드 규칙이 이기도록 그보다 먼저 둔다.
import "./night.generated.css";
import "./atlas.css";
import "./mobile.css";
import "./pc-skeleton.css";
import type { Metadata } from "next";
import { BrandFavicon } from "@/components/ui/Brand";
import { Analytics } from "@/components/analytics/Analytics";
import { brandIcon } from "@/lib/brand";
export const metadata: Metadata = {
  title: "올팍-올림픽공원의 모든것",
  description: "실제 지리 데이터로 둘러보는 서울 올림픽공원 공연장과 방문 시설",
  // 주말 아이콘은 브라우저에서 BrandFavicon이 바꾼다.
  icons: {
    icon: [{ url: brandIcon("weekday", 48), sizes: "48x48", type: "image/png" }],
    apple: [{ url: brandIcon("weekday", 180), sizes: "180x180", type: "image/png" }],
  },
};
/**
 * modal: 지도 화면에서 커뮤니티 글을 열면 지도를 그대로 둔 채 그 위에 띄우는 자리
 * (app/@modal). 주소로 바로 들어온 글은 children이 단독 페이지로 그린다.
 */
export default function Layout({
  children,
  modal,
}: {
  children: React.ReactNode;
  modal: React.ReactNode;
}) {
  return (
    <html lang="ko" data-seed-color-mode="light-only">
      <body>
        <BrandFavicon />
        {children}
        {modal}
        <Analytics />
      </body>
    </html>
  );
}
