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

export function SubwayLines({ origin, night }: { origin: GeoPoint; night: boolean }) {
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
          color={night ? "#202e41" : "#ffffff"}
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
          transparent={night}
          opacity={night ? 0.55 : 1}
          lineWidth={night ? 2 : 3}
          renderOrder={2}
          {...overlay}
        />
      ))}
    </group>
  );
}
