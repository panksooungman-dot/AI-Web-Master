import { computePayroll, canConfirm, scheduledWeekHours, DEFAULT_INCOME_TAX_RATE, DEFAULT_PREMIUM_RATE, emptyInput, emptyRates, isPremiumRate, payrollWindow, type MoneyLine, type OverrideKey, type PayrollConfig, type PayrollInput, type PayrollRates, type PayStatement, type PremiumRate } from "../payroll";
import { isMonth, toKstLocal } from "../clock-sheet";
import { effectiveMinWage } from "../defaults";
import { num } from "../format";
import { computeSeverance, isYmd as isYmdStr, monthDays, severanceMonths, tenureDaysOf, type SeveranceMonth } from "../severance";
import { payrollChecklist, type CheckFacts } from "../payroll-checklist";
import { leaveOverviewOf, type LeaveOverview } from "../leave-overview";
import { loadSettings, newId } from "./service";
import { monthOverrides } from "./weekly";
import { statutoryRatesFor } from "../statutory-rates";
import { isOwnerSigned } from "./status";
import type { ContractConfig } from "../types";
import type { DayCell } from "../weekly";
import type { ClockEventRecord, ContractStore, PayrollSettingsRecord, PayslipRecord, SubmissionRecord } from "./store";

/**
 * 급여 (서버 전용). 출퇴근 기록과 계약서로 급여를 계산하고, 사업주가 확인한 명세서를 확정해 저장한다.
 * 확정할 때는 클라이언트가 보낸 금액을 믿지 않고 서버가 같은 계산을 다시 해서 저장한다.
 */

export type PayrollResult = { status: number; body: Record<string, unknown> };

const OVERRIDE_KEYS: readonly OverrideKey[] = ["pension", "health", "ltc", "employment", "incomeTax", "localTax"];
const MAX_MONEY = 1_000_000_000;
const MAX_LINES = 10;

export const defaultPayrollSettings = (): PayrollSettingsRecord => ({ rates: emptyRates(), autoRates: true, deductBreak: true, premiumPay: false, premiumRate: DEFAULT_PREMIUM_RATE, absenceDeduct: false, updatedAt: "" });

/** 이 달 급여 계산에 쓰는 공제율. 자동 적용이 켜져 있고 그 해의 법정 요율이 있으면 그것을, 아니면 사업주가 입력한 값을 쓴다. */
export function effectiveRates(p: PayrollSettingsRecord, month: string): { rates: PayrollRates; auto: boolean } {
  const st = p.autoRates === false ? null : statutoryRatesFor(month);
  return st ? { rates: st, auto: true } : { rates: p.rates, auto: false };
}

export async function loadPayrollSettings(store: ContractStore): Promise<PayrollSettingsRecord> {
  const s = await store.getPayrollSettings();
  return s ? { ...defaultPayrollSettings(), ...s, rates: { ...emptyRates(), ...s.rates } } : defaultPayrollSettings();
}

const isRate = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 100;
const round3 = (n: number) => Math.round(n * 1000) / 1000;

/** 공제율 설정 검증. 보낸 값만 바꾼다. */
export function parsePayrollSettings(body: unknown, cur: PayrollSettingsRecord): { ok: true; value: Pick<PayrollSettingsRecord, "rates" | "deductBreak"> & { autoRates: boolean; premiumPay: boolean; premiumRate: PremiumRate; absenceDeduct: boolean } } | { ok: false; error: string } {
  const b = typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};
  const rates: PayrollRates = { ...cur.rates };
  const given = typeof b.rates === "object" && b.rates !== null ? (b.rates as Record<string, unknown>) : {};
  for (const k of Object.keys(rates) as (keyof PayrollRates)[]) {
    if (given[k] === undefined) continue;
    if (!isRate(given[k])) return { ok: false, error: "공제율은 0 이상 100 이하의 숫자여야 합니다." };
    rates[k] = round3(given[k] as number);
  }
  if (b.deductBreak !== undefined && typeof b.deductBreak !== "boolean") return { ok: false, error: "휴게시간 차감 설정이 올바르지 않습니다." };
  if (b.premiumPay !== undefined && typeof b.premiumPay !== "boolean") return { ok: false, error: "연장·야간·휴일 수당 계산 설정이 올바르지 않습니다." };
  if (b.absenceDeduct !== undefined && typeof b.absenceDeduct !== "boolean") return { ok: false, error: "결근 공제 설정이 올바르지 않습니다." };
  if (b.premiumRate !== undefined && !isPremiumRate(b.premiumRate)) return { ok: false, error: "수당 배율은 1.0배 또는 1.5배만 선택할 수 있습니다." };
  if (b.autoRates !== undefined && typeof b.autoRates !== "boolean") return { ok: false, error: "법정 요율 자동 적용 설정이 올바르지 않습니다." };
  return { ok: true, value: { rates, autoRates: typeof b.autoRates === "boolean" ? b.autoRates : cur.autoRates !== false, deductBreak: typeof b.deductBreak === "boolean" ? b.deductBreak : cur.deductBreak, premiumPay: typeof b.premiumPay === "boolean" ? b.premiumPay : cur.premiumPay === true, premiumRate: isPremiumRate(b.premiumRate) ? b.premiumRate : cur.premiumRate ?? DEFAULT_PREMIUM_RATE, absenceDeduct: typeof b.absenceDeduct === "boolean" ? b.absenceDeduct : cur.absenceDeduct === true } };
}

const money = (v: unknown): number | null => (typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= MAX_MONEY ? v : null);

function lines(v: unknown, what: string): { ok: true; value: MoneyLine[] } | { ok: false; error: string } {
  if (v === undefined) return { ok: true, value: [] };
  if (!Array.isArray(v) || v.length > MAX_LINES) return { ok: false, error: `${what}은 ${MAX_LINES}개까지 입력할 수 있습니다.` };
  const out: MoneyLine[] = [];
  for (const x of v) {
    const o = typeof x === "object" && x !== null ? (x as Record<string, unknown>) : {};
    const amount = money(o.amount);
    if (amount === null) return { ok: false, error: `${what}의 금액은 0 이상의 정수(원)여야 합니다.` };
    if (amount === 0) continue;
    out.push({ label: String(o.label ?? "").trim().slice(0, 30), amount });
  }
  return { ok: true, value: out };
}

const isDate = (s: string): boolean => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;

const HOUR_KEYS = ["overtime", "night", "holiday"] as const;
const MAX_HOURS = 300;

/** 가산수당 시간(시간 단위, 0.5시간 단위로 입력). 비어 있는 항목은 넣지 않는다. */
function parseHours(v: unknown): { ok: true; value: PayrollInput["hours"] } | { ok: false; error: string } {
  if (v === undefined || v === null) return { ok: true, value: undefined };
  if (typeof v !== "object") return { ok: false, error: "가산수당 시간이 올바르지 않습니다." };
  const out: NonNullable<PayrollInput["hours"]> = {};
  for (const k of HOUR_KEYS) {
    const x = (v as Record<string, unknown>)[k];
    if (x === undefined || x === null || x === "") continue;
    const n = typeof x === "number" ? x : Number(x);
    if (!Number.isFinite(n) || n < 0 || n > MAX_HOURS) return { ok: false, error: `가산수당 시간은 0 이상 ${MAX_HOURS} 이하의 숫자(시간)여야 합니다.` };
    out[k] = Math.round(n * 60) / 60; // 분 단위까지만 의미가 있다
  }
  return { ok: true, value: Object.keys(out).length ? out : undefined };
}

const MAX_LEAVE_DATES = 40;

/** 결근 공제 입력: 켜짐 여부, 합의된 휴무·병가 날짜 목록, 결근한 주 주휴수당 공제 여부. */
function parseAbsence(v: unknown): { ok: true; value: PayrollInput["absence"] } | { ok: false; error: string } {
  if (v === undefined || v === null) return { ok: true, value: undefined };
  if (typeof v !== "object") return { ok: false, error: "결근 공제 입력이 올바르지 않습니다." };
  const o = v as Record<string, unknown>;
  const out: NonNullable<PayrollInput["absence"]> = {};
  if (typeof o.enabled === "boolean") out.enabled = o.enabled;
  if (typeof o.weeklyHoliday === "boolean") out.weeklyHoliday = o.weeklyHoliday;
  if (o.leaveDates !== undefined) {
    if (!Array.isArray(o.leaveDates) || o.leaveDates.length > MAX_LEAVE_DATES) return { ok: false, error: `합의된 휴무·병가 날짜는 ${MAX_LEAVE_DATES}개까지 입력할 수 있습니다.` };
    const dates = o.leaveDates.map((d) => (typeof d === "string" ? d.trim() : ""));
    if (dates.some((d) => !isDate(d))) return { ok: false, error: "합의된 휴무·병가 날짜 형식이 올바르지 않습니다." };
    out.leaveDates = [...new Set(dates)].sort();
  }
  return { ok: true, value: Object.keys(out).length ? out : undefined };
}

/** 명세서 입력값 검증·정리. 모르는 항목은 버린다. */
export function parsePayrollInput(body: unknown): { ok: true; value: PayrollInput } | { ok: false; error: string } {
  const b = typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};
  const e = lines(b.extraEarnings, "기타 지급");
  if (!e.ok) return e;
  const d = lines(b.extraDeductions, "기타 공제");
  if (!d.ok) return d;
  const override: Partial<Record<OverrideKey, number>> = {};
  if (b.override !== undefined) {
    if (typeof b.override !== "object" || b.override === null) return { ok: false, error: "직접 입력 금액이 올바르지 않습니다." };
    for (const k of OVERRIDE_KEYS) {
      const v = (b.override as Record<string, unknown>)[k];
      if (v === undefined || v === null || v === "") continue;
      const m = money(v);
      if (m === null) return { ok: false, error: "직접 입력한 공제 금액은 0 이상의 정수(원)여야 합니다." };
      override[k] = m;
    }
  }
  const payDate = typeof b.payDate === "string" ? b.payDate.trim() : "";
  if (payDate && !isDate(payDate)) return { ok: false, error: "임금 지급일 형식이 올바르지 않습니다." };
  const hours = parseHours(b.hours);
  if (!hours.ok) return hours;
  const absence = parseAbsence(b.absence);
  if (!absence.ok) return absence;
  return { ok: true, value: { payDate, extraEarnings: e.value, extraDeductions: d.value, override, ack: b.ack === true, ...(typeof b.premium === "boolean" ? { premium: b.premium } : {}), ...(isPremiumRate(b.premiumRate) ? { premiumRate: b.premiumRate } : {}), ...(hours.value ? { hours: hours.value } : {}), ...(absence.value ? { absence: absence.value } : {}) } };
}

/** 계약서에서 급여 계산에 필요한 항목만 추린다(서명·연락처·주소는 내보내지 않는다). */
export function payrollConfigOf(c: ContractConfig, overrides?: Record<string, DayCell>): PayrollConfig {
  return {
    ...(overrides && Object.keys(overrides).length ? { overrides } : {}),
    type: c.type, wageType: c.wageType, wage: c.wage, start: c.start, useSched: c.useSched, sched: c.sched,
    workS: c.workS, workE: c.workE, brkS: c.brkS, brkE: c.brkE, days: c.days,
    holiday: c.holiday, basePay: c.basePay, allow: c.allow, ins: c.ins, payDay: c.payDay,
    termType: c.termType, end: c.end,
  };
}

const p2 = (n: number) => String(n).padStart(2, "0");
/** 오늘(한국 날짜, YYYY-MM-DD). 결근 계산에서 아직 오지 않은 날을 빼는 데 쓴다. */
const todayKst = (now: Date = new Date()): string => toKstLocal(now.toISOString()).slice(0, 10);
const confirmedSubs = (subs: SubmissionRecord[]) => subs.filter(isOwnerSigned);
const nowMonth = (now: Date) => toKstLocal(now.toISOString()).slice(0, 7);

/** 계약서의 급여일(매월 N일)로 만든 기본 지급일: 귀속 월의 다음 달 N일. */
export function defaultPayDate(month: string, payDay: string): string {
  const day = Number(String(payDay).replace(/\D/g, ""));
  if (!day || day < 1 || day > 28) return "";
  const [y, m] = month.split("-").map(Number);
  return `${m === 12 ? y + 1 : y}-${p2(m === 12 ? 1 : m + 1)}-${p2(day)}`;
}

const employeeNoOf = (s: SubmissionRecord): string => `관리번호 ${s.id.slice(0, 8)}${/^\d{4}-\d{2}-\d{2}$/.test(s.configSnapshot.start) ? ` / 근로 개시일 ${s.configSnapshot.start}` : ""}`;

const windowEvents = async (store: ContractStore, month: string, submissionId?: string): Promise<ClockEventRecord[]> => {
  const w = payrollWindow(month);
  return store.listClockEvents({ from: w.from, to: w.to, ...(submissionId ? { submissionId } : {}) });
};

/** 직원 한 명의 급여 화면 데이터: 계약 정보, 기록, 설정, 이미 확정된 명세서. */
export async function payrollEmployee(store: ContractStore, id: string, month: string): Promise<PayrollResult> {
  if (!isMonth(month)) return { status: 400, body: { ok: false, error: "월은 YYYY-MM 형식이어야 합니다." } };
  const sub = await store.getSubmission(id);
  if (!sub || !isOwnerSigned(sub)) return { status: 404, body: { ok: false, error: "확정된 계약의 직원을 찾을 수 없습니다." } };
  const [settings, payroll, events, payslip, ov] = await Promise.all([loadSettings(store, `${month}-01`), loadPayrollSettings(store), windowEvents(store, month, id), store.getPayslip(id, month), monthOverrides(store, month)]);
  return {
    status: 200,
    body: {
      ok: true,
      month,
      employee: { id: sub.id, name: sub.name, employeeNo: employeeNoOf(sub) },
      biz: settings.company.biz,
      owner: settings.company.owner,
      bizNo: settings.company.bizNo ?? "",
      minWage: settings.minWage,
      config: payrollConfigOf(sub.configSnapshot, ov.of(sub.id)),
      defaultPayDate: defaultPayDate(month, sub.configSnapshot.payDay),
      rates: effectiveRates(payroll, month).rates,
      deductBreak: payroll.deductBreak,
      premiumPay: payroll.premiumPay === true,
      premiumRate: payroll.premiumRate ?? DEFAULT_PREMIUM_RATE,
      absenceDeduct: payroll.absenceDeduct === true,
      registeredLeave: registeredLeave(payroll, id, month),
      incomeTaxRate: incomeTaxRateOf(payroll, id),
      events: events.map(({ id: eid, kind, at, source, note }) => ({ id: eid, kind, at, source, note })),
      payslip,
    },
  };
}

/** 이 직원에게 적용하는 소득세율(%). 따로 정하지 않았으면 기본 3%(지방소득세 포함 3.3%), 0으로 정했으면 자동 계산하지 않는다. */
export function incomeTaxRateOf(payroll: PayrollSettingsRecord, id: string): number {
  return payroll.incomeTaxRates?.[id] ?? DEFAULT_INCOME_TAX_RATE;
}

/** 이 직원이 미리 지정한 휴무일 중 해당 달의 날짜. */
export function registeredLeave(payroll: PayrollSettingsRecord, id: string, month: string): string[] {
  return (payroll.leaveDays?.[id] ?? []).filter((d) => d.startsWith(`${month}-`));
}

const MAX_LEAVE_RANGE = 31;
const MAX_LEAVE_PER_EMPLOYEE = 200;
const KEEP_LEAVE_FROM_DAYS = 400;

/** from~to(YYYY-MM-DD, 양 끝 포함) 사이 날짜. to가 없으면 from 하루. 범위가 올바르지 않으면 null. */
function dateRange(from: unknown, to: unknown): string[] | null {
  if (typeof from !== "string" || !isDate(from)) return null;
  const end = to === undefined || to === null || to === "" ? from : to;
  if (typeof end !== "string" || !isDate(end) || end < from) return null;
  const out: string[] = [];
  for (let t = Date.parse(`${from}T00:00:00Z`); t <= Date.parse(`${end}T00:00:00Z`); t += 86_400_000) {
    out.push(new Date(t).toISOString().slice(0, 10));
    if (out.length > MAX_LEAVE_RANGE) return null;
  }
  return out;
}

/** 직원의 휴무일을 미리 지정(on=true)하거나 지운다(on=false). 날짜 하나 또는 from~to 기간을 한 번에 받는다. */
export async function updateLeaveDays(store: ContractStore, body: unknown, now: Date = new Date()): Promise<PayrollResult> {
  const b = typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};
  const id = typeof b.id === "string" ? b.id : "";
  if (typeof b.on !== "boolean") return { status: 400, body: { ok: false, error: "휴무일을 지정할지 지울지 알 수 없습니다." } };
  const dates = dateRange(b.from, b.to);
  if (!dates) return { status: 400, body: { ok: false, error: `날짜 형식이 올바르지 않거나 기간이 ${MAX_LEAVE_RANGE}일을 넘습니다.` } };
  const sub = await store.getSubmission(id);
  if (!sub || !isOwnerSigned(sub)) return { status: 404, body: { ok: false, error: "확정된 계약의 직원을 찾을 수 없습니다." } };
  const cur = await loadPayrollSettings(store);
  const oldest = new Date(now.getTime() - KEEP_LEAVE_FROM_DAYS * 86_400_000).toISOString().slice(0, 10);
  const have = new Set((cur.leaveDays?.[id] ?? []).filter((d) => d >= oldest));
  for (const d of dates) {
    if (b.on) have.add(d);
    else have.delete(d);
  }
  if (have.size > MAX_LEAVE_PER_EMPLOYEE) return { status: 400, body: { ok: false, error: `직원 한 명에게 지정할 수 있는 휴무일은 ${MAX_LEAVE_PER_EMPLOYEE}일까지입니다.` } };
  const leaveDays = { ...(cur.leaveDays ?? {}), [id]: [...have].sort() };
  if (!leaveDays[id].length) delete leaveDays[id];
  await store.putPayrollSettings({ ...cur, leaveDays, updatedAt: now.toISOString() });
  return { status: 200, body: { ok: true, id, dates: leaveDays[id] ?? [] } };
}

const MAX_INCOME_TAX_RATE = 50;

/** 직원의 소득세율(%)을 정한다. 0이면 자동 계산하지 않고(면제), null이면 지정을 지워 기본값(3%)으로 되돌린다. 소수 둘째 자리까지. */
export async function updateIncomeTaxRate(store: ContractStore, body: unknown, now: Date = new Date()): Promise<PayrollResult> {
  const b = typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};
  const id = typeof b.id === "string" ? b.id : "";
  const reset = b.rate === null;
  const rate = typeof b.rate === "number" ? b.rate : NaN;
  if (!reset && (!Number.isFinite(rate) || rate < 0 || rate > MAX_INCOME_TAX_RATE)) return { status: 400, body: { ok: false, error: `소득세율은 0~${MAX_INCOME_TAX_RATE}% 사이 숫자로 입력하세요. (0이면 소득세를 공제하지 않습니다)` } };
  const sub = await store.getSubmission(id);
  if (!sub || !isOwnerSigned(sub)) return { status: 404, body: { ok: false, error: "확정된 계약의 직원을 찾을 수 없습니다." } };
  const cur = await loadPayrollSettings(store);
  const incomeTaxRates = { ...(cur.incomeTaxRates ?? {}) };
  if (reset) delete incomeTaxRates[id];
  else incomeTaxRates[id] = Math.round(rate * 100) / 100;
  await store.putPayrollSettings({ ...cur, incomeTaxRates, updatedAt: now.toISOString() });
  return { status: 200, body: { ok: true, id, rate: incomeTaxRateOf({ ...cur, incomeTaxRates }, id) } };
}

export interface OverviewRow {
  id: string;
  name: string;
  status: "confirmed" | "draft";
  gross: number;
  net: number;
  blocking: number;
  revision: number;
  payDate: string;
  /** 실제 지급한 날(YYYY-MM-DD). 확정 전이거나 지급 전이면 빈 문자열 */
  paidOn: string;
  payslip: PayslipRecord | null;
}

const MAX_NOTICES = 200;

/** 이 직원·달에 출근 기록 확인 알림톡을 마지막으로 보낸 시각(ISO). 없으면 빈 문자열. */
export function absenceNoticeOf(payroll: PayrollSettingsRecord, id: string, month: string): string {
  return payroll.absenceNotices?.[`${id}:${month}`] ?? "";
}

/** 마지막 발송이 오늘(한국 날짜)이면 true. */
export function noticedToday(payroll: PayrollSettingsRecord, id: string, month: string, now: Date = new Date()): boolean {
  const at = absenceNoticeOf(payroll, id, month);
  return !!at && toKstLocal(at).slice(0, 10) === todayKst(now);
}

/** 알림톡을 보낸 사실을 남긴다. 오래된 기록은 200건까지만 둔다. */
export async function recordAbsenceNotice(store: ContractStore, id: string, month: string, now: Date = new Date()): Promise<void> {
  const cur = await loadPayrollSettings(store);
  const all = { ...(cur.absenceNotices ?? {}), [`${id}:${month}`]: now.toISOString() };
  const kept = Object.entries(all).sort((a, b) => b[1].localeCompare(a[1])).slice(0, MAX_NOTICES);
  await store.putPayrollSettings({ ...cur, absenceNotices: Object.fromEntries(kept), updatedAt: now.toISOString() });
}

/** 이 직원의 이 달 결근 후보 날짜(휴무로 지정·합의되지 않은 날). 알림톡을 보내기 직전에 서버가 다시 계산한다. */
export async function absenceDatesOf(store: ContractStore, id: string, month: string): Promise<{ name: string; phone: string; dates: string[] } | null> {
  const sub = await store.getSubmission(id);
  if (!sub || !isOwnerSigned(sub)) return null;
  const [settings, payroll, events, ov] = await Promise.all([loadSettings(store, `${month}-01`), loadPayrollSettings(store), windowEvents(store, month, id), monthOverrides(store, month)]);
  const st = computePayroll({ month, events, config: payrollConfigOf(sub.configSnapshot, ov.of(sub.id)), deductBreak: payroll.deductBreak, premiumPay: payroll.premiumPay === true, premiumRate: payroll.premiumRate, absenceDeduct: payroll.absenceDeduct === true, leaveDates: registeredLeave(payroll, id, month), incomeTaxRate: incomeTaxRateOf(payroll, id), today: todayKst(), minWage: settings.minWage, rates: effectiveRates(payroll, month).rates, input: emptyInput() });
  return { name: sub.name, phone: sub.phone, dates: (st.absence?.days ?? []).filter((d) => !d.leave && !d.registered).map((d) => d.date) };
}

/** 명세서의 결근 공제 금액(원, 양수). 공제가 없으면 0. */
function absenceAmount(st: PayStatement): number {
  return -(st.earnings.find((l) => l.key === "absence")?.amount ?? 0);
}

/** 이 달 전 직원 급여 현황: 확정된 직원은 확정 금액, 나머지는 기본 입력으로 계산한 예상 금액. */
export async function payrollOverview(store: ContractStore, month: string): Promise<PayrollResult> {
  if (!isMonth(month)) return { status: 400, body: { ok: false, error: "월은 YYYY-MM 형식이어야 합니다." } };
  const [subs, settings, payroll, payslips, events, ov] = await Promise.all([store.listSubmissions(), loadSettings(store, `${month}-01`), loadPayrollSettings(store), store.listPayslips({ month }), windowEvents(store, month), monthOverrides(store, month)]);
  const bySub = new Map<string, ClockEventRecord[]>();
  for (const e of events) bySub.set(e.submissionId, [...(bySub.get(e.submissionId) ?? []), e]);
  const slip = new Map(payslips.map((p) => [p.submissionId, p]));
  const eff = effectiveRates(payroll, month);
  const facts: CheckFacts[] = [];
  const leaveInfo: Record<string, LeaveOverview> = {};
  const rows: OverviewRow[] = confirmedSubs(subs)
    .map((s) => {
      const p = slip.get(s.id) ?? null;
      const cfg = payrollConfigOf(s.configSnapshot, ov.of(s.id));
      const leaving = cfg.termType === "fixed" && isYmdStr(cfg.end) && isYmdStr(cfg.start) && cfg.end.startsWith(`${month}-`) && cfg.end >= cfg.start ? { lastDay: cfg.end, tenureDays: tenureDaysOf(cfg.start, cfg.end) } : null;
      const belowMinWage = cfg.wageType !== "월급" && num(cfg.wage) > 0 && settings.minWage > 0 && num(cfg.wage) < settings.minWage;
      if (p) {
        leaveInfo[s.id] = leaveOverviewOf(cfg, registeredLeave(payroll, s.id, month), p.statement.absence?.days, absenceAmount(p.statement), absenceNoticeOf(payroll, s.id, month));
        facts.push({ id: s.id, name: s.name, status: "confirmed", blocking: 0, absent: 0, payDate: p.payDate, paidOn: p.paidOn ?? "", noPayDay: false, belowMinWage, leaving });
        return { id: s.id, name: s.name, status: "confirmed" as const, gross: p.statement.gross, net: p.statement.net, blocking: 0, revision: p.revision, payDate: p.payDate, paidOn: p.paidOn ?? "", payslip: p };
      }
      const st = computePayroll({ month, events: bySub.get(s.id) ?? [], config: cfg, deductBreak: payroll.deductBreak, premiumPay: payroll.premiumPay === true, premiumRate: payroll.premiumRate, absenceDeduct: payroll.absenceDeduct === true, leaveDates: registeredLeave(payroll, s.id, month), incomeTaxRate: incomeTaxRateOf(payroll, s.id), today: todayKst(), minWage: settings.minWage, rates: eff.rates, input: emptyInput() });
      // 결근 공제가 꺼져 있어도 켜면 얼마가 빠지는지 보여 주려고, 후보가 있을 때만 켠 상태로 한 번 더 계산한다.
      const preview = st.absence?.on || !(st.absence?.days ?? []).some((d) => !d.leave && !d.registered) ? st : computePayroll({ month, events: bySub.get(s.id) ?? [], config: cfg, deductBreak: payroll.deductBreak, premiumPay: payroll.premiumPay === true, premiumRate: payroll.premiumRate, absenceDeduct: true, leaveDates: registeredLeave(payroll, s.id, month), incomeTaxRate: incomeTaxRateOf(payroll, s.id), today: todayKst(), minWage: settings.minWage, rates: eff.rates, input: emptyInput() });
      leaveInfo[s.id] = leaveOverviewOf(cfg, registeredLeave(payroll, s.id, month), st.absence?.days, absenceAmount(preview), absenceNoticeOf(payroll, s.id, month));
      facts.push({ id: s.id, name: s.name, status: "draft", blocking: st.blocking.length, absent: (st.absence?.days ?? []).filter((d) => !d.leave && !d.registered).length, payDate: "", paidOn: "", noPayDay: !defaultPayDate(month, s.configSnapshot.payDay), belowMinWage, leaving });
      return { id: s.id, name: s.name, status: "draft" as const, gross: st.gross, net: st.net, blocking: st.blocking.length, revision: 0, payDate: "", paidOn: "", payslip: null };
    })
    .sort((a, b) => a.name.localeCompare(b.name, "ko"));
  return { status: 200, body: { ok: true, month, biz: settings.company.biz, rows, rates: payroll.rates, autoRates: payroll.autoRates !== false, statutory: statutoryRatesFor(month), deductBreak: payroll.deductBreak, premiumPay: payroll.premiumPay === true, premiumRate: payroll.premiumRate ?? DEFAULT_PREMIUM_RATE, absenceDeduct: payroll.absenceDeduct === true, leave: Object.fromEntries(rows.map((r) => [r.id, registeredLeave(payroll, r.id, month)])), leaveInfo, taxRates: Object.fromEntries(rows.map((r) => [r.id, incomeTaxRateOf(payroll, r.id)])), contractEnd: Object.fromEntries(confirmedSubs(subs).map((x) => [x.id, x.configSnapshot.termType === "fixed" && isYmdStr(x.configSnapshot.end) ? x.configSnapshot.end : ""])), checks: payrollChecklist(facts, { month, thisMonth: nowMonth(new Date()), today: todayKst() }) } };
}

/** 확정된 급여의 지급(이체) 완료를 표시한다. paid=true면 date(없으면 오늘)를 지급일로 적고, false면 지운다. */
export async function markPayslipPaid(store: ContractStore, body: unknown, now: Date = new Date()): Promise<PayrollResult> {
  const b = typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};
  const id = typeof b.id === "string" ? b.id : "";
  const month = typeof b.month === "string" ? b.month : "";
  if (!isMonth(month)) return { status: 400, body: { ok: false, error: "월은 YYYY-MM 형식이어야 합니다." } };
  if (typeof b.paid !== "boolean") return { status: 400, body: { ok: false, error: "지급 완료로 표시할지 지울지 알 수 없습니다." } };
  const date = b.date === undefined || b.date === null || b.date === "" ? todayKst(now) : b.date;
  if (b.paid && (typeof date !== "string" || !isDate(date))) return { status: 400, body: { ok: false, error: "지급일 형식이 올바르지 않습니다." } };
  const slip = await store.getPayslip(id, month);
  if (!slip) return { status: 404, body: { ok: false, error: "확정된 급여명세서를 찾을 수 없습니다. 먼저 확정해 주세요." } };
  const rec: PayslipRecord = { ...slip };
  if (b.paid) rec.paidOn = date as string;
  else delete rec.paidOn;
  await store.putPayslip(rec);
  return { status: 200, body: { ok: true, id, month, paidOn: rec.paidOn ?? "" } };
}

/** 이 달 아직 확정하지 않은 직원 중 확인할 문제가 없는 직원을 계약서의 급여일로 한꺼번에 확정한다. 확인이 필요한 직원은 건드리지 않고 이유와 함께 알려 준다. */
export async function confirmAllClean(store: ContractStore, body: unknown, now: Date = new Date()): Promise<PayrollResult> {
  const b = typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};
  const month = typeof b.month === "string" ? b.month : "";
  if (!isMonth(month)) return { status: 400, body: { ok: false, error: "월은 YYYY-MM 형식이어야 합니다." } };
  if (month > nowMonth(now)) return { status: 400, body: { ok: false, error: "아직 시작하지 않은 달의 급여는 확정할 수 없습니다." } };
  const [subs, existing] = await Promise.all([store.listSubmissions(), store.listPayslips({ month })]);
  const done = new Set(existing.map((p) => p.submissionId));
  const confirmed: string[] = [];
  const skipped: { name: string; reason: string }[] = [];
  for (const s of confirmedSubs(subs).filter((x) => !done.has(x.id)).sort((a, c) => a.name.localeCompare(c.name, "ko"))) {
    const payDate = defaultPayDate(month, s.configSnapshot.payDay);
    if (!payDate) {
      skipped.push({ name: s.name, reason: "계약서에 급여일이 없어 지급일을 정할 수 없습니다" });
      continue;
    }
    const r = await confirmPayslip(store, { id: s.id, month, input: { payDate } }, now);
    if (r.status === 200 || r.status === 201) confirmed.push(s.name);
    else skipped.push({ name: s.name, reason: r.status === 409 ? "확인이 필요한 항목이 있습니다(퇴근 기록 누락 등)" : String(r.body.error ?? "확정하지 못했습니다") });
  }
  return { status: 200, body: { ok: true, month, confirmed, skipped } };
}

/** 급여를 확정해 저장한다. 서버가 다시 계산하고, 경고가 있으면 확인 표시(ack)가 있어야 한다. 다시 확정하면 차수가 올라간다. */
export async function confirmPayslip(store: ContractStore, body: unknown, now: Date = new Date()): Promise<PayrollResult> {
  const b = typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};
  const id = typeof b.id === "string" ? b.id : "";
  const month = typeof b.month === "string" ? b.month : "";
  if (!isMonth(month)) return { status: 400, body: { ok: false, error: "월은 YYYY-MM 형식이어야 합니다." } };
  if (month > nowMonth(now)) return { status: 400, body: { ok: false, error: "아직 시작하지 않은 달의 급여는 확정할 수 없습니다." } };
  const parsed = parsePayrollInput(b.input);
  if (!parsed.ok) return { status: 400, body: { ok: false, error: parsed.error } };
  const input = parsed.value;
  if (!input.payDate) return { status: 400, body: { ok: false, error: "임금 지급일을 입력해 주세요. 임금명세서에 반드시 들어가는 항목입니다." } };

  const sub = await store.getSubmission(id);
  if (!sub || !isOwnerSigned(sub)) return { status: 404, body: { ok: false, error: "확정된 계약의 직원을 찾을 수 없습니다." } };
  const [settings, payroll, events, existing, ov] = await Promise.all([loadSettings(store, `${month}-01`), loadPayrollSettings(store), windowEvents(store, month, id), store.getPayslip(id, month), monthOverrides(store, month)]);
  const statement: PayStatement = computePayroll({ month, events, config: payrollConfigOf(sub.configSnapshot, ov.of(sub.id)), deductBreak: payroll.deductBreak, premiumPay: payroll.premiumPay === true, premiumRate: payroll.premiumRate, absenceDeduct: payroll.absenceDeduct === true, leaveDates: registeredLeave(payroll, id, month), incomeTaxRate: incomeTaxRateOf(payroll, id), today: todayKst(), minWage: settings.minWage, rates: effectiveRates(payroll, month).rates, input });
  if (statement.errors.length) return { status: 400, body: { ok: false, error: statement.errors[0] } };
  if (!canConfirm(statement, input)) return { status: 409, body: { ok: false, code: "needs_ack", error: "확인이 필요한 항목이 있습니다. 내용을 확인한 뒤 '확인했습니다'에 체크하고 다시 확정해 주세요.", blocking: statement.blocking } };

  const rec: PayslipRecord = {
    id: existing?.id ?? newId(),
    submissionId: id,
    month,
    revision: (existing?.revision ?? 0) + 1,
    confirmedAt: now.toISOString(),
    payDate: input.payDate,
    employeeName: sub.name,
    employeeNo: employeeNoOf(sub),
    biz: settings.company.biz,
    owner: settings.company.owner,
    ...(settings.company.bizNo ? { bizNo: settings.company.bizNo } : {}),
    statement,
    input,
    history: existing ? [...existing.history, { revision: existing.revision, confirmedAt: existing.confirmedAt, gross: existing.statement.gross, net: existing.statement.net }] : [],
  };
  await store.putPayslip(rec);
  return { status: existing ? 200 : 201, body: { ok: true, payslip: rec } };
}

/** 퇴직금 예상 계산. 마지막 근로일(date, 없으면 계약 종료일)과 퇴직 전 3개월 임금으로 계산한다. 확정한 명세서가 있는 달은 그 금액을, 없는 달은 기록과 계약서로 계산한 예상 금액을 쓴다. */
export async function severanceEstimate(store: ContractStore, id: string, date: string | null): Promise<PayrollResult> {
  const sub = await store.getSubmission(id);
  if (!sub || !isOwnerSigned(sub)) return { status: 404, body: { ok: false, error: "확정된 계약의 직원을 찾을 수 없습니다." } };
  const config = payrollConfigOf(sub.configSnapshot);
  if (!isYmdStr(config.start)) return { status: 400, body: { ok: false, error: "계약서에 근로 개시일이 없어 근속 기간을 계산할 수 없습니다." } };
  if (date && !isYmdStr(date)) return { status: 400, body: { ok: false, error: "마지막 근로일 형식이 올바르지 않습니다." } };
  const lastDay = date && isYmdStr(date) ? date : config.termType === "fixed" && isYmdStr(config.end) ? config.end : "";
  if (!lastDay) return { status: 400, body: { ok: false, error: "마지막 근로일을 입력해 주세요(계약서에 종료일이 없습니다)." } };
  if (lastDay < config.start) return { status: 400, body: { ok: false, error: "마지막 근로일이 근로 개시일보다 빠릅니다." } };
  const [settings, payroll] = await Promise.all([loadSettings(store), loadPayrollSettings(store)]);
  // 퇴직금 계산은 여러 달에 걸치므로 최저시급 기준도 달마다 그 달 1일 기준으로 정한다.
  const minWageOf = (month: string) => effectiveMinWage(settings.minWage, `${month}-01`);
  const months: SeveranceMonth[] = [];
  for (const month of severanceMonths(lastDay)) {
    const slip = await store.getPayslip(id, month);
    if (slip) {
      months.push({ month, days: monthDays(month), gross: slip.statement.gross, workedMin: slip.statement.work.workedMin, source: "confirmed" });
      continue;
    }
    const events = await windowEvents(store, month, id);
    const st = computePayroll({ month, events, config: payrollConfigOf(sub.configSnapshot, (await monthOverrides(store, month)).of(id)), deductBreak: payroll.deductBreak, premiumPay: payroll.premiumPay === true, premiumRate: payroll.premiumRate, absenceDeduct: payroll.absenceDeduct === true, leaveDates: registeredLeave(payroll, id, month), incomeTaxRate: incomeTaxRateOf(payroll, id), today: todayKst(), minWage: minWageOf(month), rates: effectiveRates(payroll, month).rates, input: emptyInput() });
    months.push({ month, days: monthDays(month), gross: st.gross, workedMin: st.work.workedMin, source: "estimate" });
  }
  const result = computeSeverance({ start: config.start, lastDay, months, scheduledWeekHours: scheduledWeekHours(config) });
  return { status: 200, body: { ok: true, employee: { id: sub.id, name: sub.name }, result } };
}
