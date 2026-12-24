"use client";

import { toKstLocal } from "@/lib/contract/clock-sheet";
import type { Reservation } from "@/lib/contract/reservation";
import { changeLines, unseenFollowUps } from "@/lib/contract/reservation-followup";
import { btnOutline, btnPrimary } from "./ui";

const stamp = (at: string) => {
  const local = toKstLocal(at);
  return `${Number(local.slice(5, 7))}/${Number(local.slice(8, 10))} ${local.slice(11, 16)}`;
};

/** 다시 통화해서 바뀐 것. 확인을 누르면 목록의 업데이트 표시가 사라진다. */
export default function FollowUpBox({ r, busy, onResolve }: { r: Reservation; busy: boolean; onResolve: (followUpId: string, apply: boolean) => void }) {
  return unseenFollowUps(r).map((f) => {
    const lines = f.changes ? changeLines(r, f.changes) : [];
    return (
      <div key={f.id} className="mt-2 w-full rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-2 text-xs">
        <b className="text-blue-800">업데이트 · {stamp(f.at)} 통화</b>
        {f.filled.length ? <p className="mt-1 text-foreground">새로 채움: {f.filled.join(", ")}</p> : null}
        {f.summary ? <p className="mt-1 break-words text-muted">{f.summary}</p> : null}
        {lines.map((line) => (
          <p key={line} className="mt-1 break-words font-semibold text-red-700">
            {line}
          </p>
        ))}
        <div className="mt-1.5 flex gap-2">
          {lines.length ? (
            <button type="button" className={`${btnPrimary} !py-1.5 text-xs`} disabled={busy} onClick={() => onResolve(f.id, true)}>
              바꾸기
            </button>
          ) : null}
          <button type="button" className={`${btnOutline} !py-1.5 text-xs`} disabled={busy} onClick={() => onResolve(f.id, false)}>
            {lines.length ? "그대로" : "확인"}
          </button>
        </div>
      </div>
    );
  });
}
