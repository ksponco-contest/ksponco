"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  CalendarDays,
  Flag,
  HeartHandshake,
  Lightbulb,
  MapPin,
  MessagesSquare,
  Pencil,
  Search,
  Trash2,
  X,
} from "lucide-react";
import {
  BOARDS,
  LIMITS,
  TOPICS,
  contactHref,
  hasPlaceName,
  type Board,
  type Post,
  type Topic,
} from "@/lib/community/post";
import { useCommunity, type Draft } from "./client";
import { seoulDate, type Entry } from "@/features/visit/types";
import type { Poi } from "@/types/park";

const BOARD_LABEL: Record<Board, string> = {
  동행: "같이 가요",
  꿀팁: "대기 꿀팁",
  찾아요: "찾아요",
};
const BOARD_ICON = { 동행: HeartHandshake, 꿀팁: Lightbulb, 찾아요: Search };
const TOPIC_LABEL: Record<Topic, string> = {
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

const relative = new Intl.RelativeTimeFormat("ko", { numeric: "auto" });
/** "3분 전"처럼 읽히는 시각. 글이 얼마나 신선한지가 중요한 게시판이다. */
function ago(iso: string, now = Date.now()) {
  const minutes = Math.round((now - Date.parse(iso)) / 60000);
  if (minutes < 1) return "방금";
  if (minutes < 60) return relative.format(-minutes, "minute");
  if (minutes < 1440) return relative.format(-Math.round(minutes / 60), "hour");
  return relative.format(-Math.round(minutes / 1440), "day");
}
/** "2026-11-27T19:30" 같은 입력값을 사람이 읽는 꼴로. */
function when(value?: string) {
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
  choose,
  close,
}: {
  hidden: boolean;
  places: Poi[];
  events: Entry[];
  choose: (p: Poi) => void;
  close: () => void;
}) {
  const { board, topic, items, state, message, mine } = useCommunity();
  const show = useCommunity((s) => s.show);
  const [open, setOpen] = useState<Post | null>(null);
  const [writing, setWriting] = useState(false);
  const [editing, setEditing] = useState<Post | null>(null);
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
          className="communityModal"
          role="dialog"
          aria-modal="true"
          aria-label="올림픽공원 커뮤니티"
        >
          <header className="communityHead">
            <div>
              <small><MessagesSquare size={14} /> 올림픽공원 커뮤니티</small>
              <h2 id="community-main-title">지금 올림픽공원은...</h2>
            </div>
            <button aria-label="커뮤니티 닫기" onClick={close}>
              <X size={18} />
            </button>
          </header>
          <div className="communityBar">
            <nav className="communityTabs" aria-label="게시판 고르기">
            {BOARDS.map((name) => {
              const Icon = BOARD_ICON[name];
              return (
                <button
                  key={name}
                  aria-current={board === name ? "page" : undefined}
                  onClick={() => show(name, undefined)}
                >
                  <Icon size={14} />
                  {BOARD_LABEL[name]}
                </button>
              );
            })}
            </nav>
            <button className="communityWrite" onClick={() => setWriting(true)}>
              <Pencil size={14} />글 남기기
            </button>
          </div>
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
                onClick={() => setOpen(post)}
              >
                <span className="communityCardTop">
                  <b>{post.topic ? TOPIC_LABEL[post.topic] : BOARD_LABEL[post.board]}</b>
                  <small>{ago(post.createdAt)}</small>
                </span>
                <strong>{post.title}</strong>
                <small className="communityCardBody">{post.body}</small>
                <small className="communityCardFoot">
                  {post.eventTitle && (
                    <span><CalendarDays size={12} />{post.eventTitle}</span>
                  )}
                  {place && (
                    <span><MapPin size={12} />{place.name.ko}</span>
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
        </section>
      </div>
      {open && (
        <PostDetail
          post={open}
          place={postPlace(open, places)}
          isMine={mine.includes(open.id)}
          choose={choose}
          edit={() => {
            setEditing(open);
            setOpen(null);
          }}
          close={() => setOpen(null)}
        />
      )}
      {writing && (
        <Compose
          board={board}
          topic={topic}
          places={namedPlaces}
          events={events}
          close={() => setWriting(false)}
        />
      )}
      {editing && (
        <Compose
          board={editing.board}
          topic={editing.topic}
          post={editing}
          places={namedPlaces}
          events={events}
          close={() => setEditing(null)}
        />
      )}
    </>
  );
}

/** 글 한 편을 펼쳐 보는 창. 바깥을 누르거나 Esc로 닫는다. */
function PostDetail({
  post,
  place,
  isMine,
  choose,
  edit,
  close,
}: {
  post: Post;
  place?: Poi;
  isMine: boolean;
  choose: (p: Poi) => void;
  edit: () => void;
  close: () => void;
}) {
  const { remove, report } = useCommunity();
  const [busy, setBusy] = useState("");
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    first.current?.focus();
    const escape = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  }, [close]);
  const href = contactHref(post.contact);
  const run = async (what: string, job: () => Promise<void>) => {
    setBusy(what);
    try {
      await job();
      close();
    } catch (error) {
      setBusy((error as Error).message);
    }
  };
  return (
    <div
      className="eventStage"
      onPointerDown={(e) => e.target === e.currentTarget && close()}
    >
      <article
        className="communityDetail surface"
        role="dialog"
        aria-modal="true"
        aria-labelledby="community-title"
      >
        <header>
          <b>{post.topic ? TOPIC_LABEL[post.topic] : BOARD_LABEL[post.board]}</b>
          <small>{ago(post.createdAt)}</small>
          <button ref={first} aria-label="닫기" onClick={close}>
            <X size={18} />
          </button>
        </header>
        <div className="communityDetailBody contextScroll">
          <h2 id="community-title">{post.title}</h2>
          <p className="communityDetailMeta">
            {post.nickname}
            {post.happensOn && " · " + when(post.happensOn)}
          </p>
          <p className="communityBody">{post.body}</p>
          <dl>
            {post.eventTitle && (
              <div className="dlrow">
                <dt>공연</dt>
                <dd>{post.eventTitle}</dd>
              </div>
            )}
            {place && (
              <div className="dlrow">
                <dt>장소</dt>
                <dd>
                  <button onClick={() => (choose(place), close())}>
                    {place.name.ko} 지도에서 보기
                  </button>
                </dd>
              </div>
            )}
            {post.contact && (
              <div className="dlrow">
                <dt>연락</dt>
                <dd>
                  {href ? (
                    <a href={href} target="_blank" rel="noreferrer noopener">
                      {post.contact}
                    </a>
                  ) : (
                    post.contact
                  )}
                </dd>
              </div>
            )}
          </dl>
          <div className="communityActions">
            <button
              onClick={() => run("신고", () => report(post.id))}
              disabled={Boolean(busy)}
            >
              <Flag size={14} />
              신고
            </button>
            {isMine && (
              <>
                <button onClick={edit} disabled={Boolean(busy)}>
                  <Pencil size={14} />
                  수정
                </button>
                <button
                  className="communityDelete"
                  onClick={() => run("삭제", () => remove(post.id))}
                  disabled={Boolean(busy)}
                >
                  <Trash2 size={14} />
                  삭제
                </button>
              </>
            )}
          </div>
          {busy && busy !== "신고" && busy !== "삭제" && (
            <p className="notice" role="alert">
              {busy}
            </p>
          )}
        </div>
      </article>
    </div>
  );
}

/** 게시판마다 필요한 칸이 달라, 고른 게시판에 맞는 칸만 보여준다. */
function Compose({
  board: initial,
  topic: initialTopic,
  post,
  places,
  events,
  close,
}: {
  board: Board;
  topic?: Topic;
  post?: Post;
  places: Poi[];
  events: Entry[];
  close: () => void;
}) {
  const { write, edit } = useCommunity();
  const [board, setBoard] = useState<Board>(initial);
  const [topic, setTopic] = useState<Topic>(initialTopic ?? "일행");
  const [form, setForm] = useState({
    title: post?.title ?? "",
    body: post?.body ?? "",
    nickname: post?.nickname ?? "",
    contact: post?.contact ?? "",
    facilityId: post?.facilityId ?? "",
    eventId: post?.eventId ?? "",
    eventTitle: post?.eventTitle ?? "",
    happensOn: post?.happensOn ?? "",
  });
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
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
  const optionalEvents = useMemo(
    () => [...events].sort((a, b) => (b.start ?? "").localeCompare(a.start ?? "")),
    [events],
  );
  const set = (key: string, value: string) =>
    setForm((f) => ({ ...f, [key]: value }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSending(true);
    setError("");
    try {
      const draft = {
        board,
        topic: board === "찾아요" ? topic : undefined,
        title: form.title,
        body: form.body,
        nickname: form.nickname,
        contact: board === "꿀팁" ? undefined : form.contact,
        facilityId: asksEvent ? undefined : form.facilityId,
        eventId: form.eventId || undefined,
        eventTitle: form.eventTitle || undefined,
        happensOn: board === "꿀팁" ? undefined : form.happensOn,
      } as Draft;
      if (post) await edit(post.id, draft);
      else await write(draft);
      close();
    } catch (problem) {
      setError((problem as Error).message);
      setSending(false);
    }
  }
  return (
    <div
      className="eventStage"
      onPointerDown={(e) => e.target === e.currentTarget && close()}
    >
      <form
        className="communityForm surface"
        onSubmit={submit}
        aria-label={post ? "글 수정" : "글 남기기"}
      >
        <header>
          <h2>{post ? "글 수정" : "글 남기기"}</h2>
          <button type="button" aria-label="닫기" onClick={close}>
            <X size={18} />
          </button>
        </header>
        <div className="communityFormBody contextScroll">
          <label>
            게시판
            <select
              name="board"
              value={board}
              onChange={(e) => setBoard(e.target.value as Board)}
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
                    {TOPIC_LABEL[name]} — {TOPIC_HINT[name]}
                  </option>
                ))}
              </select>
            </label>
          )}
          {topic === "인연" && board === "찾아요" && (
            <p className="communityNotice">
              상대의 실명·연락처·직장·사진은 적지 마세요. 그날 그 자리를 떠올릴
              만큼만 적고, 연락은 <b>내 오픈채팅 링크</b>로 받습니다.
            </p>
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
                    if (board === "동행") set("happensOn", picked?.start ?? "");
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
                </select>
              </label>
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
            <label>
              언제
              <input
                type="datetime-local"
                value={form.happensOn}
                onChange={(e) => set("happensOn", e.target.value)}
              />
            </label>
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
          {board !== "꿀팁" && (
            <label>
              연락 받을 방법
              <input
                value={form.contact}
                maxLength={LIMITS.contact}
                onChange={(e) => set("contact", e.target.value)}
                placeholder="https://open.kakao.com/..."
              />
            </label>
          )}
          <p className="communityNotice">
            누구나 보는 글입니다. 전화번호는 남길 수 없고, 이 브라우저에서만
            수정하거나 삭제할 수 있어요.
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
          <button type="button" onClick={close}>
            그만두기
          </button>
          <button type="submit" className="communitySubmit" disabled={sending}>
            <MessagesSquare size={15} />
            {sending ? "저장 중…" : post ? "수정 완료" : "올리기"}
          </button>
        </div>
      </form>
    </div>
  );
}
