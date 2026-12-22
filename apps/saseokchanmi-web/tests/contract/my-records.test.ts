import { beforeEach, describe, expect, it } from "vitest";
import { buildConfig } from "@/lib/contract";
import { buildSheet } from "@/lib/contract/clock-sheet";
import { createMemoryStore } from "@/lib/contract/server/backends";
import { hashPin } from "@/lib/contract/server/clock";
import { earliestRecordMonth, employeeRecords } from "@/lib/contract/server/my-records";
import { employeePayslips } from "@/lib/contract/server/payslip-view";
import { setStoreForTests } from "@/lib/contract/server/select";
import type { ClockEventRecord, ContractStore, SubmissionRecord } from "@/lib/contract/server/store";
import { POST as recordsPost } from "@/app/api/payslip/records/route";

const ORIGIN = "http://localhost:4100";
const PNG = "data:image/png;base64," + "iVBORw0KGgo".repeat(30);
const NOW = new Date("2026-11-26T03:00:00.000Z"); // 2026-11-26 12:00 KST
const at = (s: string) => new Date(`${s}:00+09:00`).toISOString();

const sched = () => {
  const base = buildConfig(null, { type: "hourly", wage: "10000", useSched: true, start: "2026-11-01" });
  return buildConfig(null, { type: "hourly", wage: "10000", useSched: true, start: "2026-11-01", sched: base.sched.map((d, i) => (i === 0 || i === 2 ? { ...d, t: "work" as const, s: "10:00", e: "14:00", bs: "", be: "" } : { ...d, t: "off" as const })) });
};

const sub = (id: string, o: Partial<SubmissionRecord> = {}): SubmissionRecord => ({
  id,
  configToken: "tok-" + id,
  configSnapshot: sched(),
  name: "홍길동",
  phone: "010-1234-5678",
  address: "경기 파주시 광탄면 만장산로 1",
  sig: PNG,
  signedAt: "2026-10-01T09:00:00.000Z",
  insForm: null,
  ownerSig: PNG,
  countersignedAt: "2026-10-01T10:00:00.000Z",
  editedAt: null,
  ...o,
});

let n = 0;
const ev = (submissionId: string, kind: "in" | "out", when: string, source: "device" | "admin" = "device", note = ""): ClockEventRecord => ({ id: `e${++n}`, submissionId, kind, at: at(when), source, note });

let store: ContractStore;
beforeEach(async () => {
  store = createMemoryStore();
  setStoreForTests(store);
  await store.insertSubmission(sub("a"));
  await store.putClockPin({ submissionId: "a", ...hashPin("1234"), updatedAt: NOW.toISOString() });
  for (const e of [ev("a", "in", "2026-11-11T10:20"), ev("a", "out", "2026-11-11T14:00", "admin", "사장님만 아는 정정 사유"), ev("a", "in", "2026-11-16T10:00"), ev("a", "out", "2026-11-16T14:00")]) await store.insertClockEvent(e);
  // 다른 직원의 기록은 보이면 안 된다.
  await store.insertSubmission(sub("b", { name: "김철수" }));
  await store.putClockPin({ submissionId: "b", ...hashPin("9999"), updatedAt: NOW.toISOString() });
  await store.insertClockEvent(ev("b", "in", "2026-11-11T10:00"));
});

describe("직원 본인 출퇴근 기록 조회", () => {
  it("PIN이 맞으면 본인의 그 달 기록과 계산에 필요한 계약 항목만 돌려주고, 정정 사유·다른 직원 기록은 내려 주지 않는다", async () => {
    const r = await employeeRecords(store, { id: "a", pin: "1234", month: "2026-11" }, NOW);
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ ok: true, name: "홍길동", month: "2026-11" });
    const events = r.body.events as { id: string; note: string; source: string }[];
    expect(events).toHaveLength(4);
    expect(events.every((e) => e.note === "")).toBe(true);
    expect(events.filter((e) => e.source === "admin")).toHaveLength(1); // 정정 여부만 알린다
    const json = JSON.stringify(r.body);
    expect(json).not.toContain("사장님만 아는 정정 사유");
    expect(json).not.toContain("010-1234-5678"); // 연락처·주소·서명 같은 계약 개인정보
    expect(json).not.toContain("만장산로");
    expect(r.body.config).not.toHaveProperty("biz");
    expect(r.body.deductBreak).toBe(true);
  });

  it("돌려준 값으로 관리자 기록부와 같은 지각 계산이 된다", async () => {
    const r = await employeeRecords(store, { id: "a", pin: "1234", month: "2026-11" }, NOW);
    const s = buildSheet({ month: "2026-11", events: r.body.events as never, config: r.body.config as never, deductBreak: true });
    expect(s.totals).toMatchObject({ lateCount: 1, lateMin: 20, workedDays: 2 });
  });

  it("월 형식이 틀리거나 최근 12개월을 벗어나거나 미래 달이면 거부한다", async () => {
    expect((await employeeRecords(store, { id: "a", pin: "1234", month: "bad" }, NOW)).status).toBe(400);
    expect((await employeeRecords(store, { id: "a", pin: "1234" }, NOW)).status).toBe(400);
    expect((await employeeRecords(store, { id: "a", pin: "1234", month: "2026-12" }, NOW)).status).toBe(400);
    expect(earliestRecordMonth(NOW)).toBe("2025-12");
    expect((await employeeRecords(store, { id: "a", pin: "1234", month: "2025-11" }, NOW)).status).toBe(400);
    expect((await employeeRecords(store, { id: "a", pin: "1234", month: "2025-12" }, NOW)).status).toBe(200);
  });

  it("PIN이 틀리거나 없는 직원·사업주 서명 전 직원은 거부하고, 다른 직원의 PIN으로는 볼 수 없다", async () => {
    expect((await employeeRecords(store, { id: "a", pin: "9999", month: "2026-11" }, NOW)).status).toBe(401);
    expect((await employeeRecords(store, { id: "a", pin: "12", month: "2026-11" }, NOW)).status).toBe(400);
    expect((await employeeRecords(store, { id: "nobody", pin: "1234", month: "2026-11" }, NOW)).status).toBe(404);
    await store.insertSubmission(sub("unsigned", { ownerSig: null, countersignedAt: null }));
    await store.putClockPin({ submissionId: "unsigned", ...hashPin("1234"), updatedAt: NOW.toISOString() });
    expect((await employeeRecords(store, { id: "unsigned", pin: "1234", month: "2026-11" }, NOW)).status).toBe(404);
  });

  it("PIN을 5번 틀리면 잠기고, 급여명세서 조회와 같은 잠금을 쓴다", async () => {
    for (let i = 0; i < 5; i++) await employeeRecords(store, { id: "a", pin: "0000", month: "2026-11" }, NOW);
    expect(await employeeRecords(store, { id: "a", pin: "1234", month: "2026-11" }, NOW)).toMatchObject({ status: 429 });
    expect(await employeePayslips(store, { id: "a", pin: "1234" }, NOW)).toMatchObject({ status: 429 });
    const later = new Date(NOW.getTime() + 11 * 60 * 1000);
    expect(await employeeRecords(store, { id: "a", pin: "1234", month: "2026-11" }, later)).toMatchObject({ status: 200 });
  });

  it("API 경로는 다른 사이트에서 보낸 요청을 막고, 같은 사이트 요청은 처리한다", async () => {
    const mk = (origin: string) => new Request(`${ORIGIN}/api/payslip/records`, { method: "POST", headers: { "content-type": "application/json", origin }, body: JSON.stringify({ id: "a", pin: "1234", month: "2026-11" }) });
    expect((await recordsPost(mk("https://evil.example"))).status).toBe(403);
    const ok = await recordsPost(mk(ORIGIN));
    expect(ok.status).toBe(200);
    expect(((await ok.json()) as { events: unknown[] }).events.length).toBeGreaterThan(0);
  });
});
