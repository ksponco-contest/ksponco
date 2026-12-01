"use client";
import { useEffect, useRef } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, MessagesSquare } from "lucide-react";

/**
 * 글 상세의 겉모습. 지도 화면에서 열면(overlay) 지도를 그대로 두고 위에 창으로 띄우고,
 * 주소로 바로 들어오면 단독 페이지로 그린다.
 */
export function CommunityShell({
  overlay,
  close,
  children,
  label = "게시글 상세",
}: {
  overlay: boolean;
  close: () => void;
  children: React.ReactNode;
  /** 화면 읽기 프로그램이 읽는 이 페이지 이름 */
  label?: string;
}) {
  const box = useRef<HTMLElement>(null);
  const closeRef = useRef(close);
  useEffect(() => {
    closeRef.current = close;
  }, [close]);

  useEffect(() => {
    if (!overlay || !box.current) return;
    const element = box.current;
    const before = document.activeElement as HTMLElement | null;
    element.focus();
    return () => before?.focus?.();
  }, [overlay]);

  // 글 페이지가 떠 있는 동안 키보드는 이 페이지가 먼저 받는다. 뒤에 남아 있는 커뮤니티 게시판과 지도도
  // Esc·Tab을 듣고 있어서, 캡처 단계에서 처리하고 그쪽으로 넘기지 않는다.
  useEffect(() => {
    if (!overlay || !box.current) return;
    const element = box.current;
    const keydown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopImmediatePropagation();
        closeRef.current();
        return;
      }
      if (event.key !== "Tab") return;
      event.stopImmediatePropagation();
      const items = [
        ...element.querySelectorAll<HTMLElement>("a[href], button:not([disabled]), input, textarea, select"),
      ].filter((item) => item.getClientRects().length > 0);
      if (!items.length) return;
      const first = items[0],
        last = items.at(-1)!;
      const inside = element.contains(document.activeElement);
      if (event.shiftKey && (!inside || document.activeElement === first || document.activeElement === element)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (!inside || document.activeElement === last)) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", keydown, true);
    return () => document.removeEventListener("keydown", keydown, true);
  }, [overlay]);
  // 지도에서 연 글도 단독 페이지와 똑같이 화면 전체를 덮는 페이지로 보인다.
  // 다른 점은 지도가 뒤에 그대로 남아 있다는 것뿐이고, 머리의 "올팍"은 뒤로 가기로 지도에 돌아간다.
  if (overlay)
    return (
      <main
        ref={box}
        tabIndex={-1}
        className="communityPage communityPageCover"
        aria-label={label}
      >
        <header className="communityPageHeader">
          <button type="button" onClick={close}>
            <Image src="/icons/woori-olpark-app-icon.png" width={30} height={30} alt="" />
            올팍
          </button>
          <span><MessagesSquare size={15} /> 커뮤니티</span>
        </header>
        {children}
      </main>
    );
  return (
    <main className="communityPage" aria-label={label}>
      <header className="communityPageHeader">
        <Link href="/">
          <Image src="/icons/woori-olpark-app-icon.png" width={30} height={30} alt="" />
          올팍
        </Link>
        <span><MessagesSquare size={15} /> 커뮤니티</span>
      </header>
      {children}
    </main>
  );
}

/** 창이면 뒤로 가기로 닫아 지도로 돌아가고, 단독 페이지면 커뮤니티 탭을 새로 연다. */
export function BackLink({ overlay, close }: { overlay: boolean; close: () => void }) {
  return overlay ? (
    <button type="button" onClick={close}><ArrowLeft size={16} /> 커뮤니티로 돌아가기</button>
  ) : (
    <Link href="/?mode=community"><ArrowLeft size={16} /> 커뮤니티로 돌아가기</Link>
  );
}
