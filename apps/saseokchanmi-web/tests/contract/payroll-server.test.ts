import { beforeEach, describe, expect, it } from "vitest";
import { buildConfig } from "@/lib/contract";
import { createMemoryStore } from "@/lib/contract/server/backends";
import { addEvent } from "@/lib/contract/server/clock";
import { severanceEstimate, confirmAllClean, confirmPayslip, markPayslipPaid, defaultPayDate, effectiveRates, parsePayrollInput, parsePayrollSettings, payrollEmployee, payrollOverview, defaultPayrollSettings, loadPayrollSettings, noticedToday, absenceNoticeOf, recordAbsenceNotice } from "@/lib/contract/server/payroll";
import { setStoreForTests } from "@/lib/contract/server/select";
import type { ContractStore, SubmissionRecord } from "@/lib/contract/server/store";
import { POST as login } from "@/app/api/admin/login/route";
import { GET as settingsGet, PUT as settingsPut } from "@/app/api/admin/payroll/settings/route";
import { GET as overviewGet } from "@/app/api/admin/payroll/overview/route";
import { GET as employeeGet } from "@/app/api/admin/payroll/employee/route";
import { POST as confirmPost } from "@/app/api/admin/payroll/confirm/route";
import { POST as absenceNotifyPost } from "@/app/api/admin/payroll/absence-notify/route";
import { PUT as leavePut } from "@/app/api/admin/payroll/leave/route";
import { PUT as taxRatePut } from "@/app/api/admin/payroll/tax-rate/route";
import { GET as severanceGet } from "@/app/api/admin/payroll/severance/route";
import { PUT as paidPut } from "@/app/api/admin/payroll/paid/route";
import { POST as confirmAllPost } from "@/app/api/admin/payroll/confirm-all/route";

const ORIGIN = "http://localhost:4100";
const PNG = "data:image/png;base64," + "iVBORw0KGgo".repeat(30);
const NOW = new Date("2026-11-20T03:00:00.000Z");
const sub = (id: string, name: string, confirmed = true): SubmissionRecord => ({
  id,
  configToken: "tok-" + id,
  configSnapshot: buildConfig(null, { type: "hourly", wage: "10000", holiday: "none", payDay: "10", label: "" }),
  name,
  phone: "010-1234-5678",
  address: "경기 파주시 광탄면 만장산로 1",
  sig: PNG,
  signedAt: "2026-10-01T09:00:00.000Z",
  insForm: null,
  ownerSig: confirmed ? PNG : null,
  countersignedAt: confirmed ? "2026-10-01T10:00:00.000Z" : null,
  editedAt: null,
});

let store: ContractStore;
let cookie = "";
const req = (path: string, o: { method?: string; body?: unknown; cookie?: string | null; origin?: string | null } = {}) => {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (o.origin !== null) headers.origin = o.origin ?? ORIGIN;
  const c = o.cookie === undefined ? cookie : o.cookie;
  if (c) headers.cookie = c;
  return new Request(ORIGIN + path, { method: o.method ?? "GET", headers, body: o.body === undefined ? undefined : JSON.stringify(o.body) });
};
const data = async (r: Response) => (await r.json()) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const shift = async (id: string, date: string, a = "10:00", b = "14:00") => {
  await addEvent(store, { submissionId: id, kind: "in", at: `${date}T${a}`, reason: "시험" }, NOW);
  await addEvent(store, { submissionId: id, kind: "out", at: `${date}T${b}`, reason: "시험" }, NOW);
};

beforeEach(async () => {
  store = createMemoryStore();
  setStoreForTests(store);
  process.env.CONTRACT_ADMIN_PASSWORD = "correct-horse-battery";
  process.env.CONTRACT_SESSION_SECRET = "s".repeat(40);
  delete process.env.DATABASE_URL;
  const res = await login(req("/api/admin/login", { method: "POST", body: { password: "correct-horse-battery" }, cookie: null }));
  cookie = res.headers.get("set-cookie")!.split(";")[0];
  // 기본 계약에는 공통 휴게시간(1시간)이 있어 자동 차감하면 시간이 달라지므로, 시험은 차감하지 않는 설정으로 한다.
  await store.putPayrollSettings({ ...defaultPayrollSettings(), autoRates: false, deductBreak: false, updatedAt: NOW.toISOString() });
  await store.insertSubmission(sub("a", "홍길동"));
  await store.insertSubmission(sub("b", "김철수", false)); // 사업주 서명 대기
  await store.insertSubmission(sub("c", "이영희"));
  for (let d = 5; d <= 9; d++) await shift("a", `2026-10-0${d}`); // 5일 × 4시간 = 20시간 → 200,000원
});

describe("급여 설정", () => {
  it("검증: 공제율은 0~100 숫자만, 보낸 항목만 바꾼다", () => {
    const cur = defaultPayrollSettings();
    expect(parsePayrollSettings({ rates: { pension: -1 } }, cur)).toMatchObject({ ok: false });
    expect(parsePayrollSettings({ rates: { pension: "4.5" } }, cur)).toMatchObject({ ok: false });
    expect(parsePayrollSettings({ deductBreak: "yes" }, cur)).toMatchObject({ ok: false });
    const ok = parsePayrollSettings({ rates: { pension: 4.5, health: 3.5456 } }, cur);
    expect(ok).toMatchObject({ ok: true, value: { deductBreak: true, rates: { pension: 4.5, health: 3.546, ltc: 0, employment: 0, localTax: 10 } } });
  });

  it("API: 로그인·같은 출처 필요, 저장한 값을 다시 읽는다", async () => {
    expect((await settingsGet(req("/api/admin/payroll/settings", { cookie: null }))).status).toBe(401);
    expect((await settingsPut(req("/api/admin/payroll/settings", { method: "PUT", body: { rates: { pension: 4.5 } }, origin: "http://evil.example" }))).status).toBe(403);
    expect((await settingsPut(req("/api/admin/payroll/settings", { method: "PUT", body: { rates: { pension: 120 } } }))).status).toBe(400);
    const put = await settingsPut(req("/api/admin/payroll/settings", { method: "PUT", body: { rates: { pension: 4.5, employment: 0.9 }, deductBreak: false } }));
    expect(put.status).toBe(200);
    expect(await data(await settingsGet(req("/api/admin/payroll/settings")))).toMatchObject({ ok: true, deductBreak: false, rates: { pension: 4.5, employment: 0.9, health: 0, localTax: 10 } });
    const on = await settingsPut(req("/api/admin/payroll/settings", { method: "PUT", body: { deductBreak: true } }));
    expect(await data(on)).toMatchObject({ deductBreak: true, rates: { pension: 4.5 } }); // 보낸 항목만 바뀐다
  });
});

describe("명세서 입력 검증", () => {
  it("금액은 0 이상의 정수, 개수·날짜 형식 제한, 모르는 항목은 버린다", () => {
    expect(parsePayrollInput({ extraEarnings: [{ label: "식대", amount: -1 }] })).toMatchObject({ ok: false });
    expect(parsePayrollInput({ extraEarnings: [{ label: "x", amount: 1.5 }] })).toMatchObject({ ok: false });
    expect(parsePayrollInput({ extraDeductions: Array.from({ length: 11 }, () => ({ label: "x", amount: 1 })) })).toMatchObject({ ok: false });
    expect(parsePayrollInput({ override: { health: -5 } })).toMatchObject({ ok: false });
    expect(parsePayrollInput({ payDate: "2026-02-30" })).toMatchObject({ ok: false });
    const ok = parsePayrollInput({ payDate: "2026-11-10", extraEarnings: [{ label: " 식대 ", amount: 5000 }, { label: "빈", amount: 0 }], override: { incomeTax: 1000, bogus: 5 }, ack: true, foo: 1 });
    expect(ok).toEqual({ ok: true, value: { payDate: "2026-11-10", extraEarnings: [{ label: "식대", amount: 5000 }], extraDeductions: [], override: { incomeTax: 1000 }, ack: true } });
  });

  it("기본 지급일: 계약서 급여일의 다음 달", () => {
    expect(defaultPayDate("2026-10", "10")).toBe("2026-11-10");
    expect(defaultPayDate("2026-12", "5")).toBe("2027-01-05");
    expect(defaultPayDate("2026-10", "")).toBe("");
    expect(defaultPayDate("2026-10", "31")).toBe("");
  });
});

describe("직원·전체 현황 데이터", () => {
  it("직원 데이터: 확정 직원만, 계산에 필요한 계약 항목과 기록만 내보낸다", async () => {
    expect((await payrollEmployee(store, "a", "2026-13")).status).toBe(400);
    expect((await payrollEmployee(store, "b", "2026-10")).status).toBe(404);
    const r = await payrollEmployee(store, "a", "2026-10");
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ ok: true, employee: { id: "a", name: "홍길동" }, biz: "사색찬미한정식", defaultPayDate: "2026-11-10", payslip: null });
    expect((r.body.events as unknown[]).length).toBe(10);
    expect(JSON.stringify(r.body)).not.toMatch(/"sig"|"phone"|"address"|ownerSig/);
  });

  it("전체 현황: 확정 직원 모두, 기록이 없으면 0원 예상, 확정하면 확정 금액으로 바뀐다", async () => {
    const o = await payrollOverview(store, "2026-10");
    const rows = o.body.rows as { id: string; status: string; gross: number }[];
    expect(rows.map((x) => [x.id, x.status, x.gross])).toEqual([["c", "draft", 0], ["a", "draft", 200000]]); // 김철수는 확정 전 계약이라 제외
    await confirmPayslip(store, { id: "a", month: "2026-10", input: { payDate: "2026-11-10" } }, NOW);
    const after = (await payrollOverview(store, "2026-10")).body.rows as { id: string; status: string; revision: number }[];
    expect(after.find((x) => x.id === "a")).toMatchObject({ status: "confirmed", revision: 1 });
  });
});

describe("급여 확정", () => {
  const post = (body: unknown, o: Parameters<typeof req>[1] = {}) => confirmPost(req("/api/admin/payroll/confirm", { method: "POST", body, ...o }));

  it("지급일이 없거나 미래 달이거나 확정 전 직원이면 거부한다", async () => {
    expect((await confirmPayslip(store, { id: "a", month: "2026-10", input: {} }, NOW)).status).toBe(400);
    expect((await confirmPayslip(store, { id: "a", month: "2026-12", input: { payDate: "2027-01-10" } }, NOW)).status).toBe(400);
    expect((await confirmPayslip(store, { id: "b", month: "2026-10", input: { payDate: "2026-11-10" } }, NOW)).status).toBe(404);
    expect((await confirmPayslip(store, { id: "a", month: "2026-10", input: { payDate: "2026-11-10", extraDeductions: [{ label: "가불", amount: 999999 }] } }, NOW)).status).toBe(400);
    expect(await store.listPayslips()).toEqual([]);
  });

  it("서버가 다시 계산해서 저장한다(클라이언트가 보낸 금액은 무시)", async () => {
    const r = await confirmPayslip(store, { id: "a", month: "2026-10", gross: 99999999, statement: { gross: 1 }, input: { payDate: "2026-11-10", extraEarnings: [{ label: "식대", amount: 30000 }] } }, NOW);
    expect(r.status).toBe(201);
    const rec = r.body.payslip as { statement: { gross: number; net: number }; revision: number; employeeName: string; employeeNo: string; payDate: string };
    expect(rec).toMatchObject({ revision: 1, employeeName: "홍길동", payDate: "2026-11-10", statement: { gross: 230000, net: 222410 } }); // 소득세 기본 3%(6,900원) + 지방소득세 690원
    expect(rec.employeeNo).toContain("관리번호");
    expect(await store.getPayslip("a", "2026-10")).toMatchObject({ statement: { gross: 230000 } });
  });

  it("이미 확정된 뒤 출퇴근 기록을 고쳐도 확정 금액은 바뀌지 않고, 다시 확정하면 차수가 올라가며 이전 금액이 남는다", async () => {
    await confirmPayslip(store, { id: "a", month: "2026-10", input: { payDate: "2026-11-10" } }, NOW);
    await shift("a", "2026-10-12"); // 4시간 추가
    expect((await store.getPayslip("a", "2026-10"))?.statement.gross).toBe(200000);
    const r = await confirmPayslip(store, { id: "a", month: "2026-10", input: { payDate: "2026-11-12" } }, new Date("2026-11-21T03:00:00.000Z"));
    expect(r.status).toBe(200);
    expect(r.body.payslip).toMatchObject({ revision: 2, payDate: "2026-11-12", statement: { gross: 240000 }, history: [{ revision: 1, gross: 200000, net: 193400 }] }); // 소득세 6,000원 + 지방소득세 600원
    expect((await store.listPayslips({ month: "2026-10" })).length).toBe(1);
  });

  it("퇴근 기록이 빠진 달은 확인(ack) 없이는 409, 확인하면 확정된다", async () => {
    await addEvent(store, { submissionId: "c", kind: "in", at: "2026-10-20T10:00", reason: "시험" }, NOW);
    const blocked = await confirmPayslip(store, { id: "c", month: "2026-10", input: { payDate: "2026-11-10" } }, NOW);
    expect(blocked.status).toBe(409);
    expect(blocked.body).toMatchObject({ code: "needs_ack" });
    expect(String((blocked.body.blocking as string[])[0])).toContain("퇴근 기록이 없는");
    expect(await store.listPayslips()).toEqual([]);
    expect((await confirmPayslip(store, { id: "c", month: "2026-10", input: { payDate: "2026-11-10", ack: true } }, NOW)).status).toBe(201);
  });

  it("설정한 공제율이 적용되어 저장된다", async () => {
    await store.putPayrollSettings({ rates: { pension: 4.5, health: 0, ltc: 0, employment: 1, localTax: 10 }, autoRates: false, deductBreak: false, updatedAt: NOW.toISOString() });
    const r = await confirmPayslip(store, { id: "a", month: "2026-10", input: { payDate: "2026-11-10", override: { incomeTax: 3000 } } }, NOW);
    const s = (r.body.payslip as { statement: { deductions: { key: string; amount: number }[]; deductionTotal: number; net: number } }).statement;
    expect(Object.fromEntries(s.deductions.map((d) => [d.key, d.amount]))).toEqual({ pension: 9000, employment: 2000, incomeTax: 3000, localTax: 300 });
    expect(s.net).toBe(200000 - 14300);
  });

  it("법정 요율 자동 적용: 직접 입력한 값 대신 그 해의 법정 요율로 계산한다", async () => {
    // 사업주가 예전에 잘못 입력한 값(국민연금 10%)이 저장돼 있어도 자동 적용이 켜져 있으면 무시한다.
    await store.putPayrollSettings({ rates: { pension: 10, health: 0, ltc: 0, employment: 0, localTax: 10 }, deductBreak: false, updatedAt: NOW.toISOString() }); // autoRates 없음 = 켜짐
    const r = await confirmPayslip(store, { id: "a", month: "2026-10", input: { payDate: "2026-11-10", override: { incomeTax: 3000 } } }, NOW);
    const s = (r.body.payslip as { statement: { deductions: { key: string; amount: number }[]; net: number } }).statement;
    // 총지급액 200,000원: 국민연금 4.75% · 건강보험 3.595% · 장기요양 건강보험료의 13.14%(10원 미만 절사) · 고용보험 0.9% · 지방소득세 소득세의 10%
    expect(Object.fromEntries(s.deductions.map((d) => [d.key, d.amount]))).toEqual({ pension: 9500, health: 7190, ltc: 940, employment: 1800, incomeTax: 3000, localTax: 300 });
    expect(s.net).toBe(200000 - (9500 + 7190 + 940 + 1800 + 3000 + 300));
  });

  it("법정 요율 자동 적용: 표에 없는 해는 직접 입력한 값을 쓰고, 끄면 항상 직접 입력한 값을 쓴다", () => {
    const manual = { rates: { pension: 4, health: 0, ltc: 0, employment: 0, localTax: 10 }, deductBreak: true, updatedAt: "" };
    expect(effectiveRates({ ...manual, autoRates: true }, "2026-10")).toMatchObject({ auto: true, rates: { pension: 4.75, health: 3.595, ltc: 13.14, employment: 0.9, localTax: 10 } });
    expect(effectiveRates(manual, "2026-10").auto).toBe(true); // autoRates 없음 = 켜짐
    expect(effectiveRates({ ...manual, autoRates: true }, "2099-01")).toEqual({ auto: false, rates: manual.rates }); // 요율 미반영 해: 옛 요율로 조용히 계산하지 않는다
    expect(effectiveRates({ ...manual, autoRates: false }, "2026-10")).toEqual({ auto: false, rates: manual.rates });
  });

  it("법정 요율 자동 적용: 설정 API가 켜짐·꺼짐을 저장하고, 현황·직원 화면은 적용된 요율을 내려 준다", async () => {
    expect((await settingsPut(req("/api/admin/payroll/settings", { method: "PUT", body: { autoRates: "yes" } }))).status).toBe(400);
    expect(await data(await settingsPut(req("/api/admin/payroll/settings", { method: "PUT", body: { autoRates: true } })))).toMatchObject({ ok: true, autoRates: true });
    const over = await data(await overviewGet(req("/api/admin/payroll/overview?month=2026-10")));
    expect(over).toMatchObject({ autoRates: true, statutory: { pension: 4.75, health: 3.595, ltc: 13.14, employment: 0.9, localTax: 10 } });
    expect((await data(await employeeGet(req("/api/admin/payroll/employee?id=a&month=2026-10")))).rates).toMatchObject({ pension: 4.75, employment: 0.9 });
    expect((await data(await overviewGet(req("/api/admin/payroll/overview?month=2099-01")))).statutory).toBeNull();
    await settingsPut(req("/api/admin/payroll/settings", { method: "PUT", body: { autoRates: false, rates: { pension: 4.5 } } }));
    expect(await data(await settingsGet(req("/api/admin/payroll/settings")))).toMatchObject({ autoRates: false, rates: { pension: 4.5 } });
    expect((await data(await employeeGet(req("/api/admin/payroll/employee?id=a&month=2026-10")))).rates).toMatchObject({ pension: 4.5, health: 0 });
  });

  it("API: 로그인·같은 출처가 없으면 거부하고, 있으면 저장한다", async () => {
    const body = { id: "a", month: "2026-10", input: { payDate: "2026-11-10" } };
    expect((await post(body, { cookie: null })).status).toBe(401);
    expect((await post(body, { origin: "http://evil.example" })).status).toBe(403);
    const ok = await post(body);
    expect([200, 201]).toContain(ok.status); // 시험 시계가 아니라 실제 시계 기준이므로 2026-10은 과거 달
    expect((await employeeGet(req("/api/admin/payroll/employee?id=a&month=2026-10"))).status).toBe(200);
    expect((await data(await employeeGet(req("/api/admin/payroll/employee?id=a&month=2026-10")))).payslip).toMatchObject({ revision: 1 });
    expect((await overviewGet(req("/api/admin/payroll/overview?month=2026-10", { cookie: null }))).status).toBe(401);
    expect((await overviewGet(req("/api/admin/payroll/overview?month=bad"))).status).toBe(400);
  });
});

describe("직원 휴무일 지정", () => {
  const put = (body: unknown, o: { cookie?: string | null; origin?: string | null } = {}) => leavePut(req("/api/admin/payroll/leave", { method: "PUT", body, ...o }));
  const leaveOf = async (id: string, month = "2026-10") => (await data(await employeeGet(req(`/api/admin/payroll/employee?id=${id}&month=${month}`)))).registeredLeave as string[];

  it("하루 또는 기간을 지정하고 지울 수 있으며, 중복 없이 날짜순으로 저장한다", async () => {
    expect((await put({ id: "a", from: "2026-10-12", on: true })).status).toBe(200);
    expect((await put({ id: "a", from: "2026-10-05", to: "2026-10-07", on: true })).status).toBe(200);
    expect((await put({ id: "a", from: "2026-10-06", on: true })).status).toBe(200); // 이미 있는 날
    expect(await leaveOf("a")).toEqual(["2026-10-05", "2026-10-06", "2026-10-07", "2026-10-12"]);
    expect((await put({ id: "a", from: "2026-10-06", on: false })).status).toBe(200);
    expect(await leaveOf("a")).toEqual(["2026-10-05", "2026-10-07", "2026-10-12"]);
    expect(await leaveOf("c")).toEqual([]);
  });
  it("다른 달 날짜는 그 달 화면에만 보이고, 급여 개요에도 달·직원별로 내려간다", async () => {
    await put({ id: "a", from: "2026-11-02", on: true });
    await put({ id: "a", from: "2026-10-02", on: true });
    expect(await leaveOf("a", "2026-11")).toEqual(["2026-11-02"]);
    const over = await data(await overviewGet(req("/api/admin/payroll/overview?month=2026-10")));
    expect(over.leave).toMatchObject({ a: ["2026-10-02"], c: [] });
  });
  it("급여 설정을 저장해도 지정한 휴무일은 지워지지 않는다", async () => {
    await put({ id: "a", from: "2026-10-12", on: true });
    await settingsPut(req("/api/admin/payroll/settings", { method: "PUT", body: { premiumPay: true, absenceDeduct: true } }));
    expect(await leaveOf("a")).toEqual(["2026-10-12"]);
    expect(await data(await settingsGet(req("/api/admin/payroll/settings")))).toMatchObject({ premiumPay: true, absenceDeduct: true });
  });
  it("검증: 로그인·같은 출처·확정된 직원·날짜 형식·기간 길이", async () => {
    const ok = { id: "a", from: "2026-10-12", on: true };
    expect((await put(ok, { cookie: null })).status).toBe(401);
    expect((await put(ok, { origin: "http://evil.example" })).status).toBe(403);
    expect((await put({ ...ok, id: "b" })).status).toBe(404); // 서명 대기 직원
    expect((await put({ ...ok, id: "zzz" })).status).toBe(404);
    expect((await put({ ...ok, from: "2026-13-40" })).status).toBe(400);
    expect((await put({ ...ok, from: "2026-10-12", to: "2026-10-01" })).status).toBe(400);
    expect((await put({ ...ok, from: "2026-10-01", to: "2026-11-15" })).status).toBe(400); // 31일 초과
    expect((await put({ id: "a", from: "2026-10-12" })).status).toBe(400); // on 없음
  });
});

describe("직원별 소득세율", () => {
  const put = (body: unknown, o: { cookie?: string | null; origin?: string | null } = {}) => taxRatePut(req("/api/admin/payroll/tax-rate", { method: "PUT", body, ...o }));
  const bundle = async (id: string) => data(await employeeGet(req(`/api/admin/payroll/employee?id=${id}&month=2026-10`)));

  it("따로 정하지 않으면 기본 3%(지방소득세 포함 3.3%)이고, 직원별로 바꾸거나 0으로 면제하거나 null로 되돌릴 수 있다", async () => {
    expect((await bundle("a")).incomeTaxRate).toBe(3);
    expect((await put({ id: "a", rate: 2 })).status).toBe(200);
    expect((await bundle("a")).incomeTaxRate).toBe(2);
    expect((await bundle("c")).incomeTaxRate).toBe(3);
    const over = await data(await overviewGet(req("/api/admin/payroll/overview?month=2026-10")));
    expect(over.taxRates).toMatchObject({ a: 2, c: 3 });
    expect((await put({ id: "a", rate: 0 })).status).toBe(200);
    expect((await bundle("a")).incomeTaxRate).toBe(0);
    expect((await put({ id: "a", rate: null })).status).toBe(200);
    expect((await bundle("a")).incomeTaxRate).toBe(3);
  });
  it("기본 세율이 급여 계산에 그대로 들어가고, 0으로 면제하면 소득세가 없다", async () => {
    const withTax = await bundle("a");
    expect(withTax.incomeTaxRate).toBe(3);
    await put({ id: "a", rate: 0 });
    expect((await bundle("a")).incomeTaxRate).toBe(0);
  });
  it("소수 둘째 자리까지 저장하고, 급여 설정을 저장해도 세율은 지워지지 않는다", async () => {
    await put({ id: "a", rate: 2.456 });
    await settingsPut(req("/api/admin/payroll/settings", { method: "PUT", body: { premiumPay: true } }));
    expect((await bundle("a")).incomeTaxRate).toBe(2.46);
  });
  it("검증: 로그인·같은 출처·확정된 직원·세율 범위", async () => {
    const ok = { id: "a", rate: 3 };
    expect((await put(ok, { cookie: null })).status).toBe(401);
    expect((await put(ok, { origin: "http://evil.example" })).status).toBe(403);
    expect((await put({ ...ok, id: "b" })).status).toBe(404);
    expect((await put({ ...ok, id: "zzz" })).status).toBe(404);
    expect((await put({ ...ok, rate: -1 })).status).toBe(400);
    expect((await put({ ...ok, rate: 51 })).status).toBe(400);
    expect((await put({ id: "a" })).status).toBe(400); // rate 없음(되돌리려면 null)
    expect((await put({ id: "a", rate: "3" })).status).toBe(400);
  });
});

describe("지급 완료 표시와 일괄 확정", () => {
  const overviewRows = async () => ((await payrollOverview(store, "2026-10")).body.rows as { id: string; status: string; paidOn: string }[]);

  it("확정한 급여에 지급일을 적고 지울 수 있으며, 개요에 내려간다", async () => {
    await confirmPayslip(store, { id: "a", month: "2026-10", input: { payDate: "2026-11-10" } }, NOW);
    expect((await overviewRows()).find((r) => r.id === "a")?.paidOn).toBe("");
    expect((await markPayslipPaid(store, { id: "a", month: "2026-10", paid: true, date: "2026-11-10" }, NOW)).status).toBe(200);
    expect((await overviewRows()).find((r) => r.id === "a")?.paidOn).toBe("2026-11-10");
    expect((await markPayslipPaid(store, { id: "a", month: "2026-10", paid: false }, NOW)).status).toBe(200);
    expect((await overviewRows()).find((r) => r.id === "a")?.paidOn).toBe("");
  });
  it("날짜를 안 보내면 오늘(한국 날짜)로 적는다", async () => {
    await confirmPayslip(store, { id: "a", month: "2026-10", input: { payDate: "2026-11-10" } }, NOW);
    const r = await markPayslipPaid(store, { id: "a", month: "2026-10", paid: true }, NOW);
    expect(r.body.paidOn).toBe("2026-11-20");
  });
  it("다시 확정하면 금액이 바뀔 수 있어 지급 표시는 사라진다", async () => {
    await confirmPayslip(store, { id: "a", month: "2026-10", input: { payDate: "2026-11-10" } }, NOW);
    await markPayslipPaid(store, { id: "a", month: "2026-10", paid: true, date: "2026-11-10" }, NOW);
    await shift("a", "2026-10-12");
    await confirmPayslip(store, { id: "a", month: "2026-10", input: { payDate: "2026-11-12" } }, NOW);
    expect((await overviewRows()).find((r) => r.id === "a")?.paidOn).toBe("");
  });
  it("검증: 확정 전 직원 404, 월·paid·날짜 형식 400, 로그인·같은 출처", async () => {
    expect((await markPayslipPaid(store, { id: "a", month: "2026-10", paid: true }, NOW)).status).toBe(404);
    await confirmPayslip(store, { id: "a", month: "2026-10", input: { payDate: "2026-11-10" } }, NOW);
    expect((await markPayslipPaid(store, { id: "a", month: "2026-1", paid: true }, NOW)).status).toBe(400);
    expect((await markPayslipPaid(store, { id: "a", month: "2026-10" }, NOW)).status).toBe(400);
    expect((await markPayslipPaid(store, { id: "a", month: "2026-10", paid: true, date: "2026-13-40" }, NOW)).status).toBe(400);
    const ok = { id: "a", month: "2026-10", paid: true };
    expect((await paidPut(req("/x", { method: "PUT", body: ok, cookie: null }))).status).toBe(401);
    expect((await paidPut(req("/x", { method: "PUT", body: ok, origin: "http://evil.example" }))).status).toBe(403);
    expect((await paidPut(req("/x", { method: "PUT", body: ok }))).status).toBe(200);
  });

  it("일괄 확정: 문제없는 직원만 계약서의 급여일로 확정하고, 이미 확정한 직원·서명 대기 직원은 건드리지 않는다", async () => {
    await confirmPayslip(store, { id: "c", month: "2026-10", input: { payDate: "2026-11-03" } }, NOW);
    const r = await confirmAllClean(store, { month: "2026-10" }, NOW);
    expect(r.body).toMatchObject({ ok: true, confirmed: ["홍길동"], skipped: [] });
    expect((await store.getPayslip("a", "2026-10"))?.payDate).toBe("2026-11-10");
    expect((await store.getPayslip("c", "2026-10"))?.payDate).toBe("2026-11-03"); // 그대로
    expect(await store.getPayslip("b", "2026-10")).toBeNull();
    expect((await confirmAllClean(store, { month: "2026-10" }, NOW)).body).toMatchObject({ confirmed: [], skipped: [] }); // 다시 눌러도 변화 없음
  });
  it("일괄 확정: 확인이 필요한 직원(퇴근 기록 누락)은 확정하지 않고 이유를 알려 준다", async () => {
    await addEvent(store, { submissionId: "c", kind: "in", at: "2026-10-20T10:00", reason: "시험" }, NOW);
    const r = await confirmAllClean(store, { month: "2026-10" }, NOW);
    expect(r.body.confirmed).toEqual(["홍길동"]);
    expect(r.body.skipped).toEqual([{ name: "이영희", reason: expect.stringContaining("확인이 필요") }]);
    expect(await store.getPayslip("c", "2026-10")).toBeNull();
  });
  it("일괄 확정: 급여일이 없는 계약은 건너뛰고, 아직 시작하지 않은 달·잘못된 월은 거절한다", async () => {
    await store.insertSubmission({ ...sub("d", "박민수"), configSnapshot: { ...sub("d", "박민수").configSnapshot, payDay: "" } });
    const r = await confirmAllClean(store, { month: "2026-10" }, NOW);
    expect((r.body.skipped as { name: string }[]).map((x) => x.name)).toContain("박민수");
    expect((await confirmAllClean(store, { month: "2027-01" }, NOW)).status).toBe(400);
    expect((await confirmAllClean(store, { month: "x" }, NOW)).status).toBe(400);
  });
  it("일괄 확정 API: 로그인·같은 출처 필요", async () => {
    expect((await confirmAllPost(req("/x", { method: "POST", body: { month: "2026-10" }, cookie: null }))).status).toBe(401);
    expect((await confirmAllPost(req("/x", { method: "POST", body: { month: "2026-10" }, origin: "http://evil.example" }))).status).toBe(403);
    expect((await confirmAllPost(req("/x", { method: "POST", body: { month: "2026-10" } }))).status).toBe(200);
  });
});

describe("급여 개요의 확인할 것", () => {
  const checks = async () => (await payrollOverview(store, "2026-10")).body.checks as { level: string; text: string; people: { id: string; name: string }[] }[];

  it("미확정 직원이 있는 지난 달은 '확정하세요', 퇴근 누락이 있으면 '꼭 확인'이 먼저 온다", async () => {
    await addEvent(store, { submissionId: "c", kind: "in", at: "2026-10-20T10:00", reason: "시험" }, NOW);
    const c = await checks();
    expect(c[0]).toMatchObject({ level: "must", people: [{ id: "c", name: "이영희" }] });
    expect(c.some((i) => i.level === "check" && i.people.some((p) => p.id === "a"))).toBe(true);
  });
  it("확정 후 지급 표시가 없으면 안내하고, 지급 완료로 표시하면 사라진다", async () => {
    await confirmAllClean(store, { month: "2026-10" }, NOW);
    const before = await checks();
    expect(before.some((i) => i.text.includes("지급 완료") && i.people.length > 0)).toBe(true);
    for (const id of ["a", "c"]) await markPayslipPaid(store, { id, month: "2026-10", paid: true, date: "2026-11-10" }, NOW);
    // 시험 직원의 시급(10,000원)은 기본 최저시급보다 낮아 그 경고만 남는다. 지급 관련 안내는 모두 사라진다.
    const after = await checks();
    expect(after).toMatchObject([{ level: "check", text: expect.stringContaining("최저시급") }]);
    expect(after.some((i) => i.text.includes("지급"))).toBe(false);
  });
});

describe("퇴직금 예상 계산", () => {
  const leaver = () => {
    const base = sub("e", "최퇴사");
    return { ...base, configSnapshot: { ...base.configSnapshot, start: "2025-01-01", termType: "fixed" as const, end: "2026-10-31" } };
  };
  beforeEach(async () => {
    await store.insertSubmission(leaver());
  });

  it("마지막 근로일을 안 주면 계약 종료일로 계산하고, 퇴직 전 3개월의 확정·예상 금액을 구분한다", async () => {
    await confirmPayslip(store, { id: "e", month: "2026-10", input: { payDate: "2026-11-10" } }, NOW);
    const r = await severanceEstimate(store, "e", null);
    expect(r.status).toBe(200);
    const res = r.body.result as { lastDay: string; tenureDays: number; months: { month: string; source: string }[]; eligible: boolean | null; payBy: string };
    expect(res).toMatchObject({ lastDay: "2026-10-31", tenureDays: 669, payBy: "2026-11-14" });
    expect(res.months.map((x) => `${x.month}:${x.source}`)).toEqual(["2026-08:estimate", "2026-09:estimate", "2026-10:confirmed"]);
    expect(res.eligible).toBeNull(); // 근무표도 기록도 없어 주당 시간을 알 수 없다
  });
  it("마지막 근로일을 직접 정하면 그 날짜 기준으로 계산한다", async () => {
    const r = await severanceEstimate(store, "e", "2026-06-15");
    expect((r.body.result as { months: { month: string }[] }).months.map((x) => x.month)).toEqual(["2026-03", "2026-04", "2026-05"]);
  });
  it("검증: 직원·근로 개시일·마지막 근로일(없음·형식·개시일 이전)", async () => {
    expect((await severanceEstimate(store, "zzz", null)).status).toBe(404);
    expect((await severanceEstimate(store, "b", null)).status).toBe(404); // 서명 대기
    expect((await severanceEstimate(store, "a", null)).status).toBe(400); // 종료일 없음, 날짜도 안 줌
    expect((await severanceEstimate(store, "e", "2026-13-40")).status).toBe(400);
    expect((await severanceEstimate(store, "e", "2024-12-31")).status).toBe(400); // 근로 개시일보다 빠름
  });
  it("API: 로그인 필요, 날짜 없이 호출하면 종료일로 계산한다", async () => {
    expect((await severanceGet(req("/x?id=e", { cookie: null }))).status).toBe(401);
    const ok = await severanceGet(req("/x?id=e"));
    expect(ok.status).toBe(200);
    expect((await data(ok)).result.lastDay).toBe("2026-10-31");
  });
  it("급여 개요: 계약 종료일을 내려 주고, 종료일이 그 달이면 퇴직금 안내가 나온다", async () => {
    const over = (await payrollOverview(store, "2026-10")).body as { contractEnd: Record<string, string>; checks: { text: string; level: string; people: { id: string }[] }[] };
    expect(over.contractEnd).toMatchObject({ e: "2026-10-31", a: "" });
    const item = over.checks.find((i) => i.text.includes("퇴직금"));
    expect(item).toMatchObject({ level: "check", people: [{ id: "e" }] });
    const other = (await payrollOverview(store, "2026-09")).body as { checks: { text: string }[] };
    expect(other.checks.some((i) => i.text.includes("퇴직금"))).toBe(false);
  });
});

describe("출근 기록 확인 알림톡 중복 방지", () => {
  const body = (extra: Record<string, unknown> = {}) => ({ method: "POST", body: { id: "a", month: "2026-10", ...extra } });
  beforeEach(() => {
    for (const k of ["SOLAPI_API_KEY", "SOLAPI_API_SECRET", "SOLAPI_FROM", "SOLAPI_KAKAO_PFID", "SOLAPI_TPL_ABSENCE"]) delete process.env[k];
  });

  it("로그인과 같은 출처가 필요하다", async () => {
    expect((await absenceNotifyPost(req("/api/admin/payroll/absence-notify", { ...body(), cookie: null }))).status).toBe(401);
    expect((await absenceNotifyPost(req("/api/admin/payroll/absence-notify", { ...body(), origin: "http://evil.example" }))).status).toBe(403);
  });
  it("오늘 이미 보냈으면 확인(force) 없이는 보내지 않는다", async () => {
    await recordAbsenceNotice(store, "a", "2026-10", new Date());
    const blocked = await absenceNotifyPost(req("/api/admin/payroll/absence-notify", body()));
    expect(blocked.status).toBe(409);
    // force를 주면 중복 방지는 통과한다(이 시험 환경에는 알림톡 설정이 없어 그다음 단계에서 503).
    expect((await absenceNotifyPost(req("/api/admin/payroll/absence-notify", body({ force: true })))).status).toBe(503);
  });
  it("보낸 적이 없거나 어제 보낸 것이면 중복으로 보지 않는다", async () => {
    expect((await absenceNotifyPost(req("/api/admin/payroll/absence-notify", body()))).status).toBe(503);
    const yesterday = new Date(Date.now() - 36 * 3_600_000);
    await recordAbsenceNotice(store, "a", "2026-10", yesterday);
    const cur = await loadPayrollSettings(store);
    expect(noticedToday(cur, "a", "2026-10")).toBe(false);
    expect(absenceNoticeOf(cur, "a", "2026-10")).toBe(yesterday.toISOString());
    expect((await absenceNotifyPost(req("/api/admin/payroll/absence-notify", body()))).status).toBe(503);
  });
  it("발송 기록은 다른 급여 설정을 지우지 않고, 오래된 것부터 200건까지만 남긴다", async () => {
    await store.putPayrollSettings({ ...defaultPayrollSettings(), premiumPay: true, updatedAt: NOW.toISOString() });
    await recordAbsenceNotice(store, "a", "2026-10", NOW);
    expect(await loadPayrollSettings(store)).toMatchObject({ premiumPay: true });
    for (let i = 0; i < 205; i++) await recordAbsenceNotice(store, `e${i}`, "2026-10", new Date(NOW.getTime() + (i + 1) * 1000));
    const n = (await loadPayrollSettings(store)).absenceNotices ?? {};
    expect(Object.keys(n)).toHaveLength(200);
    expect(n["a:2026-10"]).toBeUndefined(); // 가장 오래된 기록부터 밀려난다
    expect(n["e204:2026-10"]).toBeDefined();
  });
});
