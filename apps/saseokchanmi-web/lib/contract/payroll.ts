import { calc, schedOf } from "./calc";
import { csvCell } from "./clock-summary";
import { buildSheet, fmtMin, kst, monthLabel, monthRange, pairShifts, type DayRow, type SheetConfig, type SheetEvent } from "./clock-sheet";
import { esc, nh, num, won } from "./format";
import type { ContractConfig } from "./types";

/**
 * 급여 계산·급여명세서 (순수 함수, 서버·클라이언트 공용).
 * 출퇴근 기록과 계약서 내용(시급·월급·고정수당·주휴수당·4대보험 적용 여부)으로 한 달 급여를 계산한다.
 *
 * 월급제는 근로 개시일·계약 종료일이 이 달 중간이면 달력일수로 일할 계산한다(결근은 자동으로 깎지 않는다).
 * 연장·야간·휴일 근무 수당은 사업주가 고른 배율(1.0배 또는 법정 가산 1.5배)로 계산한다. 상시 근로자 5인 미만 사업장은
 * 법적 의무가 아니라 사업주 선택에 따른 지급이다. 연장 시간은 출퇴근 기록에서 자동으로 구하고, 야간·휴일 시간은 직접 입력한다.
 * 공제율은 사업주가 설정한 값만 쓴다(코드에 요율을 넣지 않는다). 모든 금액은 명세서에서 직접 조정할 수 있다.
 * 이 계산은 사업주가 급여를 정리하는 데 쓰는 도구이며, 확정 급여는 노무사·급여 프로그램으로 확인해야 한다.
 */

export type PayrollConfig = SheetConfig & Pick<ContractConfig, "holiday" | "basePay" | "allow" | "ins" | "payDay"> & Partial<Pick<ContractConfig, "termType" | "end">>;

/** 사업주가 설정하는 공제율(%). 0이면 그 항목은 계산하지 않는다. */
export interface PayrollRates {
  /** 국민연금 근로자 부담률(%) */
  pension: number;
  /** 건강보험 근로자 부담률(%) */
  health: number;
  /** 장기요양보험료율: 건강보험료 대비 %. */
  ltc: number;
  /** 고용보험 근로자 부담률(%) */
  employment: number;
  /** 지방소득세: 소득세 대비 %. */
  localTax: number;
}

/** 직원별로 따로 정하지 않았을 때 쓰는 소득세율(%). 지방소득세(소득세의 10%)가 따로 붙어 합계 3.3%가 된다. */
export const DEFAULT_INCOME_TAX_RATE = 3;

export const emptyRates = (): PayrollRates => ({ pension: 0, health: 0, ltc: 0, employment: 0, localTax: 10 });

export type OverrideKey = "pension" | "health" | "ltc" | "employment" | "incomeTax" | "localTax";

export interface MoneyLine {
  label: string;
  amount: number;
}

/** 명세서를 만들 때 사업주가 직접 넣는 값. */
export interface PayrollInput {
  /** 임금 지급일 YYYY-MM-DD (모르면 빈 문자열) */
  payDate: string;
  /** 계약 외에 더해 줄 금액(식대 보전, 정정 등). */
  extraEarnings: MoneyLine[];
  extraDeductions: MoneyLine[];
  /** 공단 고지 금액 등으로 자동 계산값을 바꾸고 싶을 때. incomeTax는 자동 계산이 없어 여기에 직접 넣는다. */
  override: Partial<Record<OverrideKey, number>>;
  /** 퇴근 기록 누락 등 경고를 확인했다는 표시. 경고가 있으면 확정하려면 필요하다. */
  ack: boolean;
  /**
   * 가산수당 시간(시간 단위). 연장은 비워 두면 출퇴근 기록에서 자동 계산하고, 입력하면 그 값을 쓴다.
   * 야간(밤 10시~아침 6시 근무)·휴일 근무 시간은 직접 입력한 값만 계산한다.
   */
  hours?: { overtime?: number; night?: number; holiday?: number };
  /** 이 명세서에서 연장·야간·휴일 수당을 계산할지. 없으면 급여 설정의 기본값(premiumPay)을 따른다. */
  premium?: boolean;
  /** 이 명세서의 수당 배율. 없으면 급여 설정의 기본값(premiumRate)을 따른다. */
  premiumRate?: PremiumRate;
  /**
   * 월급제 결근 공제. 근무표상 출근해야 하는 날 출퇴근 기록이 없으면 결근으로 보고 그날 임금을 뺀다.
   * leaveDates는 사업주와 합의한 휴무·병가 등 결근으로 보지 않을 날짜(YYYY-MM-DD)다.
   */
  absence?: { enabled?: boolean; leaveDates?: string[]; weeklyHoliday?: boolean };
}

/**
 * 연장·야간·휴일 근무 수당 배율. 1.5배는 근로기준법의 법정 가산율이고, 1.0배는 가산 없이 일한 시간의 임금만 주는 방식이다.
 * 상시 5인 미만 사업장은 가산(1.5배)이 법적 의무가 아니다.
 */
export type PremiumRate = 1 | 1.5;
export const PREMIUM_RATES: readonly PremiumRate[] = [1, 1.5];
export const DEFAULT_PREMIUM_RATE: PremiumRate = 1.5;
export const isPremiumRate = (v: unknown): v is PremiumRate => v === 1 || v === 1.5;

export const emptyInput = (): PayrollInput => ({ payDate: "", extraEarnings: [], extraDeductions: [], override: {}, ack: false });

export interface PayLine {
  key: string;
  label: string;
  amount: number;
  /** 계산 방법(명세서에 그대로 표시) */
  basis: string;
}

export interface PayStatement {
  month: string;
  earnings: PayLine[];
  deductions: PayLine[];
  gross: number;
  deductionTotal: number;
  net: number;
  work: { workedMin: number; workedDays: number; scheduledMin: number | null; deductBreak: boolean };
  /** 확정 전에 확인이 필요한 문제(퇴근 기록 누락 등). 있으면 확인 표시(ack) 없이 확정할 수 없다. */
  blocking: string[];
  /** 확인 표시로도 넘길 수 없는 오류(공제 합계가 총지급액보다 큼 등). 있으면 확정할 수 없다. */
  errors: string[];
  /** 알아 두면 좋은 안내. */
  notes: string[];
  /** 월급제의 결근 후보(근무표상 출근일인데 기록이 없는 날)와 공제 여부. 근무표가 없거나 시급제면 없다. */
  absence?: { on: boolean; weeklyHoliday: boolean; days: AbsenceDay[] };
}

export interface AbsenceDay {
  date: string;
  /** 그날의 소정근로시간(분) */
  min: number;
  /** 합의된 휴무·병가로 표시해 공제에서 뺀 날 */
  leave: boolean;
  /** 사업주가 급여 화면에서 미리 지정해 둔 휴무일(명세서에서는 바꾸지 않는다) */
  registered?: boolean;
  /** 기록이 아예 없는 날이 아니라 이상한 기록(출근 없는 퇴근 등)이 남은 날이면 그 내용. 출근 기록이 빠진 것일 수 있어 결근으로 단정하면 안 된다. */
  suspect?: string;
}

const DAY_MS = 86_400_000;
const p2 = (n: number) => String(n).padStart(2, "0");
const floor10 = (n: number) => Math.max(0, Math.floor(n / 10) * 10);
const pct = (n: number) => `${Math.round(n * 1000) / 1000}%`;

/** 급여 계산에 쓸 기록 조회 기간: 달 시작 8일 전(월경계 주의 주휴 판단)부터 달 끝까지. */
export function payrollWindow(month: string): { from: string; to: string } {
  const r = monthRange(month);
  return { from: new Date(Date.parse(r.from) - 8 * DAY_MS).toISOString(), to: new Date(Date.parse(r.to) + 2 * DAY_MS).toISOString() };
}

const addDays = (date: string, n: number): string => new Date(Date.parse(`${date}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);

interface HolidayResult {
  amount: number;
  paid: number;
  total: number;
  weekHours: number;
  missed: string[];
}

/**
 * 주휴수당: 주(월~일)의 일요일이 이 달 안에 있는 주마다 판단한다.
 * 조건: 1주 소정근로시간 15시간 이상 + 그 주의 소정근로일(근로 개시일 이후)에 모두 출근.
 * 금액 = 시급 × (1주 소정근로시간 ÷ 40, 최대 1) × 8시간.
 */
function holidayPay(config: PayrollConfig, events: SheetEvent[], month: string, wage: number): HolidayResult | null {
  if (!config.useSched) return null;
  const weekHours = calc(config).weekMin / 60;
  if (weekHours < 15) return { amount: 0, paid: 0, total: 0, weekHours, missed: [] };
  const sched = schedOf(config);
  const hasStart = /^\d{4}-\d{2}-\d{2}$/.test(config.start);
  const attended = new Set(pairShifts(events).shifts.map((s) => kst(s.inEv.at).date));
  const perWeek = Math.round(wage * (Math.min(weekHours, 40) / 40) * 8);
  const { days } = monthRange(month);
  let paid = 0;
  let total = 0;
  const missed: string[] = [];
  for (let d = 1; d <= days; d++) {
    const date = `${month}-${p2(d)}`;
    if (kst(`${date}T12:00:00+09:00`).dow !== 6) continue; // 일요일만
    const scheduled: string[] = [];
    for (let i = 0; i < 7; i++) {
      const day = addDays(date, i - 6);
      // 주간 근무표로 정한 날은 계약서 요일별 근무표보다 우선한다(그 주에 쉬기로 한 날은 소정근로일이 아니다).
      const o = config.overrides?.[day];
      const isWork = o ? o.t === "work" : sched[i].t === "work";
      if (isWork && (!hasStart || day >= config.start)) scheduled.push(day);
    }
    if (scheduled.length === 0) continue;
    total++;
    if (scheduled.every((day) => attended.has(day))) paid++;
    else missed.push(`${date.slice(5).replace("-", "/")} 주간`);
  }
  return { amount: paid * perWeek, paid, total, weekHours, missed };
}

interface Proration {
  /** 이 달에 근로관계가 있던 날 수 */
  days: number;
  /** 이 달의 날 수 */
  total: number;
  from: string;
  to: string;
}

const isYmd = (s: string | undefined): s is string => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);

/** 월급 일할 계산 대상인지: 근로 개시일·계약 종료일(기간 정함)이 이 달 중간이면 그 사이의 달력일수를 돌려준다. 온달이면 null. */
function prorationOf(config: PayrollConfig, month: string): Proration | null {
  const total = monthRange(month).days;
  const first = `${month}-01`;
  const last = `${month}-${p2(total)}`;
  let from = first;
  let to = last;
  if (isYmd(config.start) && config.start > from) from = config.start;
  if (config.termType === "fixed" && isYmd(config.end) && config.end < to) to = config.end;
  const days = from > last || to < first || to < from ? 0 : Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS) + 1;
  if (days >= total) return null;
  return { days, total, from, to };
}

/** 한 달 평균 소정근로시간(주휴시간 포함): (주 소정시간 + 주휴시간) × 365 ÷ 7 ÷ 12. 주 40시간이면 약 209시간. */
function monthlyPaidHours(weekHours: number): number {
  const holidayHours = weekHours >= 15 ? (Math.min(weekHours, 40) / 40) * 8 : 0;
  return ((weekHours + holidayHours) * 365) / 7 / 12;
}

/** 연장 근무 시간(분): 약정한 하루 소정근로시간을 넘겨 일한 부분. 근무표에 없는 날의 근무는 따로 센다. */
function overtimeFromSheet(rows: { workedMin: number; scheduledMin: number }[], config: PayrollConfig): { overtimeMin: number; offDayMin: number } {
  const perDay = Math.round(calc(config).perDay);
  let overtimeMin = 0;
  let offDayMin = 0;
  for (const r of rows) {
    if (!r.workedMin) continue;
    const limit = config.useSched ? r.scheduledMin : perDay;
    if (limit <= 0) {
      offDayMin += r.workedMin;
      continue;
    }
    overtimeMin += Math.max(0, r.workedMin - limit);
  }
  return { overtimeMin, offDayMin };
}

/** 통상시급: 시급제는 계약 시급, 월급제는 (기본급+고정수당) ÷ 월 소정근로시간. 구할 수 없으면 ordinary 0. */
function ordinaryHourly(config: PayrollConfig, monthly: boolean): { ordinary: number; basis: string; weekHours: number } {
  const weekHours = calc(config).weekMin / 60;
  if (!monthly) {
    const ordinary = num(config.wage);
    return { ordinary, basis: `통상시급 ${won(ordinary)}`, weekHours };
  }
  const fixedMonthly = num(config.basePay) + (Array.isArray(config.allow) ? config.allow : []).reduce((t, al) => t + (al?.n ? num(al?.a) : 0), 0);
  const paidHours = monthlyPaidHours(weekHours);
  if (fixedMonthly <= 0 || paidHours <= 0) return { ordinary: 0, basis: "", weekHours };
  const ordinary = Math.round(fixedMonthly / paidHours);
  return { ordinary, basis: `통상시급 ${won(ordinary)}(= (기본급+고정수당) ${won(fixedMonthly)} ÷ 월 소정근로시간 ${nh(Math.round(paidHours * 10) / 10)}시간)`, weekHours };
}

/** 계약서의 요일별 근무표로 구한 1주 소정근로시간. 근무표가 없으면 null. */
export function scheduledWeekHours(config: PayrollConfig): number | null {
  return config.useSched ? calc(config).weekMin / 60 : null;
}

/** 결근 후보: 근무표상 출근해야 하는 날(근로 기간 안, 어제까지)인데 출퇴근 기록이 하나도 없는 날. 요일별 근무표가 없으면 찾을 수 없다. */
function absenceCandidates(rows: DayRow[], config: PayrollConfig, today?: string): { date: string; min: number; suspect?: string }[] {
  if (!config.useSched && !rows.some((r) => r.fromWeekly)) return [];
  return rows
    .filter((r) => {
      if (r.scheduledMin <= 0 || r.shifts.length > 0) return false;
      if (isYmd(config.start) && r.date < config.start) return false;
      if (config.termType === "fixed" && isYmd(config.end) && r.date > config.end) return false;
      if (isYmd(today) && r.date >= today) return false; // 오늘은 아직 끝나지 않았다(출근 전일 수 있다)
      return true;
    })
    .map((r) => ({ date: r.date, min: r.scheduledMin, ...(r.flags.length ? { suspect: r.flags.join(" ") } : {}) }));
}

export interface ComputeArgs {
  /** 급여 설정의 "연장·야간·휴일 수당 계산" 기본값. 명세서 입력(input.premium)이 있으면 그쪽이 우선한다. */
  premiumPay?: boolean;
  /** 급여 설정의 기본 배율. 명세서 입력(input.premiumRate)이 있으면 그쪽이 우선한다. */
  premiumRate?: PremiumRate;
  /** 급여 설정의 "결근 공제" 기본값. 명세서 입력(input.absence.enabled)이 있으면 그쪽이 우선한다. */
  absenceDeduct?: boolean;
  /** 사업주가 미리 지정한 이 직원의 휴무일(YYYY-MM-DD). 명세서에서 고른 휴무·병가와 합쳐 결근에서 뺀다. */
  leaveDates?: string[];
  /** 이 직원의 소득세율(%). 0보다 크면 총지급액에 곱해 소득세를 자동 계산한다(지방소득세는 그 10%가 따로 붙는다). 명세서에서 직접 넣은 소득세 금액이 있으면 그쪽이 우선한다. */
  incomeTaxRate?: number;
  /** 오늘(한국 날짜 YYYY-MM-DD). 오늘과 아직 오지 않은 날은 결근으로 세지 않는다(오늘은 아직 출근 전일 수 있다). 없으면 이 달 전체를 지난 것으로 본다. */
  today?: string;
  month: string;
  events: SheetEvent[];
  config: PayrollConfig;
  deductBreak: boolean;
  minWage: number;
  rates: PayrollRates;
  input: PayrollInput;
}

export function computePayroll(a: ComputeArgs): PayStatement {
  const { month, config, input, rates } = a;
  const sheet = buildSheet({ month, events: a.events, config, deductBreak: a.deductBreak });
  const earnings: PayLine[] = [];
  const notes: string[] = [];
  const blocking: string[] = [];
  const errors: string[] = [];

  if (sheet.totals.openCount) blocking.push(`퇴근 기록이 없는 근무가 ${sheet.totals.openCount}건 있습니다(그 근무는 근무시간 0으로 계산됩니다).`);
  if (sheet.totals.strayCount) blocking.push(`출근 기록이 없는 퇴근이 ${sheet.totals.strayCount}건 있습니다.`);

  const monthly = config.wageType === "월급";
  if (monthly) {
    const base = num(config.basePay);
    const pr = prorationOf(config, month);
    // 일할 계산: 월급 × 근로관계가 있던 날 수 ÷ 이 달의 날 수 (원 단위 반올림)
    const part = (full: number): number => (pr ? Math.round((full * pr.days) / pr.total) : full);
    const prBasis = pr ? ` × ${pr.days}/${pr.total}일 일할(근로 기간 ${pr.from.slice(5).replace("-", "/")}~${pr.to.slice(5).replace("-", "/")}, 달력일수 기준)` : "";
    if (base) earnings.push({ key: "base", label: "기본급", amount: part(base), basis: `계약서의 월 기본급 ${won(base)}${prBasis}` });
    for (const al of Array.isArray(config.allow) ? config.allow : []) {
      const amt = num(al?.a);
      if (al?.n && amt) earnings.push({ key: `allow:${al.n}`, label: String(al.n).slice(0, 20), amount: part(amt), basis: `계약서의 고정수당 ${won(amt)}${prBasis}` });
    }
    notes.push("월급제: 근무 기록과 관계없이 계약서의 월급을 지급하는 것으로 계산했습니다. 월급에는 주휴수당이 포함되어 있습니다.");
    if (pr) {
      notes.push(
        pr.days === 0
          ? "이 달은 계약서상 근로 기간이 아니어서 월급을 0원으로 계산했습니다."
          : `근로 기간이 이 달 일부(${pr.from}~${pr.to}, ${pr.days}/${pr.total}일)라 월급을 달력일수로 일할 계산했습니다. 근로 개시일·계약 종료일은 계약서 값을 따르며, 계약 종료일이 없는 계약의 퇴사는 반영되지 않으니 '기타 지급·공제'에서 조정하세요.`,
      );
    }
    notes.push("계약서에 상여금이 있거나 결근 공제가 필요하면 '기타 지급·공제'에 직접 넣어 주세요(결근은 자동으로 깎지 않습니다).");
    if (!earnings.length) notes.push("계약서에 월 기본급이 입력되어 있지 않습니다.");
  } else {
    const wage = num(config.wage);
    const worked = sheet.totals.workedMin;
    if (!wage) notes.push("계약서에 시급이 입력되어 있지 않습니다.");
    else if (a.minWage && wage < a.minWage) notes.push(`기본시급 ${won(wage)}이 설정된 최저시급 ${won(a.minWage)}보다 낮습니다.`);
    earnings.push({
      key: "base",
      label: "기본급(시급제)",
      amount: Math.round((worked / 60) * wage),
      basis: `시급 ${won(wage)} × 실제 근무 ${fmtMin(worked)}${a.deductBreak ? "(약정 휴게시간 차감)" : ""}`,
    });
    if (config.holiday === "separate" && wage) {
      const h = holidayPay(config, a.events, month, wage);
      if (!h) notes.push("계약서에 요일별 근무표가 없어 주휴수당을 자동 계산하지 못했습니다. 지급 대상이면 '기타 지급·공제'에 직접 넣어 주세요.");
      else if (h.weekHours < 15) notes.push(`1주 소정근로시간이 ${nh(h.weekHours)}시간(15시간 미만)이라 주휴수당 대상이 아닙니다.`);
      else {
        earnings.push({
          key: "holiday",
          label: "주휴수당",
          amount: h.amount,
          basis: `시급 ${won(wage)} × 주휴시간 ${nh((Math.min(h.weekHours, 40) / 40) * 8)}시간 × ${h.paid}주 (1주 소정근로시간 ${nh(h.weekHours)}시간 기준, 이 달 대상 ${h.total}주 중 개근 ${h.paid}주)`,
        });
        if (h.missed.length) notes.push(`소정근로일에 출근하지 않아 주휴수당을 제외한 주: ${h.missed.join(", ")}`);
        notes.push("주휴수당은 일요일이 이 달에 있는 주(월~일)를 기준으로 계산했습니다. 근로 개시 첫 주는 개시일 이후의 소정근로일로 판단합니다.");
      }
    } else if (config.holiday === "none") {
      notes.push("계약서에서 주휴수당을 별도로 지급하지 않는 것으로 되어 있어 계산하지 않았습니다.");
    }
  }

  // 연장·야간·휴일 근무 수당(사업주가 켠 경우만). 시급제는 근무한 시간이 기본급에 1.0배로 이미 들어 있어 가산분만 더하고, 월급제는 월급 밖의 시간이라 전체 배율로 계산한다.
  const premiumOn = input.premium ?? a.premiumPay ?? false;
  if (!premiumOn) {
    const detected = overtimeFromSheet(sheet.rows, config).overtimeMin;
    if (detected > 0) notes.push(`계약서의 하루 소정근로시간을 넘긴 근무가 ${fmtMin(detected)} 있지만 연장·야간·휴일 수당 계산이 꺼져 있어 더하지 않았습니다. 지급하려면 '연장·야간·휴일 수당 계산'을 켜세요.`);
  } else {
    const { ordinary, basis: ordinaryBasis } = ordinaryHourly(config, monthly);
    const hrs = input.hours ?? {};
    const auto = overtimeFromSheet(sheet.rows, config);
    const overtimeMin = hrs.overtime !== undefined ? Math.round(hrs.overtime * 60) : auto.overtimeMin;
    const nightMin = Math.round((hrs.night ?? 0) * 60);
    const holidayMin = Math.round((hrs.holiday ?? 0) * 60);
    // 시급제: 가산분(배율-1)만, 월급제: 연장·휴일은 전체 배율, 야간은 가산분만(야간 시간 자체는 월급·연장수당에 포함)
    const RATE: PremiumRate = input.premiumRate ?? a.premiumRate ?? DEFAULT_PREMIUM_RATE;
    const premium = RATE - 1;
    const rateOf = (kind: "overtime" | "night" | "holiday"): number => (monthly && kind !== "night" ? RATE : premium);
    const rateText = (kind: "overtime" | "night" | "holiday"): string =>
      rateOf(kind) === RATE ? `${RATE}배` : `가산분 ${premium}배(근무한 ${kind === "night" ? "야간 " : ""}시간의 1.0배는 ${monthly ? "월급·연장수당" : "기본급"}에 포함)`;
    const noExtra: string[] = [];
    const add = (kind: "overtime" | "night" | "holiday", key: string, label: string, min: number, source: string) => {
      if (min <= 0) return;
      if (ordinary <= 0) {
        notes.push(`${label}: 통상시급을 계산할 수 없어(시급 또는 월 기본급·근무시간이 계약서에 없음) 자동 계산하지 못했습니다. '기타 지급'에 직접 넣어 주세요.`);
        return;
      }
      if (rateOf(kind) <= 0) {
        // 배율 1.0배: 일한 시간의 임금은 이미 기본급(시급제)·월급(야간)에 들어 있어 더할 가산분이 없다.
        noExtra.push(`${label}(${fmtMin(min)})`);
        return;
      }
      earnings.push({ key, label, amount: Math.round(ordinary * rateOf(kind) * (min / 60)), basis: `${ordinaryBasis} × ${rateText(kind)} × ${fmtMin(min)} (${source})` });
    };
    add("overtime", "overtime", "연장근무수당", overtimeMin, hrs.overtime !== undefined ? "사업주가 입력한 시간" : "출퇴근 기록 중 하루 소정근로시간을 넘긴 부분");
    add("night", "night", "야간근무수당", nightMin, "사업주가 입력한 시간");
    add("holiday", "holidaywork", "휴일근무수당", holidayMin, "사업주가 입력한 시간");
    if (hrs.overtime === undefined && overtimeMin > 0) notes.push("연장 시간은 출퇴근 기록에서 약정한 하루 소정근로시간을 넘겨 일한 부분을 자동으로 센 값입니다. 실제와 다르면 '가산수당 시간'에 직접 입력하세요.");
    if (hrs.overtime === undefined && auto.offDayMin > 0) notes.push(`근무표에 없는 날의 근무가 ${fmtMin(auto.offDayMin)} 있습니다. 휴일근무에 해당하면 '가산수당 시간'의 휴일 시간에 입력하세요(자동으로 가산하지 않습니다).`);
    if (earnings.some((l) => l.key === "overtime" || l.key === "night" || l.key === "holidaywork")) {
      notes.push(
        RATE === 1.5
          ? "연장·야간·휴일 근무 수당은 법정 가산율인 통상임금의 1.5배로 계산했습니다. 상시 근로자 5인 미만 사업장은 가산이 법적 의무가 아니라 사업주 설정에 따른 지급입니다."
          : "연장·야간·휴일 근무 수당은 가산 없이 통상임금의 1.0배(일한 시간의 임금)로 계산했습니다. 상시 근로자 5인 미만 사업장은 가산(1.5배)이 법적 의무가 아닙니다.",
      );
    }
    if (noExtra.length) notes.push(`수당 배율이 1.0배라 추가로 더할 금액이 없는 항목: ${noExtra.join(", ")}. 이 시간의 임금은 ${monthly ? "월급" : "기본급"}에 이미 포함되어 있습니다.`);
  }

  // 월급제 결근 공제: 근무표상 출근일인데 기록이 없는 날을 찾아, 합의된 휴무·병가를 뺀 나머지를 무노동 무임금으로 공제한다.
  let absenceInfo: PayStatement["absence"];
  if (monthly) {
    const cands = absenceCandidates(sheet.rows, config, a.today);
    const abs = input.absence ?? {};
    const registered = new Set((a.leaveDates ?? []).filter(isYmd));
    const leave = new Set([...(abs.leaveDates ?? []).filter(isYmd), ...registered]);
    const days: AbsenceDay[] = cands.map((c) => ({ ...c, leave: leave.has(c.date), ...(registered.has(c.date) ? { registered: true } : {}) }));
    const on = abs.enabled ?? a.absenceDeduct ?? false;
    const weeklyHoliday = abs.weeklyHoliday ?? true;
    absenceInfo = { on, weeklyHoliday, days };
    const absent = days.filter((d) => !d.leave);
    const md = (d: string) => d.slice(5).replace("-", "/");
    const suspects = absent.filter((d) => d.suspect);
    if (suspects.length) notes.push(`결근 후보 중 ${suspects.map((d) => md(d.date)).join(", ")}은(는) 퇴근 기록만 있고 출근 기록이 없습니다. 출근 기록이 빠진 것일 수 있으니 월간 기록부에서 확인한 뒤 확정하세요.`);
    if (!config.useSched) {
      if (on) notes.push("계약서에 요일별 근무표가 없어 결근을 자동으로 찾지 못했습니다. 결근 공제가 필요하면 '기타 공제'에 직접 넣어 주세요.");
    } else if (!on) {
      if (absent.length) notes.push(`근무표상 출근일인데 기록이 없는 날이 ${absent.length}일(${absent.map((d) => md(d.date)).join(", ")}) 있지만 결근 공제가 꺼져 있어 공제하지 않았습니다. 합의되지 않은 결근이면 '결근 공제'를 켜세요.`);
    } else if (absent.length) {
      const { ordinary, basis: ordinaryBasis, weekHours } = ordinaryHourly(config, true);
      if (ordinary <= 0) {
        notes.push("결근 공제: 통상시급을 계산할 수 없어(월 기본급·근무시간이 계약서에 없음) 자동 계산하지 못했습니다. '기타 공제'에 직접 넣어 주세요.");
      } else {
        const dayPay = absent.reduce((t, d) => t + Math.round((ordinary * d.min) / 60), 0);
        const weeks = new Set(absent.map((d) => addDays(d.date, -sheet.rows.find((r) => r.date === d.date)!.dow)));
        const holidayHours = weekHours >= 15 ? (Math.min(weekHours, 40) / 40) * 8 : 0;
        const holidayPay = weeklyHoliday && holidayHours > 0 ? weeks.size * Math.round(ordinary * holidayHours) : 0;
        const gross0 = earnings.reduce((t, l) => t + l.amount, 0);
        const total = Math.min(dayPay + holidayPay, Math.max(0, gross0));
        if (total > 0) {
          const dayText = absent.map((d) => `${md(d.date)}(${fmtMin(d.min)})`).join(", ");
          earnings.push({
            key: "absence",
            label: "결근 공제",
            amount: -total,
            basis: `${ordinaryBasis} × 결근 ${absent.length}일 ${dayText}${holidayPay > 0 ? ` + 결근한 ${weeks.size}주의 주휴수당 ${won(holidayPay)}(주휴 ${nh(holidayHours)}시간)` : ""}${dayPay + holidayPay > gross0 ? " (지급액을 넘지 않게 조정)" : ""} — 무노동 무임금`,
          });
          notes.push(`결근 ${absent.length}일(${absent.map((d) => md(d.date)).join(", ")})을 공제했습니다. 연차·합의된 휴무·병가 등은 아래 목록에서 '합의된 휴무·병가'로 체크하면 공제하지 않습니다.`);
        }
      }
    }
    if (days.some((d) => d.leave)) notes.push(`합의된 휴무·병가로 표시해 공제하지 않은 날: ${days.filter((d) => d.leave).map((d) => md(d.date)).join(", ")}`);
  }

  input.extraEarnings.forEach((x, i) => x.amount > 0 && earnings.push({ key: `extra-e${i}`, label: x.label || "기타 지급", amount: x.amount, basis: "사업주 입력" }));
  const gross = earnings.reduce((t, l) => t + l.amount, 0);

  const deductions: PayLine[] = [];
  const ov = input.override;
  const pick = (key: OverrideKey, auto: number): number => (typeof ov[key] === "number" ? (ov[key] as number) : auto);
  const unset: string[] = [];
  const insure = (key: OverrideKey, label: string, rate: number, applies: boolean, base: number, baseLabel: string): number => {
    if (!applies && typeof ov[key] !== "number") return 0;
    if (rate <= 0 && typeof ov[key] !== "number") {
      unset.push(label);
      return 0;
    }
    const auto = floor10((base * rate) / 100);
    const amount = pick(key, auto);
    if (amount > 0) deductions.push({ key, label, amount, basis: typeof ov[key] === "number" ? "사업주가 직접 입력한 금액" : `${baseLabel} ${won(base)} × ${pct(rate)} (10원 미만 절사)` });
    return amount;
  };
  const insFlag = (k: "pen" | "hlt" | "emp") => config.ins?.[k] !== "n";
  insure("pension", "국민연금", rates.pension, insFlag("pen"), gross, "총지급액");
  const health = insure("health", "건강보험", rates.health, insFlag("hlt"), gross, "총지급액");
  insure("ltc", "장기요양보험", rates.ltc, insFlag("hlt"), health, "건강보험료");
  insure("employment", "고용보험", rates.employment, insFlag("emp"), gross, "총지급액");
  if (unset.length) notes.push(`공제율이 설정되지 않아 계산하지 않은 항목: ${unset.join(", ")}. 해당되면 공제율을 설정하거나 직접 입력하세요.`);
  const offIns = (["pen", "hlt", "emp"] as const).filter((k) => !insFlag(k)).map((k) => ({ pen: "국민연금", hlt: "건강보험", emp: "고용보험" })[k]);
  if (offIns.length) notes.push(`계약서에서 미적용으로 표시된 보험: ${offIns.join(", ")} (공제하지 않음)`);

  const taxRate = a.incomeTaxRate !== undefined && Number.isFinite(a.incomeTaxRate) && a.incomeTaxRate > 0 ? a.incomeTaxRate : 0;
  const taxAuto = taxRate > 0 ? floor10((gross * taxRate) / 100) : 0;
  const tax = pick("incomeTax", taxAuto);
  if (tax > 0) deductions.push({ key: "incomeTax", label: "소득세", amount: tax, basis: typeof ov.incomeTax === "number" || taxRate <= 0 ? "사업주가 직접 입력한 금액" : `총지급액 ${won(gross)} × 소득세율 ${pct(taxRate)} (10원 미만 절사)` });
  if (taxRate > 0 && typeof ov.incomeTax !== "number" && tax > 0) notes.push(`소득세는 소득세율 ${pct(taxRate)}로 자동 계산했습니다(지방소득세 ${pct(rates.localTax)} 별도, 합계 ${pct(Math.round(taxRate * (100 + rates.localTax)) / 100)}). 실제 원천징수 금액과 다르면 아래에서 직접 입력해 고치세요.`);
  const localAuto = floor10((tax * rates.localTax) / 100);
  const local = pick("localTax", tax > 0 ? localAuto : 0);
  if (local > 0) deductions.push({ key: "localTax", label: "지방소득세", amount: local, basis: typeof ov.localTax === "number" ? "사업주가 직접 입력한 금액" : `소득세 ${won(tax)} × ${pct(rates.localTax)} (10원 미만 절사)` });
  input.extraDeductions.forEach((x, i) => x.amount > 0 && deductions.push({ key: `extra-d${i}`, label: x.label || "기타 공제", amount: x.amount, basis: "사업주 입력" }));

  const deductionTotal = deductions.reduce((t, l) => t + l.amount, 0);
  if (deductionTotal > gross) errors.push("공제 합계가 총지급액보다 큽니다. 입력한 금액을 확인하세요.");
  return {
    month,
    earnings,
    deductions,
    gross,
    deductionTotal,
    net: gross - deductionTotal,
    work: { workedMin: sheet.totals.workedMin, workedDays: sheet.totals.workedDays, scheduledMin: sheet.totals.scheduledMin, deductBreak: a.deductBreak },
    blocking,
    errors,
    notes,
    ...(absenceInfo ? { absence: absenceInfo } : {}),
  };
}

/** 확정 가능한지: 오류가 없고, 경고(blocking)가 있으면 확인 표시가 있어야 한다. */
export const canConfirm = (s: PayStatement, input: PayrollInput): boolean => s.errors.length === 0 && (s.blocking.length === 0 || input.ack);

const th = "border:1px solid #999;background:#eee;padding:4px 6px;font-weight:700;text-align:center";
const td = "border:1px solid #999;padding:4px 6px";

export interface PayslipMeta {
  biz: string;
  owner: string;
  /** 사업자등록번호(000-00-00000). 있으면 사업장 칸에 함께 표시한다. */
  bizNo?: string;
  name: string;
  /** 근로 개시일(YYYY-MM-DD)이나 관리번호 등 근로자를 특정하는 정보 */
  employeeNo: string;
  payDate: string;
  revision?: number;
  confirmedAt?: string;
  /** 사업주 서명 이미지(PNG data URL). 관리자 화면에서만 넘긴다. 형식이 맞지 않으면 무시하고 빈 서명란을 그린다. */
  ownerSig?: string;
  /** 워터마크(로고)를 넣을지. 설정의 '워터마크' 값을 따른다. 없으면 넣지 않는다. */
  watermark?: boolean;
}

/** 매장 로고 파일. 명세서 상단 로고와 워터마크가 같은 파일을 쓴다. */
const WATERMARK_SRC = "/images/logo.png";
const SAFE_SIG = /^data:image\/png;base64,[A-Za-z0-9+/=]+$/;

const dateKo = (d: string) => (/^\d{4}-\d{2}-\d{2}$/.test(d) ? `${d.slice(0, 4)}년 ${Number(d.slice(5, 7))}월 ${Number(d.slice(8))}일` : "");

/** 임금명세서(PDF·이미지·미리보기용 HTML). 사용자 입력은 모두 esc를 거친다. 근로기준법 제48조 기재사항을 포함한다. */
export function payslipHTML(s: PayStatement, m: PayslipMeta): string {
  const rows = (lines: PayLine[], empty: string) =>
    lines.length
      ? lines.map((l) => `<tr><td style="${td}">${esc(l.label)}</td><td style="${td};text-align:right">${esc(won(l.amount))}</td><td style="${td};font-size:10px;line-height:1.35">${esc(l.basis)}</td></tr>`).join("")
      : `<tr><td style="${td};text-align:center;color:#777" colspan="3">${esc(empty)}</td></tr>`;
  const head = (a: string) => `<tr><th style="${th};width:26%">${a}</th><th style="${th};width:22%">금액</th><th style="${th}">계산 방법</th></tr>`;
  const sum = (label: string, v: number, bold = false) => `<tr><td style="${td};background:#f6f6f6;font-weight:700">${label}</td><td style="${td};background:#f6f6f6;text-align:right;${bold ? "font-weight:700;font-size:1.1em" : "font-weight:700"}">${esc(won(v))}</td><td style="${td};background:#f6f6f6"></td></tr>`;
  const scheduled = s.work.scheduledMin == null ? "" : ` / 약정 ${esc(fmtMin(s.work.scheduledMin))}`;
  return (
    (m.watermark ? `<img class="wm" alt="" src="${WATERMARK_SRC}">` : "") +
    `<div style="text-align:center;margin:0 0 6px"><img src="${WATERMARK_SRC}" alt="사색찬미한정식" style="height:42px;width:auto"></div>` +
    `<p class="ct" style="font-size:1.55em;letter-spacing:.3em;margin:0 0 8px">임 금 명 세 서</p>` +
    `<table style="width:100%;border-collapse:collapse;margin:4px 0 8px;font-size:11.5px"><tbody>` +
    `<tr><td style="${td};background:#eee;width:17%;font-weight:700">사업장</td><td style="${td}">${esc(m.biz)}${m.owner ? ` (대표 ${esc(m.owner)})` : ""}${m.bizNo ? `<br><span style="font-size:10px;color:#444">사업자등록번호 ${esc(m.bizNo)}</span>` : ""}</td><td style="${td};background:#eee;width:17%;font-weight:700">귀속 기간</td><td style="${td}">${esc(monthLabel(s.month))}</td></tr>` +
    `<tr><td style="${td};background:#eee;font-weight:700">성명</td><td style="${td}">${esc(m.name)}</td><td style="${td};background:#eee;font-weight:700">임금 지급일</td><td style="${td}">${esc(dateKo(m.payDate) || "")}</td></tr>` +
    `<tr><td style="${td};background:#eee;font-weight:700">식별 정보</td><td style="${td}" colspan="3">${esc(m.employeeNo)}</td></tr>` +
    `</tbody></table>` +
    `<table style="width:100%;border-collapse:collapse;margin:4px 0;font-size:11.5px"><thead>${head("지급 항목")}</thead><tbody>${rows(s.earnings, "지급 항목이 없습니다.")}${sum("임금 총액(총지급액)", s.gross)}</tbody></table>` +
    `<table style="width:100%;border-collapse:collapse;margin:8px 0 4px;font-size:11.5px"><thead>${head("공제 항목")}</thead><tbody>${rows(s.deductions, "공제 항목이 없습니다.")}${sum("공제 총액", s.deductionTotal)}</tbody></table>` +
    `<table style="width:100%;border-collapse:collapse;margin:8px 0;font-size:12px"><tbody><tr><td style="${td};background:#eee;font-weight:700;width:26%">실수령액</td><td style="${td};text-align:right;font-weight:700;font-size:1.2em;width:22%">${esc(won(s.net))}</td><td style="${td};font-size:10px">임금 총액 − 공제 총액</td></tr></tbody></table>` +
    `<p style="margin:4px 0;font-size:11px"><b>근무 내역</b> : 근무일 ${s.work.workedDays}일 / 실제 근무 ${esc(fmtMin(s.work.workedMin))}${scheduled}. 연장·야간·휴일 근로에 대한 가산수당은 상시 근로자 5인 미만 사업장으로 해당 없습니다.</p>` +
    `<p style="margin:6px 0 0;font-size:10px;color:#555;line-height:1.45">※ 근무시간은 출퇴근 기록(서버 시각, 한국 시간) 기준이며 ${s.work.deductBreak ? "약정 휴게시간을 차감했습니다" : "휴게시간을 차감하지 않았습니다"}. 4대 보험·세금 공제는 사업주가 설정한 비율 또는 입력한 금액입니다. 이 명세서는 근로기준법 제48조에 따라 임금 지급 시 교부합니다.${m.revision && m.revision > 1 ? ` (정정 발행 ${m.revision}차)` : ""}</p>` +
    `<div class="ln" style="padding-left:0;margin-top:12px"><b>사색찬미한정식</b>&nbsp;${m.ownerSig && SAFE_SIG.test(m.ownerSig) ? `<span class="sgw">(서명)<img class="sg" src="${m.ownerSig}" alt="사업주 서명"></span>&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;` : "(서명)&nbsp;＿＿＿＿＿＿＿"} &nbsp;&nbsp;&nbsp; <b>근로자 수령 확인</b>&nbsp;(서명)&nbsp;＿＿＿＿＿＿＿</div>`
  );
}

/** 확정된 명세서들을 급여대장 CSV로. 엑셀에서 한글이 깨지지 않게 하려면 저장할 때 파일 맨 앞에 BOM(﻿)을 붙인다. */
export function payrollCsv(list: { name: string; month: string; payDate: string; revision: number; statement: PayStatement }[]): string {
  const E = (s: PayStatement, pred: (k: string) => boolean) => s.earnings.filter((l) => pred(l.key)).reduce((t, l) => t + l.amount, 0);
  const D = (s: PayStatement, pred: (k: string) => boolean) => s.deductions.filter((l) => pred(l.key)).reduce((t, l) => t + l.amount, 0);
  const header = ["직원", "귀속 월", "지급일", "확정 차수", "기본급·고정수당(결근 공제 반영)", "주휴수당", "연장·야간·휴일수당", "기타 지급", "총지급액", "국민연금", "건강보험", "장기요양보험", "고용보험", "소득세", "지방소득세", "기타 공제", "공제 총액", "실수령액"];
  const rows = list.map((r) => {
    const s = r.statement;
    return [
      r.name,
      r.month,
      r.payDate,
      r.revision,
      E(s, (k) => k === "base" || k.startsWith("allow:") || k === "absence"),
      E(s, (k) => k === "holiday"),
      E(s, (k) => k === "overtime" || k === "night" || k === "holidaywork"),
      E(s, (k) => k.startsWith("extra-e")),
      s.gross,
      D(s, (k) => k === "pension"),
      D(s, (k) => k === "health"),
      D(s, (k) => k === "ltc"),
      D(s, (k) => k === "employment"),
      D(s, (k) => k === "incomeTax"),
      D(s, (k) => k === "localTax"),
      D(s, (k) => k.startsWith("extra-d")),
      s.deductionTotal,
      s.net,
    ];
  });
  const total = ["합계", "", "", "", ...[4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17].map((i) => rows.reduce((t, r) => t + (r[i] as number), 0))];
  return [header, ...rows, ...(rows.length ? [total] : [])].map((row) => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
}
