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
const emp = (id: string, name: string, events: SheetEvent[], overrides?: SheetConfig["overrides"]): SummaryInput => ({ id, name, config: { ...cfg(), overrides }, events });

describe("월간 출퇴근 달력", () => {
  // 2026-12-01은 화요일 → 첫 주의 월요일 칸은 비어 있다.
  const input = {
    month: "2026-12",
    deductBreak: false,
    today: "2026-12-22",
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
    const c = buildCalendar({ month: "2026-12", employees: [], deductBreak: false, today: "2026-12-22" });
    expect(c.peopleCount).toBe(0);
    expect(c.weeks).toEqual([]);
  });

  describe("근무 예정·휴무·미출근", () => {
    // 주간 근무표 설정(override)으로 날짜별 약정을 정한다.
    const sched = {
      "2026-12-07": { t: "off" as const },
      "2026-12-08": { t: "work" as const, s: "10:00", e: "15:00" }, // 지난 날, 기록 없음 → 미출근
      "2026-12-09": { t: "work" as const, s: "10:00", e: "15:00" }, // 지난 날, 출근함
      "2026-12-22": { t: "work" as const, s: "10:00", e: "15:00" }, // 오늘, 아직 기록 없음 → 예정
      "2026-12-28": { t: "work" as const, s: "11:00", e: "16:00" }, // 앞날 → 예정
    };
    const withSched = buildCalendar({
      month: "2026-12",
      deductBreak: false,
      today: "2026-12-22",
      employees: [emp("a", "가직원", [ev("in", "2026-12-09T10:00"), ev("out", "2026-12-09T15:00")], sched)],
    });
    const day = (d: string) => withSched.weeks.flat().find((x) => x?.date === d)!;

    it("휴무는 쉬는 날로 모은다", () => {
      expect(day("2026-12-07").off.map((p) => p.name)).toEqual(["가직원"]);
      expect(day("2026-12-07").off[0].text).toBe("휴무");
    });

    it("지난 날 근무 예정인데 기록이 없으면 미출근, 출근했으면 근무로 센다", () => {
      expect(day("2026-12-08").absent).toEqual([{ id: "a", name: "가직원", text: "10:00~15:00" }]);
      expect(day("2026-12-08").planned).toEqual([]);
      expect(day("2026-12-09").absent).toEqual([]);
      expect(day("2026-12-09").people).toHaveLength(1);
    });

    it("오늘과 앞날은 미출근이 아니라 근무 예정이다", () => {
      expect(day("2026-12-22").planned.map((p) => p.text)).toEqual(["10:00~15:00"]);
      expect(day("2026-12-22").absent).toEqual([]);
      expect(day("2026-12-28").planned[0].text).toBe("11:00~16:00");
    });

    it("약정이 없는 날은 어디에도 들어가지 않는다", () => {
      const d = day("2026-12-10");
      expect([d.planned, d.absent, d.off, d.people].map((l) => l.length)).toEqual([0, 0, 0, 0]);
    });
  });
});
