/**
 * 주간 근무표 (순수 함수, 서버·클라이언트 공용).
 * 계약서의 "요일별 근무표"는 매주 같은 패턴이다. 이 주만 다르게 짜야 할 때 사장님이 주 단위로 직원별·날짜별 근무(시작~종료) 또는 휴무를 넣는다.
 * 주간 근무표가 있는 날은 그 값이 계약서 근무표보다 우선하고, 없는 날은 계약서 기준을 그대로 쓴다.
 * 주는 월요일부터 일요일까지이며 날짜는 모두 한국 시간 기준 "YYYY-MM-DD"다.
 */

export type DayCell = { t: "work"; s: string; e: string } | { t: "off" };
/** 직원 id → (날짜 → 그날 근무표). 미지정인 날은 키가 없다. */
export type WeekCells = Record<string, Record<string, DayCell>>;
export interface ShiftPreset {
  s: string;
  e: string;
}
export interface WeekRecord {
  /** 그 주 월요일 */
  week: string;
  cells: WeekCells;
  /** 사장님이 직접 추가한 근무 시간대 */
  presets: ShiftPreset[];
  updatedAt: string;
}

const DAY_MS = 24 * 60 * 60 * 1000;
export const isYmd = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;
export const isHm = (s: unknown): s is string => typeof s === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
const minOf = (t: string): number => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
const utc = (ymd: string): number => Date.parse(`${ymd}T00:00:00Z`);
const ymdOf = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

export const addDays = (ymd: string, n: number): string => ymdOf(utc(ymd) + n * DAY_MS);
/** 그 날짜가 속한 주의 월요일. */
export function mondayOf(ymd: string): string {
  const dow = (new Date(`${ymd}T00:00:00Z`).getUTCDay() + 6) % 7; // 월=0
  return addDays(ymd, -dow);
}
/** 월요일부터 일요일까지 7일. */
export const weekDates = (monday: string): string[] => Array.from({ length: 7 }, (_, i) => addDays(monday, i));
/** 그 달의 날짜 범위와 겹치는 모든 주의 월요일(오름차순). `month`는 "YYYY-MM". */
export function weeksCovering(month: string): string[] {
  const first = `${month}-01`;
  const next = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 1)).toISOString().slice(0, 10);
  const out: string[] = [];
  for (let m = mondayOf(first); m < next; m = addDays(m, 7)) out.push(m);
  return out;
}

export const sameShift = (a: ShiftPreset, b: ShiftPreset): boolean => a.s === b.s && a.e === b.e;
export const shiftText = (c: DayCell): string => (c.t === "off" ? "휴무" : `${c.s}~${c.e}`);

/** 사용자 입력 한 칸을 검증한다. 형식이 틀리면 null. 근무는 시작이 종료보다 빨라야 한다(자정을 넘기는 근무는 지원하지 않는다). */
export function normalizeCell(v: unknown): DayCell | null {
  if (typeof v !== "object" || v === null) return null;
  const o = v as Record<string, unknown>;
  if (o.t === "off") return { t: "off" };
  if (o.t === "work" && isHm(o.s) && isHm(o.e) && minOf(o.s) < minOf(o.e)) return { t: "work", s: o.s, e: o.e };
  return null;
}

export function normalizePreset(v: unknown): ShiftPreset | null {
  const c = normalizeCell(typeof v === "object" && v !== null ? { t: "work", ...(v as object) } : null);
  return c && c.t === "work" ? { s: c.s, e: c.e } : null;
}

export const MAX_PRESETS = 12;

/**
 * 저장 요청을 검증해 그 주의 기록으로 만든다.
 * `employeeIds`에 없는 직원, 그 주가 아닌 날짜, 형식이 틀린 칸이 있으면 오류 문장을 돌려준다.
 */
export function parseWeekInput(input: unknown, employeeIds: ReadonlySet<string>, now: string): { ok: true; value: WeekRecord } | { ok: false; error: string } {
  const b = typeof input === "object" && input !== null ? (input as Record<string, unknown>) : {};
  if (!isYmd(b.week)) return { ok: false, error: "주 시작 날짜가 올바르지 않습니다." };
  const week = mondayOf(b.week);
  const dates = new Set(weekDates(week));
  const cells: WeekCells = {};
  const raw = typeof b.cells === "object" && b.cells !== null ? (b.cells as Record<string, unknown>) : null;
  if (!raw) return { ok: false, error: "근무표 내용이 올바르지 않습니다." };
  for (const [id, days] of Object.entries(raw)) {
    if (!employeeIds.has(id)) return { ok: false, error: "확정된 계약이 없는 직원이 들어 있습니다." };
    if (typeof days !== "object" || days === null) return { ok: false, error: "근무표 내용이 올바르지 않습니다." };
    const out: Record<string, DayCell> = {};
    for (const [date, cell] of Object.entries(days as Record<string, unknown>)) {
      if (!dates.has(date)) return { ok: false, error: "이 주가 아닌 날짜가 들어 있습니다." };
      const c = normalizeCell(cell);
      if (!c) return { ok: false, error: `${date}의 근무 시간이 올바르지 않습니다. 시작이 종료보다 빨라야 합니다.` };
      out[date] = c;
    }
    if (Object.keys(out).length) cells[id] = out;
  }
  const presets: ShiftPreset[] = [];
  for (const p of Array.isArray(b.presets) ? b.presets : []) {
    const n = normalizePreset(p);
    if (n && !presets.some((x) => sameShift(x, n))) presets.push(n);
  }
  return { ok: true, value: { week, cells, presets: presets.slice(0, MAX_PRESETS), updatedAt: now } };
}

/** 저장된 값(오래된 파일·DB)을 안전한 모양으로 바로잡는다. */
export function normalizeWeek(v: unknown, week: string): WeekRecord {
  const o = typeof v === "object" && v !== null ? (v as Record<string, unknown>) : {};
  const cells: WeekCells = {};
  if (typeof o.cells === "object" && o.cells !== null) {
    for (const [id, days] of Object.entries(o.cells as Record<string, unknown>)) {
      if (typeof days !== "object" || days === null) continue;
      const out: Record<string, DayCell> = {};
      for (const [date, cell] of Object.entries(days as Record<string, unknown>)) {
        const c = isYmd(date) ? normalizeCell(cell) : null;
        if (c) out[date] = c;
      }
      if (Object.keys(out).length) cells[id] = out;
    }
  }
  const presets: ShiftPreset[] = [];
  for (const p of Array.isArray(o.presets) ? o.presets : []) {
    const n = normalizePreset(p);
    if (n && !presets.some((x) => sameShift(x, n))) presets.push(n);
  }
  return { week, cells, presets, updatedAt: typeof o.updatedAt === "string" ? o.updatedAt : "" };
}

/** 저번 주 칸을 이번 주로 옮긴다(요일은 그대로, 날짜만 7일 뒤로). */
export function shiftCells(cells: WeekCells, days: number): WeekCells {
  const out: WeekCells = {};
  for (const [id, byDate] of Object.entries(cells)) {
    out[id] = Object.fromEntries(Object.entries(byDate).map(([d, c]) => [addDays(d, days), c]));
  }
  return out;
}

/** 여러 주의 기록에서 한 직원의 날짜별 근무표를 모은다. */
export function overridesOf(weeks: readonly WeekRecord[], submissionId: string): Record<string, DayCell> {
  const out: Record<string, DayCell> = {};
  for (const w of weeks) Object.assign(out, w.cells[submissionId] ?? {});
  return out;
}
