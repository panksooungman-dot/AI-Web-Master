import { beforeEach, describe, expect, it } from "vitest";
import { buildConfig } from "@/lib/contract";
import { createMemoryStore } from "@/lib/contract/server/backends";
import { addEvent, editEvent, removeEvent, sheetData, summaryData } from "@/lib/contract/server/clock";
import { monthLockView, setMonthLock } from "@/lib/contract/server/month-lock";
import { decideRequest } from "@/lib/contract/server/requests";
import { saveSchedule } from "@/lib/contract/server/schedule";
import { setStoreForTests } from "@/lib/contract/server/select";
import type { ClockEventRecord, ContractStore, SubmissionRecord } from "@/lib/contract/server/store";
import { POST as login } from "@/app/api/admin/login/route";
import { GET as lockGet, PUT as lockPut } from "@/app/api/admin/clock/month-lock/route";

const ORIGIN = "http://localhost:4100";
const PASSWORD = "correct-horse-battery";
const PNG = "data:image/png;base64," + "iVBORw0KGgo".repeat(30);
const NOW = new Date("2026-12-22T03:00:00.000Z"); // 2026-12-22 12:00 KST
const at = (s: string) => new Date(`${s}:00+09:00`).toISOString();

const sub = (id: string): SubmissionRecord => ({
  id, configToken: "tok-" + id, configSnapshot: buildConfig(null, { type: "hourly", wage: "12000", label: "" }), name: "홍길동", phone: "010-1234-5678",
  address: "경기 파주시 광탄면 만장산로 1", sig: PNG, signedAt: "2026-10-01T09:00:00.000Z", insForm: null, ownerSig: PNG, countersignedAt: "2026-10-01T10:00:00.000Z", editedAt: null,
});
let n = 0;
const ev = (kind: "in" | "out", when: string): ClockEventRecord => ({ id: `e${++n}`, submissionId: "a", kind, at: at(when), source: "device", note: "" });

let store: ContractStore;
beforeEach(async () => {
  store = createMemoryStore();
  setStoreForTests(store);
  process.env.CONTRACT_ADMIN_PASSWORD = PASSWORD;
  process.env.CONTRACT_SESSION_SECRET = "s".repeat(40);
  delete process.env.DATABASE_URL;
  await store.insertSubmission(sub("a"));
  for (const e of [ev("in", "2026-11-10T10:00"), ev("out", "2026-11-10T15:00"), ev("in", "2026-12-10T10:00"), ev("out", "2026-12-10T15:00")]) await store.insertClockEvent(e);
});

const lock = (month = "2026-11", reason = "급여 확정") => setMonthLock(store, { month, locked: true, reason }, NOW);
const unlock = (month = "2026-11", reason = "정정 필요") => setMonthLock(store, { month, locked: false, reason }, NOW);

describe("월 마감 잠금·해제", () => {
  it("끝난 달은 잠글 수 있고 잠금·해제가 사유와 함께 이력으로 남는다", async () => {
    expect((await monthLockView(store, "2026-11", NOW)).body).toMatchObject({ locked: false, lockable: true, history: [] });
    const r = await lock();
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ locked: true, month: "2026-11" });
    expect((await unlock()).body).toMatchObject({ locked: false });
    const h = (await monthLockView(store, "2026-11", NOW)).body.history as { action: string; reason: string }[];
    expect(h.map((x) => [x.action, x.reason])).toEqual([["lock", "급여 확정"], ["unlock", "정정 필요"]]);
  });

  it("이번 달·미래·형식 오류는 잠글 수 없고, 이미 잠근 달을 또 잠그거나 안 잠긴 달을 풀 수 없다", async () => {
    expect((await lock("2026-12")).status).toBe(400);
    expect((await lock("2027-01")).status).toBe(400);
    expect((await lock("bad")).status).toBe(400);
    expect((await monthLockView(store, "2026-12", NOW)).body.lockable).toBe(false);
    expect((await unlock()).status).toBe(409); // 안 잠긴 달
    await lock();
    expect((await lock()).status).toBe(409); // 이미 잠김
    expect((await setMonthLock(store, { month: "2026-11" }, NOW)).status).toBe(400); // locked 값 없음
  });

  it("해제에는 사유가 필요하다", async () => {
    await lock();
    expect((await unlock("2026-11", "  ")).status).toBe(400);
    expect((await monthLockView(store, "2026-11", NOW)).body.locked).toBe(true);
  });

  it("퇴근이 빠진 근무나 출근이 빠진 퇴근이 남은 달은 잠글 수 없다", async () => {
    await store.insertClockEvent(ev("in", "2026-11-20T10:00")); // 퇴근 누락
    const r = await lock();
    expect(r.status).toBe(409);
    expect(r.body).toMatchObject({ code: "unresolved" });
    expect(String(r.body.error)).toContain("퇴근 기록이 빠진 근무 1건");
    expect((await monthLockView(store, "2026-11", NOW)).body.locked).toBe(false);
  });

  it("마감 여부가 월간 요약·기록부 응답에 담긴다", async () => {
    expect((await summaryData(store, "2026-11")).body.locked).toBe(false);
    await lock();
    expect((await summaryData(store, "2026-11")).body.locked).toBe(true);
    expect((await summaryData(store, "2026-12")).body.locked).toBe(false);
    expect((await sheetData(store, "a", "2026-11")).body.locked).toBe(true);
  });
});

describe("마감된 달은 고칠 수 없다", () => {
  it("출퇴근 기록 추가·수정·삭제를 막고, 다른 달은 그대로 된다", async () => {
    await lock();
    const add = await addEvent(store, { submissionId: "a", kind: "out", at: "2026-11-12T18:00", reason: "r" }, NOW);
    expect(add).toMatchObject({ status: 409, body: { code: "locked", month: "2026-11" } });
    const out = (await store.listClockEvents({ submissionId: "a" })).find((e) => e.at === at("2026-11-10T15:00"))!;
    expect((await editEvent(store, out.id, { at: "2026-11-10T16:00", reason: "r" }, NOW)).status).toBe(409);
    expect((await removeEvent(store, out.id, { reason: "r" }, NOW)).status).toBe(409);
    expect(await store.getClockEvent(out.id)).not.toBeNull(); // 그대로 남아 있다
    // 마감되지 않은 12월 기록은 정정된다.
    const dec = (await store.listClockEvents({ submissionId: "a" })).find((e) => e.at === at("2026-12-10T15:00"))!;
    expect((await editEvent(store, dec.id, { at: "2026-12-10T16:00", reason: "r" }, NOW)).status).toBe(200);
  });

  it("매달 1일에 찍힌 퇴근은 전달이 마감돼 있으면 막고, 같은 날의 출근은 막지 않는다", async () => {
    await lock();
    const out = await addEvent(store, { submissionId: "a", kind: "out", at: "2026-12-01T00:30", reason: "r" }, NOW);
    expect(out).toMatchObject({ status: 409, body: { code: "locked", month: "2026-11" } }); // 11월 말일 근무의 퇴근일 수 있다
    expect((await addEvent(store, { submissionId: "a", kind: "in", at: "2026-12-01T09:00", reason: "r" }, NOW)).status).toBe(201);
  });

  it("마감을 해제하면 다시 고칠 수 있다", async () => {
    await lock();
    expect((await addEvent(store, { submissionId: "a", kind: "in", at: "2026-11-12T10:00", reason: "r" }, NOW)).status).toBe(409);
    await unlock();
    expect((await addEvent(store, { submissionId: "a", kind: "in", at: "2026-11-12T10:00", reason: "r" }, NOW)).status).toBe(201);
  });

  it("마감된 달의 주간 근무표 칸이 바뀌는 저장은 막고, 마감되지 않은 날만 바뀌면 허용한다", async () => {
    await lock(); // 2026-11
    const week = "2026-11-30"; // 11/30(월)은 11월, 12/1부터는 12월
    const blocked = await saveSchedule(store, { week, cells: { a: { "2026-11-30": { t: "off" } } }, presets: [] }, NOW);
    expect(blocked).toMatchObject({ status: 409, body: { code: "locked" } });
    expect((await store.getWeek(week)).cells).toEqual({});
    const ok = await saveSchedule(store, { week, cells: { a: { "2026-12-01": { t: "off" } } }, presets: [] }, NOW);
    expect(ok.status).toBe(200);
    // 이미 저장된 11월 칸을 그대로 둔 채 12월 칸만 바꾸는 저장도 허용된다.
    await unlock();
    await saveSchedule(store, { week, cells: { a: { "2026-11-30": { t: "off" }, "2026-12-01": { t: "off" } } }, presets: [] }, NOW);
    await lock();
    const keep = await saveSchedule(store, { week, cells: { a: { "2026-11-30": { t: "off" }, "2026-12-02": { t: "off" } } }, presets: [] }, NOW);
    expect(keep.status).toBe(200);
  });

  it("마감된 달 날짜의 신청은 승인할 수 없고 반려는 할 수 있다", async () => {
    const mk = (id: string) => ({ id, submissionId: "a", kind: "leave" as const, date: "2026-11-27", s: "", e: "", note: "", status: "pending" as const, createdAt: NOW.toISOString(), decidedAt: null, decisionNote: "" });
    await store.insertRequest(mk("r1"));
    await store.insertRequest(mk("r2"));
    await lock();
    expect(await decideRequest(store, "r1", { decision: "approve" }, NOW)).toMatchObject({ status: 409, body: { code: "locked" } });
    expect((await store.getRequest("r1"))?.status).toBe("pending");
    expect((await decideRequest(store, "r2", { decision: "reject" }, NOW)).status).toBe(200);
  });
});

describe("월 마감 API", () => {
  const req = (method: string, p: string, o: { body?: unknown; cookie?: string; origin?: string } = {}) =>
    new Request(ORIGIN + p, { method, headers: { "content-type": "application/json", origin: o.origin ?? ORIGIN, ...(o.cookie ? { cookie: o.cookie } : {}) }, body: o.body === undefined ? undefined : JSON.stringify(o.body) });

  it("관리자만 조회·변경하고, 같은 사이트 요청만 변경할 수 있다", async () => {
    expect((await lockGet(req("GET", "/api/admin/clock/month-lock?month=2026-11"))).status).toBe(401);
    expect((await lockPut(req("PUT", "/api/admin/clock/month-lock", { body: { month: "2026-11", locked: true } }))).status).toBe(401);
    const cookie = (await login(req("POST", "/api/admin/login", { body: { password: PASSWORD } }))).headers.get("set-cookie")!.split(";")[0];
    expect((await lockPut(req("PUT", "/x", { cookie, origin: "https://evil.example", body: { month: "2026-11", locked: true } }))).status).toBe(403);
    expect((await lockGet(req("GET", "/x?month=bad", { cookie }))).status).toBe(400);
    expect((await lockGet(req("GET", "/x?month=2026-11", { cookie }))).status).toBe(200);
  });
});
