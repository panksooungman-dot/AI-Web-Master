"use client";

import { useState } from "react";
import type { Reservation } from "@/lib/contract/reservation";
import { clashingSeats, HALL_CAPACITY, recommendSeats, ROOM_CAPACITY, SEATS, SEAT_MINUTES, seatCapacity, seatLabel, seatShares, takenSeats, type Seat } from "@/lib/contract/seats";
import { btnOutline, btnPrimary } from "./ui";

/** 예약 카드의 자리 칸: 고른 자리를 보여 주고, 누르면 POS와 같은 모양의 자리표가 열린다. */
export default function SeatPicker({ r, items, busy, canEdit, onSave }: { r: Reservation; items: Reservation[]; busy: boolean; canEdit: boolean; onSave: (seats: string[]) => Promise<boolean> }) {
  const [picked, setPicked] = useState<string[] | null>(null);
  const [zone, setZone] = useState<Seat["zone"]>("room");
  const saved = r.seats ?? [];
  const taken = takenSeats(items, r);
  const clash = clashingSeats(items, r);
  const open = picked !== null;

  const recommend = () => {
    const ids = recommendSeats(r.people, taken);
    setPicked(ids);
    if (ids.length) setZone(ids.some((id) => id.startsWith("R")) ? "room" : "hall");
  };
  const short = (ids: string[]) => (r.people && ids.length && seatCapacity(ids) < r.people ? r.people - seatCapacity(ids) : 0);
  const toggle = (id: string) => setPicked((p) => (p!.includes(id) ? p!.filter((x) => x !== id) : [...p!, id]));
  const seatButton = (s: Seat) => {
    const owner = taken.get(s.id);
    const on = picked!.includes(s.id);
    const sit = on ? (seatShares(picked!, r.people).get(s.id) ?? 0) : 0;
    return (
      <button
        key={s.id}
        type="button"
        aria-pressed={on}
        aria-label={`${s.zone === "hall" ? "홀 " : ""}${s.name}${owner ? `, ${owner.time} ${owner.name || "이름 미확인"} 사용` : ""}`}
        disabled={!!owner && !on}
        style={s.zone === "hall" ? { gridColumn: s.col, gridRow: s.row } : undefined}
        className={`min-h-11 min-w-0 rounded-md border text-sm font-bold tabular-nums ${on ? "border-primary bg-primary text-white" : owner ? "border-slate-200 bg-slate-200 text-slate-500" : "border-secondary bg-white text-foreground hover:bg-primary/5"}`}
        onClick={() => toggle(s.id)}
      >
        {s.name}
        {sit ? <span className="ml-1 text-xs">{sit}명</span> : null}
        {owner ? <span className="block truncate px-0.5 text-[10px] font-normal">{owner.name || owner.time}</span> : null}
      </button>
    );
  };

  return (
    <div className="mt-2 w-full rounded-lg border border-secondary px-2.5 py-2 text-xs">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <b className="text-foreground">{saved.length ? `자리 ${seatLabel(saved)}` : "자리 미정"}</b>
        {short(saved) ? <span className="font-semibold text-red-700">{short(saved)}명 부족</span> : null}
        {canEdit ? (
          <span className="ml-auto flex gap-3">
            {r.people ? (
              <button type="button" className="py-1 font-semibold text-primary underline underline-offset-2" onClick={recommend}>
                자리 추천
              </button>
            ) : null}
            <button type="button" aria-expanded={open} className="py-1 font-semibold text-primary underline underline-offset-2" onClick={() => setPicked(open ? null : saved)}>
            {open ? "접기" : saved.length ? "자리 바꾸기" : "자리 정하기"}
            </button>
          </span>
        ) : null}
      </div>
      {clash.length ? <p className="mt-1 font-semibold text-red-700">{seatLabel(clash)} 자리가 다른 팀과 겹칩니다.</p> : null}
      {open ? (
        <div className="mt-2 space-y-2">
          {r.people && !picked!.length && !recommendSeats(r.people, taken).length ? <p className="font-semibold text-red-700">이 시간에는 빈 자리가 없습니다.</p> : null}
          <div className="flex gap-1.5" role="group" aria-label="자리 구역">
            {(["room", "hall"] as const).map((z) => (
              <button key={z} type="button" aria-pressed={zone === z} className={`${zone === z ? btnPrimary : btnOutline} !py-1.5 text-xs`} onClick={() => setZone(z)}>
                {z === "room" ? "별관 룸" : "홀"}
              </button>
            ))}
          </div>
          <div className={zone === "hall" ? "grid grid-cols-6 gap-1" : "grid grid-cols-2 gap-1.5"}>{SEATS.filter((s) => s.zone === zone).map(seatButton)}</div>
          {r.people ? (
            <p className="text-muted">
              {r.people}명이면 룸만 {Math.ceil(r.people / ROOM_CAPACITY)}개, 홀만 {Math.ceil(r.people / HALL_CAPACITY)}개가 필요합니다.
            </p>
          ) : null}
          <p className="text-muted">회색은 앞뒤 {SEAT_MINUTES / 60}시간 안에 다른 팀이 잡은 자리입니다.</p>
          <p className={`font-semibold ${short(picked!) ? "text-red-700" : "text-foreground"}`}>
            {r.people ? `${r.people}명 예약 · ` : ""}선택 {picked!.length ? `${seatLabel(picked!)} (${seatCapacity(picked!)}명)` : "없음"}
            {short(picked!) ? ` · ${short(picked!)}명 부족` : ""}
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              className={`${btnPrimary} !py-2 text-xs`}
              disabled={busy}
              onClick={async () => {
                if (await onSave(picked!)) setPicked(null);
              }}
            >
              자리 저장
            </button>
            {picked!.length ? (
              <button type="button" className={`${btnOutline} !py-2 text-xs`} onClick={() => setPicked([])}>
                모두 해제
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
