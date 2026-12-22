import { schedOf } from "../calc";
import { contractDayText, kst } from "../clock-sheet";
import { monthOfDate } from "../month-lock";
import { addDays, isHm, isYmd, mondayOf, MAX_PRESETS, parseWeekInput, sameShift, weekDates, type ShiftPreset } from "../weekly";
import { sheetConfigOf } from "./clock";
import { lockedResponse } from "./month-lock-guard";
import type { ContractStore } from "./store";
import { isOwnerSigned } from "./status";

export type ScheduleResult = { status: number; body: Record<string, unknown> };

/** 근무 시간대 후보: 사장님이 추가한 것 → 이 주에 쓴 것 → 직원 계약서에 적힌 근무 시간 순으로 모은다(같은 것은 한 번만). */
function presetsOf(saved: ShiftPreset[], used: ShiftPreset[], contract: ShiftPreset[]): ShiftPreset[] {
  const out: ShiftPreset[] = [];
  for (const p of [...saved, ...used, ...[...contract].sort((a, b) => a.s.localeCompare(b.s) || a.e.localeCompare(b.e))]) if (!out.some((x) => sameShift(x, p))) out.push(p);
  return out.slice(0, MAX_PRESETS);
}

/** 주간 근무표 화면에 필요한 데이터: 그 주, 확정된 직원(계약서 요일별 근무 문구 포함), 저장된 칸, 근무 시간대 후보. */
export async function scheduleView(store: ContractStore, weekInput: unknown, now: Date = new Date()): Promise<ScheduleResult> {
  const week = mondayOf(isYmd(weekInput) ? weekInput : kst(now.toISOString()).date);
  const [rec, subs] = await Promise.all([store.getWeek(week), store.listSubmissions()]);
  const confirmed = subs.filter(isOwnerSigned).sort((a, b) => a.name.localeCompare(b.name, "ko"));
  const ids = new Set(confirmed.map((s) => s.id));
  const employees = confirmed.map((s) => {
    const cfg = sheetConfigOf(s.configSnapshot);
    return { id: s.id, name: s.name, contract: [0, 1, 2, 3, 4, 5, 6].map((d) => contractDayText(cfg, d)) };
  });
  const cells = Object.fromEntries(Object.entries(rec.cells).filter(([id]) => ids.has(id)));
  const used: ShiftPreset[] = [];
  for (const byDate of Object.values(cells)) for (const c of Object.values(byDate)) if (c.t === "work") used.push({ s: c.s, e: c.e });
  const contract: ShiftPreset[] = [];
  for (const s of confirmed) {
    if (!s.configSnapshot.useSched) continue;
    for (const x of schedOf(s.configSnapshot)) if (x.t === "work" && isHm(x.s) && isHm(x.e)) contract.push({ s: x.s, e: x.e });
  }
  return {
    status: 200,
    body: { ok: true, week, dates: weekDates(week), prevWeek: addDays(week, -7), nextWeek: addDays(week, 7), employees, cells, presets: presetsOf(rec.presets, used, contract), updatedAt: rec.updatedAt },
  };
}

/** 한 주의 근무표를 저장한다(그 주 기록 전체를 바꾼다). */
export async function saveSchedule(store: ContractStore, input: unknown, now: Date = new Date()): Promise<ScheduleResult> {
  const subs = await store.listSubmissions();
  const ids = new Set(subs.filter(isOwnerSigned).map((s) => s.id));
  const parsed = parseWeekInput(input, ids, now.toISOString());
  if (!parsed.ok) return { status: 400, body: { ok: false, error: parsed.error } };
  // 마감된 달에 속한 날의 칸이 바뀌면 거부한다(마감되지 않은 날만 바뀌는 저장은 그대로 허용).
  const before = await store.getWeek(parsed.value.week);
  const changed = new Set<string>();
  for (const id of new Set([...Object.keys(before.cells), ...Object.keys(parsed.value.cells)])) {
    for (const date of weekDates(parsed.value.week)) {
      if (JSON.stringify(before.cells[id]?.[date] ?? null) !== JSON.stringify(parsed.value.cells[id]?.[date] ?? null)) changed.add(monthOfDate(date));
    }
  }
  const locked = await lockedResponse(store, [...changed]);
  if (locked) return locked;
  await store.putWeek(parsed.value);
  return scheduleView(store, parsed.value.week, now);
}
