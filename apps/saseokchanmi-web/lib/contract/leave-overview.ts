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
}

export function leaveOverviewOf(config: Pick<ContractConfig, "useSched" | "sched" | "wageType">, registered: string[], absenceDays: AbsenceDay[] | undefined): LeaveOverview {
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
  };
}
