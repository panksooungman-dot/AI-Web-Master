import { buildSheet, hhmm, toKstLocal, type DayRow } from "./clock-sheet";
import type { SummaryInput } from "./clock-summary";

/**
 * 월간 출퇴근 달력 (순수 함수, 클라이언트용).
 * 직원별 기록부(buildSheet)의 날짜 행을 그대로 모아 날짜마다 "누가 몇 시부터 몇 시까지 일했는지"를 만든다.
 * 직원 한 명의 월간 기록부와 숫자가 항상 같다.
 */

export interface CalendarShift {
  /** 출근·퇴근 기록의 id와 한국 날짜(YYYY-MM-DD). 팝업에서 정정할 때 쓴다. */
  inId: string;
  inDate: string;
  inTime: string;
  /** 퇴근 기록이 없으면 null */
  outId: string | null;
  outDate: string | null;
  outTime: string | null;
  workedMin: number;
  edited: boolean;
}

export interface CalendarPerson {
  id: string;
  name: string;
  shifts: CalendarShift[];
  workedMin: number;
  scheduledText: string;
  lateMin: number;
  flags: string[];
  /** 퇴근 기록이 없는 근무가 있는가 */
  open: boolean;
}

/** 출근 기록이 없는 직원의 그 날 약정(근무 예정·휴무·미출근). text는 "09:00~18:00 (휴게 ...)" 또는 "휴무"·"주휴일". */
export interface CalendarPlan {
  id: string;
  name: string;
  text: string;
}

export interface CalendarDay {
  date: string;
  day: number;
  /** 0=월 … 6=일 */
  dow: number;
  people: CalendarPerson[];
  /** 오늘·앞으로 근무 예정인데 아직 출근 기록이 없는 직원 */
  planned: CalendarPlan[];
  /** 지난 날 근무 예정이었는데 출근 기록이 없는 직원(결근이거나 기록을 빠뜨린 경우) */
  absent: CalendarPlan[];
  /** 쉬는 날(주간 근무표의 휴무·휴가 승인, 계약의 주휴일) */
  off: CalendarPlan[];
  workedMin: number;
  lateCount: number;
  openCount: number;
}

export interface CalendarMonth {
  month: string;
  /** 월요일부터 시작하는 주. 이 달이 아닌 칸은 null. */
  weeks: (CalendarDay | null)[][];
  /** 이 달에 한 번이라도 일한 직원 수 */
  peopleCount: number;
}

export function buildCalendar(input: { month: string; employees: SummaryInput[]; deductBreak: boolean; today: string }): CalendarMonth {
  const days = new Map<string, CalendarDay>();
  const everyone = new Set<string>();
  let first: DayRow | null = null;
  for (const e of input.employees) {
    const sheet = buildSheet({ month: input.month, events: e.events, config: e.config, deductBreak: input.deductBreak });
    for (const r of sheet.rows) {
      first ??= r;
      const cur =
        days.get(r.date) ?? { date: r.date, day: r.day, dow: r.dow, people: [], planned: [], absent: [], off: [], workedMin: 0, lateCount: 0, openCount: 0 };
      days.set(r.date, cur);
      if (r.shifts.length === 0) {
        const plan = { id: e.id, name: e.name, text: r.scheduledText };
        if (r.scheduledMin > 0) (r.date < input.today ? cur.absent : cur.planned).push(plan);
        else if (r.scheduledText === "휴무" || r.scheduledText === "주휴일") cur.off.push(plan);
        continue;
      }
      const open = r.shifts.some((s) => s.outAt == null);
      cur.people.push({
        id: e.id,
        name: e.name,
        shifts: r.shifts.map((s) => ({
          inId: s.inId,
          inDate: toKstLocal(s.inAt).slice(0, 10),
          inTime: hhmm(s.inAt),
          outId: s.outId,
          outDate: s.outAt ? toKstLocal(s.outAt).slice(0, 10) : null,
          outTime: s.outAt ? hhmm(s.outAt) : null,
          workedMin: s.workedMin,
          edited: s.edited,
        })),
        workedMin: r.workedMin,
        scheduledText: r.scheduledText,
        lateMin: r.lateMin,
        flags: r.flags,
        open,
      });
      cur.workedMin += r.workedMin;
      if (r.lateMin > 0) cur.lateCount += 1;
      if (open) cur.openCount += 1;
      everyone.add(e.id);
    }
  }
  for (const d of days.values()) {
    for (const l of [d.planned, d.absent, d.off]) l.sort((a, b) => a.name.localeCompare(b.name, "ko"));
  }
  for (const d of days.values()) d.people.sort((a, b) => a.shifts[0].inTime.localeCompare(b.shifts[0].inTime) || a.name.localeCompare(b.name, "ko"));
  const list = [...days.values()].sort((a, b) => a.date.localeCompare(b.date));
  const weeks: (CalendarDay | null)[][] = [];
  if (list.length === 0 || !first) return { month: input.month, weeks, peopleCount: 0 };
  let week: (CalendarDay | null)[] = Array.from({ length: list[0].dow }, () => null);
  for (const d of list) {
    week.push(d);
    if (week.length === 7) {
      weeks.push(week);
      week = [];
    }
  }
  if (week.length) {
    while (week.length < 7) week.push(null);
    weeks.push(week);
  }
  return { month: input.month, weeks, peopleCount: everyone.size };
}
