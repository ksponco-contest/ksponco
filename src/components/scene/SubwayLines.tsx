import { useMemo } from "react";
import { Line } from "@react-three/drei";
import { project, type GeoPoint } from "@/lib/geo/projection";
import subwayLines from "@/lib/geo/subway-lines.json";
import { subwayLineColors } from "@/lib/park/icons";

const overlay = {
  depthTest: false,
  depthWrite: false,
  raycast: () => {},
  toneMapped: false,
};

export function SubwayLines({ origin }: { origin: GeoPoint }) {
  const routes = useMemo(
    () => subwayLines.map(({ line, coordinates }) => ({
      line,
      points: coordinates.map(([lon, lat]): [number, number, number] => {
        const [x, z] = project({ lon, lat }, origin);
        // Show the underground alignment at the city surface in the aerial view.
        return [x, 0, z];
      }),
    })),
    [origin],
  );
  return (
    <group name="subway-lines">
      {routes.map(({ line, points }) => (
        <Line
          key={`outline-${line}`}
          points={points}
          color="#ffffff"
          lineWidth={4.8}
          renderOrder={1}
          {...overlay}
        />
      ))}
      {routes.map(({ line, points }) => (
        <Line
          key={line}
          name={`subway-line-${line}`}
          points={points}
          color={subwayLineColors[line]}
          lineWidth={3}
          renderOrder={2}
          {...overlay}
        />
      ))}
    </group>
  );
}
