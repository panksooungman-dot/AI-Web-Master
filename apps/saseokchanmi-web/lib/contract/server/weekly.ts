import { overridesOf, weeksCovering, type DayCell, type WeekRecord } from "../weekly";
import type { ContractStore } from "./store";

/**
 * 그 달에 걸친 주간 근무표를 모두 불러와, 직원별 날짜별 근무표를 꺼내 쓸 수 있게 한다.
 * 기록부·급여·지각 계산이 같은 방식으로 주간 근무표를 반영하도록 한곳에서 만든다.
 */
export async function monthOverrides(store: ContractStore, month: string): Promise<{ of: (submissionId: string) => Record<string, DayCell> | undefined }> {
  const weeks: WeekRecord[] = await Promise.all(weeksCovering(month).map((w) => store.getWeek(w)));
  return {
    of: (id) => {
      const o = overridesOf(weeks, id);
      return Object.keys(o).length ? o : undefined;
    },
  };
}
