export const PARK = { latitude: 37.5192, longitude: 127.1275 };

/** 공원 위치의 태양 고도(도). NOAA 근사식으로 낮·밤 시간대를 판단한다. */
function solarElevation(date: Date) {
  const rad = Math.PI / 180;
  const day = date.getTime() / 86400000 - 10957.5; // days since J2000.0
  const anomaly = (357.529 + 0.98560028 * day) * rad;
  const longitude =
    (280.459 + 0.98564736 * day) * rad +
    (1.915 * Math.sin(anomaly) + 0.02 * Math.sin(2 * anomaly)) * rad;
  const obliquity = (23.439 - 0.00000036 * day) * rad;
  const declination = Math.asin(Math.sin(obliquity) * Math.sin(longitude));
  const ascension = Math.atan2(
    Math.cos(obliquity) * Math.sin(longitude),
    Math.cos(longitude),
  );
  const sidereal = (280.46061837 + 360.98564736629 * day) * rad;
  const hour = sidereal + PARK.longitude * rad - ascension;
  const latitude = PARK.latitude * rad;
  return (
    Math.asin(
      Math.sin(latitude) * Math.sin(declination) +
        Math.cos(latitude) * Math.cos(declination) * Math.cos(hour),
    ) / rad
  );
}

export function isParkNight(date: Date) {
  return solarElevation(date) < -0.833;
}
