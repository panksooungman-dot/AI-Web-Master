"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { countsText, kitchenCheck, sumCounts, teamCounts } from "@/lib/contract/kitchen";
import { dowLabel, type Reservation } from "@/lib/contract/reservation";
import { openPrint, printCss } from "./print";
import { btnOutline } from "./ui";

/** 고른 날의 주방 준비표: 하루 합계, 시간별·팀별 수량, 다시 확인할 것. */
export default function KitchenPrep({ items }: { items: Reservation[] }) {
  const [printing, setPrinting] = useState(0);
  useEffect(() => {
    if (printing) openPrint("kitchen");
  }, [printing]);

  const live = items.filter((r) => r.status !== "cancelled");
  const date = live[0]?.date;
  if (!date) return null;
  const times = [...new Set(live.map((r) => r.time))].sort();
  const total = countsText(sumCounts(live));
  const checks = live.filter((r) => kitchenCheck(r));
  const who = (r: Reservation) => `${r.name || "이름 미확인"} ${r.people ? `${r.people}명` : "인원 미확인"}${r.status === "pending" ? " (확인 대기)" : ""}`;
  const title = `${Number(date.slice(5, 7))}월 ${Number(date.slice(8))}일(${dowLabel(date)}) 주방 준비표`;

  return (
    <div className="space-y-2 rounded-lg border border-secondary bg-white p-2.5 text-sm text-foreground">
      <p className="font-bold">하루 합계: {total || "메뉴가 정해진 예약이 없습니다"}</p>
      {checks.length ? (
        <ul className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-800">
          {checks.map((r) => (
            <li key={r.id}>
              ⚠ {r.time || "시간 미확인"} {who(r)}: {kitchenCheck(r)}
            </li>
          ))}
        </ul>
      ) : null}
      {times.map((time) => {
        const teams = live.filter((r) => r.time === time);
        return (
          <section key={time} className="border-t border-secondary pt-2">
            <p className="font-bold tabular-nums">
              {time || "시간 미확인"} · {countsText(sumCounts(teams)) || "메뉴 미정"}
            </p>
            {teams.map((r) => (
              <p key={r.id} className="mt-0.5 text-xs text-muted">
                {who(r)}: {countsText(teamCounts(r)) || "메뉴 미정"}
              </p>
            ))}
          </section>
        );
      })}
      <button type="button" className={`${btnOutline} !py-2 text-sm`} onClick={() => setPrinting(printing + 1)}>
        준비표 인쇄
      </button>
      {createPortal(
        <div className="print-kitchen">
          <style>{printCss("kitchen")}</style>
          <h1 style={{ fontSize: "16pt", fontWeight: 700 }}>{title}</h1>
          <p style={{ fontSize: "13pt", fontWeight: 700, margin: "3mm 0" }}>하루 합계: {total || "메뉴 미정"}</p>
          <table>
            <thead>
              <tr>
                <th>시간</th>
                <th>팀</th>
                <th>준비량</th>
                <th>다시 확인</th>
                <th style={{ width: "14mm" }}>완료</th>
              </tr>
            </thead>
            <tbody>
              {times.flatMap((time) =>
                live
                  .filter((r) => r.time === time)
                  .map((r) => (
                    <tr key={r.id}>
                      <td>{time || "미확인"}</td>
                      <td>{who(r)}</td>
                      <td>{countsText(teamCounts(r))}</td>
                      <td>{kitchenCheck(r)}</td>
                      <td />
                    </tr>
                  )),
              )}
            </tbody>
          </table>
        </div>,
        document.body,
      )}
    </div>
  );
}
