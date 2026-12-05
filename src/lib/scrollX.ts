/**
 * 스크롤바를 숨긴 가로 카드 줄을 마우스로도 넘길 수 있게 한다.
 * 트랙패드는 가로 스와이프가 그대로 동작하지만, 일반 마우스는 세로 휠과 드래그뿐이라
 * 이 처리가 없으면 윈도우 데스크톱에서 화면 밖 카드에 닿을 방법이 없다.
 *
 * - 세로 휠 → 가로 스크롤 (끝에 닿으면 이벤트를 놓아 페이지/패널이 이어서 스크롤된다)
 * - 마우스 왼쪽 버튼 드래그 → 가로 스크롤 (드래그한 뒤의 클릭은 카드 선택으로 넘기지 않는다)
 *
 * React 19의 정리 함수를 돌려주는 ref 콜백이다: `<div ref={scrollX}>`.
 */
export function scrollX(el: HTMLElement | null) {
  if (!el) return;

  const onWheel = (e: WheelEvent) => {
    // 핀치 확대(ctrl+휠)와 트랙패드 가로 스와이프는 브라우저에 맡긴다.
    if (e.ctrlKey || Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return;
    const max = el.scrollWidth - el.clientWidth;
    if (max <= 1) return;
    const unit = e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? el.clientWidth : 1;
    const delta = e.deltaY * unit;
    if ((delta < 0 && el.scrollLeft <= 0) || (delta > 0 && el.scrollLeft >= max - 1))
      return;
    e.preventDefault();
    // 마우스 휠은 한 칸이 100px쯤이라 부드럽게, 트랙패드의 잘게 쪼갠 값은 바로 따라간다.
    el.scrollBy({ left: delta, behavior: Math.abs(delta) >= 40 ? "smooth" : "instant" });
  };

  let start: { x: number; left: number; id: number } | null = null;
  let dragged = false;
  const onDown = (e: PointerEvent) => {
    if (e.pointerType !== "mouse" || e.button !== 0) return;
    if (el.scrollWidth - el.clientWidth <= 1) return;
    start = { x: e.clientX, left: el.scrollLeft, id: e.pointerId };
    dragged = false;
  };
  const onMove = (e: PointerEvent) => {
    if (!start || e.pointerId !== start.id) return;
    const dx = e.clientX - start.x;
    if (!dragged && Math.abs(dx) < 6) return;
    if (!dragged) {
      dragged = true;
      el.setPointerCapture(e.pointerId);
      el.dataset.dragging = "";
    }
    el.scrollLeft = start.left - dx;
  };
  const onUp = (e: PointerEvent) => {
    if (!start || e.pointerId !== start.id) return;
    start = null;
    delete el.dataset.dragging;
  };
  // 드래그로 끝난 누름은 클릭으로 치지 않는다.
  const onClick = (e: MouseEvent) => {
    if (!dragged) return;
    dragged = false;
    e.preventDefault();
    e.stopPropagation();
  };
  // 포스터 이미지나 링크가 브라우저 기본 드래그로 끌려가지 않게 한다.
  const onDragStart = (e: DragEvent) => {
    if (start) e.preventDefault();
  };

  el.addEventListener("wheel", onWheel, { passive: false });
  el.addEventListener("pointerdown", onDown);
  el.addEventListener("pointermove", onMove);
  el.addEventListener("pointerup", onUp);
  el.addEventListener("pointercancel", onUp);
  el.addEventListener("click", onClick, true);
  el.addEventListener("dragstart", onDragStart);
  return () => {
    el.removeEventListener("wheel", onWheel);
    el.removeEventListener("pointerdown", onDown);
    el.removeEventListener("pointermove", onMove);
    el.removeEventListener("pointerup", onUp);
    el.removeEventListener("pointercancel", onUp);
    el.removeEventListener("click", onClick, true);
    el.removeEventListener("dragstart", onDragStart);
  };
}
