import { buildSheet, type SheetConfig, type SheetEvent } from "./clock-sheet";

/**
 * 오늘 지각한 직원 목록 (순수 함수, 서버·클라이언트 공용).
 * 계산은 월간 기록부(buildSheet)와 같다: 요일별 약정 출근 시각보다 유예 시간을 넘겨 늦은 그날 첫 출근.
 * 아직 출근 기록이 없는 직원은 포함하지 않는다(기록된 사실만 센다).
 */

export interface LateInput {
  id: string;
  name: string;
  config: SheetConfig;
  events: SheetEvent[];
}

export interface LateEntry {
  id: string;
  name: string;
  /** 약정 출근 시각보다 늦은 분 */
  lateMin: number;
  /** 그날 첫 출근 시각(ISO) */
  inAt: string;
}

/** `date`는 한국 시간 기준 "YYYY-MM-DD". 많이 늦은 직원이 먼저 온다. */
export function lateOnDate(date: string, employees: LateInput[]): LateEntry[] {
  const out: LateEntry[] = [];
  for (const e of employees) {
    const row = buildSheet({ month: date.slice(0, 7), events: e.events, config: e.config, deductBreak: false }).rows.find((r) => r.date === date);
    if (row && row.lateMin > 0 && row.shifts[0]) out.push({ id: e.id, name: e.name, lateMin: row.lateMin, inAt: row.shifts[0].inAt });
  }
  return out.sort((a, b) => b.lateMin - a.lateMin || a.name.localeCompare(b.name, "ko"));
}
