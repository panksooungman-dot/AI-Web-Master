import { beforeEach, describe, expect, it } from "vitest";
import { buildConfig } from "@/lib/contract";
import { applyRequest, normalizeRequest, parseRequestInput, MAX_AHEAD_DAYS, MAX_PENDING, type ScheduleRequest } from "@/lib/contract/requests";
import { createMemoryStore } from "@/lib/contract/server/backends";
import { hashPin, sheetData } from "@/lib/contract/server/clock";
import { adminRequests, decideRequest, employeeRequests } from "@/lib/contract/server/requests";
import { setStoreForTests } from "@/lib/contract/server/select";
import type { ContractStore, SubmissionRecord } from "@/lib/contract/server/store";
import { addDays, type WeekRecord } from "@/lib/contract/weekly";
import type { SheetConfig } from "@/lib/contract/clock-sheet";
import { POST as login } from "@/app/api/admin/login/route";
import { GET as adminGet } from "@/app/api/admin/clock/requests/route";
import { PATCH as adminPatch } from "@/app/api/admin/clock/requests/[rid]/route";
import { POST as employeePost } from "@/app/api/payslip/requests/route";

const PNG = "data:image/png;base64," + "iVBORw0KGgo".repeat(30);
const NOW = new Date("2026-11-04T03:00:00.000Z"); // 2026-11-04(수) 12:00 KST
const TODAY = "2026-11-04";

const weekdays = () => {
  const base = buildConfig(null, { type: "hourly", wage: "12000", useSched: true, start: "2026-11-02" });
  return buildConfig(null, { type: "hourly", wage: "12000", useSched: true, start: "2026-11-02", sched: base.sched.map((d, i) => (i < 5 ? { ...d, t: "work" as const, s: "10:00", e: "14:00", bs: "", be: "" } : { ...d, t: "off" as const })) });
};
const sub = (id: string, name: string, signed = true): SubmissionRecord => ({
  id, configToken: "tok-" + id, configSnapshot: weekdays(), name, phone: "010-1234-5678", address: "주소", sig: PNG, signedAt: "2026-10-01T09:00:00.000Z", insForm: null,
  ownerSig: signed ? PNG : null, countersignedAt: signed ? "2026-10-01T10:00:00.000Z" : null, editedAt: null,
});

describe("신청 내용 검증", () => {
  it("휴가는 날짜만, 근무 시간 변경은 시작·종료까지 필요하고, 오늘부터 120일 안의 날짜만 받는다", () => {
    expect(parseRequestInput({ kind: "leave", date: "2026-11-10", note: "  병원  " }, TODAY)).toEqual({ ok: true, value: { kind: "leave", date: "2026-11-10", s: "", e: "", note: "병원" } });
    expect(parseRequestInput({ kind: "leave", date: TODAY }, TODAY)).toMatchObject({ ok: true }); // 오늘은 가능
    expect(parseRequestInput({ kind: "change", date: "2026-11-10", s: "12:00", e: "20:00" }, TODAY)).toMatchObject({ ok: true, value: { s: "12:00", e: "20:00" } });
    expect(parseRequestInput({ kind: "leave", date: addDays(TODAY, MAX_AHEAD_DAYS) }, TODAY)).toMatchObject({ ok: true });
    for (const bad of [
      { kind: "rest", date: "2026-11-10" },
      { kind: "leave" },
      { kind: "leave", date: "2026-11-03" }, // 지난 날짜
      { kind: "leave", date: addDays(TODAY, MAX_AHEAD_DAYS + 1) },
      { kind: "change", date: "2026-11-10" }, // 시간 없음
      { kind: "change", date: "2026-11-10", s: "20:00", e: "12:00" },
      null,
    ]) expect(parseRequestInput(bad, TODAY)).toMatchObject({ ok: false });
    expect((parseRequestInput({ kind: "leave", date: "2026-11-10", note: "가".repeat(300) }, TODAY) as { value: { note: string } }).value.note).toHaveLength(100);
  });

  it("승인한 신청은 그 날짜 칸만 바꾸고 같은 주의 다른 직원·다른 날은 그대로 둔다(원본 불변)", () => {
    const week: WeekRecord = { week: "2026-11-02", cells: { a: { "2026-11-05": { t: "off" } }, b: { "2026-11-04": { t: "off" } } }, presets: [], updatedAt: "" };
    const r = { submissionId: "a", date: "2026-11-04", s: "", e: "" } as const;
    const leave = applyRequest(week, { ...r, kind: "leave" }, "now");
    expect(leave.cells.a).toEqual({ "2026-11-05": { t: "off" }, "2026-11-04": { t: "off" } });
    expect(leave.cells.b).toEqual(week.cells.b);
    expect(applyRequest(week, { ...r, kind: "change", s: "12:00", e: "20:00" }, "now").cells.a["2026-11-04"]).toEqual({ t: "work", s: "12:00", e: "20:00" });
    expect(week.cells.a).toEqual({ "2026-11-05": { t: "off" } });
  });

  it("저장된 값이 깨져 있으면 안전하게 거른다", () => {
    expect(normalizeRequest({ id: "x" })).toBeNull();
    expect(normalizeRequest({ id: "x", submissionId: "a", kind: "leave", date: "2026-11-10", status: "weird" })).toBeNull();
    expect(normalizeRequest({ id: "x", submissionId: "a", kind: "leave", date: "2026-11-10", status: "pending" })).toMatchObject({ s: "", note: "", decidedAt: null });
  });
});

describe("직원 신청·관리자 승인", () => {
  let store: ContractStore;
  const call = (b: Record<string, unknown>, now = NOW) => employeeRequests(store, { id: "a", pin: "1234", ...b }, now);
  const pendingOf = async () => (await adminRequests(store)).body.pending as { id: string; name: string; kind: string; current: string }[];

  beforeEach(async () => {
    store = createMemoryStore();
    setStoreForTests(store);
    process.env.CONTRACT_ADMIN_PASSWORD = "correct-horse-battery";
    process.env.CONTRACT_SESSION_SECRET = "s".repeat(40);
    delete process.env.DATABASE_URL;
    await store.insertSubmission(sub("a", "홍길동"));
    await store.insertSubmission(sub("b", "김철수"));
    for (const id of ["a", "b"]) await store.putClockPin({ submissionId: id, ...hashPin(id === "a" ? "1234" : "5678"), updatedAt: NOW.toISOString() });
  });

  it("PIN이 맞아야 하고, 틀리면 거부하며, 본인 신청만 보인다", async () => {
    expect((await call({ action: "list", pin: "0000" })).status).toBe(401);
    expect((await call({ action: "create", kind: "leave", date: "2026-11-10" })).status).toBe(201);
    await employeeRequests(store, { id: "b", pin: "5678", action: "create", kind: "leave", date: "2026-11-11" }, NOW);
    const mine = (await call({ action: "list" })).body.requests as { date: string; status: string }[];
    expect(mine.map((r) => [r.date, r.status])).toEqual([["2026-11-10", "pending"]]);
    expect(JSON.stringify(mine)).not.toContain("submissionId");
  });

  it("같은 날짜·같은 종류 중복과 대기 10건 초과를 막고, 지난 날짜는 거부한다", async () => {
    expect((await call({ action: "create", kind: "leave", date: "2026-11-10" })).status).toBe(201);
    expect((await call({ action: "create", kind: "leave", date: "2026-11-10" })).status).toBe(409);
    expect((await call({ action: "create", kind: "change", date: "2026-11-10", s: "12:00", e: "20:00" })).status).toBe(201); // 종류가 다르면 가능
    expect((await call({ action: "create", kind: "leave", date: "2026-11-03" })).status).toBe(400);
    for (let i = 0; i < MAX_PENDING - 2; i++) expect((await call({ action: "create", kind: "leave", date: addDays("2026-11-11", i) })).status).toBe(201);
    expect((await call({ action: "create", kind: "leave", date: "2026-12-20" })).status).toBe(400);
  });

  it("신청이 저장될 때만 사장님 알림을 보내고, 알림이 실패해도 신청은 저장된다", async () => {
    const sent: { name: string; kind: string; date: string }[] = [];
    const notify = async (n: { name: string; kind: string; date: string }) => void sent.push(n);
    const go = (b: Record<string, unknown>) => employeeRequests(store, { id: "a", pin: "1234", ...b }, NOW, notify);
    expect((await go({ action: "list" })).status).toBe(200);
    expect((await go({ action: "create", kind: "leave", date: "2026-11-03" })).status).toBe(400); // 지난 날짜
    expect((await go({ action: "create", kind: "leave", date: "2026-11-10" })).status).toBe(201);
    expect((await go({ action: "create", kind: "leave", date: "2026-11-10" })).status).toBe(409); // 중복
    expect((await employeeRequests(store, { id: "a", pin: "0000", action: "create", kind: "leave", date: "2026-11-12" }, NOW, notify)).status).toBe(401);
    expect(sent).toEqual([{ name: "홍길동", kind: "leave", date: "2026-11-10", s: "", e: "" }]);
    const boom = async () => {
      throw new Error("slack down");
    };
    expect((await employeeRequests(store, { id: "a", pin: "1234", action: "create", kind: "leave", date: "2026-11-13" }, NOW, boom)).status).toBe(201);
    expect(await store.listRequests({ submissionId: "a" })).toHaveLength(2);
  });

  it("대기 중인 신청만 본인이 취소할 수 있고, 다른 직원의 신청은 취소할 수 없다", async () => {
    const created = (await call({ action: "create", kind: "leave", date: "2026-11-10" })).body.requests as { id: string }[];
    const id = created[0].id;
    expect((await employeeRequests(store, { id: "b", pin: "5678", action: "cancel", requestId: id }, NOW)).status).toBe(404);
    expect((await call({ action: "cancel", requestId: id })).status).toBe(200);
    expect(((await call({ action: "list" })).body.requests as { status: string }[])[0].status).toBe("cancelled");
    expect((await call({ action: "cancel", requestId: id })).status).toBe(409);
    expect((await pendingOf())).toHaveLength(0);
  });

  it("관리자 목록에는 직원 이름과 그날 지금 정해진 근무가 붙는다", async () => {
    await call({ action: "create", kind: "change", date: "2026-11-06", s: "12:00", e: "20:00" }); // 금요일
    await call({ action: "create", kind: "leave", date: "2026-11-07" }); // 토요일(계약 휴무)
    const list = await pendingOf();
    expect(list.map((r) => [r.name, r.kind, r.current])).toEqual([["홍길동", "change", "10:00~14:00"], ["홍길동", "leave", "-"]]);
  });

  it("휴가를 승인하면 그날이 휴무가 되어 기록부·지각·결근 판단에 바로 반영되고, 처리 내역에 남는다", async () => {
    await call({ action: "create", kind: "leave", date: "2026-11-05" }); // 목요일(계약 10:00~14:00)
    const [req] = await pendingOf();
    expect((await decideRequest(store, req.id, { decision: "approve" }, NOW)).status).toBe(200);
    expect((await store.getWeek("2026-11-02")).cells.a).toEqual({ "2026-11-05": { t: "off" } });
    const cfg = (await sheetData(store, "a", "2026-11")).body.config as SheetConfig;
    expect(cfg.overrides).toEqual({ "2026-11-05": { t: "off" } });
    const view = (await adminRequests(store)).body;
    expect(view.pending).toEqual([]);
    expect((view.recent as { status: string; name: string }[]).map((r) => [r.name, r.status])).toEqual([["홍길동", "approved"]]);
    expect((await decideRequest(store, req.id, { decision: "approve" }, NOW)).status).toBe(409); // 두 번 처리할 수 없다
    expect(((await call({ action: "list" })).body.requests as { status: string }[])[0].status).toBe("approved");
  });

  it("근무 시간 변경을 승인하면 새 근무 시간이 그날 칸에 들어가고, 이미 정한 다른 날은 그대로다", async () => {
    await store.putWeek({ week: "2026-11-02", cells: { a: { "2026-11-04": { t: "off" } } }, presets: [], updatedAt: "" });
    await call({ action: "create", kind: "change", date: "2026-11-06", s: "12:00", e: "20:00" });
    const [req] = await pendingOf();
    await decideRequest(store, req.id, { decision: "approve" }, NOW);
    expect((await store.getWeek("2026-11-02")).cells.a).toEqual({ "2026-11-04": { t: "off" }, "2026-11-06": { t: "work", s: "12:00", e: "20:00" } });
  });

  it("반려하면 근무표는 바뀌지 않고, 사유(선택)가 직원에게 보인다", async () => {
    await call({ action: "create", kind: "leave", date: "2026-11-05" });
    const [req] = await pendingOf();
    expect((await decideRequest(store, req.id, { decision: "reject", note: "그날은 예약이 많아요" }, NOW)).status).toBe(200);
    expect((await store.getWeek("2026-11-02")).cells).toEqual({});
    expect(((await call({ action: "list" })).body.requests as { status: string; decisionNote: string }[])[0]).toMatchObject({ status: "rejected", decisionNote: "그날은 예약이 많아요" });
  });

  it("잘못된 처리 요청·없는 신청·서명 전 직원은 거부한다", async () => {
    expect((await decideRequest(store, "none", { decision: "approve" }, NOW)).status).toBe(404);
    await call({ action: "create", kind: "leave", date: "2026-11-05" });
    const [req] = await pendingOf();
    expect((await decideRequest(store, req.id, { decision: "maybe" }, NOW)).status).toBe(400);
    const stray: ScheduleRequest = { id: "r9", submissionId: "ghost", kind: "leave", date: "2026-11-09", s: "", e: "", note: "", status: "pending", createdAt: NOW.toISOString(), decidedAt: null, decisionNote: "" };
    await store.insertRequest(stray);
    expect((await decideRequest(store, "r9", { decision: "approve" }, NOW)).status).toBe(404);
    expect((await store.getRequest("r9"))?.status).toBe("pending"); // 반영하지 못하면 대기로 남는다
  });

  it("API: 관리자 로그인 없이는 401, 같은 사이트가 아닌 요청은 403, 직원 API는 PIN이 필요하다", async () => {
    const adminUrl = "http://localhost:4100/api/admin/clock/requests";
    expect((await adminGet(new Request(adminUrl))).status).toBe(401);
    const post = (body: unknown, origin = "http://localhost:4100") => employeePost(new Request("http://localhost:4100/api/payslip/requests", { method: "POST", headers: { "content-type": "application/json", origin }, body: JSON.stringify(body) }));
    expect((await post({ id: "a", pin: "1234", action: "create", kind: "leave", date: addDays(new Date().toISOString().slice(0, 10), 5) }, "https://evil.example")).status).toBe(403);
    expect((await post({ id: "a", pin: "0000", action: "list" })).status).toBe(401);
    const res = await login(new Request("http://localhost:4100/api/admin/login", { method: "POST", headers: { "content-type": "application/json", origin: "http://localhost:4100" }, body: JSON.stringify({ password: "correct-horse-battery" }) }));
    const cookie = res.headers.get("set-cookie")!.split(";")[0];
    const date = addDays(new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10), 5);
    expect((await post({ id: "a", pin: "1234", action: "create", kind: "leave", date })).status).toBe(201);
    const listed = (await (await adminGet(new Request(adminUrl, { headers: { cookie } }))).json()) as { pending: { id: string }[] };
    expect(listed.pending).toHaveLength(1);
    const patchUrl = `${adminUrl}/${listed.pending[0].id}`;
    const patch = (origin: string, c = cookie) => adminPatch(new Request(patchUrl, { method: "PATCH", headers: { cookie: c, "content-type": "application/json", origin }, body: JSON.stringify({ decision: "approve" }) }), { params: Promise.resolve({ rid: listed.pending[0].id }) });
    expect((await patch("https://evil.example")).status).toBe(403);
    expect((await patch("http://localhost:4100", "")).status).toBe(401);
    expect((await patch("http://localhost:4100")).status).toBe(200);
  });
});
