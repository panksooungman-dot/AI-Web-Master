import { beforeEach, describe, expect, it } from "vitest";
import { buildConfig } from "@/lib/contract";
import { lateOnDate } from "@/lib/contract/clock-late";
import type { SheetConfig, SheetEvent } from "@/lib/contract/clock-sheet";
import { createMemoryStore } from "@/lib/contract/server/backends";
import { todayLate } from "@/lib/contract/server/clock";
import { setStoreForTests } from "@/lib/contract/server/select";
import type { ContractStore, SubmissionRecord } from "@/lib/contract/server/store";
import { POST as login } from "@/app/api/admin/login/route";
import { GET as todayGet } from "@/app/api/admin/clock/today/route";

const PNG = "data:image/png;base64," + "iVBORw0KGgo".repeat(30);
const k = (s: string) => new Date(`${s}:00+09:00`).toISOString();
let n = 0;
const ev = (submissionId: string, kind: "in" | "out", at: string) => ({ id: `e${++n}`, submissionId, kind, at: k(at), source: "device" as const, note: "" });

/** 월·수 10:00~14:00 근무 */
const monWed = () => {
  const base = buildConfig(null, { type: "hourly", wage: "12000", useSched: true, start: "2026-11-01" });
  return buildConfig(null, { type: "hourly", wage: "12000", useSched: true, start: "2026-11-01", sched: base.sched.map((d, i) => (i === 0 || i === 2 ? { ...d, t: "work" as const, s: "10:00", e: "14:00", bs: "", be: "" } : { ...d, t: "off" as const })) });
};
const sheetCfg = (c: ReturnType<typeof monWed>): SheetConfig => ({ type: c.type, wageType: c.wageType, wage: c.wage, start: c.start, useSched: c.useSched, sched: c.sched, workS: c.workS, workE: c.workE, brkS: c.brkS, brkE: c.brkE, days: c.days });
const toSheetEv = (e: ReturnType<typeof ev>): SheetEvent => e;

describe("오늘 지각 계산", () => {
  const cfg = sheetCfg(monWed());
  it("그날 첫 출근이 약정보다 5분을 넘겨 늦은 직원만, 많이 늦은 순으로 돌려준다", () => {
    const list = lateOnDate("2026-11-11", [
      { id: "a", name: "가나다", config: cfg, events: [toSheetEv(ev("a", "in", "2026-11-11T10:12"))] },
      { id: "b", name: "나다라", config: cfg, events: [toSheetEv(ev("b", "in", "2026-11-11T10:05"))] }, // 유예 시간 이내
      { id: "c", name: "다라마", config: cfg, events: [toSheetEv(ev("c", "in", "2026-11-11T09:50"))] }, // 일찍
      { id: "d", name: "라마바", config: cfg, events: [toSheetEv(ev("d", "in", "2026-11-11T10:40"))] },
      { id: "e", name: "마바사", config: cfg, events: [] }, // 아직 기록 없음은 세지 않는다
    ]);
    expect(list.map((l) => [l.name, l.lateMin])).toEqual([["라마바", 40], ["가나다", 12]]);
  });

  it("다른 날 기록·약정 근무일이 아닌 날(화요일) 기록은 세지 않는다", () => {
    expect(lateOnDate("2026-11-11", [{ id: "a", name: "가", config: cfg, events: [toSheetEv(ev("a", "in", "2026-11-10T15:00"))] }])).toEqual([]);
    expect(lateOnDate("2026-11-10", [{ id: "a", name: "가", config: cfg, events: [toSheetEv(ev("a", "in", "2026-11-10T15:00"))] }])).toEqual([]);
  });
});

describe("오늘 지각 API", () => {
  let store: ContractStore;
  const NOW = new Date(k("2026-11-11T12:00"));
  const sub = (id: string, name: string, signed = true): SubmissionRecord => ({
    id, configToken: "tok-" + id, configSnapshot: monWed(), name, phone: "010-1234-5678", address: "주소", sig: PNG, signedAt: "2026-10-01T09:00:00.000Z", insForm: null,
    ownerSig: signed ? PNG : null, countersignedAt: signed ? "2026-10-01T10:00:00.000Z" : null, editedAt: null,
  });
  beforeEach(async () => {
    store = createMemoryStore();
    setStoreForTests(store);
    process.env.CONTRACT_ADMIN_PASSWORD = "correct-horse-battery";
    process.env.CONTRACT_SESSION_SECRET = "s".repeat(40);
    delete process.env.DATABASE_URL;
    await store.insertSubmission(sub("a", "홍길동"));
    await store.insertSubmission(sub("b", "김철수"));
    await store.insertSubmission(sub("c", "서명전", false));
    await store.insertClockEvent(ev("a", "in", "2026-11-11T10:25"));
    await store.insertClockEvent(ev("b", "in", "2026-11-11T09:58"));
    await store.insertClockEvent(ev("c", "in", "2026-11-11T11:00")); // 확정되지 않은 직원
    await store.insertClockEvent(ev("a", "in", "2026-11-09T11:00")); // 다른 날(월요일) 지각은 오늘 카드에 없다
  });

  it("서버: 오늘 확정된 직원 중 지각한 사람만 돌려주고 연락처·주소는 내려 주지 않는다", async () => {
    const r = await todayLate(store, NOW);
    expect(r.status).toBe(200);
    expect(r.body.date).toBe("2026-11-11");
    expect((r.body.late as { name: string; lateMin: number }[]).map((l) => [l.name, l.lateMin])).toEqual([["홍길동", 25]]);
    expect(JSON.stringify(r.body)).not.toMatch(/010-1234|주소|sig/);
  });

  it("API: 관리자 로그인 없이는 401, 로그인하면 200", async () => {
    const url = "http://localhost:4100/api/admin/clock/today";
    expect((await todayGet(new Request(url))).status).toBe(401);
    const res = await login(new Request("http://localhost:4100/api/admin/login", { method: "POST", headers: { "content-type": "application/json", origin: "http://localhost:4100" }, body: JSON.stringify({ password: "correct-horse-battery" }) }));
    const cookie = res.headers.get("set-cookie")!.split(";")[0];
    const ok = await todayGet(new Request(url, { headers: { cookie } }));
    expect(ok.status).toBe(200);
    expect(Array.isArray(((await ok.json()) as { late: unknown[] }).late)).toBe(true);
  });
});
