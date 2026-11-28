"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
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
  LIMITS,
  PASSWORD_MAX,
  PASSWORD_MIN,
  TOPICS,
  hasDraftContent,
  hasPhoneNumber,
  hasPlaceName,
  postPasswordError,
  type Board,
  type Post,
  type Topic,
} from "@/lib/community/post";
import { useCommunity, type Draft } from "./client";
import { postPath } from "./client";
import { eventVisitDay, seoulDate, type Entry } from "@/features/visit/types";
import type { Poi } from "@/types/park";

export const BOARD_LABEL: Record<Board, string> = {
  동행: "같이 가요",
  꿀팁: "대기 꿀팁",
  찾아요: "찾아요",
};
const BOARD_ICON = { 동행: HeartHandshake, 꿀팁: Lightbulb, 찾아요: Search };
export const TOPIC_LABEL: Record<Topic, string> = {
  일행: "일행 놓침",
  분실: "분실물",
  인연: "인연 찾기",
};
const TOPIC_HINT: Record<Topic, string> = {
  일행: "함께 온 일행과 헤어졌어요",
  분실: "공원이나 공연장에서 물건을 잃어버렸어요",
  인연: "공연에서 마주친 사람을 다시 찾고 싶어요",
};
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

const relative = new Intl.RelativeTimeFormat("ko", { numeric: "auto" });
/** "3분 전"처럼 읽히는 시각. 글이 얼마나 신선한지가 중요한 게시판이다. */
export function ago(iso: string, now = Date.now()) {
  const minutes = Math.round((now - Date.parse(iso)) / 60000);
  if (minutes < 1) return "방금";
  if (minutes < 60) return relative.format(-minutes, "minute");
  if (minutes < 1440) return relative.format(-Math.round(minutes / 60), "hour");
  return relative.format(-Math.round(minutes / 1440), "day");
}
/** "2026-11-27T19:30" 같은 입력값을 사람이 읽는 꼴로. */
export function when(value?: string) {
  if (!value) return "";
  const [day, time] = value.split("T");
  const [, month, date] = day.split("-");
  return `${Number(month)}월 ${Number(date)}일` + (time ? ` ${time}` : "");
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
}: {
  hidden: boolean;
  places: Poi[];
  events: Entry[];
  close: () => void;
}) {
  const { board, topic, items, state, message } = useCommunity();
  const show = useCommunity((s) => s.show);
  const router = useRouter();
  const [writing, setWriting] = useState(false);
  const dialog = useDialogFocus<HTMLElement>(!hidden, close, !hidden && !writing);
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
          role="dialog"
          aria-modal="true"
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
            <button className="communityWrite" onClick={() => setWriting(true)}>
              <Pencil size={14} />글 남기기
            </button>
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
                  <button
                    key={post.id}
                    className="communityCard"
                    onClick={() => router.push(postPath(post.id))}
                  >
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
                  </button>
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
      {writing && (
        <Compose
          board={board}
          topic={topic}
          places={namedPlaces}
          events={events}
          close={() => setWriting(false)}
        />
      )}
    </>
  );
}

/** 지도에서 고르지 않고 장소 이름을 직접 적겠다는 표시. */
const TYPE_PLACE = "__직접입력";

/** 게시판마다 필요한 칸이 달라, 고른 게시판에 맞는 칸만 보여준다. */
export function Compose({
  board: initial,
  topic: initialTopic,
  places,
  events,
  close,
}: {
  board: Board;
  topic?: Topic;
  places: Poi[];
  events: Entry[];
  close: () => void;
}) {
  const write = useCommunity((state) => state.write);
  const [board, setBoard] = useState<Board>(initial);
  const [topic, setTopic] = useState<Topic>(initialTopic ?? "일행");
  const [initialForm] = useState(() => ({
    title: "",
    body: "",
    nickname: "",
    contact: "",
    facilityId: "",
    placeName: "",
    eventId: "",
    eventTitle: "",
    happensDay: "",
    happensTime: "",
    password: "",
    passwordConfirm: "",
  }));
  const [form, setForm] = useState(initialForm);
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const dialog = useDialogFocus<HTMLDivElement>(true, requestClose);
  const today = seoulDate();
  const [upcoming, past] = useMemo(
    () => [
      events.filter((e) => e.end! >= today),
      // 인연 글은 끝난 공연을 가리킨다. 최근 것부터 보여준다.
      events.filter((e) => e.end! < today).reverse(),
    ],
    [events, today],
  );
  const venues = places.filter((p) => p.kind === "venue");
  const asksEvent = board === "동행" || (board === "찾아요" && topic === "인연");
  const options = board === "동행" ? upcoming : past;
  const selectedEvent = options.find((event) => event.id === form.eventId);
  const optionalEvents = useMemo(
    () => [...events].sort((a, b) => (b.start ?? "").localeCompare(a.start ?? "")),
    [events],
  );
  const set = (key: string, value: string) => {
    setForm((f) => ({ ...f, [key]: value }));
    setError("");
  };
  const passwordProblem = postPasswordError(form.password, form.passwordConfirm);
  const showPasswordProblem = Boolean(error && passwordProblem);
  const passwordInvalid = showPasswordProblem &&
    (form.password.length < PASSWORD_MIN || form.password.length > PASSWORD_MAX);
  const passwordConfirmInvalid = showPasswordProblem && !passwordInvalid &&
    form.password !== form.passwordConfirm;

  function requestClose() {
    if (
      hasDraftContent(form) &&
      !window.confirm("작성 중인 내용이 사라져요. 그만둘까요?")
    )
      return;
    close();
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const passwordError = postPasswordError(form.password, form.passwordConfirm);
    if (passwordError) {
      setError(passwordError);
      return;
    }
    // 번호를 적을지는 글쓴이가 정한다. 공개된다는 사실만 한 번 알린다.
    if (
      [form.title, form.body, form.contact].some(hasPhoneNumber) &&
      !window.confirm("전화번호는 누구나 볼 수 있어요. 그대로 올릴까요?")
    )
      return;
    setSending(true);
    setError("");
    try {
      const picked = form.facilityId !== TYPE_PLACE ? form.facilityId : "";
      const draft = {
        board,
        topic: board === "찾아요" ? topic : undefined,
        title: form.title,
        body: form.body,
        nickname: form.nickname,
        contact: form.contact || undefined,
        facilityId: asksEvent ? undefined : picked,
        placeName: asksEvent || picked ? undefined : form.placeName || undefined,
        eventId: form.eventId || undefined,
        eventTitle: form.eventTitle || undefined,
        // 동행은 공연 기간 안에서 고른 날을 쓴다. 찾아요는 시간을 몰라도 올릴 수 있다.
        happensOn:
          board === "동행"
            ? form.happensDay
            : board === "꿀팁"
              ? undefined
              : [form.happensDay, form.happensTime].filter(Boolean).join("T"),
      } as Draft;
      await write(draft, {
        password: form.password || undefined,
        passwordConfirm: form.passwordConfirm || undefined,
      });
      close();
    } catch (problem) {
      setError((problem as Error).message);
      setSending(false);
    }
  }
  return (
    <div
      ref={dialog}
      className="eventStage"
      role="dialog"
      aria-modal="true"
      aria-label="글 남기기"
      tabIndex={-1}
      onPointerDown={(e) => e.target === e.currentTarget && requestClose()}
    >
      <form
        className="communityForm surface"
        onSubmit={submit}
        noValidate
        aria-label="글 남기기"
      >
        <header>
          <h2>글 남기기</h2>
          <button type="button" aria-label="닫기" onClick={requestClose}>
            <X size={18} />
          </button>
        </header>
        <div className="communityFormBody contextScroll">
          <label>
            게시판
            <select
              name="board"
              value={board}
              onChange={(e) => {
                setBoard(e.target.value as Board);
                setForm((current) => ({
                  ...current,
                  facilityId: "",
                  placeName: "",
                  eventId: "",
                  eventTitle: "",
                  happensDay: "",
                  happensTime: "",
                }));
                setError("");
              }}
            >
              {BOARDS.map((name) => (
                <option key={name} value={name}>
                  {BOARD_LABEL[name]}
                </option>
              ))}
            </select>
          </label>
          {board === "찾아요" && (
            <label>
              무엇을 찾나요
              <select
                name="topic"
                value={topic}
                onChange={(e) => setTopic(e.target.value as Topic)}
              >
                {TOPICS.map((name) => (
                  <option key={name} value={name}>
                    {TOPIC_LABEL[name]}: {TOPIC_HINT[name]}
                  </option>
                ))}
              </select>
            </label>
          )}
          {asksEvent ? (
            <>
              <label>
                공연
                <select
                  name="eventId"
                  value={form.eventId}
                  onChange={(e) => {
                    const picked = options.find((o) => o.id === e.target.value);
                    set("eventId", e.target.value);
                    set("eventTitle", picked?.title ?? "");
                    if (board === "동행")
                      set("happensDay", eventVisitDay(picked, today));
                  }}
                >
                  <option value="">
                    {options.length ? "공연을 고르세요" : "고를 공연이 없어요"}
                  </option>
                  {options.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.title}
                    </option>
                  ))}
                </select>
              </label>
              {board === "동행" && form.eventId && (
                <label>
                  같이 갈 날짜
                  <input
                    type="date"
                    name="happensDay"
                    value={form.happensDay}
                    min={selectedEvent?.start}
                    max={selectedEvent?.end}
                    required
                    onChange={(e) => set("happensDay", e.target.value)}
                  />
                </label>
              )}
              {board === "찾아요" && !form.eventId && (
                <label>
                  목록에 없다면 공연 이름을 직접
                  <input
                    value={form.eventTitle}
                    onChange={(e) => set("eventTitle", e.target.value)}
                    placeholder="예: 지난달 그 콘서트"
                  />
                </label>
              )}
            </>
          ) : (
            <>
              <label>
                {board === "꿀팁" ? "공연장" : "어디에서"}
                <select
                  name="facilityId"
                  value={form.facilityId}
                  onChange={(e) => set("facilityId", e.target.value)}
                >
                  <option value="">고르세요</option>
                  {(board === "꿀팁" ? venues : places).map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name.ko}
                    </option>
                  ))}
                  <option value={TYPE_PLACE}>직접 입력하기…</option>
                </select>
              </label>
              {form.facilityId === TYPE_PLACE && (
                <label>
                  장소 이름
                  <input
                    name="placeName"
                    value={form.placeName}
                    maxLength={LIMITS.placeName}
                    onChange={(e) => set("placeName", e.target.value)}
                    placeholder="예: 2번 게이트 앞 벤치"
                  />
                </label>
              )}
              <label>
                공연 태그 (선택)
                <select
                  name="eventId"
                  value={form.eventId}
                  onChange={(e) => {
                    const picked = optionalEvents.find(
                      (event) => event.id === e.target.value,
                    );
                    set("eventId", e.target.value);
                    set("eventTitle", picked?.title ?? "");
                  }}
                >
                  <option value="">공연을 태그하지 않아요</option>
                  {optionalEvents.map((event) => (
                    <option key={event.id} value={event.id}>
                      {event.title}
                    </option>
                  ))}
                </select>
              </label>
            </>
          )}
          {board === "찾아요" && topic !== "인연" && (
            // 몇 시였는지 기억하지 못하는 사람이 많다. 둘 다 비워도 올라간다.
            <div className="communityWhen">
              <label>
                언제 (선택)
                <input
                  type="date"
                  name="happensDay"
                  value={form.happensDay}
                  onChange={(e) => set("happensDay", e.target.value)}
                />
              </label>
              <label>
                몇 시쯤 (선택)
                <input
                  type="time"
                  name="happensTime"
                  value={form.happensTime}
                  disabled={!form.happensDay}
                  onChange={(e) => set("happensTime", e.target.value)}
                />
              </label>
            </div>
          )}
          <label>
            제목
            <input
              value={form.title}
              maxLength={LIMITS.title}
              onChange={(e) => set("title", e.target.value)}
              placeholder="한 줄로 알려주세요"
            />
          </label>
          <label>
            내용
            <textarea
              value={form.body}
              maxLength={LIMITS.body}
              rows={4}
              onChange={(e) => set("body", e.target.value)}
            />
          </label>
          <label>
            닉네임
            <input
              value={form.nickname}
              maxLength={LIMITS.nickname}
              onChange={(e) => set("nickname", e.target.value)}
            />
          </label>
          <label>
            오픈채팅 링크 (선택)
            <input
              value={form.contact}
              maxLength={LIMITS.contact}
              onChange={(e) => set("contact", e.target.value)}
              placeholder="https://open.kakao.com/..."
            />
          </label>
          <label>
            게시글 비밀번호
            <input
              type="password"
              value={form.password}
              minLength={PASSWORD_MIN}
              maxLength={PASSWORD_MAX}
              required
              aria-invalid={passwordInvalid || undefined}
              autoComplete="new-password"
              onChange={(e) => set("password", e.target.value)}
            />
          </label>
          <label>
            비밀번호 확인
            <input
              type="password"
              value={form.passwordConfirm}
              minLength={PASSWORD_MIN}
              maxLength={PASSWORD_MAX}
              required
              aria-invalid={passwordConfirmInvalid || undefined}
              autoComplete="new-password"
              onChange={(e) => set("passwordConfirm", e.target.value)}
            />
          </label>
          <p className="communityNotice">
            누구나 보는 글입니다. 적은 내용은 그대로 공개되니 남기고 싶지 않은
            것은 적지 마세요. 나중에 고치거나 지울 때 이 비밀번호가 필요합니다.
          </p>
        </div>
        {/* 되돌아온 이유는 스크롤 밖으로 밀리면 안 보인다. 단추 옆에 붙여 둔다.
            footer 요소는 전역적으로 화면 구석에 고정되므로 쓰지 않는다. */}
        <div className="communityFormFoot">
          {error && (
            <p className="communityError" role="alert">
              {error}
            </p>
          )}
          <button type="button" onClick={requestClose}>
            그만두기
          </button>
          <button type="submit" className="communitySubmit" disabled={sending}>
            <MessagesSquare size={15} />
            {sending ? "저장 중…" : "올리기"}
          </button>
        </div>
      </form>
    </div>
  );
}
