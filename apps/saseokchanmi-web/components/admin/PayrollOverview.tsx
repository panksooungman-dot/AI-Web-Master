"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { adminApi } from "@/lib/contract/client/api";
import { IncomeTaxRatePanel } from "./IncomeTaxRatePanel";
import type { LeaveOverview } from "@/lib/contract/leave-overview";
import { LeaveDaysPanel } from "./LeaveDaysPanel";
import { MonthStepper } from "./MonthStepper";
import { PayrollChecklist } from "./PayrollChecklist";
import { SeverancePanel } from "./SeverancePanel";
import { WithholdingPanel } from "./WithholdingPanel";
import { isMonth, monthLabel, toKstLocal } from "@/lib/contract/clock-sheet";
import { won } from "@/lib/contract/format";
import type { CheckItem } from "@/lib/contract/payroll-checklist";
import { payslipShareText } from "@/lib/contract/payslip-share";
import { downloadPdfBundle } from "@/lib/contract/client/export";
import { payrollCsv, payslipHTML, type PayrollRates, type PremiumRate } from "@/lib/contract/payroll";
import type { PayslipRecord } from "@/lib/contract/server/store";
import { Badge, btnOutline, btnPrimary, Field, FoldPanel, inputCls, Notice, Panel } from "./ui";

type Row = { id: string; name: string; status: "confirmed" | "draft"; gross: number; net: number; blocking: number; revision: number; payDate: string; paidOn: string; payslip: PayslipRecord | null };
type Data = { month: string; rows: Row[]; rates: PayrollRates; autoRates: boolean; statutory: PayrollRates | null; deductBreak: boolean; premiumPay: boolean; premiumRate: PremiumRate; absenceDeduct: boolean; leave: Record<string, string[]>; leaveInfo: Record<string, LeaveOverview>; taxRates: Record<string, number>; checks: CheckItem[]; contractEnd: Record<string, string> };
const nowKstMonth = () => toKstLocal(new Date().toISOString()).slice(0, 7);

const RATE_FIELDS: { key: keyof PayrollRates; label: string; hint: string }[] = [
  { key: "pension", label: "국민연금 (%)", hint: "근로자 부담률" },
  { key: "health", label: "건강보험 (%)", hint: "근로자 부담률" },
  { key: "ltc", label: "장기요양보험 (%)", hint: "건강보험료 대비 비율" },
  { key: "employment", label: "고용보험 (%)", hint: "근로자 부담률" },
  { key: "localTax", label: "지방소득세 (%)", hint: "소득세 대비 비율" },
];

/** 급여: 월을 고르면 직원별 급여 현황, 공제율 설정, 급여대장(CSV). 명세서는 직원을 눌러 작성·확정한다. */
export function PayrollOverview({ initialMonth }: { initialMonth?: string }) {
  const [month, setMonth] = useState(isMonth(initialMonth) ? initialMonth : nowKstMonth());
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [rates, setRates] = useState<Record<keyof PayrollRates, string>>({ pension: "", health: "", ltc: "", employment: "", localTax: "" });
  const [deductBreak, setDeductBreak] = useState(true);
  const [premiumPay, setPremiumPay] = useState(false);
  const [premiumRate, setPremiumRate] = useState<PremiumRate>(1.5);
  const [absenceDeduct, setAbsenceDeduct] = useState(false);
  const [autoRates, setAutoRates] = useState(true);
  const [notice, setNotice] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState("");
  const [bulkBusy, setBulkBusy] = useState(false);
  const [pdfBusy, setPdfBusy] = useState("");
  const [confirmNotice, setConfirmNotice] = useState<{ tone: "ok" | "error" | "info"; text: string } | null>(null);

  const load = useCallback(async () => {
    if (!isMonth(month)) return;
    setError("");
    const r = await adminApi<Data>(`/api/admin/payroll/overview?month=${month}`);
    if (r.ok) {
      setData(r);
      setRates(Object.fromEntries(Object.entries(r.rates).map(([k, v]) => [k, String(v)])) as Record<keyof PayrollRates, string>);
      setDeductBreak(r.deductBreak);
      setPremiumPay(r.premiumPay);
      setPremiumRate(r.premiumRate === 1 ? 1 : 1.5);
      setAbsenceDeduct(r.absenceDeduct);
      setAutoRates(r.autoRates);
    } else {
      setData(null);
      setError(r.error);
    }
  }, [month]);

  useEffect(() => {
    queueMicrotask(() => void load());
  }, [load]);

  // 자동 적용이 켜져 있고 이 해의 법정 요율이 있으면 입력칸은 그 값을 보여 주고 잠근다. 직접 입력한 값은 그대로 보존한다.
  const statutory = data?.statutory ?? null;
  const locked = autoRates && statutory !== null;
  const shown = (k: keyof PayrollRates) => (locked ? String(statutory[k]) : rates[k]);

  async function saveSettings() {
    const parsed: Partial<PayrollRates> = {};
    for (const f of locked ? [] : RATE_FIELDS) {
      const raw = rates[f.key].trim();
      const v = raw === "" ? 0 : Number(raw);
      if (!Number.isFinite(v) || v < 0 || v > 100) return setNotice({ tone: "error", text: `${f.label}은 0 이상 100 이하의 숫자로 입력해 주세요.` });
      parsed[f.key] = v;
    }
    setSaving(true);
    const r = await adminApi("/api/admin/payroll/settings", { method: "PUT", body: { ...(locked ? {} : { rates: parsed }), autoRates, deductBreak, premiumPay, premiumRate, absenceDeduct } });
    setSaving(false);
    if (!r.ok) return setNotice({ tone: "error", text: r.error });
    setNotice({ tone: "ok", text: "급여 설정을 저장했습니다. 이미 확정된 명세서는 바뀌지 않고, 앞으로 계산하는 급여부터 적용됩니다." });
    void load();
  }

  async function togglePaid(r: Row) {
    setBusyId(r.id);
    const res = await adminApi("/api/admin/payroll/paid", { method: "PUT", body: { id: r.id, month, paid: !r.paidOn } });
    setBusyId("");
    if (!res.ok) return setConfirmNotice({ tone: "error", text: res.error });
    setConfirmNotice({ tone: "ok", text: r.paidOn ? `${r.name}님의 지급 완료 표시를 지웠습니다.` : `${r.name}님을 지급 완료로 표시했습니다.` });
    void load();
  }

  async function copyShare(r: Row) {
    if (!r.payslip) return;
    const url = `${window.location.origin}/payslip/${r.id}`;
    try {
      await navigator.clipboard.writeText(payslipShareText({ biz: r.payslip.biz, name: r.name, month: r.payslip.month, payDate: r.payslip.payDate, url }));
      setConfirmNotice({ tone: "ok", text: `${r.name}님에게 보낼 안내 문구를 복사했습니다. 카톡이나 문자에 붙여넣어 보내세요. 문구에 금액은 들어 있지 않고, 직원은 출퇴근 PIN 4자리로 확인합니다.` });
    } catch {
      setConfirmNotice({ tone: "error", text: `문구를 복사하지 못했습니다. 직원 확인 링크를 직접 복사해 주세요: ${url}` });
    }
  }

  async function confirmAll() {
    const targets = rows.filter((r) => r.status === "draft");
    if (targets.length === 0) return;
    const total = targets.reduce((t, r) => t + r.net, 0);
    const ok = window.confirm(`${monthLabel(month)} 급여를 아직 확정하지 않은 ${targets.length}명 중, 확인할 문제가 없는 직원을 한꺼번에 확정합니다.\n\n예상 실수령액 합계 ${won(total)}\n지급일은 각자 계약서의 급여일로 정해집니다. 확정하기 전에 표의 금액을 꼭 확인하세요. 확인이 필요한 직원은 건드리지 않습니다.`);
    if (!ok) return;
    setBulkBusy(true);
    const res = await adminApi<{ confirmed: string[]; skipped: { name: string; reason: string }[] }>("/api/admin/payroll/confirm-all", { method: "POST", body: { month } });
    setBulkBusy(false);
    if (!res.ok) return setConfirmNotice({ tone: "error", text: res.error });
    const skipText = res.skipped.length ? ` 확정하지 않은 직원: ${res.skipped.map((x) => `${x.name}(${x.reason})`).join(", ")}` : "";
    setConfirmNotice({ tone: res.skipped.length ? "info" : "ok", text: `${res.confirmed.length}명을 확정했습니다.${skipText}` });
    void load();
  }

  function downloadCsv() {
    const list = (data?.rows ?? []).flatMap((r) => (r.payslip ? [{ name: r.name, month: r.payslip.month, payDate: r.payslip.payDate, revision: r.payslip.revision, statement: r.payslip.statement }] : []));
    const blob = new Blob(["﻿" + payrollCsv(list)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `급여대장_${month}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }

  /** 이 달에 확정한 명세서 전부를 PDF 한 파일로 내려받는다. 서명·워터마크는 공통 설정 값을 따른다. */
  async function downloadAllPdf() {
    const list = (data?.rows ?? []).filter((r) => r.payslip);
    if (list.length === 0 || pdfBusy) return;
    setPdfBusy(`0/${list.length}`);
    setConfirmNotice(null);
    try {
      const s = await adminApi<{ company: { ownerSig?: string; watermark?: boolean; bizNo?: string } }>("/api/admin/settings");
      const sig = s.ok ? (s.company.ownerSig ?? "") : "";
      const wm = s.ok ? s.company.watermark !== false : true;
      const items = list.map((r) => {
        const x = r.payslip as PayslipRecord;
        return { watermark: wm, html: payslipHTML(x.statement, { biz: x.biz, owner: x.owner, bizNo: x.bizNo ?? (s.ok ? s.company.bizNo : undefined), name: x.employeeName, employeeNo: x.employeeNo, payDate: x.payDate, revision: x.revision, ownerSig: sig, watermark: wm }) };
      });
      await downloadPdfBundle(items, `급여명세서_${month}_전체.pdf`, (d, t) => setPdfBusy(`${d}/${t}`));
      setConfirmNotice({ tone: "ok", text: `${list.length}명의 ${monthLabel(month)} 급여명세서를 PDF 한 파일로 저장했습니다. 직원별로 쪽이 나뉘어 있습니다. 안전한 곳에 보관하세요.` });
    } catch {
      setConfirmNotice({ tone: "error", text: "PDF를 만들지 못했습니다. 잠시 뒤 다시 시도해 주세요." });
    } finally {
      setPdfBusy("");
    }
  }

  /** 법정 요율·최저시급이 해마다 바뀌므로, 요율표에 없는 해이거나 연말이 다가오면 급여 화면 맨 위에서 먼저 알린다. */
  const rateWarning = (() => {
    if (!data) return null;
    const year = Number(month.slice(0, 4));
    if (!data.statutory) {
      return { tone: "error" as const, text: `${year}년 법정 4대 보험 요율이 아직 시스템에 반영되지 않았습니다. ${autoRates ? "아래 급여 설정에 직접 입력한 요율로 계산하며, 입력하지 않은 항목은 공제하지 않습니다. " : ""}공단 고시 요율로 확인한 뒤 급여를 확정하세요.` };
    }
    const nowMonth = nowKstMonth();
    if (Number(nowMonth.slice(5, 7)) >= 11 && month.slice(0, 4) === nowMonth.slice(0, 4)) {
      return { tone: "info" as const, text: `연말입니다. ${year + 1}년 1월 급여부터는 새해 법정 요율과 최저시급이 바뀝니다. 요율이 고시되면 개발자에게 요율표 갱신을 요청하고, 공통 설정의 최저시급도 함께 확인해 주세요.` };
    }
    return null;
  })();

  const rows = data?.rows ?? [];
  const confirmed = rows.filter((r) => r.status === "confirmed");
  const drafts = rows.filter((r) => r.status === "draft");
  const paid = confirmed.filter((r) => r.paidOn);
  const waitingPay = confirmed.length - paid.length;
  const mdOf = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;
  const sum = (f: (r: Row) => number) => rows.reduce((t, r) => t + f(r), 0);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-foreground">급여</h1>
        <p className="mt-1 text-sm text-muted">출퇴근 기록과 계약서로 한 달 급여를 계산하고, 확인한 뒤 확정해서 임금명세서(PDF)를 만듭니다.</p>
      </div>

      {error ? <Notice tone="error">{error}</Notice> : null}

      <Panel title="귀속 월">
        <div className="flex flex-wrap items-end gap-3">
          <Field id="pay-month" label="월">
            <MonthStepper id="pay-month" value={month} onChange={setMonth} />
          </Field>
          <p className="pb-2.5 text-sm text-muted">{monthLabel(month)} 급여 · 확정 {confirmed.length}/{rows.length}명</p>
        </div>
      </Panel>

      {rateWarning ? <Notice tone={rateWarning.tone}>{rateWarning.text}</Notice> : null}

      <PayrollChecklist items={data?.checks ?? []} month={month} />

      <Panel
        title={`직원별 급여 · ${rows.length}명`}
        aside={
          <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
            <button type="button" className={`${btnPrimary} w-full sm:w-auto`} disabled={drafts.length === 0 || bulkBusy} onClick={confirmAll}>
              {bulkBusy ? "확정하는 중…" : `미확정 ${drafts.length}명 한꺼번에 확정`}
            </button>
            <button type="button" className={`${btnOutline} w-full sm:w-auto`} disabled={confirmed.length === 0} onClick={downloadCsv}>
              급여대장(CSV) 내려받기
            </button>
            <button type="button" className={`${btnOutline} w-full sm:w-auto`} disabled={confirmed.length === 0 || pdfBusy !== ""} onClick={downloadAllPdf}>
              {pdfBusy ? `PDF 만드는 중… ${pdfBusy}` : "명세서 전체 PDF 저장"}
            </button>
          </div>
        }
      >
        {rows.length > 0 ? (
          <dl className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              { k: "확정", v: `${confirmed.length}/${rows.length}명`, hint: drafts.length ? `미확정 ${drafts.length}명` : "모두 확정" },
              { k: "지급 완료", v: `${paid.length}/${confirmed.length}명`, hint: waitingPay ? `지급 대기 ${waitingPay}명` : confirmed.length ? "모두 지급" : "확정 후 표시" },
              { k: "총지급액", v: won(sum((r) => r.gross)), hint: drafts.length ? "미확정은 예상 값" : "확정 금액" },
              { k: "실수령액 합계", v: won(sum((r) => r.net)), hint: "이체할 금액" },
            ].map((x) => (
              <div key={x.k} className="rounded-lg border border-secondary bg-white px-3 py-2">
                <dt className="text-xs font-semibold text-muted">{x.k}</dt>
                <dd className="mt-0.5 text-base font-bold tabular-nums text-foreground">{x.v}</dd>
                <dd className="text-xs text-muted">{x.hint}</dd>
              </div>
            ))}
          </dl>
        ) : null}
        {confirmNotice ? (
          <div className="mb-4">
            <Notice tone={confirmNotice.tone}>{confirmNotice.text}</Notice>
          </div>
        ) : null}
        {rows.length === 0 ? (
          <p className="text-sm text-muted">사업주 서명까지 끝나 확정된 계약의 직원이 아직 없습니다.</p>
        ) : (
          <>
          <ul className="divide-y divide-secondary sm:hidden">
            {rows.map((r) => (
              <li key={r.id} className="space-y-2.5 py-3.5 first:pt-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-base font-bold text-foreground">{r.name}</span>
                  {r.status === "confirmed" ? (
                    <>
                      <Badge tone="ok">{`확정${r.revision > 1 ? ` (${r.revision}차)` : ""}`}</Badge>
                      {r.paidOn ? <Badge tone="ok">{`지급 ${mdOf(r.paidOn)}`}</Badge> : <Badge tone="neutral">지급 전</Badge>}
                    </>
                  ) : (
                    <Badge tone="warn">미확정</Badge>
                  )}
                  {r.blocking ? <span className="text-xs text-red-700">확인 필요 {r.blocking}건</span> : null}
                </div>
                <dl className="grid grid-cols-2 gap-3 text-sm">
                  <div>
                    <dt className="text-xs font-semibold text-muted">총지급액</dt>
                    <dd className="tabular-nums">{won(r.gross)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs font-semibold text-muted">실수령액</dt>
                    <dd className="font-bold tabular-nums">{won(r.net)}</dd>
                  </div>
                </dl>
                <div className="grid grid-cols-2 gap-2">
                  <Link href={`/admin/payroll/slip?id=${r.id}&month=${month}`} className={btnOutline}>
                    {r.status === "confirmed" ? "명세서 보기" : "작성·확정"}
                  </Link>
                  {r.status === "confirmed" ? (
                    <button type="button" className={btnOutline} disabled={busyId === r.id} onClick={() => togglePaid(r)}>
                      {r.paidOn ? "지급 취소" : "지급 완료"}
                    </button>
                  ) : (
                    <span className="inline-flex items-center justify-center text-xs text-muted">확정하면 지급 표시</span>
                  )}
                  {r.status === "confirmed" ? (
                    <button type="button" className={`${btnOutline} col-span-2`} onClick={() => copyShare(r)}>
                      직원 안내 복사
                    </button>
                  ) : null}
                </div>
              </li>
            ))}
            <li className="flex items-baseline justify-between gap-3 border-t-2 border-secondary pt-3 text-sm font-bold">
              <span>합계</span>
              <span className="tabular-nums">
                총 {won(sum((r) => r.gross))} · 실수령 {won(sum((r) => r.net))}
              </span>
            </li>
          </ul>
          <div className="hidden overflow-x-auto sm:block">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="text-muted">
                <tr>
                  <th className="py-2 pr-4 font-semibold">직원</th>
                  <th className="py-2 pr-4 font-semibold">상태</th>
                  <th className="py-2 pr-4 text-right font-semibold">총지급액</th>
                  <th className="py-2 pr-4 text-right font-semibold">실수령액</th>
                  <th className="py-2 pr-4 font-semibold">명세서</th>
                  <th className="py-2 font-semibold">지급</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-secondary">
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td className="py-2.5 pr-4 font-semibold">{r.name}</td>
                    <td className="py-2.5 pr-4">
                      {r.status === "confirmed" ? (
                        <span className="inline-flex flex-wrap items-center gap-1.5">
                          <Badge tone="ok">{`확정${r.revision > 1 ? ` (${r.revision}차)` : ""}`}</Badge>
                          {r.paidOn ? <Badge tone="ok">{`지급 ${mdOf(r.paidOn)}`}</Badge> : <Badge tone="neutral">지급 전</Badge>}
                        </span>
                      ) : (
                        <Badge tone="warn">미확정</Badge>
                      )}
                      {r.blocking ? <span className="ml-2 text-xs text-red-700">확인 필요 {r.blocking}건</span> : null}
                    </td>
                    <td className="py-2.5 pr-4 text-right tabular-nums">{won(r.gross)}</td>
                    <td className="py-2.5 pr-4 text-right tabular-nums">{won(r.net)}</td>
                    <td className="py-2.5 pr-4">
                      <span className="flex flex-wrap gap-1.5">
                        <Link href={`/admin/payroll/slip?id=${r.id}&month=${month}`} className={btnOutline}>
                          {r.status === "confirmed" ? "명세서 보기" : "작성·확정"}
                        </Link>
                        {r.status === "confirmed" ? (
                          <button type="button" className={btnOutline} onClick={() => copyShare(r)}>
                            직원 안내 복사
                          </button>
                        ) : null}
                      </span>
                    </td>
                    <td className="py-2.5">
                      {r.status === "confirmed" ? (
                        <button type="button" className={btnOutline} disabled={busyId === r.id} onClick={() => togglePaid(r)}>
                          {r.paidOn ? "지급 취소" : "지급 완료"}
                        </button>
                      ) : (
                        <span className="text-xs text-muted">확정 후</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-secondary font-bold">
                  <td className="py-2.5 pr-4">합계</td>
                  <td />
                  <td className="py-2.5 pr-4 text-right tabular-nums">{won(sum((r) => r.gross))}</td>
                  <td className="py-2.5 pr-4 text-right tabular-nums">{won(sum((r) => r.net))}</td>
                  <td />
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
          </>
        )}
        <p className="mt-3 text-xs text-muted">미확정 직원의 금액은 지금 기록으로 계산한 예상 값입니다. 직원별 화면에서 확인·조정한 뒤 확정하면 그 금액이 저장되고, 이체를 마치면 &lsquo;지급 완료&rsquo;로 표시해 두세요. 확정한 급여를 다시 확정하면 지급 표시는 지워집니다.</p>
      </Panel>

      <WithholdingPanel
        month={month}
        list={confirmed.flatMap((r) => (r.payslip ? [{ name: r.name, month: r.payslip.month, payDate: r.payslip.payDate, statement: r.payslip.statement }] : []))}
        unconfirmed={drafts.length}
      />

      <SeverancePanel rows={rows.map((r) => ({ id: r.id, name: r.name }))} contractEnd={data?.contractEnd ?? {}} />

      <LeaveDaysPanel month={month} rows={rows.map((r) => ({ id: r.id, name: r.name }))} leave={data?.leave ?? {}} info={data?.leaveInfo ?? {}} absenceDeduct={data?.absenceDeduct === true} onChanged={() => void load()} />

      <IncomeTaxRatePanel rows={rows.map((r) => ({ id: r.id, name: r.name }))} rates={data?.taxRates ?? {}} onChanged={() => void load()} />

      <FoldPanel title="급여 계산 기준">
        <ul className="list-disc space-y-1 pl-5 text-sm text-muted">
          <li>상시 근로자 5인 미만 사업장 기준이라 연장·야간·휴일 가산수당은 계산하지 않습니다.</li>
          <li>시급제는 &lsquo;시급 × 실제 근무시간&rsquo;이고, 계약서에서 주휴수당을 별도로 지급하며 요일별 근무표가 있으면 개근한 주마다 주휴수당을 더합니다. 월급제는 계약서의 월급을 그대로 씁니다.</li>
          <li>4대보험은 아래에서 설정한 공제율로만 계산하며, 계약서에서 미적용으로 표시한 보험은 공제하지 않습니다. 소득세는 총지급액 × 3%에 지방소득세(소득세의 10%)를 더해 합계 3.3%로 자동 공제합니다. 직원별 세율은 위 &lsquo;소득세율&rsquo;에서 바꾸고, 명세서에서 금액을 직접 입력하면 그 금액이 우선합니다.</li>
          <li>이 계산은 급여 정리를 돕는 도구입니다. 확정 급여는 노무사나 급여 프로그램으로 한 번 더 확인해 주세요.</li>
        </ul>
      </FoldPanel>

      <FoldPanel title="급여 설정 (공제율)">
        <div className="space-y-4">
          {notice ? <Notice tone={notice.tone}>{notice.text}</Notice> : null}
          <label htmlFor="auto-rates" className="flex items-start gap-2 text-sm text-foreground">
            <input id="auto-rates" type="checkbox" checked={autoRates} onChange={(e) => setAutoRates(e.target.checked)} className="mt-0.5 h-4 w-4 accent-[var(--primary)]" />
            <span>
              <span className="font-semibold">법정 요율 자동 적용</span>
              <span className="block text-muted">귀속 연도의 근로자 부담 요율을 자동으로 적용합니다. 요율이 바뀌는 해에는 새 요율이 반영될 때까지 아래에 직접 입력한 값을 씁니다.</span>
            </span>
          </label>
          {autoRates && statutory ? (
            <Notice tone="info">{`${month.slice(0, 4)}년 법정 요율을 자동으로 적용 중입니다. 계약서에서 미적용으로 표시한 보험은 공제하지 않습니다. 확정 전에 노무사나 급여 프로그램으로 한 번 더 확인해 주세요.`}</Notice>
          ) : autoRates ? (
            <Notice tone="error">{`${month.slice(0, 4)}년 법정 요율은 아직 반영되지 않아 아래에 직접 입력한 값으로 계산합니다. 입력하지 않은 항목은 공제하지 않습니다.`}</Notice>
          ) : null}
          <p className="text-sm text-muted">자동 적용을 끄면 사업주가 직접 입력한 값으로만 계산합니다(비워 두거나 0이면 그 항목은 계산하지 않습니다). 공단에서 받은 고지 금액이 있으면 직원별 화면에서 금액을 직접 입력할 수 있습니다. 10원 미만은 절사합니다.</p>
          <div className="grid gap-4 sm:grid-cols-3">
            {RATE_FIELDS.map((f) => (
              <Field key={f.key} id={`rate-${f.key}`} label={f.label} hint={f.hint}>
                <input id={`rate-${f.key}`} className={inputCls} inputMode="decimal" disabled={locked} value={shown(f.key)} onChange={(e) => setRates((r) => ({ ...r, [f.key]: e.target.value.replace(/[^\d.]/g, "") }))} />
              </Field>
            ))}
          </div>
          <label htmlFor="deduct-break" className="flex items-center gap-2 text-sm text-foreground">
            <input id="deduct-break" type="checkbox" checked={deductBreak} onChange={(e) => setDeductBreak(e.target.checked)} className="h-4 w-4 accent-[var(--primary)]" />
            계약서의 휴게시간을 근무시간에서 자동으로 뺍니다
          </label>
          <div className="space-y-1">
            <label htmlFor="premium-pay" className="flex items-center gap-2 text-sm text-foreground">
              <input id="premium-pay" type="checkbox" checked={premiumPay} onChange={(e) => setPremiumPay(e.target.checked)} className="h-4 w-4 accent-[var(--primary)]" />
              연장·야간·휴일 근무 수당을 계산합니다
            </label>
            <div className="flex flex-wrap items-center gap-2 pl-6">
              <label htmlFor="premium-rate" className="text-sm text-foreground">
                수당 배율
              </label>
              <select id="premium-rate" className={`${inputCls} max-w-64`} disabled={!premiumPay} value={String(premiumRate)} onChange={(e) => setPremiumRate(e.target.value === "1" ? 1 : 1.5)}>
                <option value="1.5">1.5배 (법정 가산율)</option>
                <option value="1">1.0배 (가산 없이 임금만)</option>
              </select>
            </div>
            <p className="pl-6 text-xs text-muted">상시 근로자 5인 미만 사업장은 법적 의무가 아니라서 기본은 꺼져 있습니다. 켜면 명세서마다 연장(출퇴근 기록으로 자동)·야간·휴일 시간을 계산하며, 명세서에서 직원·달별로 따로 켜고 끌 수도 있습니다.</p>
          </div>
          <div className="space-y-1">
            <label htmlFor="absence-deduct" className="flex items-center gap-2 text-sm text-foreground">
              <input id="absence-deduct" type="checkbox" checked={absenceDeduct} onChange={(e) => setAbsenceDeduct(e.target.checked)} className="h-4 w-4 accent-[var(--primary)]" />
              월급제 결근을 공제합니다 (합의된 휴무·병가는 제외)
            </label>
            <p className="pl-6 text-xs text-muted">근무표상 출근해야 하는 날 출퇴근 기록이 없으면 결근으로 보고, 명세서에서 합의된 휴무·병가로 체크한 날을 뺀 나머지를 무노동 무임금으로 공제합니다. 요일별 근무표가 있는 월급제 계약에만 적용되며, 기본은 꺼져 있습니다.</p>
          </div>
          <button type="button" className={btnPrimary} disabled={saving} onClick={saveSettings}>
            {saving ? "저장 중..." : "설정 저장"}
          </button>
        </div>
      </FoldPanel>
    </div>
  );
}
