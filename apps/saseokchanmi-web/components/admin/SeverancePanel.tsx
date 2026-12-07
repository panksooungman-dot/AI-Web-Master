"use client";

import { useState } from "react";
import { adminApi } from "@/lib/contract/client/api";
import { won } from "@/lib/contract/format";
import type { SeveranceResult } from "@/lib/contract/severance";
import { Badge, btnPrimary, Field, inputCls, Notice, Panel } from "./ui";

const md = (d: string) => `${Number(d.slice(0, 4))}년 ${Number(d.slice(5, 7))}월 ${Number(d.slice(8, 10))}일`;

/**
 * 퇴직금 예상 계산. 직원과 마지막 근로일을 고르면 근속 기간, 퇴직금 대상 여부, 퇴직 전 3개월 평균임금, 예상 퇴직금을 보여 준다.
 * 계약서에 종료일이 있으면 그 날짜를 기본값으로 쓴다. 읽기만 하는 계산이라 아무것도 저장하지 않는다.
 */
export function SeverancePanel({ rows, contractEnd }: { rows: { id: string; name: string }[]; contractEnd: Record<string, string> }) {
  const [id, setId] = useState("");
  const [date, setDate] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [out, setOut] = useState<{ name: string; result: SeveranceResult } | null>(null);
  const picked = id || rows[0]?.id || "";
  const lastDay = date || contractEnd[picked] || "";

  async function run() {
    setBusy(true);
    setError("");
    const r = await adminApi<{ employee: { name: string }; result: SeveranceResult }>(`/api/admin/payroll/severance?id=${encodeURIComponent(picked)}${lastDay ? `&date=${lastDay}` : ""}`);
    setBusy(false);
    if (!r.ok) {
      setOut(null);
      return setError(r.error);
    }
    setOut({ name: r.employee.name, result: r.result });
  }

  if (rows.length === 0) return null;
  const res = out?.result;
  return (
    <Panel title="퇴직금 예상 계산">
      <div className="space-y-4">
        <p className="text-sm text-muted">1년 이상 일하고 1주 15시간 이상 근무한 직원이 그만둘 때 주는 퇴직금을 미리 계산해 봅니다. 5인 미만 사업장도 해당합니다. 계약서에 종료일이 있으면 그 날짜가 기본으로 들어갑니다. 이 화면은 계산만 하고 아무것도 저장하지 않습니다.</p>
        {error ? <Notice tone="error">{error}</Notice> : null}
        <div className="flex flex-wrap items-end gap-3">
          <Field id="sev-emp" label="직원" className="w-full sm:w-auto">
            <select
              id="sev-emp"
              className={`${inputCls} sm:max-w-48`}
              value={picked}
              onChange={(e) => {
                setId(e.target.value);
                setDate("");
                setOut(null);
              }}
            >
              {rows.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          </Field>
          <Field id="sev-date" label="마지막 근로일" className="w-full sm:w-auto">
            <input id="sev-date" type="date" className={`${inputCls} sm:max-w-44`} value={lastDay} onChange={(e) => setDate(e.target.value)} />
          </Field>
          <button type="button" className={`${btnPrimary} w-full sm:w-auto`} disabled={busy || !picked} onClick={run}>
            {busy ? "계산하는 중…" : "퇴직금 계산"}
          </button>
        </div>

        {contractEnd[picked] && !date ? <p className="-mt-2 text-xs text-muted">마지막 근로일은 계약서의 종료일로 채웠습니다. 다르면 날짜를 바꿔 계산하세요.</p> : null}

        {res && out ? (
          <div className="space-y-4 rounded-lg border border-secondary bg-white p-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-base font-bold text-foreground">{out.name}</span>
              {res.eligible === true ? <Badge tone="ok">퇴직금 대상</Badge> : res.eligible === false ? <Badge tone="warn">퇴직금 대상 아님</Badge> : <Badge tone="neutral">대상 여부 확인 필요</Badge>}
            </div>
            <dl className="grid gap-3 sm:grid-cols-2">
              <div>
                <dt className="text-xs font-semibold text-muted">계속근로기간</dt>
                <dd className="text-sm text-foreground">
                  {md(res.start)} ~ {md(res.lastDay)}
                  <br />
                  {res.tenureText} ({res.tenureDays}일) · {res.tenureOk ? "1년 이상" : "1년 미만"}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-semibold text-muted">1주 근로시간</dt>
                <dd className="text-sm text-foreground">{res.weeklyHours === null ? "알 수 없음" : `${res.weeklyHours}시간 · ${res.hoursOk ? "15시간 이상" : "15시간 미만"}`}</dd>
              </div>
            </dl>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[360px] text-left text-sm">
                <thead className="text-muted">
                  <tr>
                    <th className="py-1.5 pr-4 font-semibold">평균임금 기준 3개월</th>
                    <th className="py-1.5 pr-4 text-right font-semibold">일수</th>
                    <th className="py-1.5 text-right font-semibold">총지급액</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-secondary">
                  {res.months.map((m) => (
                    <tr key={m.month}>
                      <td className="py-2 pr-4">
                        {Number(m.month.slice(0, 4))}년 {Number(m.month.slice(5))}월 <span className="ml-1 text-xs text-muted">{m.source === "confirmed" ? "확정" : "예상"}</span>
                      </td>
                      <td className="py-2 pr-4 text-right tabular-nums">{m.days}일</td>
                      <td className="py-2 text-right tabular-nums">{won(m.gross)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-secondary font-bold">
                    <td className="py-2 pr-4">합계</td>
                    <td className="py-2 pr-4 text-right tabular-nums">{res.totalDays}일</td>
                    <td className="py-2 text-right tabular-nums">{won(res.totalGross)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
            <dl className="grid gap-3 sm:grid-cols-3">
              <div>
                <dt className="text-xs font-semibold text-muted">1일 평균임금</dt>
                <dd className="text-base font-bold tabular-nums text-foreground">{won(res.avgDaily)}</dd>
                <dd className="text-xs text-muted">{won(res.totalGross)} ÷ {res.totalDays}일</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold text-muted">예상 퇴직금{res.eligible === false ? " (참고용)" : ""}</dt>
                <dd className="text-base font-bold tabular-nums text-foreground">{won(res.amount)}</dd>
                <dd className="text-xs text-muted">평균임금 × 30일 × {res.tenureDays}일 ÷ 365</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold text-muted">지급 기한</dt>
                <dd className="text-base font-bold text-foreground">{md(res.payBy)}</dd>
                <dd className="text-xs text-muted">마지막 근로일 후 14일 이내(합의로 연장 가능)</dd>
              </div>
            </dl>
            {res.eligible === false ? <Notice tone="info">{!res.tenureOk ? "계속근로기간이 1년 미만이라 퇴직금을 주지 않아도 됩니다. 아래 금액은 참고용입니다." : "1주 근로시간이 15시간 미만이라 퇴직금 대상이 아닙니다. 아래 금액은 참고용입니다."}</Notice> : null}
            <ul className="list-disc space-y-1 pl-5 text-xs text-muted">
              {res.notes.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    </Panel>
  );
}
