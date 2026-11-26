import { Switch } from "@seed-design/react";
import { layerNames, usePark } from "@/stores/parkStore";

type Layer = keyof typeof layerNames;

export function LayerSwitch({
  layer,
  label = layerNames[layer],
}: {
  layer: Layer;
  label?: string;
}) {
  const checked = usePark((state) => state.layers[layer]);
  return (
    <Switch.Root
      className="layerSwitch"
      size="24"
      checked={checked}
      onCheckedChange={() => usePark.getState().toggle(layer)}
    >
      <Switch.Label>{label}</Switch.Label>
      <Switch.Control>
        <Switch.Thumb />
      </Switch.Control>
      <Switch.HiddenInput />
    </Switch.Root>
  );
}

const groups = [
  ["지도 요소", ["buildings", "roads", "grass", "water", "pois"]],
  ["방문 정보", ["events", "parking", "crowd", "route"]],
] as const;

export function MapLayers() {
  return (
    <>
      <h2>지도 레이어</h2>
      {groups.map(([name, keys]) => (
        <section key={name}>
          <h3>{name}</h3>
          {keys.map((key) => (
            <LayerSwitch key={key} layer={key} />
          ))}
        </section>
      ))}
    </>
  );
}
