import { beforeEach, describe, expect, it } from "vitest";
import { buildConfig } from "@/lib/contract";
import { buildSheet, contractDayText, type SheetConfig, type SheetEvent } from "@/lib/contract/clock-sheet";
import { lateOnDate } from "@/lib/contract/clock-late";
import { computePayroll, emptyInput, type PayrollConfig, type PayrollRates } from "@/lib/contract/payroll";
import { createMemoryStore } from "@/lib/contract/server/backends";
import { sheetData, todayLate } from "@/lib/contract/server/clock";
import { saveSchedule, scheduleView } from "@/lib/contract/server/schedule";
import { setStoreForTests } from "@/lib/contract/server/select";
import type { ContractStore, SubmissionRecord } from "@/lib/contract/server/store";
import { addDays, mondayOf, normalizeCell, overridesOf, parseWeekInput, shiftCells, weekDates, weeksCovering, type DayCell, type WeekRecord } from "@/lib/contract/weekly";
import { POST as login } from "@/app/api/admin/login/route";
import { GET as scheduleGet, PUT as schedulePut } from "@/app/api/admin/clock/schedule/route";

const PNG = "data:image/png;base64," + "iVBORw0KGgo".repeat(30);
const k = (s: string) => new Date(`${s}:00+09:00`).toISOString();
let n = 0;
const ev = (kind: "in" | "out", at: string): SheetEvent => ({ id: `e${++n}`, kind, at: k(at), source: "device", note: "" });
const work = (s: string, e: string): DayCell => ({ t: "work", s, e });

/** 월~금 10:00~14:00(휴게 없음), 근로 개시 2026-11-02 */
const weekdays = () => {
  const base = buildConfig(null, { type: "hourly", wage: "12000", useSched: true, start: "2026-11-02" });
  return buildConfig(null, { type: "hourly", wage: "12000", useSched: true, start: "2026-11-02", holiday: "separate", sched: base.sched.map((d, i) => (i < 5 ? { ...d, t: "work" as const, s: "10:00", e: "14:00", bs: "", be: "" } : { ...d, t: "off" as const })) });
};
const sheetCfg = (c: ReturnType<typeof weekdays>, overrides?: Record<string, DayCell>): SheetConfig => ({ type: c.type, wageType: c.wageType, wage: c.wage, start: c.start, useSched: c.useSched, sched: c.sched, workS: c.workS, workE: c.workE, brkS: c.brkS, brkE: c.brkE, days: c.days, ...(overrides ? { overrides } : {}) });

describe("주 계산", () => {
  it("월요일·7일·달에 걸친 주를 구한다", () => {
    expect(mondayOf("2026-12-22")).toBe("2026-12-21"); // 화요일
    expect(mondayOf("2026-12-21")).toBe("2026-12-21");
    expect(mondayOf("2026-12-27")).toBe("2026-12-21"); // 일요일
    expect(weekDates("2026-12-21")).toEqual(["2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24", "2026-12-25", "2026-12-26", "2026-12-27"]);
    expect(addDays("2026-12-28", 7)).toBe("2027-01-04");
    expect(weeksCovering("2026-12")).toEqual(["2026-11-30", "2026-12-07", "2026-12-14", "2026-12-21", "2026-12-28"]);
    expect(weeksCovering("2026-11")).toEqual(["2026-10-26", "2026-11-02", "2026-11-09", "2026-11-16", "2026-11-23", "2026-11-30"]);
  });
});

describe("근무 칸·저장 요청 검증", () => {
  it("근무는 시작이 종료보다 빨라야 하고 형식이 맞아야 한다", () => {
    expect(normalizeCell({ t: "off" })).toEqual({ t: "off" });
    expect(normalizeCell({ t: "work", s: "09:30", e: "18:00" })).toEqual(work("09:30", "18:00"));
    for (const bad of [null, "x", { t: "work", s: "18:00", e: "09:30" }, { t: "work", s: "09:30", e: "09:30" }, { t: "work", s: "9:30", e: "18:00" }, { t: "work", s: "24:00", e: "25:00" }, { t: "rest" }]) expect(normalizeCell(bad)).toBeNull();
  });

  const ids = new Set(["a", "b"]);
  const input = (cells: unknown, week = "2026-12-23") => ({ week, cells, presets: [{ s: "12:00", e: "20:00" }, { s: "12:00", e: "20:00" }, { s: "bad", e: "20:00" }] });

  it("임의 날짜를 주어도 그 주 월요일로 저장하고, 중복·잘못된 시간대 후보는 걸러낸다", () => {
    const r = parseWeekInput(input({ a: { "2026-12-21": work("09:30", "18:00"), "2026-12-27": { t: "off" } }, b: {} }), ids, "now");
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.week).toBe("2026-12-21");
      expect(r.value.cells).toEqual({ a: { "2026-12-21": work("09:30", "18:00"), "2026-12-27": { t: "off" } } }); // 빈 직원은 저장하지 않는다
      expect(r.value.presets).toEqual([{ s: "12:00", e: "20:00" }]);
    }
  });

  it("없는 직원·그 주가 아닌 날짜·잘못된 근무 시간은 거부한다", () => {
    expect(parseWeekInput(input({ zzz: {} }), ids, "now")).toMatchObject({ ok: false });
    expect(parseWeekInput(input({ a: { "2026-12-28": { t: "off" } } }), ids, "now")).toMatchObject({ ok: false });
    expect(parseWeekInput(input({ a: { "2026-12-21": work("18:00", "09:00") } }), ids, "now")).toMatchObject({ ok: false });
    expect(parseWeekInput({ week: "bad", cells: {} }, ids, "now")).toMatchObject({ ok: false });
    expect(parseWeekInput({ week: "2026-12-21" }, ids, "now")).toMatchObject({ ok: false });
  });

  it("지난주 칸을 7일 뒤로 옮기고, 여러 주에서 직원별 날짜별 근무를 모은다", () => {
    const cells = { a: { "2026-12-14": work("09:30", "18:00"), "2026-12-20": { t: "off" as const } } };
    expect(shiftCells(cells, 7)).toEqual({ a: { "2026-12-21": work("09:30", "18:00"), "2026-12-27": { t: "off" } } });
    const w = (week: string, c: Record<string, Record<string, DayCell>>): WeekRecord => ({ week, cells: c, presets: [], updatedAt: "" });
    expect(overridesOf([w("2026-12-14", cells), w("2026-12-21", { a: { "2026-12-21": { t: "off" } }, b: { "2026-12-22": { t: "off" } } })], "a")).toEqual({ "2026-12-14": work("09:30", "18:00"), "2026-12-20": { t: "off" }, "2026-12-21": { t: "off" } });
  });
});

describe("기록부에 반영", () => {
  const c = weekdays();
  const sheetOf = (overrides: Record<string, DayCell> | undefined, events: SheetEvent[], deductBreak = false) => buildSheet({ month: "2026-11", events, config: sheetCfg(c, overrides), deductBreak });
  const row = (s: ReturnType<typeof sheetOf>, date: string) => s.rows.find((r) => r.date === date)!;

  it("계약서 기준 문구를 보여 준다(주간 근무표 화면의 '미지정' 칸 참고용)", () => {
    expect(contractDayText(sheetCfg(c), 0)).toBe("10:00~14:00");
    expect(contractDayText(sheetCfg(c), 5)).toBe("-");
  });

  it("주간 근무표로 정한 날은 계약서보다 우선해 약정 시각·시간이 바뀌고, 지각도 그 시작 시각 기준이다", () => {
    const events = [ev("in", "2026-11-04T12:10"), ev("out", "2026-11-04T18:00")]; // 수요일
    const base = sheetOf(undefined, events);
    expect(row(base, "2026-11-04").lateMin).toBe(130); // 계약 10:00 기준
    const o = sheetOf({ "2026-11-04": work("12:00", "18:00") }, events);
    const r = row(o, "2026-11-04");
    expect(r).toMatchObject({ scheduledText: "12:00~18:00", scheduledMin: 360, lateMin: 10, fromWeekly: true });
    expect(row(o, "2026-11-05")).toMatchObject({ scheduledText: "10:00~14:00", fromWeekly: false }); // 다른 날은 계약서 그대로
    expect(o.totals.scheduledMin).toBe(base.totals.scheduledMin! - 240 + 360);
  });

  it("휴무로 정한 날은 약정이 없고 지각이 아니며, 일한 날은 약정 없는 근무로 남는다", () => {
    const o = sheetOf({ "2026-11-04": { t: "off" } }, [ev("in", "2026-11-04T10:30"), ev("out", "2026-11-04T14:00")]);
    expect(row(o, "2026-11-04")).toMatchObject({ scheduledText: "휴무", scheduledMin: 0, lateMin: 0, fromWeekly: true });
    expect(o.totals.lateCount).toBe(0);
  });

  it("개시일 전 날짜의 주간 근무표는 무시하고, 요일별 근무표가 없는 계약도 주간 근무표를 따른다", () => {
    expect(row(sheetOf({ "2026-11-01": work("09:00", "12:00") }, []), "2026-11-01")).toMatchObject({ scheduledText: "-", fromWeekly: false });
    const plain = buildConfig(null, { type: "hourly", wage: "12000", brkS: "", brkE: "" });
    const s = buildSheet({ month: "2026-11", events: [ev("in", "2026-11-04T09:20"), ev("out", "2026-11-04T12:00")], config: { ...sheetCfg(plain as never), overrides: { "2026-11-04": work("09:00", "12:00") } } as SheetConfig, deductBreak: false });
    expect(row(s, "2026-11-04")).toMatchObject({ scheduledMin: 180, lateMin: 20, fromWeekly: true });
    expect(s.totals.scheduledMin).toBe(180);
  });

  it("주간 근무표로 정한 근무일의 휴게시간은 계약서 근무일의 휴게시간을 따른다", () => {
    const base = buildConfig(null, { type: "hourly", wage: "12000", useSched: true, start: "2026-11-02" });
    const withBreak = { ...weekdays(), sched: base.sched.map((d, i) => (i < 5 ? { ...d, t: "work" as const, s: "10:00", e: "18:00", bs: "13:00", be: "14:00" } : { ...d, t: "off" as const })) };
    const cfgB = sheetCfg(withBreak as never, { "2026-11-07": work("10:00", "16:00"), "2026-11-03": work("10:00", "16:00") }); // 토요일(계약 휴무), 화요일
    const s = buildSheet({ month: "2026-11", events: [ev("in", "2026-11-07T10:00"), ev("out", "2026-11-07T16:00"), ev("in", "2026-11-03T10:00"), ev("out", "2026-11-03T16:00")], config: cfgB, deductBreak: true });
    expect(row(s, "2026-11-03").scheduledMin).toBe(300); // 6시간 - 휴게 1시간
    expect(row(s, "2026-11-07").scheduledMin).toBe(300); // 계약 휴무 요일은 가장 긴 휴게시간(1시간)을 쓴다
    expect(row(s, "2026-11-07").workedMin).toBe(300);
  });
});

describe("지각·급여에 반영", () => {
  it("오늘 지각은 주간 근무표의 시작 시각을 기준으로 한다", () => {
    const c = sheetCfg(weekdays(), { "2026-11-04": work("12:00", "18:00") });
    expect(lateOnDate("2026-11-04", [{ id: "a", name: "가", config: c, events: [ev("in", "2026-11-04T12:03")] }])).toEqual([]);
    expect(lateOnDate("2026-11-04", [{ id: "a", name: "가", config: c, events: [ev("in", "2026-11-04T12:20")] }]).map((l) => l.lateMin)).toEqual([20]);
  });

  const payCfg = (overrides?: Record<string, DayCell>): PayrollConfig => {
    const c = weekdays();
    return { ...sheetCfg(c, overrides), holiday: c.holiday, basePay: c.basePay, allow: c.allow, ins: c.ins, payDay: c.payDay };
  };
  const RATES: PayrollRates = { pension: 0, health: 0, ltc: 0, employment: 0, localTax: 0 };
  const weekExcept = (mon: string, skip: number[]) => [0, 1, 2, 3, 4].filter((i) => !skip.includes(i)).flatMap((i) => [ev("in", `${addDays(mon, i)}T10:00`), ev("out", `${addDays(mon, i)}T14:00`)]);
  const run = (config: PayrollConfig, events: SheetEvent[]) => computePayroll({ month: "2026-11", events, config, deductBreak: false, minWage: 0, rates: RATES, input: emptyInput() });

  it("주간 근무표에서 쉬기로 한 날에 출근하지 않아도 주휴수당을 받는다(소정근로일이 아니므로)", () => {
    const events = weekExcept("2026-11-02", [2]); // 수요일 11/4 결근
    expect(run(payCfg(), events).earnings.find((l) => l.key === "holiday")?.amount ?? 0).toBe(0);
    const s = run(payCfg({ "2026-11-04": { t: "off" } }), events);
    expect(s.earnings.find((l) => l.key === "holiday")?.amount).toBe(48000);
  });

  it("휴무로 정한 날은 결근 후보에서 빠진다", () => {
    const events = weekExcept("2026-11-02", [2]);
    const days = (s: ReturnType<typeof run>) => (s.absence?.days ?? []).map((d) => d.date);
    const mon = { ...payCfg(), type: "monthly" as const, wageType: "월급" as const, wage: "2500000" };
    expect(days(run(mon as PayrollConfig, events))).toContain("2026-11-04");
    expect(days(run({ ...mon, overrides: { "2026-11-04": { t: "off" } } } as PayrollConfig, events))).not.toContain("2026-11-04");
  });
});

describe("주간 근무표 저장소·API", () => {
  let store: ContractStore;
  const sub = (id: string, name: string, signed = true): SubmissionRecord => ({
    id, configToken: "tok-" + id, configSnapshot: weekdays(), name, phone: "010-1234-5678", address: "주소", sig: PNG, signedAt: "2026-10-01T09:00:00.000Z", insForm: null,
    ownerSig: signed ? PNG : null, countersignedAt: signed ? "2026-10-01T10:00:00.000Z" : null, editedAt: null,
  });
  const NOW = new Date(k("2026-11-04T12:00"));
  beforeEach(async () => {
    store = createMemoryStore();
    setStoreForTests(store);
    process.env.CONTRACT_ADMIN_PASSWORD = "correct-horse-battery";
    process.env.CONTRACT_SESSION_SECRET = "s".repeat(40);
    delete process.env.DATABASE_URL;
    await store.insertSubmission(sub("a", "홍길동"));
    await store.insertSubmission(sub("b", "김철수"));
    await store.insertSubmission(sub("c", "서명전", false));
  });

  it("저장하면 그 주 데이터로 돌아오고, 서명 전 직원은 목록에 없고, 근무 시간대 후보에 계약서·사용한 시간이 모인다", async () => {
    const empty = await scheduleView(store, "2026-11-04", NOW);
    expect(empty.body.week).toBe("2026-11-02");
    expect((empty.body.employees as { name: string; contract: string[] }[]).map((e) => e.name)).toEqual(["김철수", "홍길동"]);
    expect((empty.body.employees as { contract: string[] }[])[0].contract[0]).toBe("10:00~14:00");
    expect(empty.body.presets).toEqual([{ s: "10:00", e: "14:00" }]);
    const saved = await saveSchedule(store, { week: "2026-11-04", cells: { a: { "2026-11-04": work("12:00", "20:00"), "2026-11-05": { t: "off" } } }, presets: [{ s: "09:30", e: "18:00" }] }, NOW);
    expect(saved.status).toBe(200);
    expect(saved.body.cells).toEqual({ a: { "2026-11-04": work("12:00", "20:00"), "2026-11-05": { t: "off" } } });
    expect(saved.body.presets).toEqual([{ s: "09:30", e: "18:00" }, { s: "12:00", e: "20:00" }, { s: "10:00", e: "14:00" }]);
    expect((await saveSchedule(store, { week: "2026-11-04", cells: { c: {} } }, NOW)).status).toBe(400); // 서명 전 직원
  });

  it("저장한 주간 근무표가 기록부 데이터와 오늘 지각에 들어간다(다른 직원·다른 주에는 영향 없음)", async () => {
    await saveSchedule(store, { week: "2026-11-02", cells: { a: { "2026-11-04": work("12:00", "20:00") } } }, NOW);
    await store.insertClockEvent({ id: "x1", submissionId: "a", kind: "in", at: k("2026-11-04T12:25"), source: "device", note: "" });
    await store.insertClockEvent({ id: "x2", submissionId: "b", kind: "in", at: k("2026-11-04T12:25"), source: "device", note: "" });
    const sa = await sheetData(store, "a", "2026-11");
    expect((sa.body.config as SheetConfig).overrides).toEqual({ "2026-11-04": work("12:00", "20:00") });
    expect(((await sheetData(store, "b", "2026-11")).body.config as SheetConfig).overrides).toBeUndefined();
    const late = (await todayLate(store, NOW)).body.late as { name: string; lateMin: number }[];
    expect(late.map((l) => [l.name, l.lateMin])).toEqual([["김철수", 145], ["홍길동", 25]]);
  });

  it("API: 관리자 로그인 없이는 401, 같은 사이트가 아닌 저장 요청은 403, 로그인하면 조회·저장된다", async () => {
    const url = "http://localhost:4100/api/admin/clock/schedule";
    expect((await scheduleGet(new Request(url))).status).toBe(401);
    expect((await schedulePut(new Request(url, { method: "PUT", body: "{}" }))).status).toBe(401);
    const res = await login(new Request("http://localhost:4100/api/admin/login", { method: "POST", headers: { "content-type": "application/json", origin: "http://localhost:4100" }, body: JSON.stringify({ password: "correct-horse-battery" }) }));
    const cookie = res.headers.get("set-cookie")!.split(";")[0];
    const body = JSON.stringify({ week: "2026-11-02", cells: { a: { "2026-11-04": { t: "off" } } }, presets: [] });
    expect((await schedulePut(new Request(url, { method: "PUT", headers: { cookie, "content-type": "application/json", origin: "https://evil.example" }, body }))).status).toBe(403);
    const ok = await schedulePut(new Request(url, { method: "PUT", headers: { cookie, "content-type": "application/json", origin: "http://localhost:4100" }, body }));
    expect(ok.status).toBe(200);
    const got = (await (await scheduleGet(new Request(`${url}?week=2026-11-05`, { headers: { cookie } }))).json()) as { week: string; cells: Record<string, unknown> };
    expect(got.week).toBe("2026-11-02");
    expect(got.cells).toEqual({ a: { "2026-11-04": { t: "off" } } });
  });
});
