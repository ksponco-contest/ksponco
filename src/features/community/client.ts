import { create } from "zustand";
import type { Board, Comment, Post, Topic } from "@/lib/community/post";

const AUTHOR = "park-author",
  MINE = "park-mine";

export const postPath = (id: string) => `/community/${encodeURIComponent(id)}`;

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

export type Draft = Omit<
  Post,
  "id" | "createdAt" | "reports" | "expiresAt" | "updatedAt" | "access" | "canManage"
>;
export interface PasswordProof { password?: string; passwordConfirm?: string }

export async function getPost(id: string): Promise<Post> {
  return (await call("GET", "?id=" + encodeURIComponent(id))).post;
}
export async function getComments(postId: string): Promise<Comment[]> {
  const data = await callNested("GET", postId);
  return data.items;
}
export interface CommentDraft {
  nickname: string;
  body: string;
  password: string;
  passwordConfirm: string;
}
export async function writeComment(postId: string, draft: CommentDraft): Promise<Comment> {
  return (await callNested("POST", postId, undefined, draft)).comment;
}
export async function removeComment(postId: string, commentId: string, password: string) {
  await callNested("DELETE", postId, commentId, { password });
}
export async function reportComment(postId: string, commentId: string) {
  await callNested("PATCH", postId, commentId);
}
async function callNested(method: string, postId: string, commentId?: string, body?: unknown) {
  const path = `/api/park/community/${encodeURIComponent(postId)}/comments` +
    (commentId ? `/${encodeURIComponent(commentId)}` : "");
  const res = await fetch(path, {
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

interface State {
  board: Board;
  topic?: Topic;
  items: Post[];
  state: "loading" | "ready" | "error";
  message: string;
  mine: string[];
  show: (board: Board, topic?: Topic) => void;
  load: () => Promise<void>;
  write: (draft: Draft, proof?: PasswordProof) => Promise<Post>;
  edit: (id: string, draft: Draft, proof?: PasswordProof) => Promise<Post>;
  remove: (id: string, proof?: PasswordProof) => Promise<void>;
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
  async write(draft, proof) {
    const { post } = await call("POST", "", { ...draft, ...proof });
    remember([...mine(), post.id]);
    set({
      board: post.board,
      topic: post.board === "찾아요" ? post.topic : undefined,
    });
    await get().load();
    return post;
  },
  async edit(id, draft, proof) {
    const { post } = await call("PUT", "?id=" + encodeURIComponent(id), { ...draft, ...proof });
    set({
      board: post.board,
      topic: post.board === "찾아요" ? post.topic : undefined,
    });
    await get().load();
    return post;
  },
  async remove(id, proof) {
    await call("DELETE", "?id=" + encodeURIComponent(id), proof);
    remember(mine().filter((kept) => kept !== id));
    await get().load();
  },
  async report(id) {
    await call("PATCH", "?id=" + encodeURIComponent(id));
    await get().load();
  },
}));
