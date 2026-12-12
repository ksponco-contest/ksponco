"use client";
import { useEffect, useMemo, useRef } from "react";
import Link from "next/link";
import {
  CalendarDays,
  Clock,
  HeartHandshake,
  Lightbulb,
  MapPin,
  MessagesSquare,
  Pencil,
  Search,
  X,
} from "lucide-react";
import {
  BOARDS,
  TOPICS,
  hasPlaceName,
  type Board,
  type Post,
  type Topic,
} from "@/lib/community/post";
import { useCommunity } from "./client";
import { postPath } from "./client";
import type { Entry } from "@/features/visit/types";
import type { Poi } from "@/types/park";
import { ago, BOARD_LABEL, TOPIC_LABEL, when } from "./labels";

const BOARD_ICON = { 동행: HeartHandshake, 꿀팁: Lightbulb, 찾아요: Search };
const EMPTY: Record<Board, string> = {
  동행: "아직 같이 갈 사람을 찾는 글이 없어요. 먼저 남겨보세요.",
  꿀팁: "대기 줄·자리 잡기 요령을 처음으로 나눠주세요.",
  찾아요: "아직 찾는 글이 없어요.",
};

const FOCUSABLE = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  '[tabindex]:not([tabindex="-1"])',
].join(",");

/** 열린 대화상자 안에서만 키보드가 돌고, 닫히면 열었던 곳으로 돌아간다. */
function useDialogFocus<T extends HTMLElement>(
  open: boolean,
  close: () => void,
  active = open,
) {
  const dialog = useRef<T>(null);
  const closeRef = useRef(close);
  useEffect(() => {
    closeRef.current = close;
  }, [close]);
  useEffect(() => {
    if (!open || !dialog.current) return;
    const element = dialog.current;
    const previous = document.activeElement;
    if (!element.contains(previous))
      [...element.querySelectorAll<HTMLElement>(FOCUSABLE)].find(
        (item) => item.getClientRects().length > 0,
      )?.focus();
    return () => {
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
  }, [open]);
  useEffect(() => {
    if (!active || !dialog.current) return;
    const element = dialog.current;
    const focusable = () =>
      [...element.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
        (item) => item.getClientRects().length > 0,
      );
    const keydown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeRef.current();
        return;
      }
      if (event.key !== "Tab") return;
      const items = focusable();
      if (!items.length) {
        event.preventDefault();
        element.focus();
        return;
      }
      const first = items[0], last = items.at(-1)!;
      if (event.shiftKey && (document.activeElement === first || !element.contains(document.activeElement))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (document.activeElement === last || !element.contains(document.activeElement))) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", keydown);
    return () => document.removeEventListener("keydown", keydown);
  }, [active]);
  return dialog;
}

/** 글이 가리키는 공원 속 자리. 누르면 지도가 그리로 간다. */
function postPlace(post: Post, places: Poi[]) {
  return places.find((p) => p.id === post.facilityId);
}

export function CommunityBoard({
  hidden,
  places,
  events,
  close,
  embedded = false,
}: {
  hidden: boolean;
  places: Poi[];
  events: Entry[];
  close: () => void;
  /** 지도 없이 페이지로 그린다(휴대폰). 대화상자 포커스 가두기를 뺀다. */
  embedded?: boolean;
}) {
  const { board, topic, items, state, message } = useCommunity();
  const show = useCommunity((s) => s.show);
  const dialog = useDialogFocus<HTMLElement>(!hidden && !embedded, close);
  const namedPlaces = useMemo(() => places.filter(hasPlaceName), [places]);
  useEffect(() => {
    show(board, topic);
    // 탭을 열 때 한 번만 불러온다. 이후에는 글을 쓰거나 지울 때 갱신된다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <>
      <div className="communityStage" hidden={hidden}>
        <section
          ref={dialog}
          className="communityModal"
          role={embedded ? "region" : "dialog"}
          aria-modal={embedded ? undefined : true}
          aria-label="올림픽공원 커뮤니티"
          tabIndex={-1}
        >
          <aside className="communityAside">
            <div className="communityBrand">
              <span><MessagesSquare size={28} /></span>
              <strong>커뮤니티</strong>
              <small>공원에서 필요한 사람과 정보를 찾아보세요</small>
            </div>
            <nav className="communityTabs" aria-label="게시판 고르기">
              {BOARDS.map((name) => {
                const Icon = BOARD_ICON[name];
                return (
                  <button
                    key={name}
                    aria-current={board === name ? "page" : undefined}
                    onClick={() => show(name, undefined)}
                  >
                    <Icon size={16} />
                    {BOARD_LABEL[name]}
                  </button>
                );
              })}
            </nav>
            {/* 글쓰기는 페이지(/community/new)다. 지도에서 열면 지도를 그대로 둔 채 위를 덮는다. */}
            <Link
              className="communityWrite"
              href={`/community/new?board=${encodeURIComponent(board)}${topic ? "&topic=" + encodeURIComponent(topic) : ""}`}
            >
              <Pencil size={14} />글 남기기
            </Link>
          </aside>
          <div className="communityMain">
            <header className="communityHead">
              <div>
                <small>{BOARD_LABEL[board]}</small>
                <h2 id="community-main-title">지금 올림픽공원은...</h2>
              </div>
              <button aria-label="커뮤니티 닫기" onClick={close}>
                <X size={18} />
              </button>
            </header>
            {board === "찾아요" && (
              <nav className="communityChips" aria-label="찾는 종류">
                {[undefined, ...TOPICS].map((name) => (
                  <button
                    key={name ?? "전체"}
                    aria-current={topic === name ? "page" : undefined}
                    onClick={() => show("찾아요", name)}
                  >
                    {name ? TOPIC_LABEL[name] : "전체"}
                  </button>
                ))}
              </nav>
            )}
            <div className="communityTrack">
              {items.map((post) => {
                const place = postPlace(post, namedPlaces);
                return (
                  // 링크라서 미리 받아 두고(빨리 열림), 새 탭·주소 복사도 된다.
                  <Link key={post.id} className="communityCard" href={postPath(post.id)}>
                    <span className="communityCardTop">
                      <b>{post.topic ? TOPIC_LABEL[post.topic] : BOARD_LABEL[post.board]}</b>
                      <small>{ago(post.createdAt)}</small>
                    </span>
                    <strong>{post.title}</strong>
                    <small className="communityCardBody">{post.body}</small>
                    <small className="communityCardFoot">
                      {/* 언제 있었던 일인지. 이게 없으면 카드의 "3분 전"이 글을 쓴
                          때인지 일이 난 때인지 구별되지 않는다. */}
                      {post.happensOn && (
                        <span><Clock size={12} />{when(post.happensOn)}</span>
                      )}
                      {post.eventTitle && (
                        <span><CalendarDays size={12} />{post.eventTitle}</span>
                      )}
                      {(place || post.placeName) && (
                        <span><MapPin size={12} />{place ? place.name.ko : post.placeName}</span>
                      )}
                      <em>{post.nickname}</em>
                    </small>
                  </Link>
                );
              })}
            </div>
            {state !== "ready" || !items.length ? (
              <p className="notice" role="status">
                {state === "loading"
                  ? "글을 불러오는 중…"
                  : state === "error"
                    ? message
                    : EMPTY[board]}
              </p>
            ) : null}
          </div>
        </section>
      </div>
    </>
  );
}
