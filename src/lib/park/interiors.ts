// 실내로 들어갈 수 있는 공연장과 좌석 시점. 키는 공연장 POI·건물 id다.
// 좌표는 각 GLB의 로컬 좌표(m, Y-up)이며 공원 좌표와 무관하다.
// 좌석 눈높이는 원본 GLB의 좌석 재질 정점에서 뽑은 등받이 윗면 + 0.25m다
// (앉은 눈높이 ≈ 바닥 + 1.15m). 구역 이름은 모델 기준 설명이며 실제 좌석
// 등급·열 번호와는 다르다.
type Vec3 = [number, number, number];
export interface Seat {
  name: string;
  position: Vec3;
}
export interface Interior {
  url: string;
  /** 모든 좌석이 바라보는 지점: 무대 중앙 또는 코트 중앙 */
  focus: Vec3;
  seats: Seat[];
}
export const interiors: Record<string, Interior> = {
  venue_art: {
    url: "/models/interior/art.glb",
    focus: [-9, -0.2, -3.5],
    seats: [
      { name: "1층 앞쪽 중앙", position: [-23.4, -1.16, -3.5] },
      { name: "1층 가운데", position: [-29.9, -0.01, -3.5] },
      { name: "1층 측면", position: [-29.9, 1.23, 8.25] },
      { name: "1층 뒤쪽 (2층 아래)", position: [-38.9, 3.41, -3.5] },
      { name: "2층 앞쪽 중앙", position: [-37.9, 8.58, -3.5] },
      { name: "2층 맨 뒤", position: [-43.9, 11.79, -3.5] },
    ],
  },
  venue_handball: {
    url: "/models/interior/handball.glb",
    focus: [1.5, -0.5, 0.25],
    seats: [
      { name: "사이드석 앞열", position: [-3.28, 5.77, 27.33] },
      { name: "사이드석 뒷열", position: [-3.97, 7.17, 31.27] },
      { name: "코너석", position: [26.6, 7.45, 25.35] },
      { name: "엔드석 앞열", position: [34.49, 5.63, 6.07] },
      { name: "엔드석 뒷열", position: [40.14, 9.3, 10.6] },
    ],
  },
};
