"use client";

import { useState, type ReactNode } from "react";
import { compareReservations } from "@/lib/contract/reservation";
import { buildReservationMonth, channelOf, CHANNEL_LABEL, shiftMonth, type ReservationChannel, type ReservationDay } from "@/lib/contract/reservation-calendar";
import { dowLabel, type Reservation } from "@/lib/contract/reservation";
import { fullTimes } from "@/lib/contract/seats";
import CalendarDayList from "./CalendarDayList";
import DaySheet from "./DaySheet";
import type { SeatEdit } from "./SeatMap";
import { btnOutline, btnPrimary, Panel } from "./ui";

const DOW = ["월", "화", "수", "목", "금", "토", "일"];
const dowTone = (i: number) => (i === 6 ? "text-red-600" : i === 5 ? "text-blue-700" : "text-muted");
const dayLabel = (date: string) => `${Number(date.slice(5, 7))}월 ${Number(date.slice(8))}일(${dowLabel(date)})`;

function ariaLabel(d: ReservationDay, full: boolean) {
  const parts = [dayLabel(d.date), full ? "만석" : "", d.confirmed ? `확정 ${d.confirmed}건 ${d.people}명` : "", d.pending ? `확인 대기 ${d.pending}건` : ""];
  return parts.filter(Boolean).join(", ") + (d.items.length ? "" : ", 예약 없음");
}

/** 들어온 길마다 다른 색: 점(달력·버튼), 배지, 카드 왼쪽 띠. */
export const channelStyle: Record<ReservationChannel, { dot: string; badge: string; stripe: string }> = {
  app: { dot: "bg-blue-600", badge: "bg-blue-100 text-blue-800", stripe: "border-l-4 !border-l-blue-600" },
  call: { dot: "bg-violet-600", badge: "bg-violet-100 text-violet-800", stripe: "border-l-4 !border-l-violet-600" },
  naver: { dot: "bg-green-600", badge: "bg-green-100 text-green-800", stripe: "border-l-4 !border-l-green-600" },
  direct: { dot: "bg-slate-400", badge: "bg-slate-100 text-slate-700", stripe: "border-l-4 !border-l-slate-400" },
};

/** 예약 카드를 늘어놓는 격자. 휴대폰 1칸, 태블릿 2칸, PC 3칸. */
export const cardGrid = "grid gap-3 sm:grid-cols-2 lg:grid-cols-3";

/** 월간 예약 달력. 날짜를 누르면 그날 예약이 팝업으로 뜬다. */
export function ReservationCalendar({ items, allItems, today, busy, onSeats, renderCard, status, onAdd }: { status: ReactNode; onAdd: (date: string) => void; items: Reservation[]; allItems: Reservation[]; busy: boolean; onSeats: SeatEdit["onSeats"]; today: string; renderCard: (r: Reservation) => ReactNode }) {
  const [month, setMonth] = useState(() => today.slice(0, 7));
  const [picked, setPicked] = useState("");
  // 서버는 지난 예약을 60일 전 것까지만 보내므로 그보다 앞 달로는 넘기지 않는다.
  const [firstMonth] = useState(() => new Date(Date.parse(`${today}T00:00:00Z`) - 60 * 86_400_000).toISOString().slice(0, 7));
  const calendar = buildReservationMonth(month, items);
  // 만석은 화면에서 거른 것과 상관없이 모든 예약으로 센다.
  const isFull = (date: string) => fullTimes(allItems.filter((r) => r.date === date)).length > 0;
  const day = calendar.weeks.flat().find((d) => d?.date === picked) ?? null;

  function go(next: string) {
    setMonth(next);
    setPicked("");
  }

  return (
    <Panel title="예약 달력">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={btnOutline} disabled={month <= firstMonth} aria-label="이전 달" onClick={() => go(shiftMonth(month, -1))}>
          ‹
        </button>
        <span className="min-w-28 text-center text-base font-bold tabular-nums text-foreground" aria-live="polite">
          {month.slice(0, 4)}년 {Number(month.slice(5))}월
        </span>
        <button type="button" className={btnOutline} aria-label="다음 달" onClick={() => go(shiftMonth(month, 1))}>
          ›
        </button>
        {month !== today.slice(0, 7) ? (
          <button type="button" className={btnOutline} onClick={() => go(today.slice(0, 7))}>
            이번 달
          </button>
        ) : null}
        <span className="ml-auto text-sm text-muted">
          확정 {calendar.confirmed}건 · {calendar.people}명{calendar.pending ? <b className="text-amber-700"> · 대기 {calendar.pending}건</b> : null}
        </span>
      </div>

      <div className="mt-3 grid grid-cols-7 gap-1 text-center text-xs font-semibold sm:gap-1.5" aria-hidden>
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
              aria-pressed={d.date === picked}
              aria-label={ariaLabel(d, isFull(d.date))}
              onClick={() => setPicked(d.date)}
              className={`flex min-h-16 min-w-0 flex-col items-stretch rounded-lg border p-1 text-left transition-colors hover:bg-primary/5 sm:min-h-24 sm:p-2 ${
                d.date === picked ? "border-primary ring-2 ring-primary" : d.date === today ? "border-primary" : "border-secondary"
              } ${d.date === today ? "bg-primary/5" : "bg-white"} ${d.date < today ? "opacity-60" : ""}`}
            >
              <span className={`text-xs font-bold tabular-nums sm:text-sm ${d.date === today ? "text-primary" : d.dow === 6 ? "text-red-600" : d.dow === 5 ? "text-blue-700" : "text-foreground"}`}>{d.day}</span>
              {isFull(d.date) ? <span className="mt-0.5 self-start whitespace-nowrap rounded bg-red-600 px-1 text-[11px] font-bold text-white">만석</span> : null}
              {d.items.length ? (
                <>
                  <span className="mt-0.5 block text-[11px] leading-snug tabular-nums sm:hidden">
                    {d.confirmed ? <span className="block whitespace-nowrap font-semibold tracking-tighter text-foreground">{d.people}명</span> : null}
                    {d.confirmed ? <span className="block text-muted">{d.confirmed}건</span> : null}
                    {d.pending ? <span className="block whitespace-nowrap tracking-tighter text-amber-700">대기{d.pending}</span> : null}
                  </span>
                  <span className="mt-0.5 hidden text-[11px] leading-snug tabular-nums sm:block">
                    {d.items.slice(0, 3).map((r) => (
                      <span key={r.id} className={`block truncate ${r.status === "pending" ? "text-amber-700" : "text-foreground"}`}>
                        <i className={`mr-1 inline-block size-1.5 rounded-full align-middle ${channelStyle[channelOf(r)].dot}`} title={CHANNEL_LABEL[channelOf(r)]} />
                        {r.status === "pending" ? "대기 " : ""}
                        {r.time || "시간?"} {r.people ? `${r.people}명` : ""}
                      </span>
                    ))}
                    {d.items.length > 3 ? <span className="block text-muted">외 {d.items.length - 3}건</span> : null}
                  </span>
                </>
              ) : null}
            </button>
          ) : (
            <div key={`blank-${i}`} aria-hidden />
          ),
        )}
      </div>

      <p className="mt-3 text-sm text-muted">날짜를 누르면 그날 예약이 보입니다.</p>
      {day ? (
        <DaySheet key={day.date} title={`${dayLabel(day.date)}${day.date === today ? " · 오늘" : ""}`} onClose={() => setPicked("")}>
          {(close) => (
            <>
              {status}
              {day.items.length ? (
                <CalendarDayList items={day.items} seatItems={allItems.filter((r) => r.date === day.date).sort(compareReservations)} seatEdit={{ today, busy, onSeats }} renderCard={renderCard} />
              ) : (
                <p className="text-sm text-muted">이 날은 예약이 없습니다.</p>
              )}
              {day.date >= today ? (
                <button
                  type="button"
                  className={`${btnPrimary} mt-4 w-full`}
                  onClick={() => {
                    onAdd(day.date);
                    close();
                  }}
                >
                  + 이 날짜에 예약 추가
                </button>
              ) : null}
            </>
          )}
        </DaySheet>
      ) : null}
      <p className="mt-3 text-xs text-muted">취소한 예약과 날짜를 아직 모르는 문의는 달력에 나오지 않습니다.</p>
    </Panel>
  );
}
