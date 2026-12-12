import { create } from "zustand";
import type { Board, Comment, Post, Topic } from "@/lib/community/post";
import { track } from "@/lib/analytics";

const AUTHOR = "park-author",
  MINE = "park-mine";

export const postPath = (id: string) => `/community/${encodeURIComponent(id)}`;

/**
 * 이 브라우저를 알아보는 토큰. 로그인 대신 쓴다.
 * 서버는 이 값의 해시만 보관하므로, 토큰을 잃으면 쓴 글도 지울 수 없다.
 */
export function authorToken() {
  let token = localStorage.getItem(AUTHOR);
  if (!token) localStorage.setItem(AUTHOR, (token = randomUUID()));
  return token;
}

/**
 * crypto.randomUUID는 HTTPS(보안 컨텍스트)에서만 있다. 같은 Wi-Fi의 아이패드에서
 * http://<맥 IP>:3000으로 dev 서버를 열 때도 글을 쓸 수 있게 getRandomValues로 같은 형식을 만든다.
 */
function randomUUID(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const hex = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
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

/**
 * 글 상세가 글과 댓글을 동시에 요청하게 하는 자리. 글 화면이 열릴 때 미리 요청해 두고,
 * 댓글 영역이 처음 그려질 때 takePrefetchedComments로 한 번만 꺼내 쓴다.
 */
const prefetched = new Map<string, Promise<Comment[]>>();
export function prefetchComments(postId: string) {
  if (prefetched.has(postId)) return;
  const request = getComments(postId);
  // 글을 못 찾아 댓글 영역이 끝내 안 나와도 처리되지 않은 거부로 남지 않게 한다.
  request.catch(() => {});
  prefetched.set(postId, request);
}
export function takePrefetchedComments(postId: string) {
  const request = prefetched.get(postId);
  prefetched.delete(postId);
  return request;
}
export function dropPrefetchedComments(postId: string) {
  prefetched.delete(postId);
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
export async function editComment(
  postId: string,
  commentId: string,
  body: string,
  password: string,
): Promise<Comment> {
  return (await callNested("PATCH", postId, commentId, { body, password })).comment;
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
    track("community_post", { board: post.board });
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
}));
