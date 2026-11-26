import {
  useEffect,
  useRef,
  useState,
  type PointerEvent,
  type RefObject,
} from "react";
import { PersonStanding } from "lucide-react";
import { usePark } from "@/stores/parkStore";
import type { PickDeparture } from "../scene/WalkPickSurface";

const invalid = "공원 경계 안의 걸을 수 있는 곳에 핀을 놓아 주세요.";

export function WalkPicker({
  resolve,
}: {
  resolve: RefObject<PickDeparture | null>;
}) {
  const target = useRef<HTMLDivElement>(null);
  const marker = useRef<HTMLDivElement>(null);
  const point = useRef<{ x: number; y: number } | null>(null);
  const drag = useRef<{
    id: number;
    x: number;
    y: number;
    moved: boolean;
  } | null>(null);
  const frame = useRef(0);
  const [message, setMessage] = useState("");

  useEffect(() => {
    target.current?.focus({ preventScroll: true });
    return () => cancelAnimationFrame(frame.current);
  }, []);

  function preview(x: number, y: number) {
    point.current = { x, y };
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      const pin = marker.current;
      const box = target.current?.getBoundingClientRect();
      if (!pin || !box) return;
      pin.hidden = false;
      pin.style.left = x - box.left + "px";
      pin.style.top = y - box.top + "px";
      pin.dataset.valid = String(Boolean(resolve.current?.(x, y)));
    });
  }

  function place(x: number, y: number) {
    const hit = document.elementFromPoint(x, y);
    const position = target.current?.contains(hit)
      ? resolve.current?.(x, y)
      : null;
    if (position) usePark.getState().changeView("walk", position);
    else {
      preview(x, y);
      setMessage(invalid);
    }
  }

  function pointerPoint(e: PointerEvent<HTMLDivElement>) {
    const active = drag.current;
    if (active && Math.hypot(e.clientX - active.x, e.clientY - active.y) > 8)
      active.moved = true;
    // Lift the tip above the finger during a touch drag. Taps use the touch point.
    return {
      x: e.clientX,
      y: e.clientY - (e.pointerType === "touch" && active?.moved ? 44 : 0),
    };
  }

  function resetDrag() {
    drag.current = null;
    if (marker.current) marker.current.hidden = true;
    cancelAnimationFrame(frame.current);
  }

  return (
    <>
      <div
        ref={target}
        className="walkPickTarget"
        role="region"
        aria-label="보행 출발 위치 선택 지도"
        aria-describedby="walk-pick-guide walk-pick-keyboard"
        tabIndex={0}
        onPointerDown={(e) => {
          if (!e.isPrimary || e.button !== 0) return;
          drag.current = {
            id: e.pointerId,
            x: e.clientX,
            y: e.clientY,
            moved: false,
          };
          e.currentTarget.setPointerCapture(e.pointerId);
          if (message) setMessage("");
          preview(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (!e.isPrimary || (!drag.current && e.pointerType !== "mouse"))
            return;
          const { x, y } = pointerPoint(e);
          preview(x, y);
        }}
        onPointerUp={(e) => {
          if (drag.current?.id !== e.pointerId) return;
          const { x, y } = pointerPoint(e);
          drag.current = null;
          place(x, y);
        }}
        onLostPointerCapture={() => {
          if (drag.current) resetDrag();
        }}
        onPointerCancel={resetDrag}
        onPointerLeave={() => {
          if (!drag.current) resetDrag();
        }}
        onKeyDown={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          const { x, y } = point.current ?? {
            x: box.left + box.width * 0.55,
            y: box.top + box.height * 0.57,
          };
          const step = e.shiftKey ? 36 : 12;
          switch (e.key) {
            case "Enter":
            case " ":
              place(x, y);
              break;
            case "ArrowLeft":
              preview(Math.max(box.left + 1, x - step), y);
              break;
            case "ArrowRight":
              preview(Math.min(box.right - 1, x + step), y);
              break;
            case "ArrowUp":
              preview(x, Math.max(box.top + 1, y - step));
              break;
            case "ArrowDown":
              preview(x, Math.min(box.bottom - 1, y + step));
              break;
            default:
              return;
          }
          e.preventDefault();
        }}
      >
        <div ref={marker} className="walkPickPin" aria-hidden="true">
          <PersonStanding size={26} strokeWidth={2.3} />
        </div>
      </div>
      <p className="walkHint walkPickHint" id="walk-pick-guide" role="status">
        {message || "사람 핀을 끌어 놓거나 지도에서 출발 위치를 선택하세요."}
      </p>
      <p id="walk-pick-keyboard" className="sr-only">
        방향키로 핀을 움직이고 Enter로 출발합니다.
      </p>
    </>
  );
}
