"use client";

import { DAYS } from "@/lib/contract/defaults";
import { KIND_LABEL, STATUS_LABEL, type RequestKind, type RequestStatus } from "@/lib/contract/requests";
import { Badge, Panel, btnOutline, btnPrimary } from "./ui";

export type AdminRequest = {
  id: string;
  submissionId: string;
  name: string;
  kind: RequestKind;
  date: string;
  s: string;
  e: string;
  note: string;
  status: RequestStatus;
  decidedAt: string | null;
  decisionNote: string;
  /** 그날 지금 정해진 근무(주간 근무표 또는 계약서 기준) */
  current: string;
};

const dayLabel = (ymd: string) => `${Number(ymd.slice(5, 7))}/${Number(ymd.slice(8))} (${DAYS[(new Date(`${ymd}T00:00:00Z`).getUTCDay() + 6) % 7]})`;

/** 직원 신청 승인: 대기 중인 휴가·근무 시간 변경 신청을 승인하거나 반려한다. 승인하면 그날의 주간 근무표에 바로 반영된다. */
export function ScheduleRequestsPanel({ pending, recent, busy, onDecide }: { pending: AdminRequest[]; recent: AdminRequest[]; busy: boolean; onDecide: (id: string, decision: "approve" | "reject", note?: string) => void }) {
  function reject(r: AdminRequest) {
    const note = window.prompt(`${r.name}님의 신청을 반려합니다. 직원에게 보일 사유를 적어 주세요(선택).\n취소를 누르면 반려하지 않습니다.`, "");
    if (note === null) return;
    onDecide(r.id, "reject", note);
  }

  return (
    <Panel title="직원 신청 승인" aside={<Badge tone={pending.length ? "warn" : "neutral"}>{`대기 ${pending.length}건`}</Badge>}>
      {pending.length === 0 ? (
        <p className="text-sm text-muted">대기 중인 신청이 없습니다. 직원이 급여명세서 링크의 &lsquo;신청&rsquo; 탭에서 휴가나 근무 시간 변경을 신청하면 여기에 나타납니다.</p>
      ) : (
        <ul className="divide-y divide-secondary">
          {pending.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3">
              <div className="min-w-0 space-y-0.5">
                <p className="text-sm font-semibold text-foreground">
                  {r.name} · {KIND_LABEL[r.kind]} · {dayLabel(r.date)}
                </p>
                <p className="text-xs text-muted tabular-nums">
                  {r.kind === "change" ? `${r.current} → ${r.s}~${r.e}` : `지금 근무: ${r.current}`}
                  {r.note ? ` · 사유: ${r.note}` : ""}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button type="button" className={btnPrimary} disabled={busy} onClick={() => onDecide(r.id, "approve")}>
                  승인
                </button>
                <button type="button" className={btnOutline} disabled={busy} onClick={() => reject(r)}>
                  반려
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {recent.length ? (
        <div className="mt-4 border-t border-secondary pt-3">
          <p className="mb-1.5 text-xs font-semibold text-muted">최근 처리</p>
          <ul className="space-y-1 text-sm">
            {recent.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-foreground">
                <Badge tone={r.status === "approved" ? "ok" : "neutral"}>{STATUS_LABEL[r.status]}</Badge>
                <span>
                  {r.name} · {KIND_LABEL[r.kind]} · {dayLabel(r.date)}
                  {r.kind === "change" ? ` → ${r.s}~${r.e}` : ""}
                </span>
                {r.decisionNote ? <span className="text-xs text-muted">({r.decisionNote})</span> : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </Panel>
  );
}
