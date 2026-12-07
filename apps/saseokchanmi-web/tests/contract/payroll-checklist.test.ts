import { describe, expect, it } from "vitest";
import { payrollChecklist, type CheckFacts } from "@/lib/contract/payroll-checklist";

const f = (over: Partial<CheckFacts> & { id: string }): CheckFacts => ({ name: over.id, status: "draft", blocking: 0, absent: 0, payDate: "", paidOn: "", noPayDay: false, belowMinWage: false, ...over });
const ctx = { month: "2026-10", thisMonth: "2026-11", today: "2026-11-20" };
const levels = (list: CheckFacts[], c = ctx) => payrollChecklist(list, c).map((i) => i.level);

describe("이번 달 확인할 것", () => {
  it("직원이 없으면 아무것도 보여 주지 않는다", () => {
    expect(payrollChecklist([], ctx)).toEqual([]);
  });
  it("퇴근 기록 누락은 '꼭 확인'이고 맨 앞에 온다", () => {
    const r = payrollChecklist([f({ id: "a", name: "홍길동", blocking: 2 }), f({ id: "b", name: "김철수" })], ctx);
    expect(r[0]).toMatchObject({ level: "must", people: [{ id: "a", name: "홍길동" }] });
    expect(r.some((i) => i.level === "check" && i.people.some((p) => p.id === "b"))).toBe(true); // 확인 필요 없는 미확정 직원은 '확정하세요'
  });
  it("결근 후보는 직원·일수와 함께 휴무일 지정을 안내한다", () => {
    const r = payrollChecklist([f({ id: "a", name: "홍길동", absent: 3 })], ctx).find((i) => i.text.includes("기록이 없는 날"));
    expect(r?.text).toContain("홍길동 3일");
    expect(r?.text).toContain("휴무일 지정");
    expect(r?.level).toBe("check");
  });
  it("지난 달 미확정은 '확인', 이번 달 미확정은 '참고'(월이 끝난 뒤 확정), 시작 전인 달은 참고만", () => {
    expect(levels([f({ id: "a" })])).toEqual(["check"]);
    expect(levels([f({ id: "a" })], { ...ctx, month: "2026-11" })).toEqual(["info"]);
    expect(payrollChecklist([f({ id: "a" })], { ...ctx, month: "2027-01" })).toEqual([{ level: "info", text: expect.stringContaining("시작하지 않은"), people: [] }]);
  });
  it("지급 예정일이 지났는데 지급 표시가 없으면 '꼭 확인', 아직이면 '참고'", () => {
    const late = payrollChecklist([f({ id: "a", status: "confirmed", payDate: "2026-11-10" })], ctx);
    expect(late).toMatchObject([{ level: "must", people: [{ id: "a" }] }]);
    const soon = payrollChecklist([f({ id: "a", status: "confirmed", payDate: "2026-11-25" })], ctx);
    expect(soon).toMatchObject([{ level: "info" }]);
  });
  it("모두 확정하고 지급까지 마치면 '완료' 한 줄", () => {
    const r = payrollChecklist([f({ id: "a", status: "confirmed", payDate: "2026-11-10", paidOn: "2026-11-10" }), f({ id: "b", status: "confirmed", payDate: "2026-11-10", paidOn: "2026-11-11" })], ctx);
    expect(r).toEqual([{ level: "ok", text: expect.stringContaining("모두 확정하고 지급"), people: [] }]);
  });
  it("급여일 없는 미확정·최저시급 미달 직원을 알려 준다", () => {
    const r = payrollChecklist([f({ id: "a", name: "박민수", noPayDay: true }), f({ id: "b", name: "이영희", belowMinWage: true })], ctx);
    expect(r.find((i) => i.text.includes("급여일이 없어"))?.people).toEqual([{ id: "a", name: "박민수" }]);
    expect(r.find((i) => i.text.includes("최저시급"))?.people).toEqual([{ id: "b", name: "이영희" }]);
  });
  it("중요한 순서(꼭 확인 → 확인 → 참고 → 완료)로 정렬한다", () => {
    const r = payrollChecklist([f({ id: "a", blocking: 1 }), f({ id: "b", status: "confirmed", payDate: "2026-11-25" }), f({ id: "c", status: "confirmed", payDate: "2026-11-01" }), f({ id: "d", absent: 1 })], ctx);
    const order = r.map((i) => i.level);
    expect(order).toEqual([...order].sort((x, y) => ["must", "check", "info", "ok"].indexOf(x) - ["must", "check", "info", "ok"].indexOf(y)));
    expect(order[0]).toBe("must");
  });
  it("계약 종료일이 이 달이고 근속 1년 이상이면 퇴직금 안내(확인), 1년 미만이면 대상 아님(참고)", () => {
    const yes = payrollChecklist([f({ id: "a", name: "홍길동", status: "confirmed", payDate: "2026-11-25", leaving: { lastDay: "2026-10-31", tenureDays: 669 } })], ctx).find((i) => i.text.includes("퇴직금"));
    expect(yes).toMatchObject({ level: "check", people: [{ id: "a" }] });
    expect(yes?.text).toContain("10월 31일");
    expect(yes?.text).toContain("14일 이내");
    const no = payrollChecklist([f({ id: "a", status: "confirmed", payDate: "2026-11-25", leaving: { lastDay: "2026-10-31", tenureDays: 200 } })], ctx).find((i) => i.text.includes("퇴직금"));
    expect(no).toMatchObject({ level: "info" });
    expect(no?.text).toContain("대상이 아닙니다");
  });
});

