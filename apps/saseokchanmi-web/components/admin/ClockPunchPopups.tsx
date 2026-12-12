"use client";

import { useEffect } from "react";
import { fmtClockDate, fmtClockTime } from "@/lib/contract/client/clock-format";
import type { PunchEvent } from "@/lib/contract/clock-presence";

const SHOW_MS = 12_000;

function Toast({ ev, onClose }: { ev: PunchEvent; onClose: () => void }) {
  useEffect(() => {
    const t = setTimeout(onClose, SHOW_MS);
    return () => clearTimeout(t);
  }, [onClose]);
  const isIn = ev.kind === "in";
  return (
    <div className={`pointer-events-auto flex items-start gap-3 rounded-xl border px-4 py-3 shadow-lg ${isIn ? "border-emerald-300 bg-emerald-50 text-emerald-950" : "border-secondary bg-white text-foreground"}`}>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-semibold text-muted">{isIn ? "출근 알림" : "퇴근 알림"}</p>
        <p className="mt-0.5 break-keep text-lg font-bold">
          {ev.name}님이 {isIn ? "출근" : "퇴근"}했습니다
        </p>
        <p className="mt-0.5 text-sm font-semibold tabular-nums">
          {fmtClockDate(ev.at)} {fmtClockTime(ev.at)}
        </p>
      </div>
      <button type="button" onClick={onClose} aria-label="알림 닫기" className="-mr-1 -mt-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-lg text-muted hover:bg-black/5">
        <span aria-hidden>×</span>
      </button>
    </div>
  );
}

/** 직원이 매장 기기에서 출근·퇴근을 기록하면 관리자 출퇴근 화면 오른쪽 위에 잠깐 떠서 알려 준다. */
export function ClockPunchPopups({ items, onClose }: { items: PunchEvent[]; onClose: (id: string) => void }) {
  if (items.length === 0) return null;
  return (
    <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-3 bottom-4 z-50 flex flex-col gap-2 sm:inset-x-auto sm:right-4 sm:w-80">
      {items.map((ev) => (
        <Toast key={ev.id} ev={ev} onClose={() => onClose(ev.id)} />
      ))}
    </div>
  );
}
