"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  CalendarDays,
  MapPin,
  MessagesSquare,
  Pencil,
  Trash2,
} from "lucide-react";
import {
  LIMITS,
  PASSWORD_MAX,
  PASSWORD_MIN,
  contactHref,
  hasPhoneNumber,
  hasPlaceName,
  type Post,
} from "@/lib/community/post";
import type { Poi } from "@/types/park";
import { useCommunity, getPost } from "./client";
import { ago, BOARD_LABEL, TOPIC_LABEL, when } from "./labels";
import { Comments } from "./Comments";

export function PostPage({ id, places }: { id: string; places: Poi[] }) {
  const router = useRouter();
  const remove = useCommunity((state) => state.remove);
  const [post, setPost] = useState<Post | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [message, setMessage] = useState("");
  const [password, setPassword] = useState("");
  const [editing, setEditing] = useState(false);

  const load = useCallback(async () => {
    try {
      setPost(await getPost(id));
      setState("ready");
      setMessage("");
    } catch (error) {
      setState("error");
      setMessage((error as Error).message);
    }
  }, [id]);
  useEffect(() => {
    let current = true;
    getPost(id).then(
      (found) => {
        if (!current) return;
        setPost(found);
        setState("ready");
        setMessage("");
      },
      (error: Error) => {
        if (!current) return;
        setState("error");
        setMessage(error.message);
      },
    );
    return () => { current = false; };
  }, [id]);

  const namedPlaces = useMemo(() => places.filter(hasPlaceName), [places]);
  const place = post ? namedPlaces.find((item) => item.id === post.facilityId) : undefined;
  if (state !== "ready" || !post)
    return (
      <main className="communityPage" aria-label="게시글 상세">
        <header className="communityPageHeader">
          <Link href="/">올림픽공원 3D</Link>
          <span><MessagesSquare size={15} /> 커뮤니티</span>
        </header>
        <section className="communityArticle surface">
          <Link href="/?mode=community"><ArrowLeft size={16} /> 커뮤니티로 돌아가기</Link>
          <p className={state === "error" ? "communityError" : "notice"} role="status">
            {state === "loading" ? "글을 불러오는 중…" : message}
          </p>
        </section>
      </main>
    );

  const href = contactHref(post.contact);
  const mayManage = Boolean(post.canManage) || post.access === "password";
  return (
    <main className="communityPage" aria-label="게시글 상세">
      <header className="communityPageHeader">
        <Link href="/">올림픽공원 3D</Link>
        <span><MessagesSquare size={15} /> 커뮤니티</span>
      </header>
      <article className="communityArticle surface">
        <nav className="communityPageNav">
          <Link href="/?mode=community"><ArrowLeft size={16} /> 커뮤니티로 돌아가기</Link>
        </nav>
        <header className="communityArticleHead">
          <b>{post.topic ? TOPIC_LABEL[post.topic] : BOARD_LABEL[post.board]}</b>
          <small>{ago(post.createdAt)}</small>
          <h1>{post.title}</h1>
          <p>{post.nickname}{post.happensOn && " · " + when(post.happensOn)}</p>
        </header>
        <p className="communityBody">{post.body}</p>
        <dl>
          {post.eventTitle && <div className="dlrow"><dt><CalendarDays size={14} /> 공연</dt><dd>{post.eventTitle}</dd></div>}
          {(place || post.placeName) && <div className="dlrow"><dt><MapPin size={14} /> 장소</dt><dd>{place ? place.name.ko : post.placeName}</dd></div>}
          {post.contact && <div className="dlrow"><dt>연락</dt><dd>{href ? <a href={href} target="_blank" rel="noreferrer noopener">{post.contact}</a> : post.contact}</dd></div>}
        </dl>
        {mayManage && (
          <section className="communityManage" aria-label="게시글 관리">
            {post.access === "password" && (
              <label className="communityManagePassword">
                수정·삭제 비밀번호
                <input
                  type="password"
                  minLength={PASSWORD_MIN}
                  maxLength={PASSWORD_MAX}
                  autoComplete="current-password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                />
              </label>
            )}
            <div className="communityActions">
              <button disabled={post.access === "password" && password.length < PASSWORD_MIN} onClick={() => setEditing(true)}>
                <Pencil size={14} /> 수정
              </button>
              <button
                className="communityDelete"
                disabled={post.access === "password" && password.length < PASSWORD_MIN}
                onClick={async () => {
                  try {
                    await remove(post.id, { password: password || undefined });
                    router.push("/");
                  } catch (error) {
                    setMessage((error as Error).message);
                  }
                }}
              ><Trash2 size={14} /> 삭제</button>
            </div>
          </section>
        )}
        {message && <p className="communityError" role="alert">{message}</p>}
        {editing && (
          <EditPost
            post={post}
            password={password}
            done={() => {
              setEditing(false);
              void load();
            }}
            cancel={() => setEditing(false)}
          />
        )}
        <Comments postId={post.id} />
      </article>
    </main>
  );
}

/**
 * 고칠 수 있는 것만 보여주는 수정 폼.
 *
 * 게시판·공연·장소·닉네임은 그 글이 무엇인지 정하는 값이라 손대지 않는다.
 * 작성 폼을 그대로 다시 띄우면 비밀번호 칸까지 되살아나 지저분해진다.
 */
function EditPost({
  post,
  password,
  done,
  cancel,
}: {
  post: Post;
  password: string;
  done: () => void;
  cancel: () => void;
}) {
  const edit = useCommunity((state) => state.edit);
  const [title, setTitle] = useState(post.title);
  const [body, setBody] = useState(post.body);
  const [contact, setContact] = useState(post.contact ?? "");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    // 번호를 적을지는 글쓴이가 정한다. 공개된다는 사실만 한 번 알린다.
    if (
      [body, contact].some(hasPhoneNumber) &&
      !window.confirm("전화번호는 누구나 볼 수 있어요. 그대로 올릴까요?")
    )
      return;
    setSaving(true);
    setError("");
    try {
      await edit(
        post.id,
        { ...post, title, body, contact: contact || undefined },
        { password: password || undefined },
      );
      done();
    } catch (problem) {
      setError((problem as Error).message);
      setSaving(false);
    }
  }
  return (
    <form className="communityEdit" onSubmit={save} aria-label="글 수정">
      <label>
        제목
        <input
          value={title}
          maxLength={LIMITS.title}
          onChange={(event) => setTitle(event.target.value)}
        />
      </label>
      <label>
        내용
        <textarea
          value={body}
          maxLength={LIMITS.body}
          rows={6}
          onChange={(event) => setBody(event.target.value)}
        />
      </label>
      <label>
        오픈채팅 링크 (선택)
        <input
          value={contact}
          maxLength={LIMITS.contact}
          placeholder="https://open.kakao.com/..."
          onChange={(event) => setContact(event.target.value)}
        />
      </label>
      {error && <p className="communityError" role="alert">{error}</p>}
      <div className="communityActions">
        <button type="submit" disabled={saving}>
          {saving ? "저장 중…" : "수정 완료"}
        </button>
        <button type="button" onClick={cancel}>
          그만두기
        </button>
      </div>
    </form>
  );
}
