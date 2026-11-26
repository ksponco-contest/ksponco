export type Source = "osm" | "guide-map" | "kspo-csv" | "manual";
export type Confidence = "measured" | "aligned" | "estimated";
export type Vec2 = [number, number];
interface Provenance {
  source: Source;
  confidence: Confidence;
}
interface Name {
  ko: string;
  en?: string | null;
  aliases?: string[];
}
export type LayerKind =
  | "ground"
  | "grass"
  | "water"
  | "plaza"
  | "path"
  | "road"
  | "playingSurface"
  | "court"
  | "parking"
  | "paint";
export interface ParkBuilding extends Provenance {
  id: string;
  name?: Name;
  category: "concert" | "sports" | "facility" | "other";
  center: Vec2;
  footprint: Vec2[][];
  height: number;
  heightSource: "osm-height" | "levels" | "default";
  venueId?: string;
  modelUrl?: string;
  description?: string;
}
export interface Poi extends Provenance {
  id: string;
  kind: "gate" | "parking" | "venue" | "station" | "plaza" | "lawn" | "amenity";
  name: Name;
  position: Vec2;
  subwayLines?: number[];
  stationId?: string;
  info?: Record<string, string>;
}
export interface TerrainMesh {
  xz: number[];
  index: number[];
}
export interface ParkData {
  terrainMeshes: Record<LayerKind | "footway", TerrainMesh>;
  version: 1;
  origin: { lat: number; lon: number };
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  boundary: Vec2[];
  boundarySource: Source;
  boundaryConfidence: Confidence;
  layers: (Provenance & {
    kind: LayerKind;
    polygons: Vec2[][];
    holes: Vec2[][][];
  })[];
  lines: (Provenance & {
    kind: "road" | "footway";
    width: number;
    points: Vec2[];
    /** Crosses water: drawn as a raised deck instead of on the terrain. */
    bridge?: boolean;
  })[];
  fixtures: {
    kind: "bench" | "lamp";
    position: Vec2;
    yaw: number;
    source: Source;
  }[];
  decorativeTrees: Provenance & { points: Vec2[] };
  buildings: ParkBuilding[];
  pois: Poi[];
  alignment: {
    method: string;
    controlPoints: number;
    rmsMeters: number;
    globalAffineRmsMeters: number;
  };
  generatedAt: string;
}
export interface FacilityData {
  details: Record<
    string,
    Provenance & {
      info: Record<string, string>;
      faq: { question: string; answer: string; keyword: string }[];
    }
  >;
}
export interface Zone {
  id: string;
  polygon: Vec2[];
  name: string;
}
