"use client";

import { useState, type ReactNode } from "react";
import type { Reservation } from "@/lib/contract/reservation";
import { channelOf } from "@/lib/contract/reservation-calendar";
import { depositDue, depositUnpaid, menuSum, needsDeposit, won } from "@/lib/contract/reservation-deposit";
import { sameDayDuplicates, unseenFollowUps } from "@/lib/contract/reservation-followup";
import { fullTimes, seatLabel } from "@/lib/contract/seats";
import { channelStyle } from "./ReservationCalendar";
import KitchenPrep from "./KitchenPrep";
import SeatMap, { type SeatEdit } from "./SeatMap";
import { btnOutline } from "./ui";

/** 달력에서 고른 날: 팀 수·인원·미입금·메뉴 합계와 한 팀 한 줄. 줄을 누르면 카드가 펼쳐진다. */
export default function CalendarDayList({ items, seatItems, seatEdit, renderCard }: { items: Reservation[]; seatItems: Reservation[]; seatEdit: SeatEdit; renderCard: (r: Reservation) => ReactNode }) {
  const [openId, setOpenId] = useState("");
  const [showMap, setShowMap] = useState(false);
  const [showKitchen, setShowKitchen] = useState(false);
  const people = items.reduce((n, r) => n + r.people, 0);
  const pending = items.filter((r) => r.status === "pending").length;
  const unpaid = items.filter(depositUnpaid).length;
  const menu = menuSum(items);
  const duplicated = new Set(seatItems.filter((r) => sameDayDuplicates(seatItems, r).length).map((r) => r.id));
  const unseated = items.filter((r) => !r.seats).length;

  return (
    <>
      <p className="text-sm text-foreground">
        <b>
          {items.length}팀 · {people}명
        </b>
        {pending ? <span className="text-amber-700"> · 확인 대기 {pending}팀 포함</span> : null}
        {unpaid ? <b className="text-red-700"> · 예약금 미입금 {unpaid}팀</b> : null}
        {duplicated.size ? <b className="text-red-700"> · 중복 의심 {duplicated.size}건</b> : null}
        {unseated ? <span className="text-muted"> · 자리 미정 {unseated}팀</span> : null}
      </p>
      {fullTimes(seatItems).map((f) => (
        <p key={f.time} className="mt-1.5 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-sm font-semibold text-red-800">
          {f.time} 만석 · {f.left < 0 ? `자리 ${-f.left}석 모자람` : `남는 자리 ${f.left}석`}. 일반 손님을 받기 어렵습니다.
        </p>
      ))}
      {menu.length ? (
        <p className="mt-1 text-xs leading-relaxed text-muted">정해진 메뉴: {menu.map((m) => `${m.name} ${m.qty}인분`).join(" · ")}</p>
      ) : null}
      <button type="button" aria-expanded={showMap} className={`${btnOutline} mt-2 !py-2 text-sm`} onClick={() => setShowMap(!showMap)}>
        {showMap ? "배치도 닫기" : "배치도 보기"}
      </button>
      <button type="button" aria-expanded={showKitchen} className={`${btnOutline} ml-2 mt-2 !py-2 text-sm`} onClick={() => setShowKitchen(!showKitchen)}>
        {showKitchen ? "준비표 닫기" : "주방 준비표"}
      </button>
      {showKitchen ? (
        <div className="mt-2">
          <KitchenPrep items={seatItems} />
        </div>
      ) : null}
      {showMap ? (
        <div className="mt-2">
          <SeatMap items={seatItems} {...seatEdit} />
        </div>
      ) : null}
      <ul className="mt-2 space-y-1.5">
        {items.map((r) => {
          const open = openId === r.id;
          const due = depositDue(r.deposit);
          return (
            <li key={r.id}>
              <button
                type="button"
                aria-expanded={open}
                className={`flex w-full items-center gap-2 rounded-lg border border-secondary px-3 py-2.5 text-left hover:bg-primary/5 ${channelStyle[channelOf(r)].stripe} ${open ? "bg-primary/5" : "bg-white"}`}
                onClick={() => setOpenId(open ? "" : r.id)}
              >
                <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2.5 gap-y-1">
                  <span className="text-base font-bold tabular-nums text-foreground">{r.time || "--:--"}</span>
                  <span className="min-w-10 text-base font-bold tabular-nums text-foreground">{r.people ? `${r.people}명` : "?명"}</span>
                  <span className="min-w-24 flex-1 break-words text-sm font-semibold text-foreground">{r.name || "이름 미확인"}</span>
                  {r.seats ? <span className="text-xs font-semibold text-primary">{seatLabel(r.seats)}</span> : null}
                  {r.status === "pending" ? <span className="text-xs font-semibold text-amber-700">확인 대기</span> : null}
                  {unseenFollowUps(r).length ? <span className="rounded-full bg-blue-600 px-2 py-0.5 text-xs font-bold text-white">업데이트</span> : null}
                  {duplicated.has(r.id) ? <span className="text-xs font-bold text-red-700">중복 의심</span> : null}
                  {depositUnpaid(r) ? (
                    <span className="text-xs font-bold text-red-700">미입금{due ? ` ${won(due)}` : ""}</span>
                  ) : needsDeposit(r) && (r.deposit?.paid || r.appDeposit) ? (
                    <span className="text-xs font-semibold text-emerald-700">입금 완료</span>
                  ) : null}
                </span>
                <span aria-hidden className="shrink-0 text-muted">
                  {open ? "▴" : "▾"}
                </span>
              </button>
              {open ? <ul className="mt-1.5">{renderCard(r)}</ul> : null}
            </li>
          );
        })}
      </ul>
    </>
  );
}
