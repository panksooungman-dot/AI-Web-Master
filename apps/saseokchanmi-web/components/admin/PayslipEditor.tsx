"use client";

import { payslipShareText } from "@/lib/contract/payslip-share";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import "@/lib/contract/paper.css";
import { adminApi } from "@/lib/contract/client/api";
import { downloadImage, downloadPdf, safeFileName } from "@/lib/contract/client/export";
import { fmtMin, isMonth, monthLabel, toKstLocal, type SheetEvent } from "@/lib/contract/clock-sheet";
import { won } from "@/lib/contract/format";
import { canConfirm, computePayroll, payslipHTML, type MoneyLine, type OverrideKey, type PayrollConfig, type PayrollInput, type PayrollRates, type PremiumRate } from "@/lib/contract/payroll";
import type { PayslipRecord } from "@/lib/contract/server/store";
import { Badge, btnOutline, btnPrimary, Field, inputCls, Notice, Panel } from "./ui";

type Bundle = {
  month: string;
  employee: { id: string; name: string; employeeNo: string };
  biz: string;
  owner: string;
  bizNo?: string;
  minWage: number;
  config: PayrollConfig;
  defaultPayDate: string;
  rates: PayrollRates;
  deductBreak: boolean;
  premiumPay: boolean;
  premiumRate: PremiumRate;
  absenceDeduct: boolean;
  /** 사업주가 급여 화면에서 미리 지정한 이 직원의 이번 달 휴무일 */
  registeredLeave: string[];
  /** 급여 화면에서 정한 이 직원의 소득세율(%). 0이면 자동 계산하지 않는다. */
  incomeTaxRate: number;
  events: SheetEvent[];
  payslip: PayslipRecord | null;
};

interface Draft {
  payDate: string;
  earnings: { label: string; amount: string }[];
  deductions: { label: string; amount: string }[];
  override: Record<OverrideKey, string>;
  /** 가산수당 시간(시간 단위 글자). 연장은 비워 두면 출퇴근 기록에서 자동 계산한다. */
  hours: Record<HourKey, string>;
  /** 이 명세서에서 연장·야간·휴일 수당을 계산할지 */
  premium: boolean;
  /** 이 명세서의 수당 배율 */
  premiumRate: PremiumRate;
  /** 월급제 결근 공제 */
  absence: { enabled: boolean; weeklyHoliday: boolean; leaveDates: string[] };
  ack: boolean;
}

type HourKey = "overtime" | "night" | "holiday";
const HOUR_FIELDS: { key: HourKey; label: string; hint: string }[] = [
  { key: "overtime", label: "연장 근무 시간", hint: "비워 두면 출퇴근 기록(하루 소정근로시간 초과분)으로 자동 계산, 0을 넣으면 계산하지 않습니다." },
  { key: "night", label: "야간 근무 시간", hint: "밤 10시~아침 6시에 일한 시간. 입력한 시간만 계산합니다." },
  { key: "holiday", label: "휴일 근무 시간", hint: "근무표에 없는 휴일에 일한 시간. 입력한 시간만 계산합니다." },
];
const emptyHours = (): Record<HourKey, string> => ({ overtime: "", night: "", holiday: "" });

const OVERRIDES: { key: OverrideKey; label: string }[] = [
  { key: "pension", label: "국민연금" },
  { key: "health", label: "건강보험" },
  { key: "ltc", label: "장기요양보험" },
  { key: "employment", label: "고용보험" },
  { key: "incomeTax", label: "소득세" },
  { key: "localTax", label: "지방소득세" },
];

const digits = (s: string) => Number(s.replace(/\D/g, "")) || 0;
const emptyOverride = (): Record<OverrideKey, string> => ({ pension: "", health: "", ltc: "", employment: "", incomeTax: "", localTax: "" });

const draftOf = (input: PayrollInput | null, defaultPayDate: string, premiumPay: boolean, premiumRate: PremiumRate, absenceDeduct: boolean): Draft =>
  input
    ? {
        payDate: input.payDate,
        earnings: input.extraEarnings.map((x) => ({ label: x.label, amount: String(x.amount) })),
        deductions: input.extraDeductions.map((x) => ({ label: x.label, amount: String(x.amount) })),
        override: { ...emptyOverride(), ...Object.fromEntries(Object.entries(input.override).map(([k, v]) => [k, String(v)])) },
        hours: { ...emptyHours(), ...Object.fromEntries(Object.entries(input.hours ?? {}).map(([k, v]) => [k, String(v)])) },
        premium: input.premium ?? premiumPay,
        premiumRate: input.premiumRate ?? premiumRate,
        absence: { enabled: input.absence?.enabled ?? absenceDeduct, weeklyHoliday: input.absence?.weeklyHoliday ?? true, leaveDates: input.absence?.leaveDates ?? [] },
        ack: false,
      }
    : { payDate: defaultPayDate, earnings: [], deductions: [], override: emptyOverride(), hours: emptyHours(), premium: premiumPay, premiumRate, absence: { enabled: absenceDeduct, weeklyHoliday: true, leaveDates: [] }, ack: false };

const inputOf = (d: Draft): PayrollInput => {
  const lines = (rows: Draft["earnings"]): MoneyLine[] => rows.map((r) => ({ label: r.label.trim(), amount: digits(r.amount) })).filter((r) => r.amount > 0);
  const override: Partial<Record<OverrideKey, number>> = {};
  for (const { key } of OVERRIDES) if (d.override[key].trim() !== "") override[key] = digits(d.override[key]);
  const hours: NonNullable<PayrollInput["hours"]> = {};
  for (const { key } of HOUR_FIELDS) {
    const raw = d.hours[key].trim();
    const n = raw === "" ? NaN : Number(raw);
    if (Number.isFinite(n) && n >= 0) hours[key] = Math.round(Math.min(n, 300) * 60) / 60;
  }
  return { payDate: d.payDate, extraEarnings: lines(d.earnings), extraDeductions: lines(d.deductions), override, ack: d.ack, premium: d.premium, premiumRate: d.premiumRate, absence: d.absence, ...(Object.keys(hours).length ? { hours } : {}) };
};

function MoneyRows({ id, rows, onChange, addLabel }: { id: string; rows: Draft["earnings"]; onChange: (r: Draft["earnings"]) => void; addLabel: string }) {
  return (
    <div className="space-y-2">
      {rows.map((r, i) => (
        <div key={i} className="flex flex-wrap items-center gap-2">
          <input aria-label="항목 이름" className={`${inputCls} max-w-48`} placeholder="항목 이름" maxLength={30} value={r.label} onChange={(e) => onChange(rows.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
          <input id={`${id}-${i}`} aria-label="금액(원)" className={`${inputCls} max-w-40`} inputMode="numeric" placeholder="금액(원)" value={r.amount} onChange={(e) => onChange(rows.map((x, j) => (j === i ? { ...x, amount: e.target.value.replace(/\D/g, "") } : x)))} />
          <button type="button" className={btnOutline} onClick={() => onChange(rows.filter((_, j) => j !== i))}>
            삭제
          </button>
        </div>
      ))}
      {rows.length < 10 ? (
        <button type="button" className={btnOutline} onClick={() => onChange([...rows, { label: "", amount: "" }])}>
          {addLabel}
        </button>
      ) : null}
    </div>
  );
}

/** 직원 한 명의 급여명세서: 계산 결과 확인 → 조정 → 확정 → PDF. 확정한 명세서는 이후 기록을 고쳐도 바뀌지 않는다. */
export function PayslipEditor({ id, month }: { id: string; month: string }) {
  const [bundle, setBundle] = useState<Bundle | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [mode, setMode] = useState<"view" | "edit">("edit");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  // 사업주 서명은 급여 응답이 아니라 관리자 설정에서 따로 가져온다(직원 급여 데이터에는 서명 이미지를 섞지 않는다).
  const [ownerSig, setOwnerSig] = useState("");
  const [watermark, setWatermark] = useState(true);

  const load = useCallback(async () => {
    if (!id || !isMonth(month)) return setError("직원과 월을 확인해 주세요.");
    const r = await adminApi<Bundle>(`/api/admin/payroll/employee?id=${encodeURIComponent(id)}&month=${month}`);
    if (!r.ok) return setError(r.error);
    setBundle(r);
    setDraft(draftOf(r.payslip?.input ?? null, r.defaultPayDate, r.premiumPay, r.premiumRate, r.absenceDeduct));
    setMode(r.payslip ? "view" : "edit");
  }, [id, month]);

  useEffect(() => {
    queueMicrotask(() => void load());
  }, [load]);

  useEffect(() => {
    let alive = true;
    void adminApi<{ company: { ownerSig?: string; watermark?: boolean } }>("/api/admin/settings").then((r) => {
      if (!alive || !r.ok) return;
      setOwnerSig(r.company.ownerSig ?? "");
      setWatermark(r.company.watermark !== false);
    });
    return () => {
      alive = false;
    };
  }, []);

  const input = useMemo(() => (draft ? inputOf(draft) : null), [draft]);
  const statement = useMemo(
    () => (bundle && input ? computePayroll({ month, events: bundle.events, config: bundle.config, deductBreak: bundle.deductBreak, premiumPay: bundle.premiumPay, premiumRate: bundle.premiumRate, absenceDeduct: bundle.absenceDeduct, leaveDates: bundle.registeredLeave, incomeTaxRate: bundle.incomeTaxRate, today: toKstLocal(new Date().toISOString()).slice(0, 10), minWage: bundle.minWage, rates: bundle.rates, input }) : null),
    [bundle, input, month],
  );
  const stored = bundle?.payslip ?? null;
  const shown = mode === "view" && stored ? stored.statement : statement;
  const html = useMemo(() => {
    if (!bundle || !shown) return "";
    if (mode === "view" && stored) return payslipHTML(stored.statement, { biz: stored.biz, owner: stored.owner, bizNo: stored.bizNo ?? bundle?.bizNo, name: stored.employeeName, employeeNo: stored.employeeNo, payDate: stored.payDate, revision: stored.revision, ownerSig, watermark });
    return payslipHTML(shown, { biz: bundle.biz, owner: bundle.owner, bizNo: bundle.bizNo, name: bundle.employee.name, employeeNo: bundle.employee.employeeNo, payDate: input?.payDate ?? "", ownerSig, watermark });
  }, [bundle, shown, mode, stored, input, ownerSig, watermark]);

  async function sendKakao() {
    setBusy(true);
    setNotice(null);
    const r = await adminApi<{ linked?: boolean }>("/api/admin/payroll/notify", { method: "POST", body: { id, month } });
    setBusy(false);
    setNotice(r.ok ? { tone: "ok", text: r.linked ? "급여명세서 확인 링크를 알림톡으로 보냈습니다. 직원이 PIN 4자리로 직접 확인할 수 있습니다." : "급여명세서 확정 안내를 알림톡으로 보냈습니다. (확인 링크 알림톡이 아직 설정되지 않아 안내만 갔습니다)" } : { tone: "error", text: r.error });
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/payslip/${id}`);
      setNotice({ tone: "ok", text: "직원 확인 링크를 복사했습니다. 직원은 이 링크에서 출퇴근 PIN 4자리로 본인 명세서를 확인합니다." });
    } catch {
      setNotice({ tone: "error", text: "링크를 복사하지 못했습니다. 직접 복사해 주세요: " + `${window.location.origin}/payslip/${id}` });
    }
  }

  async function copyShareText() {
    if (!stored) return;
    const url = `${window.location.origin}/payslip/${id}`;
    try {
      await navigator.clipboard.writeText(payslipShareText({ biz: stored.biz, name: stored.employeeName, month, payDate: stored.payDate, url }));
      setNotice({ tone: "ok", text: "직원에게 보낼 안내 문구를 복사했습니다. 카톡이나 문자에 붙여넣어 보내세요. 문구에 금액은 들어 있지 않습니다." });
    } catch {
      setNotice({ tone: "error", text: "문구를 복사하지 못했습니다. 직원 확인 링크를 직접 복사해 주세요: " + url });
    }
  }

  async function confirm() {
    if (!draft || !input) return;
    setBusy(true);
    setNotice(null);
    const r = await adminApi<{ payslip: PayslipRecord }>("/api/admin/payroll/confirm", { method: "POST", body: { id, month, input } });
    setBusy(false);
    if (!r.ok) return setNotice({ tone: "error", text: r.error });
    setBundle((b) => (b ? { ...b, payslip: r.payslip } : b));
    setDraft(draftOf(r.payslip.input, bundle?.defaultPayDate ?? "", bundle?.premiumPay ?? false, bundle?.premiumRate ?? 1.5, bundle?.absenceDeduct ?? false));
    setMode("view");
    setNotice({ tone: "ok", text: `${r.payslip.revision}차로 확정했습니다. 아래에서 PDF로 저장해 직원에게 전달하세요.` });
  }

  async function exportFile(kind: "pdf" | "png") {
    if (!stored) return;
    setBusy(true);
    try {
      const name = `${safeFileName(`급여명세서_${stored.employeeName}_${stored.month}`)}.${kind}`;
      if (kind === "pdf") await downloadPdf(html, watermark, name);
      else await downloadImage(html, watermark, name);
    } catch {
      setNotice({ tone: "error", text: "파일을 만들지 못했습니다. 잠시 후 다시 시도해 주세요." });
    } finally {
      setBusy(false);
    }
  }

  if (error) return <Notice tone="error">{error}</Notice>;
  if (!bundle || !draft || !statement || !input) return <p className="text-sm text-muted">불러오는 중입니다...</p>;

  const set = (patch: Partial<Draft>) => setDraft((d) => (d ? { ...d, ...patch } : d));
  const warnings = statement.blocking;
  const ok = canConfirm(statement, input);
  const unlockHint = !input.payDate ? "임금 지급일을 입력해 주세요." : statement.errors[0] ?? (warnings.length && !input.ack ? "확인이 필요한 항목에 체크해 주세요." : "");

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-foreground">
            {bundle.employee.name} · {monthLabel(month)} 급여명세서
          </h1>
          <p className="mt-1 text-sm text-muted">{bundle.employee.employeeNo}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href={`/admin/clock/sheet?id=${id}&month=${month}`} className={btnOutline}>
            월간 기록부 보기
          </Link>
          <Link href={`/admin/payroll?month=${month}`} className={btnOutline}>
            ← 급여 현황
          </Link>
        </div>
      </div>

      {notice ? <Notice tone={notice.tone}>{notice.text}</Notice> : null}

      {mode === "view" && stored ? (
        <>
          <Panel
            title="확정된 명세서"
            aside={
              <div className="flex items-center gap-2">
                <Badge tone="ok">{`${stored.revision}차 확정`}</Badge>
              </div>
            }
          >
            <div className="space-y-3 text-sm text-foreground">
              <p>
                확정 {new Date(stored.confirmedAt).toLocaleString("ko-KR", { timeZone: "Asia/Seoul" })} · 임금 지급일 {stored.payDate}. 이후 출퇴근 기록을 고쳐도 이 금액은 바뀌지 않습니다.
              </p>
              <div className="flex flex-wrap gap-2">
                <button type="button" className={btnPrimary} disabled={busy} onClick={() => exportFile("pdf")}>
                  PDF로 저장
                </button>
                <button type="button" className={btnOutline} disabled={busy} onClick={() => exportFile("png")}>
                  이미지로 저장
                </button>
                <button type="button" className={btnOutline} disabled={busy} onClick={sendKakao}>
                  직원에게 알림톡 보내기
                </button>
                <button type="button" className={btnOutline} onClick={copyShareText}>
                  직원 안내 문구 복사
                </button>
                <button type="button" className={btnOutline} onClick={copyLink}>
                  직원 확인 링크 복사
                </button>
                <button type="button" className={btnOutline} onClick={() => setMode("edit")}>
                  기록이 바뀌었나요? 다시 계산해 정정 발행
                </button>
              </div>
              {stored.history.length ? (
                <p className="text-xs text-muted">
                  이전 발행: {stored.history.map((h) => `${h.revision}차 총지급 ${won(h.gross)} / 실수령 ${won(h.net)}`).join(" · ")}
                </p>
              ) : null}
            </div>
          </Panel>
        </>
      ) : (
        <>
          {stored ? <Notice tone="info">이미 {stored.revision}차로 확정된 명세서가 있습니다. 아래에서 현재 기록으로 다시 계산해 확정하면 {stored.revision + 1}차로 발행되고, 이전 금액은 이력에 남습니다.</Notice> : null}

          {warnings.length ? (
            <Notice tone="error">
              <div className="space-y-2">
                <p className="font-semibold">확정 전에 확인이 필요합니다.</p>
                <ul className="list-disc space-y-1 pl-5">
                  {warnings.map((w) => (
                    <li key={w}>{w}</li>
                  ))}
                </ul>
                <p>월간 기록부에서 정정한 뒤 이 화면을 새로 고치거나, 그대로 두고 아래에서 확인했다고 표시할 수 있습니다.</p>
                <label htmlFor="ack" className="flex items-center gap-2 font-semibold">
                  <input id="ack" type="checkbox" checked={draft.ack} onChange={(e) => set({ ack: e.target.checked })} className="h-4 w-4 accent-[var(--primary)]" />
                  위 내용을 확인했습니다
                </label>
              </div>
            </Notice>
          ) : null}
          {statement.errors.length ? <Notice tone="error">{statement.errors.join(" ")}</Notice> : null}

          <Panel title="계산 결과">
            <div className="space-y-4">
              <p className="text-sm text-muted">
                근무 {statement.work.workedDays}일 · 실제 근무 {fmtMin(statement.work.workedMin)}
                {statement.work.scheduledMin == null ? "" : ` (약정 ${fmtMin(statement.work.scheduledMin)})`}
              </p>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[520px] text-left text-sm">
                  <thead className="text-muted">
                    <tr>
                      <th className="py-2 pr-4 font-semibold">항목</th>
                      <th className="py-2 pr-4 text-right font-semibold">금액</th>
                      <th className="py-2 font-semibold">계산 방법</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-secondary">
                    {statement.earnings.map((l) => (
                      <tr key={l.key}>
                        <td className="py-2 pr-4 font-semibold">{l.label}</td>
                        <td className="py-2 pr-4 text-right tabular-nums">{won(l.amount)}</td>
                        <td className="py-2 text-xs text-muted">{l.basis}</td>
                      </tr>
                    ))}
                    <tr className="font-bold">
                      <td className="py-2 pr-4">총지급액</td>
                      <td className="py-2 pr-4 text-right tabular-nums">{won(statement.gross)}</td>
                      <td />
                    </tr>
                    {statement.deductions.map((l) => (
                      <tr key={l.key}>
                        <td className="py-2 pr-4">(−) {l.label}</td>
                        <td className="py-2 pr-4 text-right tabular-nums">{won(l.amount)}</td>
                        <td className="py-2 text-xs text-muted">{l.basis}</td>
                      </tr>
                    ))}
                    <tr className="font-bold">
                      <td className="py-2 pr-4">공제 합계</td>
                      <td className="py-2 pr-4 text-right tabular-nums">{won(statement.deductionTotal)}</td>
                      <td />
                    </tr>
                    <tr className="text-base font-bold">
                      <td className="py-2.5 pr-4">실수령액</td>
                      <td className="py-2.5 pr-4 text-right tabular-nums">{won(statement.net)}</td>
                      <td />
                    </tr>
                  </tbody>
                </table>
              </div>
              {statement.notes.length ? (
                <ul className="list-disc space-y-1 pl-5 text-xs leading-relaxed text-muted">
                  {statement.notes.map((n) => (
                    <li key={n}>{n}</li>
                  ))}
                </ul>
              ) : null}
            </div>
          </Panel>

          <Panel title="조정과 직접 입력">
            <div className="space-y-5">
              <Field id="pay-date" label="임금 지급일" hint={bundle.defaultPayDate ? "계약서의 급여일로 채웠습니다. 명세서에 꼭 들어가는 항목입니다." : "명세서에 꼭 들어가는 항목입니다."}>
                <input id="pay-date" type="date" className={`${inputCls} max-w-52`} value={draft.payDate} onChange={(e) => set({ payDate: e.target.value })} />
              </Field>
              <div className="space-y-2">
                <p className="text-sm font-semibold text-foreground">연장·야간·휴일 근무 수당</p>
                <label htmlFor="premium-on" className="flex items-center gap-2 text-sm text-foreground">
                  <input id="premium-on" type="checkbox" checked={draft.premium} onChange={(e) => set({ premium: e.target.checked })} className="h-4 w-4 accent-[var(--primary)]" />
                  이 명세서에 연장·야간·휴일 근무 수당을 계산합니다
                </label>
                <div className="flex flex-wrap items-center gap-2 pl-6">
                  <label htmlFor="premium-rate-slip" className="text-sm text-foreground">
                    수당 배율
                  </label>
                  <select id="premium-rate-slip" className={`${inputCls} max-w-64`} disabled={!draft.premium} value={String(draft.premiumRate)} onChange={(e) => set({ premiumRate: e.target.value === "1" ? 1 : 1.5 })}>
                    <option value="1.5">1.5배 (법정 가산율)</option>
                    <option value="1">1.0배 (가산 없이 임금만)</option>
                  </select>
                </div>
                <p className="text-xs text-muted">
                  상시 근로자 5인 미만 사업장은 법적 의무가 아니라서 선택입니다. 끄면 아래 시간은 계산하지 않습니다. 기본값은 급여 화면의 설정을 따릅니다.
                  {draft.premium ? " 시간을 넣으면 선택한 배율로 금액을 자동 계산해 위 지급 내역에 더합니다. 1시간 30분은 1.5로 입력하세요." : ""}
                </p>
                <div className="grid gap-3 sm:grid-cols-3">
                  {HOUR_FIELDS.map((h) => (
                    <Field key={h.key} id={`hr-${h.key}`} label={`${h.label} (시간)`} hint={h.hint}>
                      <input id={`hr-${h.key}`} className={inputCls} inputMode="decimal" disabled={!draft.premium} placeholder={h.key === "overtime" ? "자동" : "0"} value={draft.hours[h.key]} onChange={(e) => set({ hours: { ...draft.hours, [h.key]: e.target.value.replace(/[^\d.]/g, "") } })} />
                    </Field>
                  ))}
                </div>
              </div>
              {statement.absence ? (
                <div className="space-y-2">
                  <p className="text-sm font-semibold text-foreground">결근 공제 (월급제)</p>
                  <label htmlFor="absence-on" className="flex items-center gap-2 text-sm text-foreground">
                    <input id="absence-on" type="checkbox" checked={draft.absence.enabled} onChange={(e) => set({ absence: { ...draft.absence, enabled: e.target.checked } })} className="h-4 w-4 accent-[var(--primary)]" />
                    이 명세서에 결근 공제를 적용합니다
                  </label>
                  <p className="text-xs text-muted">근무표상 출근일인데 출퇴근 기록이 없는 날을 결근으로 보고, 합의된 휴무·병가로 체크한 날을 뺀 나머지를 무노동 무임금으로 공제합니다. 기본값은 급여 화면의 설정을 따릅니다. 가게 휴무일이나 연차였다면 꼭 체크하세요.</p>
                  {statement.absence.days.length === 0 ? (
                    <p className="text-xs text-muted">{bundle.config.useSched ? "결근으로 보이는 날이 없습니다." : "계약서에 요일별 근무표가 없어 결근을 자동으로 찾을 수 없습니다. 필요하면 '기타 공제'에 직접 넣어 주세요."}</p>
                  ) : draft.absence.enabled ? (
                    <div className="space-y-2">
                      <label htmlFor="absence-weekly" className="flex items-center gap-2 text-sm text-foreground">
                        <input id="absence-weekly" type="checkbox" checked={draft.absence.weeklyHoliday} onChange={(e) => set({ absence: { ...draft.absence, weeklyHoliday: e.target.checked } })} className="h-4 w-4 accent-[var(--primary)]" />
                        결근한 주의 주휴수당도 함께 공제합니다 (월급에 포함된 주휴수당)
                      </label>
                      <ul className="divide-y divide-secondary rounded-lg border border-secondary bg-white">
                        {statement.absence.days.map((d) => (
                          <li key={d.date} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
                            <span className="text-foreground">
                              {d.date.slice(5).replace("-", "/")} ({new Date(`${d.date}T12:00:00+09:00`).toLocaleDateString("ko-KR", { weekday: "short" })}) · 소정 {fmtMin(d.min)}
                            </span>
                            <label htmlFor={`leave-${d.date}`} className="flex items-center gap-2 text-foreground">
                              <input
                                id={`leave-${d.date}`}
                                type="checkbox"
                                checked={d.leave}
                                disabled={d.registered}
                                onChange={(e) => set({ absence: { ...draft.absence, leaveDates: e.target.checked ? [...new Set([...draft.absence.leaveDates, d.date])].sort() : draft.absence.leaveDates.filter((x) => x !== d.date) } })}
                                className="h-4 w-4 accent-[var(--primary)]"
                              />
                              {d.registered ? "미리 지정한 휴무일 (공제 안 함)" : "합의된 휴무·병가 (공제 안 함)"}
                            </label>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : (
                    <p className="text-xs text-muted">결근으로 보이는 날이 {statement.absence.days.length}일 있습니다. 공제하려면 위 항목을 켜세요.</p>
                  )}
                </div>
              ) : null}
              <div className="space-y-2">
                <p className="text-sm font-semibold text-foreground">기타 지급 (식대, 정정분 등)</p>
                <MoneyRows id="earn" rows={draft.earnings} onChange={(earnings) => set({ earnings })} addLabel="+ 지급 항목 추가" />
              </div>
              <div className="space-y-2">
                <p className="text-sm font-semibold text-foreground">기타 공제 (가불 등)</p>
                <MoneyRows id="ded" rows={draft.deductions} onChange={(deductions) => set({ deductions })} addLabel="+ 공제 항목 추가" />
              </div>
              <div className="space-y-2">
                <p className="text-sm font-semibold text-foreground">공제 금액 직접 입력</p>
                <p className="text-xs text-muted">공단 고지 금액이나 원천징수 금액을 알면 입력하세요. 비워 두면 설정한 공제율로 자동 계산합니다(소득세는 급여 화면에서 정한 소득세율, 기본 3%로 자동 계산하고 지방소득세가 따로 붙어 합계 3.3%입니다. 비워 두면 자동 계산값을 씁니다).</p>
                <div className="grid gap-3 sm:grid-cols-3">
                  {OVERRIDES.map((o) => (
                    <Field key={o.key} id={`ov-${o.key}`} label={`${o.label} (원)`}>
                      <input id={`ov-${o.key}`} className={inputCls} inputMode="numeric" value={draft.override[o.key]} onChange={(e) => set({ override: { ...draft.override, [o.key]: e.target.value.replace(/\D/g, "") } })} />
                    </Field>
                  ))}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <button type="button" className={btnPrimary} disabled={!ok || busy} onClick={confirm}>
                  {busy ? "저장 중..." : stored ? `정정해서 ${stored.revision + 1}차로 확정` : "급여 확정"}
                </button>
                {stored ? (
                  <button type="button" className={btnOutline} onClick={() => setMode("view")}>
                    취소
                  </button>
                ) : null}
                {!ok && unlockHint ? <p className="text-sm text-muted">{unlockHint}</p> : null}
              </div>
            </div>
          </Panel>
        </>
      )}

      <Panel title={mode === "view" && stored ? "명세서 미리보기" : "명세서 미리보기 (확정 전)"}>
        <p className="mb-2 text-xs text-muted sm:hidden">표가 넓어서 옆으로 밀면 전체를 볼 수 있습니다. 저장한 PDF는 한 장에 맞게 나옵니다.</p>
        <div className="overflow-x-auto">
          <div className="paper min-w-[640px]" dangerouslySetInnerHTML={{ __html: html }} />
        </div>
        {mode === "edit" ? <p className="mt-3 text-xs text-muted">확정하기 전에는 PDF로 저장할 수 없습니다. 금액을 확인하고 &lsquo;급여 확정&rsquo;을 누르세요.</p> : null}
      </Panel>
    </div>
  );
}
