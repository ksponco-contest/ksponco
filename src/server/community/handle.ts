import { BOARDS, TOPICS, validatePost, rateLimiter } from "../../lib/community/post.ts";
import type { Board, Known, Topic } from "../../lib/community/post.ts";
import { hashPassword, validatePassword, verifyPassword } from "../../lib/community/password.ts";
import type { passwordAttempts } from "../../lib/community/password.ts";
import { hashAuthor } from "./db.ts";
import type { Community, StoredOwner, Viewer } from "./db.ts";

export const AUTHOR_HEADER = "x-park-author";
export interface Actor { userId: string; nickname: string }
export interface Deps {
  db: Community;
  known: Known;
  limit: ReturnType<typeof rateLimiter>;
  passwordLimit?: ReturnType<typeof passwordAttempts>;
  actor?: Actor | null;
  now?: () => Date;
}

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
const fail = (message: string, status: number) => json({ message }, status);
async function bodyOf(request: Request, optional = false) {
  if (optional && !request.headers.get("content-length") && !request.headers.get("content-type"))
    return {};
  try {
    return (await request.json()) as Record<string, unknown>;
  } catch {
    return null;
  }
}
function viewer(actor: Actor | null | undefined, author: string | null): Viewer {
  return {
    userId: actor?.userId,
    authorKey: author ? hashAuthor(author) : undefined,
  };
}
async function owns(
  owner: StoredOwner,
  actor: Actor | null | undefined,
  author: string | null,
  password: unknown,
  attempts?: ReturnType<typeof passwordAttempts>,
  attemptKey?: string,
  now = Date.now(),
) {
  if (owner.authorId) return owner.authorId === actor?.userId;
  if (owner.passwordHash) {
    if (attempts?.blocked(attemptKey!, now)) return "blocked" as const;
    const matched = await verifyPassword(password, owner.passwordHash);
    if (matched) attempts?.clear(attemptKey!);
    else attempts?.fail(attemptKey!, now);
    return matched;
  }
  return Boolean(author) && owner.authorKey === hashAuthor(author!);
}

function passwordAttemptKey(request: Request, id: string, actor?: Actor | null, author?: string | null) {
  const remote = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return `${id}:${actor?.userId ?? remote ?? (author ? hashAuthor(author) : "anonymous")}`;
}

export async function community(
  request: Request,
  { db, known, limit, passwordLimit, actor, now = () => new Date() }: Deps,
): Promise<Response> {
  const query = new URL(request.url).searchParams;
  const author = request.headers.get(AUTHOR_HEADER);
  const id = query.get("id");

  if (request.method === "GET") {
    if (id) {
      const post = db.get(id, viewer(actor, author), now());
      return post ? json({ post }) : fail("글을 찾을 수 없습니다.", 404);
    }
    const board = query.get("board") as Board;
    if (!BOARDS.includes(board)) return fail("게시판을 확인해주세요.", 400);
    const topic = (query.get("topic") as Topic) || undefined;
    if (topic && !TOPICS.includes(topic)) return fail("무엇을 찾는 글인지 확인해주세요.", 400);
    return json({ items: db.list({ board, topic, now: now() }, viewer(actor, author)) });
  }

  if (request.method === "POST") {
    const body = await bodyOf(request);
    if (!body) return fail("보낸 내용을 읽지 못했습니다.", 400);
    const checked = validatePost(body, known, now());
    if (!checked.ok) return fail(checked.message, 400);
    let owner;
    if (actor) {
      owner = { kind: "account" as const, userId: actor.userId };
    } else {
      const password = validatePassword(body.password);
      if (!password.ok) return fail(password.message, 400);
      if (body.password !== body.passwordConfirm)
        return fail("게시글 비밀번호 확인이 일치하지 않습니다.", 400);
      owner = { kind: "password" as const, passwordHash: await hashPassword(password.value) };
    }
    const key = actor?.userId ?? (author ? hashAuthor(author) : "anonymous");
    const allowed = limit.check(key, now().getTime());
    if (!allowed.ok) return fail(allowed.message, 429);
    return json({ post: db.create(checked.value, owner, now()) }, 201);
  }

  if (request.method === "PUT") {
    if (!id) return fail("수정할 글을 확인할 수 없습니다.", 400);
    const body = await bodyOf(request);
    if (!body) return fail("보낸 내용을 읽지 못했습니다.", 400);
    const checked = validatePost(body, known, now());
    if (!checked.ok) return fail(checked.message, 400);
    const owner = db.owner(id);
    if (!owner) return fail("글을 찾을 수 없습니다.", 404);
    const authorized = await owns(
      owner, actor, author, body.password, passwordLimit,
      passwordAttemptKey(request, id, actor, author), now().getTime(),
    );
    if (authorized === "blocked") return fail("비밀번호를 여러 번 틀렸습니다. 15분 후 다시 시도해주세요.", 429);
    if (!authorized)
      return fail("글을 수정할 권한을 확인하지 못했습니다.", 403);
    const post = db.update(id, checked.value);
    return post ? json({ post }) : fail("글을 찾을 수 없습니다.", 404);
  }

  if (request.method === "DELETE") {
    if (!id) return fail("지울 글을 확인할 수 없습니다.", 400);
    const owner = db.owner(id);
    if (!owner) return fail("글을 찾을 수 없습니다.", 404);
    const body = await bodyOf(request, true);
    if (body === null) return fail("보낸 내용을 읽지 못했습니다.", 400);
    const authorized = await owns(
      owner, actor, author, body.password, passwordLimit,
      passwordAttemptKey(request, id, actor, author), now().getTime(),
    );
    if (authorized === "blocked") return fail("비밀번호를 여러 번 틀렸습니다. 15분 후 다시 시도해주세요.", 429);
    if (!authorized)
      return fail("글을 지울 권한을 확인하지 못했습니다.", 403);
    return db.remove(id)
      ? new Response(null, { status: 204 })
      : fail("글을 찾을 수 없습니다.", 404);
  }

  if (request.method === "PATCH") {
    if (!id) return fail("신고할 글을 확인할 수 없습니다.", 400);
    const reports = db.report(id);
    return reports ? json({ reports }) : fail("글을 찾을 수 없습니다.", 404);
  }

  return fail("다룰 수 없는 요청입니다.", 405);
}
