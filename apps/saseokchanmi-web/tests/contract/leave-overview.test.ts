import { describe, expect, it } from "vitest";
import { absenceConfirmText, absenceDateVar, leaveOverviewOf } from "@/lib/contract/leave-overview";
import type { AbsenceDay } from "@/lib/contract/payroll";
import type { SchedDay } from "@/lib/contract/types";

const work: SchedDay = { t: "work", s: "09:00", e: "18:00", bs: "12:00", be: "13:00" };
const off: SchedDay = { t: "off", s: "", e: "", bs: "", be: "" };
const week: SchedDay = { t: "week", s: "", e: "", bs: "", be: "" };
// 월~토 근무, 일요일 주휴
const sched: SchedDay[] = [work, work, work, work, work, work, week];
// 월 휴무(off), 일 주휴
const sched2: SchedDay[] = [off, work, work, work, work, work, week];

const day = (date: string, over: Partial<AbsenceDay> = {}): AbsenceDay => ({ date, min: 480, leave: false, ...over });

describe("직원별 휴무·결근 확인", () => {
  it("계약서 근무표에서 매주 쉬는 요일과 일하는 요일을 구한다", () => {
    const r = leaveOverviewOf({ useSched: true, sched, wageType: "월급" }, [], []);
    expect(r.weekOff).toEqual(["일"]);
    expect(r.workDays).toEqual(["월", "화", "수", "목", "금", "토"]);
  });
  it("주휴일뿐 아니라 일반 휴무(off) 요일도 쉬는 요일로 본다", () => {
    expect(leaveOverviewOf({ useSched: true, sched: sched2, wageType: "월급" }, [], []).weekOff).toEqual(["월", "일"]);
  });
  it("지정한 휴무일은 날짜순으로 정렬해 돌려준다", () => {
    expect(leaveOverviewOf({ useSched: true, sched, wageType: "월급" }, ["2026-12-20", "2026-12-03"], []).registered).toEqual(["2026-12-03", "2026-12-20"]);
  });
  it("결근 후보는 휴무로 지정되거나 합의된 날을 뺀 날만 센다", () => {
    const r = leaveOverviewOf({ useSched: true, sched, wageType: "월급" }, ["2026-12-03"], [day("2026-12-03", { leave: true, registered: true }), day("2026-12-08", { leave: true }), day("2026-12-09"), day("2026-12-10")]);
    expect(r.absent).toEqual(["2026-12-09", "2026-12-10"]);
  });
  it("이상한 기록이 남은 결근 후보는 따로 표시한다", () => {
    const r = leaveOverviewOf({ useSched: true, sched, wageType: "월급" }, [], [day("2026-12-09"), day("2026-12-10", { suspect: "출근 기록 없는 퇴근(18:05)이 있습니다." }), day("2026-12-11", { suspect: "x", leave: true })]);
    expect(r.absent).toEqual(["2026-12-09", "2026-12-10"]);
    expect(r.suspect).toEqual(["2026-12-10"]);
  });
  it("근무표가 없으면 쉬는 요일도 결근도 찾지 않는다", () => {
    const r = leaveOverviewOf({ useSched: false, sched, wageType: "월급" }, [], undefined);
    expect(r).toMatchObject({ hasSched: false, weekOff: [], workDays: [], absent: [] });
  });
  it("시급제는 monthly가 false다", () => {
    expect(leaveOverviewOf({ useSched: true, sched, wageType: "시급" }, [], []).monthly).toBe(false);
  });
  it("공제 예상 금액은 반올림한 양수로, 음수는 0으로 둔다", () => {
    expect(leaveOverviewOf({ useSched: true, sched, wageType: "월급" }, [], [], 12345.6).deduction).toBe(12346);
    expect(leaveOverviewOf({ useSched: true, sched, wageType: "월급" }, [], [], -5).deduction).toBe(0);
    expect(leaveOverviewOf({ useSched: true, sched, wageType: "월급" }, [], []).deduction).toBe(0);
  });
  it("직원 확인 문구에는 이름과 날짜만 넣는다", () => {
    expect(absenceConfirmText("홍길동", ["2026-12-09", "2026-12-10"])).toBe("[사색찬미] 홍길동님, 12/09, 12/10에 출근 기록이 없습니다. 출근하셨다면 알려 주세요. 휴무나 연차로 합의한 날이면 사장님께 말씀해 주세요.");
  });
  it("알림톡 날짜 변수는 40자 안에 들어가게 줄인다", () => {
    expect(absenceDateVar(["2026-12-09"])).toBe("12/09");
    expect(absenceDateVar(["2026-12-09", "2026-12-10"])).toBe("12/09, 12/10");
    const many = Array.from({ length: 12 }, (_, i) => `2026-12-${String(i + 1).padStart(2, "0")}`);
    const v = absenceDateVar(many);
    expect(v.length).toBeLessThanOrEqual(40);
    expect(v).toMatch(/ 외 \d+일$/);
    expect(absenceDateVar([])).toBe("");
  });
});
