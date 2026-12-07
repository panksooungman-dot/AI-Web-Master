"use client";

import { won } from "@/lib/contract/format";
import { withholdingCsv, withholdingSummary, type WithholdingInput } from "@/lib/contract/withholding";
import { btnOutline, Panel } from "./ui";

const md = (d: string) => (/^\d{4}-\d{2}-\d{2}$/.test(d) ? `${Number(d.slice(5, 7))}월 ${Number(d.slice(8, 10))}일` : d);

/** 확정된 급여의 원천징수(소득세·지방소득세) 월 요약. 신고 금액을 맞춰 보거나 세무사에게 넘길 때 쓴다. */
export function WithholdingPanel({ month, list, unconfirmed }: { month: string; list: WithholdingInput[]; unconfirmed: number }) {
  if (list.length === 0) return null;
  const s = withholdingSummary(list);

  function download() {
    const blob = new Blob(["﻿" + withholdingCsv(s)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `원천세_${month}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }

  return (
    <Panel
      title="원천세 요약"
      aside={
        <button type="button" className={`${btnOutline} w-full sm:w-auto`} onClick={download}>
          원천세(CSV) 내려받기
        </button>
      }
    >
      <div className="space-y-3">
        <ul className="divide-y divide-secondary sm:hidden">
          {s.rows.map((r) => (
            <li key={r.name + r.payDate} className="space-y-1.5 py-3 first:pt-0">
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-base font-bold text-foreground">{r.name}</span>
                <span className="text-xs text-muted">지급 {md(r.payDate)}</span>
              </div>
              <dl className="grid grid-cols-3 gap-2 text-sm">
                <div>
                  <dt className="text-xs font-semibold text-muted">소득세</dt>
                  <dd className="tabular-nums">{won(r.incomeTax)}</dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold text-muted">지방소득세</dt>
                  <dd className="tabular-nums">{won(r.localTax)}</dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold text-muted">합계</dt>
                  <dd className="font-bold tabular-nums">{won(r.total)}</dd>
                </div>
              </dl>
            </li>
          ))}
          <li className="flex items-baseline justify-between gap-3 border-t-2 border-secondary pt-3 text-sm font-bold">
            <span>합계</span>
            <span className="tabular-nums">
              소득세 {won(s.incomeTax)} · 지방 {won(s.localTax)} · {won(s.total)}
            </span>
          </li>
        </ul>
        <div className="hidden overflow-x-auto sm:block">
          <table className="w-full min-w-[520px] text-left text-sm">
            <thead className="text-muted">
              <tr>
                <th className="py-2 pr-4 font-semibold">직원</th>
                <th className="py-2 pr-4 font-semibold">지급일</th>
                <th className="py-2 pr-4 text-right font-semibold">소득세</th>
                <th className="py-2 pr-4 text-right font-semibold">지방소득세</th>
                <th className="py-2 text-right font-semibold">합계</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-secondary">
              {s.rows.map((r) => (
                <tr key={r.name + r.payDate}>
                  <td className="py-2.5 pr-4 font-semibold">{r.name}</td>
                  <td className="py-2.5 pr-4">{md(r.payDate)}</td>
                  <td className="py-2.5 pr-4 text-right tabular-nums">{won(r.incomeTax)}</td>
                  <td className="py-2.5 pr-4 text-right tabular-nums">{won(r.localTax)}</td>
                  <td className="py-2.5 text-right tabular-nums">{won(r.total)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-secondary font-bold">
                <td className="py-2.5 pr-4">합계</td>
                <td />
                <td className="py-2.5 pr-4 text-right tabular-nums">{won(s.incomeTax)}</td>
                <td className="py-2.5 pr-4 text-right tabular-nums">{won(s.localTax)}</td>
                <td className="py-2.5 text-right tabular-nums">{won(s.total)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
        <ul className="list-disc space-y-1 pl-5 text-xs text-muted">
          {unconfirmed > 0 ? <li>아직 확정하지 않은 {unconfirmed}명은 포함되지 않았습니다. 확정하면 합계에 들어갑니다.</li> : null}
          {s.due.map((d) => (
            <li key={d.payMonth}>
              {Number(d.payMonth.slice(5))}월에 지급한 급여의 원천세는 보통 {md(d.date)}까지 신고·납부합니다(휴일이면 다음 영업일). 지방소득세는 별도로 신고합니다.
            </li>
          ))}
          <li>소득세는 급여 화면에서 정한 세율(기본 3%)로 계산한 값입니다. 실제 신고 금액과 방식은 세무사와 확인하세요.</li>
        </ul>
      </div>
    </Panel>
  );
}
