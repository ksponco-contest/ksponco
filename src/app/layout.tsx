import "./globals.css";
export const metadata = {
  title: "올림픽공원 3D | Olympic Park Atlas",
  description: "실제 지리 데이터로 둘러보는 서울 올림픽공원 공연장과 방문 시설",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  );
}
