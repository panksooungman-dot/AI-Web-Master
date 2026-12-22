import { beforeEach, describe, expect, it } from "vitest";
import { buildConfig } from "@/lib/contract";
import { createMemoryStore } from "@/lib/contract/server/backends";
import { hashPin } from "@/lib/contract/server/clock";
import { employeeSchedule, parseScheduleText, SCHEDULE_WEEKS } from "@/lib/contract/server/my-schedule";
import { employeePayslips } from "@/lib/contract/server/payslip-view";
import { setStoreForTests } from "@/lib/contract/server/select";
import type { ContractStore, SubmissionRecord } from "@/lib/contract/server/store";
import { POST as schedulePost } from "@/app/api/payslip/schedule/route";

const ORIGIN = "http://localhost:4100";
const PNG = "data:image/png;base64," + "iVBORw0KGgo".repeat(30);
const NOW = new Date("2026-11-26T03:00:00.000Z"); // 2026-11-26(목) 12:00 KST → 이번 주 월요일은 11-23

// 월·수만 근무하는 계약(그 밖의 요일은 근무표에 쉬는 날로 적힘).
const cfg = () => {
  const base = buildConfig(null, { type: "hourly", wage: "10000", useSched: true, start: "2026-11-01" });
  return buildConfig(null, { type: "hourly", wage: "10000", useSched: true, start: "2026-11-01", sched: base.sched.map((d, i) => (i === 0 || i === 2 ? { ...d, t: "work" as const, s: "10:00", e: "15:00", bs: "", be: "" } : { ...d, t: "off" as const })) });
};
const sub = (id: string, o: Partial<SubmissionRecord> = {}): SubmissionRecord => ({
  id, configToken: "tok-" + id, configSnapshot: cfg(), name: "홍길동", phone: "010-1234-5678", address: "경기 파주시 광탄면 만장산로 1", sig: PNG,
  signedAt: "2026-10-01T09:00:00.000Z", insForm: null, ownerSig: PNG, countersignedAt: "2026-10-01T10:00:00.000Z", editedAt: null, ...o,
});

let store: ContractStore;
beforeEach(async () => {
  store = createMemoryStore();
  setStoreForTests(store);
  await store.insertSubmission(sub("a"));
  await store.putClockPin({ submissionId: "a", ...hashPin("1234"), updatedAt: NOW.toISOString() });
  await store.insertSubmission(sub("b", { name: "김철수" }));
  await store.putClockPin({ submissionId: "b", ...hashPin("9999"), updatedAt: NOW.toISOString() });
});

type Body = { name: string; today: string; weeks: { monday: string; days: { date: string; dow: number; kind: string; time: string; rest: string }[] }[] };

describe("근무 문구 해석", () => {
  it("근무·휴게·쉬는 날·미정을 나눈다", () => {
    expect(parseScheduleText("09:00~18:00 (휴게 14:00~15:00)")).toEqual({ kind: "work", time: "09:00~18:00", rest: "14:00~15:00" });
    expect(parseScheduleText("10:00~15:00")).toEqual({ kind: "work", time: "10:00~15:00", rest: "" });
    expect(parseScheduleText("휴무").kind).toBe("off");
    expect(parseScheduleText("주휴일").kind).toBe("off");
    expect(parseScheduleText("-").kind).toBe("none");
    expect(parseScheduleText("").kind).toBe("none");
  });
});

describe("직원 본인 근무표 조회", () => {
  it("이번 주 월요일부터 3주를 계약 근무표대로 돌려주고 개인정보·시급은 내려 주지 않는다", async () => {
    const r = await employeeSchedule(store, { id: "a", pin: "1234" }, NOW);
    expect(r.status).toBe(200);
    const body = r.body as unknown as Body;
    expect(body).toMatchObject({ name: "홍길동", today: "2026-11-26" });
    expect(body.weeks.map((w) => w.monday)).toEqual(["2026-11-23", "2026-11-30", "2026-12-07"]);
    expect(body.weeks).toHaveLength(SCHEDULE_WEEKS);
    expect(body.weeks.every((w) => w.days.length === 7)).toBe(true);
    const mon = body.weeks[0].days[0];
    expect(mon).toMatchObject({ date: "2026-11-23", dow: 0, kind: "work", time: "10:00~15:00" });
    expect(body.weeks[0].days[2]).toMatchObject({ kind: "work" }); // 수
    expect(body.weeks[0].days[1].kind).not.toBe("work"); // 화
    const json = JSON.stringify(r.body);
    expect(json).not.toContain("010-1234-5678");
    expect(json).not.toContain("만장산로");
    expect(json).not.toContain("10000"); // 시급
  });

  it("주간 근무표(휴무·근무 변경)가 계약 근무표보다 우선하고, 다른 직원의 근무표는 섞이지 않는다", async () => {
    await store.putWeek({ week: "2026-11-23", cells: { a: { "2026-11-23": { t: "off" }, "2026-11-24": { t: "work", s: "11:00", e: "16:00" } }, b: { "2026-11-25": { t: "off" } } }, presets: [], updatedAt: NOW.toISOString() });
    const days = ((await employeeSchedule(store, { id: "a", pin: "1234" }, NOW)).body as unknown as Body).weeks[0].days;
    expect(days[0]).toMatchObject({ kind: "off", time: "" }); // 월: 휴무로 바뀜
    expect(days[1]).toMatchObject({ kind: "work", time: "11:00~16:00" }); // 화: 근무 추가
    expect(days[2]).toMatchObject({ kind: "work", time: "10:00~15:00" }); // 수: b의 휴무가 a에 영향 없음
  });

  it("PIN이 틀리거나 없는 직원·사업주 서명 전 직원은 거부하고, 다른 직원 PIN으로는 볼 수 없다", async () => {
    expect((await employeeSchedule(store, { id: "a", pin: "9999" }, NOW)).status).toBe(401);
    expect((await employeeSchedule(store, { id: "a", pin: "12" }, NOW)).status).toBe(400);
    expect((await employeeSchedule(store, { id: "nobody", pin: "1234" }, NOW)).status).toBe(404);
    await store.insertSubmission(sub("unsigned", { ownerSig: null, countersignedAt: null }));
    await store.putClockPin({ submissionId: "unsigned", ...hashPin("1234"), updatedAt: NOW.toISOString() });
    expect((await employeeSchedule(store, { id: "unsigned", pin: "1234" }, NOW)).status).toBe(404);
  });

  it("PIN을 5번 틀리면 잠기고 급여명세서 조회와 같은 잠금을 쓴다", async () => {
    for (let i = 0; i < 5; i++) await employeeSchedule(store, { id: "a", pin: "0000" }, NOW);
    expect(await employeeSchedule(store, { id: "a", pin: "1234" }, NOW)).toMatchObject({ status: 429 });
    expect(await employeePayslips(store, { id: "a", pin: "1234" }, NOW)).toMatchObject({ status: 429 });
  });

  it("API 경로는 다른 사이트에서 보낸 요청을 막고, 같은 사이트 요청은 처리한다", async () => {
    const mk = (origin: string) => new Request(`${ORIGIN}/api/payslip/schedule`, { method: "POST", headers: { "content-type": "application/json", origin }, body: JSON.stringify({ id: "a", pin: "1234" }) });
    expect((await schedulePost(mk("https://evil.example"))).status).toBe(403);
    const ok = await schedulePost(mk(ORIGIN));
    expect(ok.status).toBe(200);
    expect(((await ok.json()) as Body).weeks).toHaveLength(SCHEDULE_WEEKS);
  });
});
