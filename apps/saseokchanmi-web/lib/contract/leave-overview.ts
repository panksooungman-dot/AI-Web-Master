import { schedOf } from "./calc";
import { DAYS } from "./defaults";
import type { AbsenceDay } from "./payroll";
import type { ContractConfig } from "./types";

/**
 * 급여 화면의 "직원별 휴무·결근 확인" 한 줄.
 * 매주 쉬는 요일은 계약서의 요일별 근무표에서 오고, 이 달의 지정 휴무일은 사업주가 급여 화면에서 지정한 날이다.
 * 결근 후보는 근무표상 출근일인데 출퇴근 기록이 없고, 휴무로 지정되지도 않은 날이다.
 */
export interface LeaveOverview {
  /** 계약서에 요일별 근무표가 있는지. 없으면 쉬는 요일도 결근도 알 수 없다. */
  hasSched: boolean;
  monthly: boolean;
  /** 매주 쉬는 요일(주휴일·휴무일), 월~일 순서 */
  weekOff: string[];
  /** 매주 일하는 요일 */
  workDays: string[];
  /** 이 달에 사업주가 미리 지정한 휴무일(YYYY-MM-DD) */
  registered: string[];
  /** 결근 후보 날짜(휴무로 지정되지 않은 날) */
  absent: string[];
  /** 결근 후보 중 이상한 기록(출근 없는 퇴근 등)이 남은 날 → 출근 기록 누락일 수 있어 먼저 확인할 날 */
  suspect: string[];
  /** 결근 후보 때문에 급여에서 빠지는(켜져 있으면) 또는 켜면 빠질 예상 금액(원, 양수). 계산할 수 없으면 0 */
  deduction: number;
  /** 이 달 결근 확인 알림톡을 마지막으로 보낸 시각(ISO). 보낸 적 없으면 빈 문자열 */
  noticedAt: string;
}

const md = (d: string) => d.slice(5).replace("-", "/");

/** 결근 후보 날짜를 직원에게 확인받는 문자 문구. 개인정보는 이름과 날짜만 넣는다. */
export function absenceConfirmText(name: string, dates: string[]): string {
  return `[사색찬미] ${name}님, ${dates.map(md).join(", ")}에 출근 기록이 없습니다. 출근하셨다면 알려 주세요. 휴무나 연차로 합의한 날이면 사장님께 말씀해 주세요.`;
}

export function leaveOverviewOf(config: Pick<ContractConfig, "useSched" | "sched" | "wageType">, registered: string[], absenceDays: AbsenceDay[] | undefined, deduction = 0, noticedAt = ""): LeaveOverview {
  const hasSched = !!config.useSched;
  const weekOff: string[] = [];
  const workDays: string[] = [];
  if (hasSched) {
    schedOf(config).forEach((d, i) => (d.t === "work" ? workDays : weekOff).push(DAYS[i]));
  }
  return {
    hasSched,
    monthly: config.wageType === "월급",
    weekOff,
    workDays,
    registered: [...registered].sort(),
    absent: (absenceDays ?? []).filter((d) => !d.leave && !d.registered).map((d) => d.date),
    suspect: (absenceDays ?? []).filter((d) => !d.leave && !d.registered && d.suspect).map((d) => d.date),
    deduction: Math.max(0, Math.round(deduction)),
    noticedAt,
  };
}

/** 알림톡 변수(40자 제한)에 넣을 날짜 요약("12/09, 12/10 외 1일"). */
export function absenceDateVar(dates: string[], max = 40): string {
  const list = dates.map(md);
  let shown = list[0] ?? "";
  let n = 1;
  while (n < list.length && `${shown}, ${list[n]} 외 ${list.length - n - 1}일`.length <= max) {
    shown += `, ${list[n]}`;
    n++;
  }
  return n < list.length ? `${shown} 외 ${list.length - n}일` : shown;
}
