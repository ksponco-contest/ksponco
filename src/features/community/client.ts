import { create } from "zustand";
import type { Board, Post, Topic } from "@/lib/community/post";

const AUTHOR = "park-author",
  MINE = "park-mine";

/**
 * 이 브라우저를 알아보는 토큰. 로그인 대신 쓴다.
 * 서버는 이 값의 해시만 보관하므로, 토큰을 잃으면 쓴 글도 지울 수 없다.
 */
export function authorToken() {
  let token = localStorage.getItem(AUTHOR);
  if (!token) localStorage.setItem(AUTHOR, (token = crypto.randomUUID()));
  return token;
}

/** 내가 쓴 글 id. 지우기 단추를 어디에 보일지 정할 뿐, 권한은 서버가 본다. */
function mine(): string[] {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(MINE) ?? "[]");
    return Array.isArray(kept) ? kept : [];
  } catch {
    return [];
  }
}
const remember = (ids: string[]) =>
  localStorage.setItem(MINE, JSON.stringify(ids.slice(-100)));

async function call(method: string, query = "", body?: unknown) {
  const res = await fetch("/api/park/community" + query, {
    method,
    cache: "no-store",
    headers: {
      "x-park-author": authorToken(),
      ...(body ? { "content-type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = res.status === 204 ? {} : await res.json().catch(() => ({}));
  if (!res.ok) throw Error(data.message || "요청을 처리하지 못했습니다.");
  return data;
}

export type Draft = Omit<Post, "id" | "createdAt" | "reports" | "expiresAt">;

interface State {
  board: Board;
  topic?: Topic;
  items: Post[];
  state: "loading" | "ready" | "error";
  message: string;
  mine: string[];
  show: (board: Board, topic?: Topic) => void;
  load: () => Promise<void>;
  write: (draft: Draft) => Promise<void>;
  edit: (id: string, draft: Draft) => Promise<void>;
  remove: (id: string) => Promise<void>;
  report: (id: string) => Promise<void>;
}

export const useCommunity = create<State>((set, get) => ({
  board: "찾아요",
  topic: undefined,
  items: [],
  state: "loading",
  message: "",
  mine: [],
  show(board, topic) {
    set({ board, topic, state: "loading", items: [], message: "" });
    get().load();
  },
  async load() {
    const { board, topic } = get();
    const query =
      "?board=" +
      encodeURIComponent(board) +
      (topic ? "&topic=" + encodeURIComponent(topic) : "");
    try {
      const { items } = await call("GET", query);
      // 보는 사이에 다른 게시판으로 옮겼다면 늦게 온 응답은 버린다.
      if (get().board !== board || get().topic !== topic) return;
      set({ items, state: "ready", message: "", mine: mine() });
    } catch (error) {
      set({ state: "error", message: (error as Error).message });
    }
  },
  async write(draft) {
    const { post } = await call("POST", "", draft);
    remember([...mine(), post.id]);
    set({
      board: post.board,
      topic: post.board === "찾아요" ? post.topic : undefined,
    });
    await get().load();
  },
  async edit(id, draft) {
    const { post } = await call("PUT", "?id=" + encodeURIComponent(id), draft);
    set({
      board: post.board,
      topic: post.board === "찾아요" ? post.topic : undefined,
    });
    await get().load();
  },
  async remove(id) {
    await call("DELETE", "?id=" + encodeURIComponent(id));
    remember(mine().filter((kept) => kept !== id));
    await get().load();
  },
  async report(id) {
    await call("PATCH", "?id=" + encodeURIComponent(id));
    await get().load();
  },
}));
