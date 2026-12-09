"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

/** 관리자 비밀번호 입력 폼. 성공하면 서버가 보낸 쿠키로 세션이 시작된다. */
export function LoginForm() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const data = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (res.ok && data?.ok) {
        router.replace("/admin");
        router.refresh();
        return;
      }
      setError(data?.error ?? "로그인하지 못했습니다. 잠시 후 다시 시도해 주세요.");
    } catch {
      setError("네트워크 오류가 발생했습니다. 연결을 확인해 주세요.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      <div className="space-y-2">
        <label htmlFor="admin-password" className="block text-sm font-semibold text-foreground">
          관리자 비밀번호
        </label>
        <div className="relative">
          <input
            id="admin-password"
            type={show ? "text" : "password"}
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="block w-full rounded-lg border border-secondary bg-white py-3 pl-4 pr-16 text-base text-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/30"
            aria-invalid={!!error}
            aria-describedby={error ? "admin-login-error" : undefined}
          />
          <button
            type="button"
            onClick={() => setShow((v) => !v)}
            aria-pressed={show}
            aria-label={show ? "비밀번호 숨기기" : "비밀번호 보기"}
            className="absolute inset-y-0 right-2 my-auto h-8 rounded-md px-2 text-sm font-semibold text-primary hover:bg-secondary/40 focus:outline-none focus:ring-2 focus:ring-primary/30"
          >
            {show ? "숨기기" : "보기"}
          </button>
        </div>
      </div>
      {error ? (
        <p id="admin-login-error" role="alert" className="text-sm font-medium text-red-700">
          {error}
        </p>
      ) : null}
      <button
        type="submit"
        disabled={busy || password.length === 0}
        className="inline-flex w-full items-center justify-center rounded-lg bg-primary px-6 py-3 text-sm font-semibold text-white transition hover:opacity-90 disabled:opacity-50"
      >
        {busy ? "확인 중..." : "로그인"}
      </button>
    </form>
  );
}
