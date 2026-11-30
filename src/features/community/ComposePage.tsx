"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  CalendarDays,
  Check,
  HeartHandshake,
  Lightbulb,
  MapPin,
  MessagesSquare,
  PenLine,
  Search,
  Tag,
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
  postPasswordError,
  type Board,
  type Topic,
} from "@/lib/community/post";
import type { PlaceOption } from "@/lib/community/places";
import { showDates } from "@/lib/park/egress";
import { refresh, useVisit } from "@/features/visit/client";
import { EventPoster, eventDates } from "@/features/visit/Panel";
import { eventVisitDay, seoulDate, type Entry } from "@/features/visit/types";
import { postPath, useCommunity, type Draft } from "./client";
import { CommunityShell } from "./CommunityShell";
import { BOARD_LABEL, TOPIC_LABEL } from "./labels";

const BOARD_INFO: Record<Board, { hint: string; Icon: typeof Lightbulb }> = {
  꿀팁: { hint: "대기 줄·자리 잡기 요령", Icon: Lightbulb },
  동행: { hint: "공연 같이 갈 사람", Icon: HeartHandshake },
  찾아요: { hint: "일행·분실물·인연", Icon: Search },
};
const TOPIC_HINT: Record<Topic, string> = {
  일행: "함께 온 일행과 헤어졌어요",
  분실: "물건을 잃어버렸어요",
  인연: "공연에서 마주친 사람을 찾아요",
};
/** 게시판마다 무엇을 적으면 되는지 보여 주는 예시. */
const EXAMPLE: Record<Board | Topic, { title: string; body: string }> = {
  꿀팁: { title: "KSPO DOME 스탠딩은 2번 게이트가 빨라요", body: "줄이 어디에 몰리는지, 언제 오면 좋은지 알려주세요." },
  동행: { title: "끝나고 같이 저녁 드실 분", body: "몇 명을 찾는지, 어디서 만날지 적어주세요." },
  찾아요: { title: "", body: "" },
  일행: { title: "평화의광장에서 일행을 놓쳤어요", body: "옷차림과 지금 기다리는 자리를 적어주세요." },
  분실: { title: "KSPO DOME 좌석에 에어팟을 두고 왔어요", body: "물건 생김새와 잃어버린 때·자리를 적어주세요." },
  인연: { title: "B구역 3열에서 같이 떼창하신 분", body: "그날 어디에 있었는지, 어떤 순간이었는지 적어주세요." },
};
/** 장소 선택지를 찾기 쉽게 종류별로 묶는다. */
const PLACE_GROUPS: [string, PlaceOption["kind"][]][] = [
  ["공연장", ["venue"]],
  ["광장·명소", ["plaza", "lawn"]],
  ["출입문·지하철역", ["gate", "station"]],
  ["주차장", ["parking"]],
  ["편의시설", ["amenity"]],
];
const WEEKDAY = ["일", "월", "화", "수", "목", "금", "토"];
const dayLabel = (date: string) => {
  const [, m, d] = date.split("-").map(Number);
  return `${m}/${d}(${WEEKDAY[new Date(date + "T00:00:00Z").getUTCDay()]})`;
};
const clock = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
const shiftDay = (date: string, days: number) => {
  const d = new Date(date + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

/** 지난 3개월 공연은 인연 글에서만 쓴다. 페이지를 연 동안 한 번만 받는다(서버·CDN 12시간 캐시). */
let pastRequest: Promise<Entry[]> | undefined;
function usePastEvents(enabled: boolean) {
  const [items, setItems] = useState<Entry[] | undefined>(undefined);
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    pastRequest ??= fetch("/api/park/past-events")
      .then((res) => (res.ok ? res.json() : { items: [] }))
      .then((data) => (Array.isArray(data.items) ? (data.items as Entry[]) : []))
      .catch(() => {
        pastRequest = undefined;
        return [];
      });
    pastRequest.then((list) => live && setItems(list));
    return () => {
      live = false;
    };
  }, [enabled]);
  return items;
}

const EMPTY_FORM = {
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
};
type Form = typeof EMPTY_FORM;
/** 뒤로 가기로 나가도 쓰던 글이 남게, 비밀번호를 뺀 내용을 탭이 열린 동안 보관한다. */
const DRAFT_KEY = "park-community-draft";
function readDraft(): { board: Board; topic: Topic; form: Form } | null {
  try {
    const saved = JSON.parse(sessionStorage.getItem(DRAFT_KEY) ?? "null");
    return saved && BOARDS.includes(saved.board) ? saved : null;
  } catch {
    return null;
  }
}
function clearDraft() {
  try {
    sessionStorage.removeItem(DRAFT_KEY);
  } catch {}
}

/** 공연 한 줄: 포스터, 제목, 공연장·기간. 고르면 강조된다. */
function EventOption({
  event,
  picked,
  badge,
  choose,
}: {
  event: Entry;
  picked: boolean;
  badge?: string;
  choose: () => void;
}) {
  return (
    <button type="button" className="composeEvent" aria-pressed={picked} onClick={choose}>
      <EventPoster key={event.imageUrl} event={event} />
      <span>
        <strong>{event.title}</strong>
        <small>
          {event.place} · {eventDates(event)}
        </small>
      </span>
      {picked ? <Check size={18} aria-hidden="true" /> : badge && <b>{badge}</b>}
    </button>
  );
}

function Section({ step, title, children }: { step: number; title: string; children: React.ReactNode }) {
  return (
    <section className="composeSection" aria-labelledby={`compose-step-${step}`}>
      <h2 id={`compose-step-${step}`}>
        <span aria-hidden="true">{step}</span>
        {title}
      </h2>
      {children}
    </section>
  );
}

/**
 * 커뮤니티 글쓰기 페이지. 지도에서 열면(overlay) 지도를 그대로 둔 채 위를 덮고,
 * 주소(/community/new)로 바로 들어오면 단독 페이지로 그린다.
 * 게시판을 고르면 그 게시판에 필요한 칸만 2번 구간에 나온다.
 */
export function ComposePage({
  places,
  initialBoard,
  initialTopic,
  overlay = false,
}: {
  places: PlaceOption[];
  initialBoard?: Board;
  initialTopic?: Topic;
  overlay?: boolean;
}) {
  const router = useRouter();
  const write = useCommunity((state) => state.write);
  const eventsFeed = useVisit((s) => s.data.events);
  // 단독 페이지로 들어오면 지도가 없어 공연 목록이 아직 없다. 한 번만 받는다.
  useEffect(() => {
    if (!eventsFeed) void refresh("events");
  }, [eventsFeed]);
  const [board, setBoard] = useState<Board>(initialBoard ?? "동행");
  const [topic, setTopic] = useState<Topic>(initialTopic ?? "일행");
  const [form, setForm] = useState<Form>(EMPTY_FORM);
  const [restored, setRestored] = useState(false);
  const [typingEvent, setTypingEvent] = useState(false);
  const [placeQuery, setPlaceQuery] = useState("");
  const [eventQuery, setEventQuery] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const today = seoulDate();

  // 지난번에 쓰다 만 글이 있으면 이어서 쓴다.
  useEffect(() => {
    const saved = readDraft();
    if (!saved || !hasDraftContent(saved.form)) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setBoard(saved.board);
    setTopic(saved.topic);
    setForm({ ...EMPTY_FORM, ...saved.form, password: "", passwordConfirm: "" });
    setRestored(true);
  }, []);
  useEffect(() => {
    try {
      if (hasDraftContent(form))
        sessionStorage.setItem(
          DRAFT_KEY,
          JSON.stringify({ board, topic, form: { ...form, password: "", passwordConfirm: "" } }),
        );
    } catch {}
  }, [board, topic, form]);

  const set = (patch: Partial<Form>) => {
    setForm((f) => ({ ...f, ...patch }));
    setError("");
  };
  const close = useCallback(() => {
    if (hasDraftContent(form) && !window.confirm("작성 중인 내용이 사라져요. 그만둘까요?")) return;
    clearDraft();
    if (overlay) router.back();
    else router.push("/?mode=community");
  }, [form, overlay, router]);

  const upcoming = useMemo(
    () => (eventsFeed?.items ?? []).filter((e) => e.end! >= today),
    [eventsFeed, today],
  );
  const isMeeting = board === "찾아요" && topic === "인연";
  const past = usePastEvents(isMeeting);
  const pastByMonth = useMemo(() => {
    const q = eventQuery.trim();
    const groups = new Map<string, Entry[]>();
    for (const e of past ?? []) {
      if (q && !`${e.title} ${e.place}`.includes(q)) continue;
      const key = e.end!.slice(0, 7);
      groups.set(key, [...(groups.get(key) ?? []), e]);
    }
    return [...groups];
  }, [past, eventQuery]);
  const eventList = [...upcoming, ...(past ?? [])];
  const pickedEvent = eventList.find((e) => e.id === form.eventId);
  const pickedPlace = places.find((p) => p.id === form.facilityId);
  const venues = places.filter((p) => p.kind === "venue");
  const showDays = useMemo(
    () =>
      board === "동행" && pickedEvent
        ? showDates(pickedEvent).filter((d) => d.date >= today)
        : [],
    [board, pickedEvent, today],
  );

  function chooseBoard(next: Board) {
    setBoard(next);
    setTypingEvent(false);
    set({ facilityId: "", placeName: "", eventId: "", eventTitle: "", happensDay: "", happensTime: "" });
  }
  function chooseEvent(event: Entry) {
    const same = form.eventId === event.id;
    setTypingEvent(false);
    set({
      eventId: same ? "" : event.id,
      eventTitle: same ? "" : event.title,
      happensDay: same || board !== "동행" ? form.happensDay : eventVisitDay(event, today),
    });
  }

  // 아직 비어 있는 필수 칸. 단추 옆에 보여 줄 뿐, 막지는 않는다(최종 판단은 서버).
  const missing = [
    board === "동행" && !form.eventId && "공연",
    board === "동행" && form.eventId && !form.happensDay && "날짜",
    isMeeting && !form.eventId && !form.eventTitle.trim() && "공연",
    board === "꿀팁" && !form.facilityId && !form.placeName.trim() && "공연장",
    board === "찾아요" && !isMeeting && !form.facilityId && !form.placeName.trim() && "장소",
    !form.title.trim() && "제목",
    !form.body.trim() && "내용",
    !form.nickname.trim() && "닉네임",
    postPasswordError(form.password, form.passwordConfirm) && "비밀번호",
  ].filter(Boolean) as string[];

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const passwordError = postPasswordError(form.password, form.passwordConfirm);
    if (passwordError) return setError(passwordError);
    // 번호를 적을지는 글쓴이가 정한다. 공개된다는 사실만 한 번 알린다.
    if (
      [form.title, form.body, form.contact].some(hasPhoneNumber) &&
      !window.confirm("전화번호는 누구나 볼 수 있어요. 그대로 올릴까요?")
    )
      return;
    setSending(true);
    setError("");
    try {
      const asksEvent = board === "동행" || isMeeting;
      const draft = {
        board,
        topic: board === "찾아요" ? topic : undefined,
        title: form.title,
        body: form.body,
        nickname: form.nickname,
        contact: form.contact || undefined,
        facilityId: asksEvent ? undefined : form.facilityId || undefined,
        placeName: asksEvent || form.facilityId ? undefined : form.placeName || undefined,
        eventId: form.eventId || undefined,
        eventTitle: form.eventTitle || undefined,
        // 동행은 공연일을, 찾아요(일행·분실)는 알면 날짜·시각을 적는다.
        happensOn:
          board === "동행"
            ? form.happensDay
            : board === "꿀팁" || isMeeting
              ? undefined
              : [form.happensDay, form.happensTime].filter(Boolean).join("T") || undefined,
      } as Draft;
      const post = await write(draft, {
        password: form.password || undefined,
        passwordConfirm: form.passwordConfirm || undefined,
      });
      clearDraft();
      // 올린 글로 바로 간다. 글쓰기 화면을 기록에서 바꿔 끼워 뒤로 가기가 지도로 간다.
      router.replace(postPath(post.id));
    } catch (problem) {
      setError((problem as Error).message);
      setSending(false);
    }
  }

  const example = EXAMPLE[board === "찾아요" ? topic : board];
  const summary = [
    board === "찾아요" ? `찾아요 · ${TOPIC_LABEL[topic]}` : BOARD_LABEL[board],
    pickedEvent?.title ?? (form.eventTitle || undefined),
    board === "동행" && form.happensDay ? dayLabel(form.happensDay) : undefined,
    pickedPlace?.name.ko ?? (form.placeName || undefined),
  ].filter(Boolean) as string[];

  const placeMatches = placeQuery.trim()
    ? places.filter((p) => p.name.ko.includes(placeQuery.trim())).slice(0, 30)
    : [];

  /** 장소 고르기: 이름 검색, 아니면 종류별로 접힌 목록. 목록에 없으면 직접 적는다. */
  const placePicker = (choices: PlaceOption[], grouped: boolean) => (
    <div className="composePlaces">
      {grouped && (
        <label className="composeSearch">
          <Search size={15} aria-hidden="true" />
          <input
            value={placeQuery}
            onChange={(e) => setPlaceQuery(e.target.value)}
            placeholder="장소 이름으로 찾기 (예: 평화의 광장)"
            aria-label="장소 이름으로 찾기"
          />
        </label>
      )}
      {grouped && placeQuery.trim() ? (
        <div className="composeChips">
          {placeMatches.map((p) => (
            <button key={p.id} type="button" aria-pressed={form.facilityId === p.id} onClick={() => set({ facilityId: p.id, placeName: "" })}>
              {p.name.ko}
            </button>
          ))}
          {!placeMatches.length && <small className="composeNote">찾는 장소가 없어요. 아래에서 직접 적어주세요.</small>}
        </div>
      ) : grouped ? (
        PLACE_GROUPS.map(([label, kinds]) => {
          const list = choices.filter((p) => kinds.includes(p.kind));
          if (!list.length) return null;
          const has = list.some((p) => p.id === form.facilityId);
          return (
            <details key={label} className="composeGroup" open={has || undefined}>
              <summary>
                {label} <small>{list.length}</small>
              </summary>
              <div className="composeChips">
                {list.map((p) => (
                  <button key={p.id} type="button" aria-pressed={form.facilityId === p.id} onClick={() => set({ facilityId: p.id, placeName: "" })}>
                    {p.name.ko}
                  </button>
                ))}
              </div>
            </details>
          );
        })
      ) : (
        <div className="composeChips">
          {choices.map((p) => (
            <button key={p.id} type="button" aria-pressed={form.facilityId === p.id} onClick={() => set({ facilityId: p.id, placeName: "" })}>
              {p.name.ko}
            </button>
          ))}
        </div>
      )}
      <label>
        목록에 없으면 직접 적기
        <input
          value={form.placeName}
          maxLength={LIMITS.placeName}
          onChange={(e) => set({ placeName: e.target.value, facilityId: "" })}
          placeholder="예: 2번 게이트 앞 벤치"
        />
      </label>
    </div>
  );

  /** 꿀팁·일행·분실 글에 공연을 덧붙이는 접힌 칸. */
  const eventTag = (
    <details className="composeGroup composeTag" open={Boolean(form.eventId) || undefined}>
      <summary>
        <Tag size={14} aria-hidden="true" /> 공연 태그 추가 <small>선택</small>
      </summary>
      <div className="composeEvents">
        {upcoming.map((e) => (
          <EventOption key={e.id} event={e} picked={form.eventId === e.id} choose={() => chooseEvent(e)} />
        ))}
        {!upcoming.length && <small className="composeNote">태그할 공연이 없어요.</small>}
      </div>
    </details>
  );

  return (
    <CommunityShell overlay={overlay} close={close} label="글 남기기">
      <form className="communityArticle communityCompose" onSubmit={submit} noValidate aria-label="글 남기기">
        <header className="composeHead">
          <div>
            <h1>
              <PenLine size={20} aria-hidden="true" /> 글 남기기
            </h1>
            <p className="composeSummary" aria-label="지금 고른 내용">
              {summary.map((s) => (
                <span key={s}>{s}</span>
              ))}
            </p>
          </div>
          <button type="button" className="composeClose" aria-label="그만두기" onClick={close}>
            <X size={18} />
          </button>
        </header>
        {restored && (
          <p className="composeRestored" role="status">
            쓰다 만 글을 불러왔어요.
            <button
              type="button"
              onClick={() => {
                clearDraft();
                setForm(EMPTY_FORM);
                setRestored(false);
              }}
            >
              새로 쓰기
            </button>
          </p>
        )}

        <Section step={1} title="무엇을 남길까요">
          <div className="composeBoards" role="radiogroup" aria-label="게시판">
            {BOARDS.map((name) => {
              const { Icon, hint } = BOARD_INFO[name];
              return (
                <button key={name} type="button" role="radio" aria-checked={board === name} onClick={() => chooseBoard(name)}>
                  <Icon size={18} aria-hidden="true" />
                  <strong>{BOARD_LABEL[name]}</strong>
                  <small>{hint}</small>
                </button>
              );
            })}
          </div>
          {board === "찾아요" && (
            <div className="composeChips composeTopics" role="radiogroup" aria-label="무엇을 찾나요">
              {TOPICS.map((name) => (
                <button
                  key={name}
                  type="button"
                  role="radio"
                  aria-checked={topic === name}
                  onClick={() => {
                    setTopic(name);
                    setTypingEvent(false);
                    set({ facilityId: "", placeName: "", eventId: "", eventTitle: "", happensDay: "", happensTime: "" });
                  }}
                >
                  {TOPIC_LABEL[name]}
                  <small>{TOPIC_HINT[name]}</small>
                </button>
              ))}
            </div>
          )}
        </Section>

        {board === "동행" && (
          <Section step={2} title="어느 공연에 같이 갈까요">
            <div className="composeEvents">
              {upcoming.map((e) => (
                <EventOption
                  key={e.id}
                  event={e}
                  picked={form.eventId === e.id}
                  badge={e.start! <= today ? "진행 중" : "D-" + Math.round((Date.parse(e.start!) - Date.parse(today)) / 86400000)}
                  choose={() => chooseEvent(e)}
                />
              ))}
              {!upcoming.length && (
                <small className="composeNote">{eventsFeed ? "다가오는 공연이 없어요." : "공연을 불러오는 중…"}</small>
              )}
            </div>
            {pickedEvent && (
              <div className="composeDays">
                <p>
                  <CalendarDays size={15} aria-hidden="true" /> 같이 갈 날
                </p>
                {showDays.length ? (
                  <div className="composeChips" role="radiogroup" aria-label="같이 갈 날">
                    {showDays.map((d) => (
                      <button key={d.date} type="button" role="radio" aria-checked={form.happensDay === d.date} onClick={() => set({ happensDay: d.date })}>
                        {dayLabel(d.date)} <small>{d.starts.map(clock).join(" · ")}</small>
                      </button>
                    ))}
                  </div>
                ) : (
                  // 일정 문장에서 공연일을 읽지 못한 공연은 기간 안에서 고른다.
                  <input
                    type="date"
                    value={form.happensDay}
                    min={pickedEvent.start! > today ? pickedEvent.start : today}
                    max={pickedEvent.end}
                    aria-label="같이 갈 날짜"
                    onChange={(e) => set({ happensDay: e.target.value })}
                  />
                )}
              </div>
            )}
          </Section>
        )}

        {isMeeting && (
          <Section step={2} title="어느 공연이었나요">
            <label className="composeSearch">
              <Search size={15} aria-hidden="true" />
              <input
                value={eventQuery}
                onChange={(e) => setEventQuery(e.target.value)}
                placeholder="공연 이름이나 공연장으로 찾기"
                aria-label="지난 공연 찾기"
              />
            </label>
            {past === undefined ? (
              <small className="composeNote">지난 3개월 공연을 불러오는 중…</small>
            ) : (
              pastByMonth.map(([month, list], i) => (
                <details key={month} className="composeGroup" open={i === 0 || list.some((e) => e.id === form.eventId) || Boolean(eventQuery.trim()) || undefined}>
                  <summary>
                    {Number(month.slice(5))}월 공연 <small>{list.length}</small>
                  </summary>
                  <div className="composeEvents">
                    {list.map((e) => (
                      <EventOption key={e.id} event={e} picked={form.eventId === e.id} choose={() => chooseEvent(e)} />
                    ))}
                  </div>
                </details>
              ))
            )}
            {past && !pastByMonth.length && <small className="composeNote">지난 3개월 안에 맞는 공연이 없어요.</small>}
            {typingEvent ? (
              <label>
                공연 이름
                <input
                  value={form.eventTitle}
                  autoFocus
                  onChange={(e) => set({ eventTitle: e.target.value, eventId: "" })}
                  placeholder="예: 지난달 그 콘서트"
                />
              </label>
            ) : (
              <button type="button" className="composeLink" onClick={() => { setTypingEvent(true); set({ eventId: "" }); }}>
                목록에 없어요 · 공연 이름 직접 적기
              </button>
            )}
          </Section>
        )}

        {board === "꿀팁" && (
          <Section step={2} title="어느 공연장 이야기인가요">
            {placePicker(venues, false)}
            {eventTag}
          </Section>
        )}

        {board === "찾아요" && !isMeeting && (
          <Section step={2} title={topic === "분실" ? "어디서 잃어버렸나요" : "어디에서 헤어졌나요"}>
            {placePicker(places, true)}
            <div className="composeWhen">
              <p>
                <CalendarDays size={15} aria-hidden="true" /> 언제 <small>선택</small>
              </p>
              <div className="composeChips">
                <button type="button" aria-pressed={form.happensDay === today} onClick={() => set({ happensDay: today })}>
                  오늘
                </button>
                <button type="button" aria-pressed={form.happensDay === shiftDay(today, -1)} onClick={() => set({ happensDay: shiftDay(today, -1) })}>
                  어제
                </button>
                <input type="date" value={form.happensDay} max={today} aria-label="날짜" onChange={(e) => set({ happensDay: e.target.value })} />
                <input
                  type="time"
                  value={form.happensTime}
                  disabled={!form.happensDay}
                  aria-label="몇 시쯤"
                  onChange={(e) => set({ happensTime: e.target.value })}
                />
              </div>
            </div>
            {eventTag}
          </Section>
        )}

        <Section step={3} title="내용">
          <label>
            제목
            <input
              value={form.title}
              maxLength={LIMITS.title}
              onChange={(e) => set({ title: e.target.value })}
              placeholder={example.title ? "예: " + example.title : "한 줄로 알려주세요"}
            />
          </label>
          <label>
            내용
            <textarea
              value={form.body}
              maxLength={LIMITS.body}
              rows={5}
              onChange={(e) => set({ body: e.target.value })}
              placeholder={example.body}
            />
          </label>
        </Section>

        <Section step={4} title="연락과 글 관리">
          <div className="composeTwo">
            <label>
              닉네임
              <input value={form.nickname} maxLength={LIMITS.nickname} onChange={(e) => set({ nickname: e.target.value })} />
            </label>
            <label>
              오픈채팅 링크 <small>선택</small>
              <input
                value={form.contact}
                maxLength={LIMITS.contact}
                onChange={(e) => set({ contact: e.target.value })}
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
                autoComplete="new-password"
                onChange={(e) => set({ password: e.target.value })}
              />
            </label>
            <label>
              비밀번호 확인
              <input
                type="password"
                value={form.passwordConfirm}
                minLength={PASSWORD_MIN}
                maxLength={PASSWORD_MAX}
                autoComplete="new-password"
                onChange={(e) => set({ passwordConfirm: e.target.value })}
              />
            </label>
          </div>
          <p className="communityNotice">
            <MapPin size={13} aria-hidden="true" /> 누구나 보는 글이에요. 남기고 싶지 않은 것은 적지 마세요. 나중에
            고치거나 지울 때 이 비밀번호가 필요해요({PASSWORD_MIN}자 이상).
          </p>
        </Section>

        <div className="composeFoot">
          {error ? (
            <p className="communityError" role="alert">
              {error}
            </p>
          ) : (
            <p className="composeMissing" aria-live="polite">
              {missing.length ? `남은 항목: ${missing.join(" · ")}` : "모두 채웠어요"}
            </p>
          )}
          <button type="button" onClick={close}>
            그만두기
          </button>
          <button type="submit" className="communitySubmit" disabled={sending}>
            <MessagesSquare size={15} />
            {sending ? "올리는 중…" : "올리기"}
          </button>
        </div>
      </form>
    </CommunityShell>
  );
}
