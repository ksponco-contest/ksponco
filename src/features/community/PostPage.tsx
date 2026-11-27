"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, CalendarDays, Flag, MapPin, Pencil, Trash2 } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { contactHref, hasPlaceName, type Post } from "@/lib/community/post";
import type { Entry } from "@/features/visit/types";
import type { Poi } from "@/types/park";
import { useCommunity, getPost } from "./client";
import { ago, BOARD_LABEL, Compose, TOPIC_LABEL, when } from "./Board";
import { Comments } from "./Comments";

export function PostPage({ id, places, events }: { id: string; places: Poi[]; events: Entry[] }) {
  const router = useRouter();
  const session = authClient.useSession();
  const remove = useCommunity((state) => state.remove);
  const report = useCommunity((state) => state.report);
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
        <section className="communityArticle surface">
          <Link href="/"><ArrowLeft size={16} /> 커뮤니티로 돌아가기</Link>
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
      <article className="communityArticle surface">
        <nav className="communityPageNav">
          <button onClick={() => router.back()}><ArrowLeft size={16} /> 뒤로</button>
          {session.data ? (
            <button onClick={() => authClient.signOut()}>{session.data.user.name} · 로그아웃</button>
          ) : (
            <button onClick={() => authClient.signIn.social({ provider: "kakao", callbackURL: window.location.pathname })}>
              카카오로 로그인
            </button>
          )}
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
          {place && <div className="dlrow"><dt><MapPin size={14} /> 장소</dt><dd>{place.name.ko}</dd></div>}
          {post.contact && <div className="dlrow"><dt>연락</dt><dd>{href ? <a href={href} target="_blank" rel="noreferrer noopener">{post.contact}</a> : post.contact}</dd></div>}
        </dl>
        {post.access === "password" && (
          <label className="communityManagePassword">
            수정·삭제 비밀번호
            <input
              type="password"
              minLength={6}
              maxLength={64}
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </label>
        )}
        <div className="communityActions">
          <button onClick={async () => { await report(post.id); router.push("/"); }}><Flag size={14} /> 신고</button>
          {mayManage && (
            <>
              <button disabled={post.access === "password" && password.length < 6} onClick={() => setEditing(true)}>
                <Pencil size={14} /> 수정
              </button>
              <button
                className="communityDelete"
                disabled={post.access === "password" && password.length < 6}
                onClick={async () => {
                  try {
                    await remove(post.id, { password: password || undefined });
                    router.push("/");
                  } catch (error) {
                    setMessage((error as Error).message);
                  }
                }}
              ><Trash2 size={14} /> 삭제</button>
            </>
          )}
        </div>
        {message && <p className="communityError" role="alert">{message}</p>}
        <Comments postId={post.id} />
      </article>
      {editing && (
        <Compose
          board={post.board}
          topic={post.topic}
          post={post}
          places={namedPlaces}
          events={events}
          managePassword={password}
          close={() => {
            setEditing(false);
            void load();
          }}
        />
      )}
    </main>
  );
}
