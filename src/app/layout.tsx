import "@seed-design/css/base.css";
import "@seed-design/css/recipes/switch.css";
import "@seed-design/css/recipes/switchmark.css";
import "./globals.css";
import "./atlas.css";
export const metadata = {
  title: "올팍 | Olympic Park Atlas",
  description: "실제 지리 데이터로 둘러보는 서울 올림픽공원 공연장과 방문 시설",
  icons: {
    icon: "/icons/woori-olpark-app-icon.png",
    apple: "/icons/woori-olpark-app-icon.png",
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
        {children}
        {modal}
      </body>
    </html>
  );
}
