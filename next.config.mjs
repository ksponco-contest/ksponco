import { networkInterfaces } from "node:os";

// 같은 Wi-Fi의 아이패드·폰에서 `http://<맥 IP>:3000`으로 dev 서버를 열 수 있게
// 맥의 현재 사설 IP를 개발용 허용 출처에 넣는다. 네트워크가 바뀌어도 dev 서버를 다시 켜면 따라간다.
// (프로덕션 빌드에는 영향 없음: allowedDevOrigins는 next dev에서만 쓰인다.)
const lanAddresses = Object.values(networkInterfaces())
  .flat()
  .filter((net) => net && net.family === "IPv4" && !net.internal)
  .map((net) => net.address);

export default {
  devIndicators: false,
  turbopack: { root: process.cwd() },
  allowedDevOrigins: [...lanAddresses, "*.local"],
};
