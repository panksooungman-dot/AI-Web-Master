"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { CalendarDay, CalendarMonth } from "@/lib/contract/clock-calendar";
import { fmtMin, toKstLocal } from "@/lib/contract/clock-sheet";
import { Badge } from "./ui";

const DOW = ["월", "화", "수", "목", "금", "토", "일"];
const dowTone = (i: number) => (i === 6 ? "text-red-600" : i === 5 ? "text-blue-700" : "text-muted");

/** 월간 출퇴근 달력. 날짜를 누르면 그 날 일한 직원별 출퇴근 시각을 팝업으로 보여준다. */
export function ClockCalendar({ calendar, month }: { calendar: CalendarMonth; month: string }) {
  const [today] = useState(() => toKstLocal(new Date().toISOString()).slice(0, 10));
  const [picked, setPicked] = useState<string | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const day = picked ? (calendar.weeks.flat().find((d) => d?.date === picked) ?? null) : null;

  useEffect(() => {
    if (!picked) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPicked(null);
    };
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
      opener.current?.focus();
    };
  }, [picked]);

  if (calendar.weeks.length === 0) return <p className="text-sm text-muted">이 달에 표시할 직원이 없습니다.</p>;

  return (
    <div>
      <div className="grid grid-cols-7 gap-1 text-center text-xs font-semibold sm:gap-1.5" aria-hidden>
        {DOW.map((w, i) => (
          <div key={w} className={`py-1 ${dowTone(i)}`}>
            {w}
          </div>
        ))}
      </div>
      <div className="mt-1 grid grid-cols-7 gap-1 sm:gap-1.5">
        {calendar.weeks.flat().map((d, i) =>
          d ? (
            <button
              key={d.date}
              type="button"
              onClick={(e) => {
                opener.current = e.currentTarget;
                setPicked(d.date);
              }}
              aria-label={`${Number(d.date.slice(5, 7))}월 ${d.day}일 ${DOW[d.dow]}요일, ${d.people.length ? `${d.people.length}명 근무` : "근무 기록 없음"}${d.lateCount ? `, 지각 ${d.lateCount}명` : ""}${d.openCount ? `, 퇴근 기록 없음 ${d.openCount}건` : ""}`}
              className={`flex min-h-16 flex-col items-stretch rounded-lg border p-1 text-left transition-colors sm:min-h-24 sm:p-2 ${
                d.date === today ? "border-primary bg-primary/5" : "border-secondary bg-white"
              } ${d.people.length ? "hover:bg-primary/5" : "opacity-70 hover:opacity-100"}`}
            >
              <span className={`text-xs font-bold tabular-nums sm:text-sm ${d.date === today ? "text-primary" : d.dow === 6 ? "text-red-600" : d.dow === 5 ? "text-blue-700" : "text-foreground"}`}>{d.day}</span>
              {d.people.length ? (
                <>
                  <span className="mt-0.5 text-[11px] font-semibold leading-tight text-foreground sm:text-xs">{d.people.length}명</span>
                  <span className="mt-0.5 hidden text-[11px] leading-snug text-muted sm:block">
                    {d.people.slice(0, 3).map((p) => (
                      <span key={p.id} className="block truncate">
                        {p.name}
                      </span>
                    ))}
                    {d.people.length > 3 ? <span className="block">외 {d.people.length - 3}명</span> : null}
                  </span>
                  <span className="mt-auto flex gap-0.5 pt-1">
                    {d.lateCount ? <span className="h-1.5 w-1.5 rounded-full bg-amber-500 sm:h-2 sm:w-2" title="지각" /> : null}
                    {d.openCount ? <span className="h-1.5 w-1.5 rounded-full bg-red-500 sm:h-2 sm:w-2" title="퇴근 기록 없음" /> : null}
                  </span>
                </>
              ) : null}
            </button>
          ) : (
            <div key={`blank-${i}`} aria-hidden />
          ),
        )}
      </div>
      <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
        <span className="inline-flex items-center gap-1">
          <span className="h-2 w-2 rounded-full bg-amber-500" /> 지각
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2 w-2 rounded-full bg-red-500" /> 퇴근 기록 없음
        </span>
        <span>날짜를 누르면 자세히 볼 수 있습니다.</span>
      </p>

      {day ? <DayDialog day={day} month={month} onClose={() => setPicked(null)} /> : null}
    </div>
  );
}

function DayDialog({ day, month, onClose }: { day: CalendarDay; month: string; onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => closeRef.current?.focus(), []);
  const title = `${Number(day.date.slice(5, 7))}월 ${day.day}일 (${DOW[day.dow]})`;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="cal-day-title"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[85vh] w-full max-w-lg flex-col rounded-t-3xl border border-secondary bg-white shadow-2xl sm:rounded-3xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-secondary px-5 py-4">
          <div>
            <h2 id="cal-day-title" className="text-lg font-bold text-foreground">
              {title}
            </h2>
            <p className="mt-0.5 text-sm text-muted">
              {day.people.length ? `${day.people.length}명 근무 · 합계 ${fmtMin(day.workedMin)}` : "근무 기록이 없습니다."}
            </p>
          </div>
          <button ref={closeRef} type="button" onClick={onClose} className="min-h-11 shrink-0 rounded-xl border border-secondary px-4 text-sm font-semibold text-foreground">
            닫기
          </button>
        </div>
        <div className="overflow-y-auto px-5 py-4">
          {day.people.length === 0 ? (
            <p className="text-sm text-muted">이 날은 출근 기록이 없습니다.</p>
          ) : (
            <ul className="space-y-4">
              {day.people.map((p) => (
                <li key={p.id} className="space-y-1.5 border-b border-secondary pb-4 last:border-0 last:pb-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link href={`/admin/clock/sheet?id=${p.id}&month=${month}`} className="text-base font-bold text-primary underline underline-offset-2">
                      {p.name}
                    </Link>
                    {p.lateMin > 0 ? <Badge tone="warn">지각 {p.lateMin}분</Badge> : null}
                    {p.open ? <Badge tone="warn">퇴근 없음</Badge> : null}
                    {p.shifts.some((s) => s.edited) ? <Badge>정정 포함</Badge> : null}
                  </div>
                  {p.shifts.map((s, i) => (
                    <p key={i} className="text-sm tabular-nums text-foreground">
                      <span className="font-semibold">{s.inTime}</span> ~ <span className="font-semibold">{s.outTime ?? "기록 없음"}</span>
                      <span className="ml-2 text-muted">{s.outTime ? fmtMin(s.workedMin) : ""}</span>
                    </p>
                  ))}
                  <p className="text-xs text-muted">
                    근무 {fmtMin(p.workedMin)}
                    {p.scheduledText ? ` · 약정 ${p.scheduledText}` : ""}
                  </p>
                  {p.flags
                    .filter((f) => f !== "관리자 입력·정정 포함")
                    .map((f) => (
                      <p key={f} className="text-xs text-red-700">
                        {f}
                      </p>
                    ))}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
