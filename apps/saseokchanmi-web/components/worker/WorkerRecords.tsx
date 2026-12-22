"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Notice, btnOutline } from "@/components/admin/ui";
import { DAYS } from "@/lib/contract/defaults";
import { buildSheet, fmtMin, hhmm, kst, LATE_GRACE_MIN, MAX_RECORD_MONTHS, monthLabel, toKstLocal, type SheetConfig, type SheetEvent } from "@/lib/contract/clock-sheet";
import { shiftMonth } from "@/lib/contract/month";

export type RecordsData = { month: string; config: SheetConfig; events: SheetEvent[]; deductBreak: boolean };
export type LoadRecords = (month: string) => Promise<{ ok: true; data: RecordsData } | { ok: false; error: string }>;

const thisMonthKst = () => toKstLocal(new Date().toISOString()).slice(0, 7);

/** 직원 본인의 월간 출퇴근 기록: 날짜별 출근·퇴근·근무시간과 지각 표시. 관리자 기록부와 같은 계산(buildSheet)을 쓴다. */
export function WorkerRecords({ load }: { load: LoadRecords }) {
  const nowMonth = useMemo(() => thisMonthKst(), []);
  const minMonth = shiftMonth(nowMonth, -(MAX_RECORD_MONTHS - 1));
  const [month, setMonth] = useState(nowMonth);
  const [data, setData] = useState<RecordsData | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const run = useCallback(
    async (m: string) => {
      setLoading(true);
      setError("");
      const r = await load(m);
      setLoading(false);
      if (!r.ok) return setError(r.error);
      setData(r.data);
    },
    [load],
  );

  useEffect(() => {
    queueMicrotask(() => void run(month));
  }, [run, month]);

  const sheet = useMemo(() => (data && data.month === month ? buildSheet({ month: data.month, events: data.events, config: data.config, deductBreak: data.deductBreak }) : null), [data, month]);
  const today = kst(new Date().toISOString()).date;
  const rows = sheet ? sheet.rows.filter((r) => r.shifts.length > 0 || r.flags.length > 0 || (r.scheduledMin > 0 && r.date < today)) : [];
  const t = sheet?.totals;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <button type="button" className={btnOutline} disabled={loading || month <= minMonth} onClick={() => setMonth(shiftMonth(month, -1))}>
          ← 이전 달
        </button>
        <p className="text-base font-bold text-foreground">{monthLabel(month)}</p>
        <button type="button" className={btnOutline} disabled={loading || month >= nowMonth} onClick={() => setMonth(shiftMonth(month, 1))}>
          다음 달 →
        </button>
      </div>

      {error ? <Notice tone="error">{error}</Notice> : null}
      {loading && !sheet ? <p className="text-sm text-muted">불러오는 중입니다...</p> : null}

      {sheet && t ? (
        <>
          <dl className="grid grid-cols-2 gap-3 rounded-xl border border-secondary bg-white p-4 text-sm sm:grid-cols-4">
            <div>
              <dt className="text-muted">근무일</dt>
              <dd className="text-lg font-bold text-foreground">{t.workedDays}일</dd>
            </div>
            <div>
              <dt className="text-muted">실제 근무</dt>
              <dd className="text-lg font-bold text-foreground">{fmtMin(t.workedMin)}</dd>
            </div>
            <div>
              <dt className="text-muted">약정 근무</dt>
              <dd className="text-lg font-bold text-foreground">{t.scheduledMin == null ? "-" : fmtMin(t.scheduledMin)}</dd>
            </div>
            <div>
              <dt className="text-muted">지각</dt>
              <dd className={`text-lg font-bold ${t.lateCount > 0 ? "text-red-700" : "text-foreground"}`}>{t.lateCount}회</dd>
            </div>
          </dl>

          {rows.length === 0 ? (
            <Notice tone="info">이 달에는 표시할 출퇴근 기록이 없습니다.</Notice>
          ) : (
            <ul className="divide-y divide-secondary overflow-hidden rounded-xl border border-secondary bg-white">
              {rows.map((r) => (
                <li key={r.date} className="space-y-1 px-4 py-3">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className={`w-20 shrink-0 text-sm font-bold ${r.dow === 6 ? "text-red-700" : r.dow === 5 ? "text-blue-800" : "text-foreground"}`}>
                      {r.day}일 ({DAYS[r.dow]})
                    </span>
                    {r.shifts.length === 0 ? (
                      <span className="text-sm text-muted">기록 없음 · 약정 {r.scheduledText}</span>
                    ) : (
                      <span className="text-sm text-foreground">
                        {r.shifts.map((s, i) => (
                          <span key={s.inId} className="mr-3 whitespace-nowrap">
                            {i > 0 ? "· " : ""}
                            {hhmm(s.inAt)} 출근 → {s.outAt ? `${hhmm(s.outAt)} 퇴근` : "퇴근 기록 없음"}
                            {s.edited ? <span className="ml-1 text-xs text-muted">(사장님 정정)</span> : null}
                          </span>
                        ))}
                      </span>
                    )}
                    {r.lateMin > 0 ? <span className="rounded-full bg-red-50 px-2 py-0.5 text-xs font-semibold text-red-700">지각 {fmtMin(r.lateMin)}</span> : null}
                  </div>
                  {r.shifts.length > 0 ? (
                    <p className="text-xs text-muted">
                      근무 {fmtMin(r.workedMin)}
                      {r.scheduledText ? ` · 약정 ${r.scheduledText}` : ""}
                    </p>
                  ) : null}
                  {r.flags.filter((f) => !f.startsWith("관리자")).map((f) => (
                    <p key={f} className="text-xs text-red-700">
                      {f}
                    </p>
                  ))}
                </li>
              ))}
            </ul>
          )}

          <p className="text-xs leading-relaxed text-muted">
            약정 출근 시각보다 {LATE_GRACE_MIN}분을 넘겨 늦은 첫 출근을 지각으로 표시합니다. 참고용 표시이며 급여 계산에는 반영되지 않습니다. 기록이 빠졌거나 틀렸다면 사장님께 알려 주세요.
          </p>
        </>
      ) : null}
    </div>
  );
}
