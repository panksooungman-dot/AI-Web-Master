"use client";

import Image from "next/image";
import { isOpenHours } from "@/lib/contract/open-hours";
import { useCallback, useEffect, useMemo, useState } from "react";
import { publicApi } from "@/lib/contract/client/api";
import { toKstLocal } from "@/lib/contract/clock-sheet";
import type { DepositRecord } from "@/lib/contract/server/store";

type Board = { deposits: DepositRecord[]; serverNow: string };

const REFRESH_MS = 3000;
const POPUP_TITLE = "입금 알림";
const CLOSE_DELAY_MS = 1800; // 로고 화면을 보여 준 뒤 창을 닫기까지의 시간
const DONE_SHOW_MS = 1200; // 확인 완료 표시를 보여 주는 시간
/** 이보다 오래된 미확인 건은 이 창에서 다시 알리지 않는다(입금 확인 화면 목록에는 남는다). */
const WINDOW_MS = 24 * 60 * 60 * 1000;
const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;
const hm = (iso: string) => toKstLocal(iso).slice(11, 16);
const md = (iso: string) => toKstLocal(iso).slice(5, 10).replace("-", "/");
const ago = (iso: string, nowMs: number) => {
  const min = Math.max(0, Math.floor((nowMs - Date.parse(iso)) / 60000));
  return min < 1 ? "방금" : min < 60 ? `${min}분 전` : `${Math.floor(min / 60)}시간 전`;
};

const SAMPLE: DepositRecord = { id: "sample", amount: 12000, depositor: "홍길동", occurredAt: new Date().toISOString(), receivedAt: new Date().toISOString(), confirmedAt: null, memo: "" };

/**
 * 입금 알림 큰 창. 입금 확인 화면이 새 입금(또는 확인 안 된 입금)을 보면 이 창을 연다.
 * 확인하지 않은 입금을 큰 글자로 보여 주고, "확인"을 누르면 그 입금을 확인 처리한다. 전부 확인하면 창이 저절로 닫힌다.
 * `?test=1` 로 열면 예시 입금으로 모양만 보여 준다(시험용).
 */
export function DepositPopup() {
  const [rows, setRows] = useState<DepositRecord[] | null>(null);
  const [now, setNow] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  // 방금 확인한 입금: 버튼이 초록색 "확인 완료"로 바뀐 모습을 잠깐 보여 준 뒤 목록에서 지운다.
  const [done, setDone] = useState<ReadonlySet<string>>(new Set());
  const [test] = useState(() => typeof window !== "undefined" && new URLSearchParams(window.location.search).has("test"));
  const [sawPending, setSawPending] = useState(false);
  // 손님이 현금영수증을 원한다고 체크한 입금. 확인을 누를 때 함께 저장한다.
  const [receiptIds, setReceiptIds] = useState<ReadonlySet<string>>(new Set());

  const load = useCallback(async () => {
    if (test) {
      setRows([SAMPLE]);
      setNow(Date.now());
      return;
    }
    const r = await publicApi<Board>("/api/deposits?days=1");
    if (!r.ok) return setError(r.error);
    setError(null);
    setRows(r.deposits);
    setNow(Date.parse(r.serverNow));
  }, [test]);

  useEffect(() => {
    queueMicrotask(() => void load());
    const t = setInterval(() => {
      if (isOpenHours(Date.now())) void load();
    }, REFRESH_MS);
    return () => clearInterval(t);
  }, [load]);

  const pending = useMemo(() => (rows ?? []).filter((d) => (!d.confirmedAt || done.has(d.id)) && now - Date.parse(d.occurredAt) < WINDOW_MS), [rows, now, done]);

  if (pending.length && !sawPending) setSawPending(true);

  useEffect(() => {
    if (pending.length) {
      document.title = `${POPUP_TITLE} · 확인 대기 ${pending.length}건`; // 포스기 도우미 스크립트가 이 제목으로 창을 찾는다(lib/contract/server/raise-script.ts와 같아야 한다)
      return;
    }
    document.title = "입금 확인";
    // 확인할 입금이 없어지면 창을 닫는다(스크립트로 열린 창만 닫힌다. 직접 연 창이면 안내 문구가 남는다).
    // 로고 화면을 잠깐 보여 준 뒤에 닫는다.
    if (rows === null || !sawPending || test) return;
    const t = setTimeout(() => window.close(), CLOSE_DELAY_MS);
    return () => clearTimeout(t);
  }, [pending, rows, test, sawPending]);

  function markDone(id: string, after?: () => void) {
    setDone((cur) => new Set(cur).add(id));
    setTimeout(() => {
      setDone((cur) => {
        const next = new Set(cur);
        next.delete(id);
        return next;
      });
      after?.();
    }, DONE_SHOW_MS);
  }

  async function confirm(id: string) {
    if (test) return markDone(id, () => setRows([]));
    setBusy(id);
    const r = await publicApi<{ deposit: DepositRecord }>("/api/deposits", { method: "PATCH", body: receiptIds.has(id) ? { id, confirmed: true, receipt: "needed" } : { id, confirmed: true } });
    setBusy(null);
    if (!r.ok) return setError(r.error);
    markDone(id);
    setRows((cur) => (cur ?? []).map((d) => (d.id === id ? r.deposit : d)));
  }

  async function confirmAll() {
    for (const d of pending) if (!done.has(d.id)) await confirm(d.id);
  }

  if (error && rows === null) return <p className="p-6 text-lg font-semibold text-red-700">{error}</p>;
  if (rows === null) return <p className="p-6 text-lg text-muted">불러오는 중입니다...</p>;

  if (!pending.length) {
    const finished = sawPending;
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-6 bg-white p-8 text-center">
        <Image src="/images/logo.png" alt="사색찬미한정식" width={2081} height={700} priority className="h-24 w-auto max-w-full" />
        <p className="text-2xl font-bold text-foreground">{finished ? "입금 확인이 완료되었습니다" : "확인할 입금이 없습니다"}</p>
        {finished ? null : <p className="text-lg text-muted">이 창은 닫으셔도 됩니다.</p>}
      </div>
    );
  }

  const [first, ...others] = pending;
  const shown = others.slice(0, 4);
  const hidden = others.length - shown.length;

  return (
    <div className="-mx-4 -my-6 flex min-h-screen flex-col bg-white sm:-my-10">
      <header className="flex items-center justify-between gap-3 border-b-2 border-primary px-6 py-3">
        <Image src="/images/logo.png" alt="사색찬미한정식" width={2081} height={700} priority className="h-10 w-auto" />
        <h1 className="flex items-center gap-2 rounded-full bg-primary px-4 py-1.5 text-base font-semibold text-white">
          <span className="h-2.5 w-2.5 rounded-full bg-emerald-300" aria-hidden />
          입금 알림 · 확인 대기 {pending.length}건
        </h1>
      </header>

      <main className="flex flex-1 flex-col justify-center gap-5 px-8 py-6">
        {error ? (
          <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-base font-semibold text-red-700">
            {error}
          </p>
        ) : null}

        <section aria-label="새 입금" className="text-center">
          <p className="text-base tabular-nums text-muted">
            {first.unparsed ? "확인 필요" : "계좌이체 입금"} · {md(first.occurredAt)} {hm(first.occurredAt)} · {ago(first.receivedAt, now)}
          </p>
          <p className="mt-3 text-6xl font-extrabold leading-none tracking-tight text-foreground tabular-nums">{first.unparsed ? "문자를 읽지 못했습니다" : won(first.amount)}</p>
          <p className="mt-4 text-3xl font-semibold text-foreground">{first.unparsed ? "은행 앱에서 직접 확인해 주세요." : first.depositor}</p>
          {first.unparsed || done.has(first.id) ? null : (
            <label htmlFor="deposit-receipt" className="mx-auto mt-5 flex w-fit cursor-pointer items-center gap-3 rounded-lg border-2 border-primary/30 px-5 py-2 text-xl font-semibold text-foreground has-[:checked]:border-primary has-[:checked]:bg-primary/10">
              <input
                id="deposit-receipt"
                type="checkbox"
                className="h-6 w-6 accent-primary"
                checked={receiptIds.has(first.id)}
                onChange={(e) =>
                  setReceiptIds((cur) => {
                    const next = new Set(cur);
                    if (e.target.checked) next.add(first.id);
                    else next.delete(first.id);
                    return next;
                  })
                }
              />
              현금영수증 필요
            </label>
          )}
          {!first.unparsed && receiptIds.has(first.id) ? <p className="mt-2 text-xl font-bold text-amber-700">→ 포스기 &lsquo;현금영수증&rsquo; 메뉴에서 발행해 주세요.</p> : null}
          <button
            type="button"
            disabled={busy === first.id || done.has(first.id)}
            onClick={() => void confirm(first.id)}
            className={`mt-5 h-16 w-full rounded-xl text-2xl font-bold text-white transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${
              done.has(first.id) ? "bg-emerald-600" : "bg-primary active:bg-primary/80 disabled:opacity-60"
            }`}
          >
            {done.has(first.id) ? "✓ 확인 완료. 감사합니다" : "입금 확인했습니다. 감사합니다"}
          </button>
        </section>

        {shown.length ? (
          <ul aria-label="다른 확인 대기 입금" className="divide-y divide-primary/15 border-t border-primary/15">
            {shown.map((d) => (
              <li key={d.id} className="flex items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="text-2xl font-bold text-foreground tabular-nums">{d.unparsed ? "읽지 못한 입금" : won(d.amount)}</p>
                  <p className="truncate text-base text-muted">
                    {d.unparsed ? "은행 앱에서 확인" : d.depositor} · {hm(d.occurredAt)}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busy === d.id || done.has(d.id)}
                  onClick={() => void confirm(d.id)}
                  className={`h-12 shrink-0 rounded-lg border-2 px-6 text-lg font-bold transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${
                    done.has(d.id) ? "border-emerald-600 bg-emerald-600 text-white" : "border-primary text-primary disabled:opacity-60"
                  }`}
                >
                  {done.has(d.id) ? "✓ 완료" : "확인"}
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        {hidden > 0 ? <p className="text-center text-base font-semibold text-muted">그 밖에 {hidden}건은 입금 확인 화면에서 확인해 주세요.</p> : null}
        {others.length ? (
          <button type="button" onClick={() => void confirmAll()} className="h-12 w-full rounded-xl border border-primary/40 text-lg font-semibold text-primary">
            모두 입금 확인했습니다. 감사합니다
          </button>
        ) : null}
      </main>

      <footer className="px-6 pb-4 text-center text-sm text-muted">계산서와 금액을 대조한 뒤 눌러 주세요.</footer>
    </div>
  );
}
