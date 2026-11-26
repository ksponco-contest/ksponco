import "@seed-design/css/base.css";
import "@seed-design/css/recipes/side-navigation.css";
import "@seed-design/css/recipes/side-navigation-menu-item.css";
import "@seed-design/css/recipes/side-panel.css";
import "@seed-design/css/recipes/switch.css";
import "@seed-design/css/recipes/switchmark.css";
import "./globals.css";
export const metadata = {
  title: "올림픽공원 3D | Olympic Park Atlas",
  description: "실제 지리 데이터로 둘러보는 서울 올림픽공원 공연장과 방문 시설",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko" data-seed-color-mode="light-only">
      <body>{children}</body>
    </html>
  );
}
