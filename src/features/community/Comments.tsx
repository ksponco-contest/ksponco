"use client";
import { useEffect, useState } from "react";
import { Pencil, Trash2 } from "lucide-react";
import {
  COMMENT_MAX,
  PASSWORD_MAX,
  PASSWORD_MIN,
  postPasswordError,
  type Comment,
} from "@/lib/community/post";
import {
  getComments,
  takePrefetchedComments,
  editComment,
  removeComment,
  writeComment,
} from "./client";

export function Comments({ postId }: { postId: string }) {
  const [items, setItems] = useState<Comment[]>([]);
  const [nickname, setNickname] = useState("");
  const [body, setBody] = useState("");
  const [password, setPassword] = useState("");
  const [passwordConfirm, setPasswordConfirm] = useState("");
  const [deleting, setDeleting] = useState<string | null>(null);
  const [deletePassword, setDeletePassword] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [editBody, setEditBody] = useState("");
  const [editPassword, setEditPassword] = useState("");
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
    // 글 화면이 글과 함께 미리 보낸 요청이 있으면 그 응답을 쓴다.
    (takePrefetchedComments(postId) ?? getComments(postId)).then(
      (comments) => current && setItems(comments),
      (error: Error) => current && setMessage(error.message),
    );
    return () => { current = false; };
  }, [postId]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const passwordProblem = postPasswordError(password, passwordConfirm, "댓글 비밀번호");
    if (passwordProblem) {
      setMessage(passwordProblem);
      return;
    }
    setBusy(true);
    try {
      await writeComment(postId, { nickname, body, password, passwordConfirm });
      setBody("");
      setPassword("");
      setPasswordConfirm("");
      await load();
    } catch (error) {
      setMessage((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const passwordProblem = postPasswordError(password, passwordConfirm, "댓글 비밀번호");
  const showPasswordProblem = Boolean(message && passwordProblem);
  const passwordInvalid = showPasswordProblem &&
    (password.length < PASSWORD_MIN || password.length > PASSWORD_MAX);
  const passwordConfirmInvalid = showPasswordProblem && !passwordInvalid &&
    password !== passwordConfirm;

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
                {comment.canDelete && (
                  editing === comment.id ? (
                    <form
                      className="communityCommentEdit"
                      onSubmit={async (event) => {
                        event.preventDefault();
                        try {
                          await editComment(postId, comment.id, editBody, editPassword);
                          setEditing(null);
                          setEditPassword("");
                          await load();
                        } catch (error) {
                          setMessage((error as Error).message);
                        }
                      }}
                    >
                      <label>
                        댓글 내용
                        <textarea
                          value={editBody}
                          maxLength={COMMENT_MAX}
                          required
                          rows={3}
                          onChange={(event) => setEditBody(event.target.value)}
                        />
                      </label>
                      <label>
                        댓글 비밀번호
                        <input
                          type="password"
                          value={editPassword}
                          minLength={PASSWORD_MIN}
                          maxLength={PASSWORD_MAX}
                          required
                          autoComplete="current-password"
                          onChange={(event) => setEditPassword(event.target.value)}
                        />
                      </label>
                      <div className="communityCommentEditActions">
                        <button type="submit">저장</button>
                        <button type="button" onClick={() => setEditing(null)}>취소</button>
                      </div>
                    </form>
                  ) : deleting === comment.id ? (
                    <form
                      className="communityCommentDelete"
                      onSubmit={async (event) => {
                        event.preventDefault();
                        try {
                          await removeComment(postId, comment.id, deletePassword);
                          setDeleting(null);
                          setDeletePassword("");
                          await load();
                        } catch (error) {
                          setMessage((error as Error).message);
                        }
                      }}
                    >
                      <label>
                        댓글 비밀번호
                        <input
                          type="password"
                          value={deletePassword}
                          minLength={PASSWORD_MIN}
                          maxLength={PASSWORD_MAX}
                          required
                          autoComplete="current-password"
                          onChange={(event) => setDeletePassword(event.target.value)}
                        />
                      </label>
                      <button type="submit">확인</button>
                      <button type="button" onClick={() => setDeleting(null)}>취소</button>
                    </form>
                  ) : (
                    <>
                      <button
                        aria-label="댓글 수정"
                        onClick={() => {
                          setEditing(comment.id);
                          setEditBody(comment.body);
                          setEditPassword("");
                          setDeleting(null);
                        }}
                      ><Pencil size={13} /> 수정</button>
                      <button
                        aria-label="댓글 삭제"
                        onClick={() => {
                          setDeleting(comment.id);
                          setDeletePassword("");
                          setEditing(null);
                        }}
                      ><Trash2 size={13} /> 삭제</button>
                    </>
                  )
                )}
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <p className="notice">아직 댓글이 없어요.</p>
      )}
      <form onSubmit={submit} noValidate>
        <label>
          닉네임
          <input
            value={nickname}
            maxLength={12}
            required
            autoComplete="nickname"
            onChange={(event) => setNickname(event.target.value)}
          />
        </label>
        <label className="communityCommentBody">
          댓글 남기기
          <textarea
            value={body}
            maxLength={300}
            required
            rows={3}
            onChange={(event) => setBody(event.target.value)}
          />
        </label>
        <label>
          댓글 비밀번호
          <input
            type="password"
            value={password}
            minLength={PASSWORD_MIN}
            maxLength={PASSWORD_MAX}
            required
            aria-invalid={passwordInvalid || undefined}
            autoComplete="new-password"
            onChange={(event) => {
              setPassword(event.target.value);
              setMessage("");
            }}
          />
        </label>
        <label>
          비밀번호 확인
          <input
            type="password"
            value={passwordConfirm}
            minLength={PASSWORD_MIN}
            maxLength={PASSWORD_MAX}
            required
            aria-invalid={passwordConfirmInvalid || undefined}
            autoComplete="new-password"
            onChange={(event) => {
              setPasswordConfirm(event.target.value);
              setMessage("");
            }}
          />
        </label>
        <button type="submit" disabled={busy}>{busy ? "등록 중…" : "댓글 등록"}</button>
      </form>
      {message && <p className="communityError" role="alert">{message}</p>}
    </section>
  );
}
