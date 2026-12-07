/**
 * 퇴직금 예상 계산(근로자퇴직급여 보장법). 계속근로기간 1년 이상이고 4주 평균 1주 소정근로시간이 15시간 이상인 근로자가 대상이며,
 * 5인 미만 사업장도 적용된다. 퇴직금 = 1일 평균임금 × 30일 × (계속근로일수 ÷ 365).
 * 평균임금 = 퇴직 전 3개월 동안 지급된(지급받을) 임금 총액 ÷ 그 기간의 총일수.
 * 이 모듈은 달력·금액 계산만 하는 순수 함수이고, 월별 임금 데이터는 호출하는 쪽이 모아 넘긴다.
 */
const DAY_MS = 86_400_000;
const p2 = (n: number) => String(n).padStart(2, "0");
const ymd = (s: string): boolean => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const t = Date.parse(`${s}T00:00:00Z`);
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === s;
};
const daysIn = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

export const MIN_TENURE_DAYS = 365;
export const MIN_WEEK_HOURS = 15;
/** 퇴직 후 이 일수 안에 지급해야 한다(당사자 합의로 연장 가능). */
export const PAY_WITHIN_DAYS = 14;

export interface SeveranceMonth {
  month: string;
  /** 그 달의 달력 일수 */
  days: number;
  /** 총지급액(공제 전) */
  gross: number;
  /** 그 달 실제 근무시간(분). 근무표가 없을 때 주당 시간 계산에 쓴다 */
  workedMin: number;
  /** 확정된 명세서 금액인지, 지금 기록으로 계산한 예상 금액인지 */
  source: "confirmed" | "estimate";
}

export interface SeveranceResult {
  start: string;
  lastDay: string;
  /** 입사일~마지막 근로일(양 끝 포함) 일수 */
  tenureDays: number;
  tenureText: string;
  tenureOk: boolean;
  weeklyHours: number | null;
  hoursOk: boolean | null;
  /** 대상 여부. 주당 시간을 알 수 없으면 null */
  eligible: boolean | null;
  months: SeveranceMonth[];
  totalGross: number;
  totalDays: number;
  /** 1일 평균임금(원 미만 반올림) */
  avgDaily: number;
  /** 예상 퇴직금(원 미만 반올림). 대상이 아니어도 참고용으로 계산한다 */
  amount: number;
  /** 지급 기한(마지막 근로일 + 14일) */
  payBy: string;
  notes: string[];
}

export const isYmd = (s: string | undefined | null): s is string => typeof s === "string" && ymd(s);
export const addDaysYmd = (date: string, n: number): string => new Date(Date.parse(`${date}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);

/** 입사일부터 마지막 근로일까지 양 끝을 포함한 일수. */
export function tenureDaysOf(start: string, lastDay: string): number {
  return Math.round((Date.parse(`${lastDay}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / DAY_MS) + 1;
}

/** "1년 2개월 3일". 입사일부터 마지막 근로일 다음 날(미포함 끝)까지의 달력 기준 기간. */
export function tenureTextOf(start: string, lastDay: string): string {
  const end = addDaysYmd(lastDay, 1);
  const [sy, sm, sd] = start.split("-").map(Number);
  const [ey, em, ed] = end.split("-").map(Number);
  let months = (ey - sy) * 12 + (em - sm);
  let days = ed - sd;
  if (days < 0) {
    months -= 1;
    const pm = em === 1 ? 12 : em - 1;
    days += daysIn(em === 1 ? ey - 1 : ey, pm);
  }
  const y = Math.floor(months / 12);
  const m = months % 12;
  return [y ? `${y}년` : "", m ? `${m}개월` : "", days ? `${days}일` : ""].filter(Boolean).join(" ") || "0일";
}

/** 평균임금을 구할 3개월. 마지막 근로일이 월말이면 그 달 포함 직전 3개월, 아니면 그 달 앞의 3개월(달력 월 단위 근사). */
export function severanceMonths(lastDay: string): string[] {
  const [y, m] = lastDay.split("-").map(Number);
  const lastOfMonth = Number(lastDay.slice(8, 10)) === daysIn(y, m);
  const endIdx = y * 12 + (m - 1) - (lastOfMonth ? 0 : 1);
  return [endIdx - 2, endIdx - 1, endIdx].map((i) => `${Math.floor(i / 12)}-${p2((i % 12) + 1)}`);
}

export const monthDays = (month: string): number => daysIn(Number(month.slice(0, 4)), Number(month.slice(5, 7)));

export function computeSeverance(a: { start: string; lastDay: string; months: SeveranceMonth[]; scheduledWeekHours: number | null }): SeveranceResult {
  const tenureDays = tenureDaysOf(a.start, a.lastDay);
  const totalGross = a.months.reduce((t, x) => t + x.gross, 0);
  const totalDays = a.months.reduce((t, x) => t + x.days, 0);
  const workedMin = a.months.reduce((t, x) => t + x.workedMin, 0);
  const weeklyHours = a.scheduledWeekHours ?? (totalDays > 0 && workedMin > 0 ? workedMin / 60 / (totalDays / 7) : null);
  const hoursOk = weeklyHours === null ? null : weeklyHours >= MIN_WEEK_HOURS;
  const tenureOk = tenureDays >= MIN_TENURE_DAYS;
  const eligible = !tenureOk ? false : hoursOk;
  const avgDaily = totalDays > 0 ? Math.round(totalGross / totalDays) : 0;
  const amount = Math.round((totalGross / Math.max(totalDays, 1)) * 30 * (Math.max(tenureDays, 0) / 365));
  const notes: string[] = [];
  if (a.months.some((x) => x.source === "estimate")) notes.push("확정하지 않은 달은 지금 기록과 계약서로 계산한 예상 금액입니다. 실제 지급한 임금과 다르면 평균임금이 달라집니다.");
  notes.push("퇴직금 계산에는 상여금·연차수당 등 3개월 동안 정기적으로 지급한 임금이 모두 들어갑니다. 이 화면은 급여 계산에 들어간 금액만 모으므로, 따로 준 수당이 있으면 더해서 계산하세요.");
  notes.push("평균임금이 통상임금(통상시급 × 하루 소정근로시간 × 30일)보다 낮으면 통상임금을 기준으로 해야 합니다. 이 화면은 그 비교를 하지 않습니다.");
  if (a.scheduledWeekHours === null && weeklyHours !== null) notes.push("계약서에 요일별 근무표가 없어 주당 근로시간을 최근 3개월 실제 근무시간 평균으로 계산했습니다(법은 4주 평균 기준).");
  notes.push("마지막 근로일이 월말이 아니면 직전 3개월 전체를 쓴 근사치입니다. 정확한 평균임금은 퇴직 전 3개월(퇴직일 기준)로 따로 계산하세요.");
  notes.push("퇴직금에서는 퇴직소득세를 원천징수합니다. 이 계산에는 세금이 들어 있지 않습니다. 세무사와 확인하세요.");
  return {
    start: a.start,
    lastDay: a.lastDay,
    tenureDays,
    tenureText: tenureTextOf(a.start, a.lastDay),
    tenureOk,
    weeklyHours: weeklyHours === null ? null : Math.round(weeklyHours * 10) / 10,
    hoursOk,
    eligible,
    months: a.months,
    totalGross,
    totalDays,
    avgDaily,
    amount,
    payBy: addDaysYmd(a.lastDay, PAY_WITHIN_DAYS),
    notes,
  };
}
