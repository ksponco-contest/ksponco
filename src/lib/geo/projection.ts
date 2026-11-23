export interface GeoPoint {
  lat: number;
  lon: number;
}
export function project(point: GeoPoint, origin: GeoPoint): [number, number] {
  return [
    (point.lon - origin.lon) * 111320 * Math.cos((origin.lat * Math.PI) / 180),
    -(point.lat - origin.lat) * 110540,
  ];
}
export function unproject(
  [x, z]: [number, number],
  origin: GeoPoint,
): GeoPoint {
  return {
    lon: origin.lon + x / (111320 * Math.cos((origin.lat * Math.PI) / 180)),
    lat: origin.lat - z / 110540,
  };
}
