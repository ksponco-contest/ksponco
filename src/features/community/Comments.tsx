"use client";
import { useEffect, useState } from "react";
import { Flag, Trash2 } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import type { Comment } from "@/lib/community/post";
import {
  getComments,
  removeComment,
  reportComment,
  writeComment,
} from "./client";

export function Comments({ postId }: { postId: string }) {
  const session = authClient.useSession();
  const [items, setItems] = useState<Comment[]>([]);
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const load = async () => {
    try {
      setItems(await getComments(postId));
      setMessage("");
    } catch (error) {
      setMessage((error as Error).message);
    }
  };
  useEffect(() => {
    let current = true;
    getComments(postId).then(
      (comments) => current && setItems(comments),
      (error: Error) => current && setMessage(error.message),
    );
    return () => { current = false; };
  }, [postId]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      await writeComment(postId, body);
      setBody("");
      await load();
    } catch (error) {
      setMessage((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="communityComments" aria-labelledby="comments-title">
      <h2 id="comments-title">댓글 <small>{items.length}</small></h2>
      {items.length ? (
        <ol>
          {items.map((comment) => (
            <li key={comment.id}>
              <header><b>{comment.nickname}</b><time>{new Date(comment.createdAt).toLocaleString("ko-KR")}</time></header>
              <p>{comment.body}</p>
              <div>
                <button
                  aria-label="댓글 신고"
                  onClick={async () => {
                    await reportComment(postId, comment.id);
                    await load();
                  }}
                ><Flag size={13} /> 신고</button>
                {comment.canDelete && (
                  <button
                    aria-label="댓글 삭제"
                    onClick={async () => {
                      await removeComment(postId, comment.id);
                      await load();
                    }}
                  ><Trash2 size={13} /> 삭제</button>
                )}
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <p className="notice">아직 댓글이 없어요.</p>
      )}
      {session.data ? (
        <form onSubmit={submit}>
          <label htmlFor="comment-body">댓글 남기기</label>
          <textarea
            id="comment-body"
            value={body}
            maxLength={300}
            required
            rows={3}
            onChange={(event) => setBody(event.target.value)}
          />
          <button type="submit" disabled={busy}>{busy ? "등록 중…" : "댓글 등록"}</button>
        </form>
      ) : (
        <button
          className="communityKakao"
          onClick={() =>
            authClient.signIn.social({
              provider: "kakao",
              callbackURL: window.location.pathname,
            })
          }
        >카카오로 로그인</button>
      )}
      {message && <p className="communityError" role="alert">{message}</p>}
    </section>
  );
}
