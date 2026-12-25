"use client";

import { useState } from "react";
import type { Reservation } from "@/lib/contract/reservation";
import { channelOf, CHANNEL_LABEL } from "@/lib/contract/reservation-calendar";
import { depositDue, depositUnpaid, menuSum, needsDeposit, won } from "@/lib/contract/reservation-deposit";
import { recommendSeats, seatCapacity, seatLabel, SEATS, seatShares, takenSeats, teamsAt, type Seat } from "@/lib/contract/seats";
import SeatPrint from "./SeatPrint";
import { btnOutline, btnPrimary } from "./ui";

// 팀 색. 흰 글씨가 읽히는 진한 색만 쓴다. 한 날의 팀 순서대로 돌려 쓴다.
const COLORS = ["bg-blue-700", "bg-emerald-700", "bg-rose-700", "bg-violet-700", "bg-amber-700", "bg-cyan-800", "bg-fuchsia-800", "bg-slate-700"];

export interface SeatEdit {
  today: string;
  busy: boolean;
  onSeats: (r: Reservation, seats: string[]) => Promise<boolean>;
}

/**
 * 고른 날의 자리 배치도: 팀마다 다른 색. 팀을 고르면 예약 정보가 나오고,
 * 빈 자리를 눌러 그 팀의 자리를 바로 정한다. 지난 날짜는 보기만 한다.
 */
export default function SeatMap({ items, today, busy, onSeats }: { items: Reservation[] } & SeatEdit) {
  const times = [...new Set(items.filter((r) => r.status !== "cancelled" && r.time).map((r) => r.time))].sort();
  const [time, setTime] = useState("");
  // null이면 아직 고르지 않은 것: 자리 미정 팀이 있으면 그 팀을 골라 둔다.
  const [chosen, setChosen] = useState<string | null>(null);
  const [draft, setDraft] = useState<string[] | null>(null);
  const [printing, setPrinting] = useState(0);
  const at = times.includes(time) ? time : (times[0] ?? "");
  const teams = teamsAt(items, at);
  const picked = chosen ?? teams.find((r) => !r.seats && r.date >= today)?.id ?? "";
  const setPicked = (id: string) => {
    setChosen(id);
    setDraft(null);
  };
  const color = (r: Reservation) => COLORS[items.indexOf(r) % COLORS.length];
  const info = teams.find((r) => r.id === picked);
  const canEdit = !!info && info.date >= today;
  const seatsOf = draft ?? info?.seats ?? [];
  // 앞뒤 2시간 안의 다른 팀 자리는 지금 시각에 비어 보여도 고를 수 없다.
  const blocked = info ? takenSeats(items, info) : new Map<string, Reservation>();
  const toggle = (id: string) => setDraft(seatsOf.includes(id) ? seatsOf.filter((x) => x !== id) : [...seatsOf, id]);
  const used = new Set(teams.flatMap((r) => r.seats ?? []));
  const free = (zone: Seat["zone"]) => SEATS.filter((s) => s.zone === zone && !used.has(s.id)).map((s) => s.id);

  if (!at) return <p className="text-sm text-muted">시간이 적힌 예약이 없어 배치도를 그릴 수 없습니다.</p>;

  const seat = (s: Seat) => {
    // 고른 팀의 자리는 저장 전 선택(seatsOf)을 보여 준다.
    const owners = teams.filter((r) => (r.id === picked ? seatsOf : (r.seats ?? [])).includes(s.id));
    const owner = owners.find((r) => r.id === picked) ?? owners[0] ?? blocked.get(s.id);
    const free = !owner && canEdit;
    const sit = owner ? (seatShares(owner.id === picked ? seatsOf : (owner.seats ?? []), owner.people).get(s.id) ?? 0) : 0;
    const label = s.zone === "hall" ? `홀 ${s.name}` : s.name;
    return (
      <button
        key={s.id}
        type="button"
        disabled={!free && !(owner && teams.includes(owner))}
        aria-label={owner ? `${label}, ${owner.name || "이름 미확인"} ${sit}명` : `${label}, 빈 자리`}
        aria-pressed={!!owner && owner.id === picked}
        style={s.zone === "hall" ? { gridColumn: s.col, gridRow: s.row } : undefined}
        className={`min-h-12 min-w-0 rounded-md border text-sm font-bold tabular-nums ${
          owner ? `border-transparent text-white ${color(owner)} ${picked && owner.id !== picked ? "opacity-40" : ""}` : free ? "border-secondary bg-white text-foreground hover:bg-primary/5" : "border-secondary bg-white text-slate-500"
        } ${owners.length > 1 ? "ring-2 ring-red-600" : ""}`}
        onClick={() => (canEdit && (!owner || owner.id === picked) ? toggle(s.id) : setPicked(owner!.id))}
      >
        {s.name}
        {sit ? <span className="ml-1 text-xs">{sit}명</span> : null}
        {owner ? <span className="block truncate px-0.5 text-[10px] font-normal">{owner.name || "미확인"}</span> : null}
      </button>
    );
  };

  const menu = info ? menuSum([info]) : [];

  return (
    <div className="space-y-3 rounded-lg border border-secondary bg-white p-2.5">
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="시간 선택">
        {times.map((t) => (
          <button
            key={t}
            type="button"
            aria-pressed={t === at}
            className={`rounded-full border px-3 py-1.5 text-sm font-semibold tabular-nums ${t === at ? "border-primary bg-primary text-white" : "border-secondary text-foreground"}`}
            onClick={() => {
              setTime(t);
              setChosen(null);
              setDraft(null);
            }}
          >
            {t}
          </button>
        ))}
      </div>

      <ul className="flex flex-wrap gap-1.5">
        {teams.map((r) => (
          <li key={r.id}>
            <button
              type="button"
              aria-pressed={r.id === picked}
              className={`flex items-center gap-1.5 rounded-lg border px-2 py-1.5 text-left text-xs text-foreground ${r.id === picked ? "border-primary bg-primary/5" : "border-secondary"}`}
              onClick={() => setPicked(r.id === picked ? "" : r.id)}
            >
              <span aria-hidden className={`size-3 shrink-0 rounded-sm ${color(r)}`} />
              <b className="tabular-nums">{r.time}</b>
              <span className="font-semibold">
                {r.name || "이름 미확인"} {r.people ? `${r.people}명` : ""}
              </span>
              {r.seats ? null : <span className="font-semibold text-red-700">자리 미정</span>}
            </button>
          </li>
        ))}
      </ul>

      {info ? (
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 rounded-lg bg-primary/5 p-2.5 text-sm text-foreground">
          {(
            [
              ["이름", `${info.name || "이름 미확인"}${info.status === "pending" ? " (확인 대기)" : ""}`],
              ["시간·인원", `${info.time} · ${info.people ? `${info.people}명` : "인원 미확인"}`],
              ["자리", info.seats ? `${seatLabel(info.seats)} (${seatCapacity(info.seats)}석)` : "미정"],
              ["전화", info.phone ? <a className="font-semibold text-primary underline underline-offset-2" href={`tel:${info.phone}`}>{info.phone}</a> : "없음"],
              ["접수", CHANNEL_LABEL[channelOf(info)]],
              ["메뉴", menu.length ? menu.map((m) => `${m.name} ${m.qty}인분`).join(" · ") : "미정"],
              [
                "예약금",
                depositUnpaid(info) ? (
                  <b className="text-red-700">미입금{depositDue(info.deposit) ? ` ${won(depositDue(info.deposit)!)}` : ""}</b>
                ) : info.deposit?.paid || info.appDeposit ? (
                  "입금 완료"
                ) : needsDeposit(info) ? (
                  "확인 필요"
                ) : (
                  "해당 없음"
                ),
              ],
              ["메모", info.note || "없음"],
            ] as const
          ).map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-muted">{k}</dt>
              <dd className="min-w-0 break-words">{v}</dd>
            </div>
          ))}
        </dl>
      ) : null}

      {canEdit ? (
        <div className="rounded-lg border border-secondary p-2.5">
          <p className="text-sm font-semibold text-foreground">
            {info.name || "이름 미확인"} {info.people ? `${info.people}명` : ""} · {seatsOf.length ? `${seatLabel(seatsOf)} (${seatCapacity(seatsOf)}석)` : "아래 자리를 눌러 고르세요"}
            {info.people && seatsOf.length && seatCapacity(seatsOf) < info.people ? <span className="text-red-700"> · {info.people - seatCapacity(seatsOf)}명 부족</span> : null}
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {info.people ? (
              <button type="button" className={`${btnOutline} !py-2 text-sm`} onClick={() => setDraft(recommendSeats(info.people, blocked))}>
                자리 추천
              </button>
            ) : null}
            <button
              type="button"
              className={`${btnPrimary} !py-2 text-sm`}
              disabled={busy || draft === null}
              onClick={async () => {
                if (await onSeats(info, seatsOf)) {
                  setChosen(info.id);
                  setDraft(null);
                }
              }}
            >
              자리 저장
            </button>
            {draft !== null ? (
              <button type="button" className={`${btnOutline} !py-2 text-sm`} onClick={() => setDraft(null)}>
                되돌리기
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      <div>
        <p className="mb-1 text-xs font-semibold text-muted">별관</p>
        <div className="grid grid-cols-4 gap-1.5">{SEATS.filter((s) => s.zone === "room").map(seat)}</div>
      </div>
      <div>
        <p className="mb-1 text-xs font-semibold text-muted">홀</p>
        <div className="grid grid-cols-6 gap-1">{SEATS.filter((s) => s.zone === "hall").map(seat)}</div>
      </div>
      <p className="text-xs text-muted">
        {at} 빈 자리: 룸 {free("room").length}개, 홀 {free("hall").length}개 ({seatCapacity([...free("room"), ...free("hall")])}석)
        {teams.some((r) => !r.seats) ? " · 자리 미정 팀은 빠진 숫자입니다." : ""}
      </p>
      <button type="button" className={`${btnOutline} !py-2 text-sm`} onClick={() => setPrinting(printing + 1)}>
        배치도 인쇄
      </button>
      {printing ? <SeatPrint items={items} request={printing} /> : null}
    </div>
  );
}
