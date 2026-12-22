import { describe, expect, it } from "vitest";
import { buildConfig } from "@/lib/contract";
import { buildCalendar } from "@/lib/contract/clock-calendar";
import type { SheetConfig, SheetEvent } from "@/lib/contract/clock-sheet";
import type { SummaryInput } from "@/lib/contract/clock-summary";

const k = (s: string) => new Date(`${s}:00+09:00`).toISOString();
let n = 0;
const ev = (kind: "in" | "out", at: string): SheetEvent => ({ id: `e${++n}`, kind, at: k(at), source: "device", note: "" });
const cfg = (): SheetConfig => {
  const c = buildConfig(null, { type: "hourly", wage: "12000" });
  return { type: c.type, wageType: c.wageType, wage: c.wage, start: c.start, useSched: c.useSched, sched: c.sched, workS: c.workS, workE: c.workE, brkS: c.brkS, brkE: c.brkE, days: c.days };
};
const emp = (id: string, name: string, events: SheetEvent[]): SummaryInput => ({ id, name, config: cfg(), events });

describe("월간 출퇴근 달력", () => {
  // 2026-12-01은 화요일 → 첫 주의 월요일 칸은 비어 있다.
  const input = {
    month: "2026-12",
    deductBreak: false,
    employees: [
      emp("a", "나직원", [ev("in", "2026-12-03T10:00"), ev("out", "2026-12-03T15:00"), ev("in", "2026-12-04T10:00")]),
      emp("b", "가직원", [ev("in", "2026-12-03T09:00"), ev("out", "2026-12-03T13:30")]),
    ],
  };

  it("월요일부터 시작하는 주 단위로 채우고 이 달이 아닌 칸은 비운다", () => {
    const c = buildCalendar(input);
    expect(c.weeks[0][0]).toBeNull();
    expect(c.weeks[0][1]?.date).toBe("2026-12-01");
    expect(c.weeks.every((w) => w.length === 7)).toBe(true);
    const all = c.weeks.flat().filter(Boolean);
    expect(all).toHaveLength(31);
    expect(c.weeks.at(-1)?.at(-1)).toBeNull(); // 12/31(목) 뒤는 빈 칸
  });

  it("그 날 일한 직원을 출근 시각순으로 모으고 근무시간을 합친다", () => {
    const d = buildCalendar(input).weeks.flat().find((x) => x?.date === "2026-12-03")!;
    expect(d.people.map((p) => p.name)).toEqual(["가직원", "나직원"]);
    expect(d.people[0].shifts[0]).toMatchObject({ inTime: "09:00", outTime: "13:30", workedMin: 270 });
    expect(d.workedMin).toBe(270 + 300);
  });

  it("정정에 쓸 기록 id와 날짜를 담는다(퇴근이 없으면 퇴근 id는 null)", () => {
    const days = buildCalendar(input).weeks.flat();
    const done = days.find((x) => x?.date === "2026-12-03")!.people.find((p) => p.name === "나직원")!.shifts[0];
    expect(done.inId).toMatch(/^e\d+$/);
    expect(done.outId).toMatch(/^e\d+$/);
    expect(done).toMatchObject({ inDate: "2026-12-03", outDate: "2026-12-03" });
    const open = days.find((x) => x?.date === "2026-12-04")!.people[0].shifts[0];
    expect(open.outId).toBeNull();
    expect(open.outDate).toBeNull();
  });

  it("퇴근 기록이 없는 근무는 표시하고 센다", () => {
    const d = buildCalendar(input).weeks.flat().find((x) => x?.date === "2026-12-04")!;
    expect(d.people[0].open).toBe(true);
    expect(d.people[0].shifts[0].outTime).toBeNull();
    expect(d.openCount).toBe(1);
  });

  it("기록이 없는 날은 빈 날로 남고, 이 달에 일한 직원 수를 센다", () => {
    const c = buildCalendar(input);
    const d = c.weeks.flat().find((x) => x?.date === "2026-12-10")!;
    expect(d.people).toEqual([]);
    expect(c.peopleCount).toBe(2);
  });

  it("직원이 없어도 달력은 만들어진다", () => {
    const c = buildCalendar({ month: "2026-12", employees: [], deductBreak: false });
    expect(c.peopleCount).toBe(0);
    expect(c.weeks).toEqual([]);
  });
});
