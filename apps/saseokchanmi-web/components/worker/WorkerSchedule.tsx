"use client";

import { useEffect, useState } from "react";
import { Notice } from "@/components/admin/ui";
import type { ScheduleWeek } from "@/lib/contract/server/my-schedule";

export type ScheduleData = { today: string; weeks: ScheduleWeek[] };
export type LoadSchedule = () => Promise<{ ok: true; data: ScheduleData } | { ok: false; error: string }>;

const DOW = ["월", "화", "수", "목", "금", "토", "일"];
const md = (ymd: string) => `${Number(ymd.slice(5, 7))}/${Number(ymd.slice(8, 10))}`;

/** 직원 본인의 근무표(이번 주부터 3주, 읽기 전용). 사장님이 주간 근무표에서 정한 휴무·휴가·변경이 반영된 값이다. */
export function WorkerSchedule({ load }: { load: LoadSchedule }) {
  const [data, setData] = useState<ScheduleData | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    void load().then((r) => {
      if (!alive) return;
      if (r.ok) setData(r.data);
      else setError(r.error);
    });
    return () => {
      alive = false;
    };
  }, [load]);

  if (error) return <Notice tone="error">{error}</Notice>;
  if (!data) return <p className="text-sm text-muted">불러오는 중입니다...</p>;

  const labels = ["이번 주", "다음 주", "다다음 주"];
  return (
    <div className="space-y-5">
      {data.weeks.map((w, i) => (
        <section key={w.monday} aria-labelledby={`wk-${w.monday}`} className="rounded-2xl border border-secondary bg-white p-4">
          <h2 id={`wk-${w.monday}`} className="text-base font-bold text-foreground">
            {labels[i] ?? "이후 주"}
            <span className="ml-2 text-sm font-normal text-muted">
              {md(w.days[0].date)} ~ {md(w.days[6].date)}
            </span>
          </h2>
          <ul className="mt-2 divide-y divide-secondary">
            {w.days.map((d) => {
              const isToday = d.date === data.today;
              return (
                <li key={d.date} className={`flex items-center gap-3 py-2.5 ${d.date < data.today ? "opacity-60" : ""}`} aria-current={isToday ? "date" : undefined}>
                  <span className={`w-[4.75rem] shrink-0 whitespace-nowrap text-sm font-semibold tabular-nums ${d.dow === 6 ? "text-red-600" : d.dow === 5 ? "text-blue-700" : "text-foreground"}`}>
                    {md(d.date)} <span className="text-xs">({DOW[d.dow]})</span>
                  </span>
                  {d.kind === "work" ? (
                    <span className="text-sm text-foreground">
                      <span className="font-bold tabular-nums">{d.time}</span>
                      {d.rest ? <span className="ml-2 text-xs text-muted">휴게 {d.rest}</span> : null}
                    </span>
                  ) : d.kind === "off" ? (
                    <span className="text-sm font-semibold text-muted">쉬는 날</span>
                  ) : (
                    <span className="text-sm text-muted">아직 정해지지 않았어요</span>
                  )}
                  {isToday ? <span className="ml-auto rounded-full bg-primary px-2.5 py-0.5 text-xs font-semibold text-white">오늘</span> : null}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      <p className="text-xs leading-relaxed text-muted">사장님이 정한 근무표입니다. 바꾸고 싶은 날은 &quot;신청&quot; 탭에서 요청해 주세요.</p>
    </div>
  );
}
