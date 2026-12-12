import { FEATURES, FEATURE_ORDER, type Feature } from "./features";

/** 화면 아래에 떠 있는 유리 탭. 3D 화면의 아래 메뉴(atlasNav)와 같은 모양이다. */
export function TabBar({
  current,
  open,
  shown,
}: {
  current: Feature | null;
  open: (f: Feature) => void;
  shown: boolean;
}) {
  const index = current ? FEATURE_ORDER.indexOf(current) : -1;
  return (
    <nav
      className="mTabs"
      aria-label="올팍 기능"
      data-shown={shown || undefined}
      inert={!shown}
    >
      {index >= 0 && (
        <i
          aria-hidden="true"
          style={{ transform: `translateX(${index * 100}%)` }}
        />
      )}
      {FEATURE_ORDER.map((f) => {
        const Icon = FEATURES[f].icon;
        return (
          <button
            key={f}
            aria-current={f === current ? "page" : undefined}
            onClick={() => open(f)}
          >
            <Icon size={19} />
            <span>{f}</span>
          </button>
        );
      })}
    </nav>
  );
}
