"use client";

import { useCallback, useEffect, useState } from "react";
import { adminApi } from "@/lib/contract/client/api";
import { monthLabel } from "@/lib/contract/clock-sheet";
import type { MonthLockEntry } from "@/lib/contract/month-lock";
import { Badge, btnOutline, btnPrimary, inputCls, Notice, Panel } from "./ui";

type State = { month: string; locked: boolean; lockable: boolean; history: MonthLockEntry[] };
const REASONS = ["정정 필요", "급여 재계산", "노무사 요청"];
const when = (iso: string) => new Date(iso).toLocaleString("ko-KR", { timeZone: "Asia/Seoul", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit" });

/** 월 마감: 급여를 확정해 넘긴 달의 출퇴근 기록과 근무표를 잠근다. 이미 끝난 달만 잠글 수 있고, 해제에는 사유가 필요하며 이력이 남는다. */
export function MonthLockPanel({ month, onChanged }: { month: string; onChanged: () => Promise<void> | void }) {
  const [state, setState] = useState<State | null>(null);
  const [asking, setAsking] = useState<"lock" | "unlock" | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const r = await adminApi<State>(`/api/admin/clock/month-lock?month=${month}`);
    if (r.ok) {
      setState({ month: r.month, locked: r.locked, lockable: r.lockable, history: r.history });
      setError("");
    } else setError(r.error);
  }, [month]);

  useEffect(() => {
    queueMicrotask(() => {
      setState(null);
      setAsking(null);
      setReason("");
      void load();
    });
  }, [load]);

  async function submit(locked: boolean) {
    if (busy) return;
    setBusy(true);
    setError("");
    const r = await adminApi<State>("/api/admin/clock/month-lock", { method: "PUT", body: { month, locked, reason: reason.trim() } });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    setAsking(null);
    setReason("");
    await Promise.all([load(), onChanged()]);
  }

  if (!state) return error ? <Notice tone="error">{error}</Notice> : null;

  return (
    <Panel
      title={`${monthLabel(month)} 마감`}
      aside={state.locked ? <Badge tone="ok">마감됨</Badge> : <Badge>열려 있음</Badge>}
    >
      <div className="space-y-3">
        {state.locked ? (
          <p className="text-sm leading-relaxed text-foreground">이 달은 마감되어 출퇴근 기록과 근무표를 고칠 수 없습니다. 급여가 바뀌는 사고를 막기 위한 잠금입니다.</p>
        ) : state.lockable ? (
          <p className="text-sm leading-relaxed text-foreground">급여를 확정해 노무사에게 넘긴 뒤에 마감하세요. 마감하면 이 달의 <b>출퇴근 기록 정정과 근무표 변경이 막힙니다.</b> 퇴근 기록이 빠진 근무가 남아 있으면 마감할 수 없으니 먼저 고쳐 주세요.</p>
        ) : (
          <p className="text-sm text-muted">이번 달과 앞으로의 달은 달이 끝난 뒤에 마감할 수 있습니다.</p>
        )}

        {error ? <Notice tone="error">{error}</Notice> : null}

        {asking === "unlock" ? (
          <div className="space-y-3 rounded-xl border border-secondary bg-secondary/20 p-3">
            <p className="text-sm font-bold text-foreground">마감 해제</p>
            <div className="space-y-1">
              <label htmlFor="lock-reason" className="block text-xs font-semibold text-muted">
                해제 사유 (필수 · 이력에 남습니다)
              </label>
              <div className="flex flex-wrap gap-1.5">
                {REASONS.map((x) => (
                  <button key={x} type="button" onClick={() => setReason(x)} className={`min-h-9 rounded-full border px-3 text-xs font-semibold ${reason === x ? "border-primary bg-primary text-white" : "border-secondary bg-white text-foreground"}`}>
                    {x}
                  </button>
                ))}
              </div>
              <input id="lock-reason" className={inputCls} maxLength={100} placeholder="직접 입력해도 됩니다" value={reason} onChange={(e) => setReason(e.target.value)} />
            </div>
            <div className="flex gap-2">
              <button type="button" className={btnPrimary} disabled={busy || !reason.trim()} onClick={() => void submit(false)}>
                {busy ? "처리 중..." : "마감 해제"}
              </button>
              <button type="button" className={btnOutline} disabled={busy} onClick={() => setAsking(null)}>
                취소
              </button>
            </div>
          </div>
        ) : asking === "lock" ? (
          <div className="space-y-3 rounded-xl border border-secondary bg-secondary/20 p-3">
            <p className="text-sm font-semibold text-foreground">{monthLabel(month)}을 마감할까요? 마감하면 이 달의 기록을 고칠 수 없습니다. (나중에 사유를 남기고 해제할 수 있습니다.)</p>
            <div className="flex gap-2">
              <button type="button" className={btnPrimary} disabled={busy} onClick={() => void submit(true)}>
                {busy ? "처리 중..." : "마감하기"}
              </button>
              <button type="button" className={btnOutline} disabled={busy} onClick={() => setAsking(null)}>
                취소
              </button>
            </div>
          </div>
        ) : state.locked ? (
          <button type="button" className={btnOutline} onClick={() => setAsking("unlock")}>
            마감 해제
          </button>
        ) : state.lockable ? (
          <button type="button" className={btnPrimary} onClick={() => setAsking("lock")}>
            이 달 마감하기
          </button>
        ) : null}

        {state.history.length ? (
          <div>
            <p className="text-xs font-semibold text-muted">마감 이력</p>
            <ul className="mt-1 space-y-0.5 text-xs text-muted">
              {[...state.history].reverse().map((h, i) => (
                <li key={i}>
                  {when(h.at)} · <span className="font-semibold text-foreground">{h.action === "lock" ? "마감" : "해제"}</span>
                  {h.reason ? ` · ${h.reason}` : ""}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    </Panel>
  );
}
