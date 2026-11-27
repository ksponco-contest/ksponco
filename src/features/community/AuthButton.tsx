"use client";
import { useState } from "react";
import { X } from "lucide-react";
import { authenticate, logout, useAuthSession } from "@/lib/auth-client";

export function AuthButton({ className, loggedOutLabel = "로그인" }: { className?: string; loggedOutLabel?: string }) {
  const user = useAuthSession();
  const [open, setOpen] = useState(false);
  const [nickname, setNickname] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(action: "login" | "register") {
    setBusy(true);
    setMessage("");
    try {
      await authenticate(action, nickname, password);
      setOpen(false);
      setPassword("");
    } catch (error) {
      setMessage((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button className={className} onClick={() => user ? void logout() : setOpen(true)}>
        {user ? `${user.nickname} · 로그아웃` : loggedOutLabel}
      </button>
      {open && (
        <div className="eventStage" onPointerDown={(event) => event.target === event.currentTarget && setOpen(false)}>
          <form className="communityAuth surface" aria-label="커뮤니티 로그인" onSubmit={(event) => { event.preventDefault(); void submit("login"); }}>
            <header><h2>커뮤니티 로그인</h2><button type="button" aria-label="닫기" onClick={() => setOpen(false)}><X size={18} /></button></header>
            <p>닉네임과 비밀번호로 로그인하거나 처음이면 가입하세요.</p>
            <label>닉네임<input value={nickname} maxLength={12} required autoComplete="username" onChange={(event) => setNickname(event.target.value)} /></label>
            <label>비밀번호<input type="password" value={password} minLength={6} maxLength={64} required autoComplete="current-password" onChange={(event) => setPassword(event.target.value)} /></label>
            {message && <p className="communityError" role="alert">{message}</p>}
            <div><button type="button" disabled={busy} onClick={() => void submit("register")}>처음 가입</button><button type="submit" disabled={busy}>{busy ? "확인 중…" : "로그인"}</button></div>
          </form>
        </div>
      )}
    </>
  );
}
