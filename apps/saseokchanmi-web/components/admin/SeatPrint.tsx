"use client";

import { useEffect } from "react";
import { createPortal } from "react-dom";
import { dowLabel, type Reservation } from "@/lib/contract/reservation";
import { menuSum } from "@/lib/contract/reservation-deposit";
import { seatLabel, SEATS, seatShares, teamsAt, type Seat } from "@/lib/contract/seats";
import { openPrint, printCss } from "./print";

const CSS = `${printCss("seats")}
@media print {
  .print-seats section + section { break-before: page; }
  .print-seats .grid-seats { display: grid; gap: 1.5mm; margin-bottom: 3mm; }
  .print-seats .seat { border: 1px solid #999; min-height: 14mm; padding: 1mm; text-align: center; overflow: hidden; }
  .print-seats .used { border: 2.5px solid #000; }
}`;

/** 그날 배치도를 시간마다 한 장씩 인쇄한다. request가 바뀔 때마다 인쇄 창을 연다. 전화번호는 넣지 않는다. */
export default function SeatPrint({ items, request }: { items: Reservation[]; request: number }) {
  useEffect(() => {
    openPrint("seats");
  }, [request]);

  const live = items.filter((r) => r.status !== "cancelled" && r.time);
  const date = live[0]?.date;
  if (!date) return null;
  const times = [...new Set(live.map((r) => r.time))].sort();

  return createPortal(
    <div className="print-seats">
      <style>{CSS}</style>
      {times.map((time) => {
        const teams = teamsAt(live, time);
        const cell = (s: Seat) => {
          const i = teams.findIndex((r) => r.seats?.includes(s.id));
          const sit = i >= 0 ? seatShares(teams[i].seats!, teams[i].people).get(s.id) : 0;
          return (
            <div key={s.id} className={`seat ${i >= 0 ? "used" : ""}`} style={s.zone === "hall" ? { gridColumn: s.col, gridRow: s.row } : undefined}>
              <b>{s.name}</b>
              {sit ? <b> · {sit}명</b> : null}
              {i >= 0 ? (
                <div>
                  <b>({i + 1})</b> {teams[i].name || "미확인"}
                </div>
              ) : null}
            </div>
          );
        };
        return (
          <section key={time}>
            <h1 style={{ fontSize: "16pt", fontWeight: 700 }}>
              {Number(date.slice(5, 7))}월 {Number(date.slice(8))}일({dowLabel(date)}) {time} 자리 배치도
            </h1>
            <table>
              <thead>
                <tr>
                  <th>번호</th>
                  <th>시간</th>
                  <th>이름</th>
                  <th>인원</th>
                  <th>자리</th>
                  <th>메뉴·메모</th>
                </tr>
              </thead>
              <tbody>
                {teams.map((r, i) => (
                  <tr key={r.id}>
                    <td>({i + 1})</td>
                    <td>{r.time}</td>
                    <td>
                      {r.name || "미확인"}
                      {r.status === "pending" ? " (확인 대기)" : ""}
                    </td>
                    <td>{r.people ? `${r.people}명` : "?"}</td>
                    <td>{r.seats ? seatLabel(r.seats) : "자리 미정"}</td>
                    <td>{[...menuSum([r]).map((m) => `${m.name} ${m.qty}인분`), r.note].filter(Boolean).join(" · ")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p>별관</p>
            <div className="grid-seats" style={{ gridTemplateColumns: "repeat(4, 1fr)" }}>
              {SEATS.filter((s) => s.zone === "room").map(cell)}
            </div>
            <p>홀</p>
            <div className="grid-seats" style={{ gridTemplateColumns: "repeat(6, 1fr)" }}>
              {SEATS.filter((s) => s.zone === "hall").map(cell)}
            </div>
          </section>
        );
      })}
    </div>,
    document.body,
  );
}
