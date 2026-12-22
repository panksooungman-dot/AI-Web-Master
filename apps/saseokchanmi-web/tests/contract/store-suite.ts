import { beforeEach, describe, expect, it } from "vitest";
import { buildConfig } from "@/lib/contract";
import type { ContractStore, SubmissionRecord } from "@/lib/contract/server/store";

/**
 * ContractStore 구현이 지켜야 하는 동작. 메모리 저장소와 Postgres 저장소에 같은 시험을 적용해
 * 둘이 똑같이 동작하는지 확인한다.
 */
const PNG = "data:image/png;base64," + "iVBORw0KGgo".repeat(30);

const sub = (over: Partial<SubmissionRecord> = {}): SubmissionRecord => ({
  id: "sub-1",
  configToken: "tok-1",
  configSnapshot: buildConfig(null, { type: "hourly", wage: "12000", label: "" }),
  name: "홍길동",
  phone: "010-1234-5678",
  address: "경기 파주시 광탄면 만장산로 1",
  sig: PNG,
  signedAt: "2026-11-14T09:00:00.000Z",
  insForm: null,
  ownerSig: null,
  countersignedAt: null,
  editedAt: null,
  ...over,
});

export function storeSuite(name: string, make: () => Promise<ContractStore>) {
  describe(`ContractStore — ${name}`, () => {
    let store: ContractStore;
    beforeEach(async () => {
      store = await make();
    });

    it("직원 계약: 저장·조회·수정(같은 토큰은 덮어쓰기)·목록(최신순)·삭제", async () => {
      expect(await store.getConfig("nope")).toBeNull();
      await store.putConfig({ token: "a", config: { label: "가", wage: "11000" }, createdAt: "2026-11-01T00:00:00.000Z", updatedAt: "2026-11-01T00:00:00.000Z" });
      await store.putConfig({ token: "b", config: { label: "나", ins: { emp: "y", acc: "y", pen: "n", hlt: "n" } }, createdAt: "2026-11-02T00:00:00.000Z", updatedAt: "2026-11-02T00:00:00.000Z" });
      expect((await store.listConfigs()).map((c) => c.token)).toEqual(["b", "a"]);
      expect((await store.getConfig("b"))?.config.ins).toEqual({ emp: "y", acc: "y", pen: "n", hlt: "n" });
      await store.putConfig({ token: "a", config: { label: "가", wage: "12000" }, createdAt: "2026-11-01T00:00:00.000Z", updatedAt: "2026-11-03T00:00:00.000Z" });
      expect((await store.getConfig("a"))?.config.wage).toBe("12000");
      expect(await store.listConfigs()).toHaveLength(2);
      expect(await store.deleteConfig("a")).toBe(true);
      expect(await store.deleteConfig("a")).toBe(false);
      expect(await store.getConfig("a")).toBeNull();
    });

    it("공통 설정: 없으면 null, 저장하면 같은 값, 다시 저장하면 교체", async () => {
      expect(await store.getSettings()).toBeNull();
      const rec = { company: { biz: "사색찬미한정식", owner: "황명분", tel: "031-945-8004", addr: "경기 파주시", ownerSig: PNG, watermark: true }, minWage: 10320, updatedAt: "2026-11-14T00:00:00.000Z" };
      await store.putSettings(rec);
      expect(await store.getSettings()).toEqual(rec);
      await store.putSettings({ ...rec, minWage: 11000, company: { ...rec.company, ownerSig: "" } });
      const next = await store.getSettings();
      expect(next?.minWage).toBe(11000);
      expect(next?.company.ownerSig).toBe("");
    });

    it("제출: 저장하면 스냅샷·서명·사유서가 그대로 돌아온다", async () => {
      const ins = { r: { pen: "1", hlt: "1" }, other: "", birth: "900101", detail: "주 12시간", c: [true, true, true] };
      expect(await store.insertSubmission(sub({ insForm: ins }))).toBe(true);
      const got = await store.getSubmission("sub-1");
      expect(got).toEqual(sub({ insForm: ins }));
      expect(await store.getSubmissionByToken("tok-1")).toEqual(got);
      expect(await store.getSubmission("nope")).toBeNull();
      expect(await store.getSubmissionByToken("nope")).toBeNull();
    });

    it("한 직원 계약(토큰)에는 제출 1건만: 두 번째와 동시 제출은 거부", async () => {
      expect(await store.insertSubmission(sub())).toBe(true);
      expect(await store.insertSubmission(sub({ id: "sub-2" }))).toBe(false);
      const results = await Promise.all([store.insertSubmission(sub({ id: "x1", configToken: "tok-9" })), store.insertSubmission(sub({ id: "x2", configToken: "tok-9" }))]);
      expect(results.filter(Boolean)).toHaveLength(1);
      expect(await store.listSubmissions()).toHaveLength(2);
    });

    it("제출 목록은 최근 제출이 먼저", async () => {
      await store.insertSubmission(sub({ id: "old", configToken: "t-old", signedAt: "2026-11-01T00:00:00.000Z" }));
      await store.insertSubmission(sub({ id: "new", configToken: "t-new", signedAt: "2026-11-10T00:00:00.000Z" }));
      expect((await store.listSubmissions()).map((s) => s.id)).toEqual(["new", "old"]);
    });

    it("제출 수정: 보낸 항목만 바뀌고 id·토큰은 못 바꾼다, 없는 건 null", async () => {
      await store.insertSubmission(sub());
      const next = await store.updateSubmission("sub-1", { name: "홍길순", editedAt: "2026-11-15T00:00:00.000Z", id: "hacked", configToken: "hacked" } as Partial<SubmissionRecord>);
      expect(next).toMatchObject({ id: "sub-1", configToken: "tok-1", name: "홍길순", phone: "010-1234-5678", sig: PNG, editedAt: "2026-11-15T00:00:00.000Z" });
      const signed = await store.updateSubmission("sub-1", { ownerSig: PNG, countersignedAt: "2026-11-16T00:00:00.000Z" });
      expect(signed).toMatchObject({ ownerSig: PNG, countersignedAt: "2026-11-16T00:00:00.000Z", name: "홍길순" });
      expect(await store.updateSubmission("sub-1", {})).toMatchObject({ name: "홍길순" });
      expect(await store.updateSubmission("nope", { name: "x" })).toBeNull();
    });

    it("계약 설정을 지워도 제출 건은 남는다. 제출 삭제는 한 번만 성공", async () => {
      await store.putConfig({ token: "tok-1", config: {}, createdAt: "2026-11-01T00:00:00.000Z", updatedAt: "2026-11-01T00:00:00.000Z" });
      await store.insertSubmission(sub());
      await store.deleteConfig("tok-1");
      expect(await store.getSubmission("sub-1")).not.toBeNull();
      expect(await store.deleteSubmission("sub-1")).toBe(true);
      expect(await store.deleteSubmission("sub-1")).toBe(false);
    });

    it("출퇴근 PIN: 저장·덮어쓰기·목록·삭제", async () => {
      expect(await store.getClockPin("s1")).toBeNull();
      await store.putClockPin({ submissionId: "s1", hash: "aa", salt: "bb", updatedAt: "2026-11-15T00:00:00.000Z" });
      await store.putClockPin({ submissionId: "s2", hash: "cc", salt: "dd", updatedAt: "2026-11-15T00:00:00.000Z" });
      await store.putClockPin({ submissionId: "s1", hash: "ee", salt: "ff", updatedAt: "2026-11-16T00:00:00.000Z" });
      expect(await store.getClockPin("s1")).toEqual({ submissionId: "s1", hash: "ee", salt: "ff", updatedAt: "2026-11-16T00:00:00.000Z" });
      expect((await store.listClockPins()).map((p) => p.submissionId).sort()).toEqual(["s1", "s2"]);
      expect(await store.deleteClockPin("s1")).toBe(true);
      expect(await store.deleteClockPin("s1")).toBe(false);
    });

    it("출퇴근 기록: 시간순 목록·기간/직원 조건·직원별 마지막 기록", async () => {
      const ev = (id: string, submissionId: string, kind: "in" | "out", at: string) => ({ id, submissionId, kind, at, source: "device" as const, note: "" });
      await store.insertClockEvent(ev("e2", "s1", "out", "2026-11-15T09:00:00.000Z"));
      await store.insertClockEvent(ev("e1", "s1", "in", "2026-11-15T01:00:00.000Z"));
      await store.insertClockEvent(ev("e3", "s2", "in", "2026-11-15T02:00:00.000Z"));
      expect((await store.listClockEvents()).map((e) => e.id)).toEqual(["e1", "e3", "e2"]);
      expect((await store.listClockEvents({ submissionId: "s1" })).map((e) => e.id)).toEqual(["e1", "e2"]);
      expect((await store.listClockEvents({ from: "2026-11-15T02:00:00.000Z", to: "2026-11-15T09:00:00.000Z" })).map((e) => e.id)).toEqual(["e3"]);
      const last = await store.lastClockEvents();
      expect(last.s1).toMatchObject({ id: "e2", kind: "out", source: "device", note: "" });
      expect(last.s2).toMatchObject({ id: "e3", kind: "in" });
    });

    it("출퇴근 기록 수정·삭제와 정정 이력", async () => {
      await store.insertClockEvent({ id: "e1", submissionId: "s1", kind: "in", at: "2026-11-15T01:00:00.000Z", source: "device", note: "" });
      expect(await store.getClockEvent("nope")).toBeNull();
      expect(await store.getClockEvent("e1")).toMatchObject({ kind: "in", source: "device" });
      const upd = await store.updateClockEvent("e1", { at: "2026-11-15T00:30:00.000Z", source: "admin", note: "정정" });
      expect(upd).toEqual({ id: "e1", submissionId: "s1", kind: "in", at: "2026-11-15T00:30:00.000Z", source: "admin", note: "정정" });
      expect(await store.updateClockEvent("e1", {})).toMatchObject({ at: "2026-11-15T00:30:00.000Z" });
      expect(await store.updateClockEvent("nope", { kind: "out" })).toBeNull();
      expect(await store.deleteClockEvent("e1")).toBe(true);
      expect(await store.deleteClockEvent("e1")).toBe(false);

      const a = (id: string, at: string, submissionId = "s1") => ({ id, eventId: "e1", submissionId, action: "edit" as const, before: { kind: "in" as const, at: "x" }, after: { kind: "out" as const, at: "y" }, reason: "사유", at });
      await store.insertClockAudit({ ...a("a2", "2026-11-16T00:00:00.000Z"), action: "delete", after: null });
      await store.insertClockAudit({ ...a("a1", "2026-11-15T00:00:00.000Z"), action: "add", before: null });
      await store.insertClockAudit(a("a3", "2026-11-17T00:00:00.000Z", "s2"));
      expect((await store.listClockAudit()).map((x) => x.id)).toEqual(["a1", "a2", "a3"]);
      expect((await store.listClockAudit({ submissionId: "s1" })).map((x) => x.id)).toEqual(["a1", "a2"]);
      expect((await store.listClockAudit({ from: "2026-11-16T00:00:00.000Z", to: "2026-11-17T00:00:00.000Z" })).map((x) => x.id)).toEqual(["a2"]);
      expect(await store.listClockAudit({ submissionId: "s1" })).toMatchObject([{ action: "add", before: null, after: { kind: "out" } }, { action: "delete", before: { kind: "in" }, after: null }]);
    });

    it("급여: 설정 저장·덮어쓰기, 명세서는 직원·달마다 1건(다시 저장하면 덮어쓰기)이고 목록은 최신 달부터", async () => {
      expect(await store.getPayrollSettings()).toBeNull();
      const set = { rates: { pension: 4.5, health: 3.545, ltc: 12.95, employment: 0.9, localTax: 10 }, deductBreak: true, updatedAt: "2026-11-15T00:00:00.000Z" };
      await store.putPayrollSettings(set);
      expect(await store.getPayrollSettings()).toEqual(set);
      await store.putPayrollSettings({ ...set, deductBreak: false, updatedAt: "2026-11-16T00:00:00.000Z" });
      expect(await store.getPayrollSettings()).toMatchObject({ deductBreak: false, rates: { health: 3.545 } });

      const stmt = (gross: number) => ({ month: "2026-10", earnings: [{ key: "base", label: "기본급", amount: gross, basis: "b" }], deductions: [], gross, deductionTotal: 0, net: gross, work: { workedMin: 60, workedDays: 1, scheduledMin: null, deductBreak: true }, blocking: [], notes: [] });
      const slip = (id: string, submissionId: string, month: string, gross: number, confirmedAt: string) => ({
        id, submissionId, month, revision: 1, confirmedAt, payDate: "2026-12-10", employeeName: "홍길동", employeeNo: "관리번호 s1", biz: "사색찬미한정식", owner: "황",
        statement: { ...stmt(gross), month }, input: { payDate: "2026-12-10", extraEarnings: [], extraDeductions: [], override: {}, ack: false }, history: [],
      });
      expect(await store.getPayslip("s1", "2026-10")).toBeNull();
      await store.putPayslip(slip("p1", "s1", "2026-10", 100000, "2026-11-01T00:00:00.000Z"));
      await store.putPayslip(slip("p2", "s2", "2026-10", 200000, "2026-11-02T00:00:00.000Z"));
      await store.putPayslip(slip("p3", "s1", "2026-11", 300000, "2026-12-01T00:00:00.000Z"));
      expect((await store.listPayslips()).map((x) => x.id)).toEqual(["p3", "p2", "p1"]);
      expect((await store.listPayslips({ month: "2026-10" })).map((x) => x.id)).toEqual(["p2", "p1"]);
      expect((await store.listPayslips({ submissionId: "s1" })).map((x) => x.id)).toEqual(["p3", "p1"]);
      // 같은 직원·달로 다시 저장하면 덮어쓴다(새 id·차수로).
      await store.putPayslip({ ...slip("p1b", "s1", "2026-10", 150000, "2026-11-05T00:00:00.000Z"), revision: 2, history: [{ revision: 1, confirmedAt: "2026-11-01T00:00:00.000Z", gross: 100000, net: 100000 }] });
      expect((await store.listPayslips({ month: "2026-10" })).length).toBe(2);
      expect(await store.getPayslip("s1", "2026-10")).toMatchObject({ id: "p1b", revision: 2, statement: { gross: 150000 }, history: [{ revision: 1, gross: 100000 }] });
    });

    it("입금 확인: 같은 입금은 한 번만 저장, 최신순·기간 조회, 확인·메모 수정, 오래된 건 정리, 해석 실패 건은 항상 저장", async () => {
      const dep = (id: string, occurredAt: string, amount = 1000, depositor = "박성만") => ({ id, amount, depositor, occurredAt, receivedAt: occurredAt, confirmedAt: null, memo: "" });
      expect(await store.insertDeposit(dep("d1", "2026-11-26T10:30:00.000Z"))).toBe(true);
      expect(await store.insertDeposit(dep("d1b", "2026-11-26T10:30:00.000Z"))).toBe(false); // 같은 시각·금액·입금자명
      expect(await store.insertDeposit(dep("d2", "2026-11-26T10:30:00.000Z", 2000))).toBe(true); // 금액이 다르면 다른 입금
      expect(await store.insertDeposit(dep("d3", "2026-11-25T01:00:00.000Z", 5000, "김철수"))).toBe(true);
      const bad = { id: "u1", amount: 0, depositor: "(해석 실패)", occurredAt: "2026-11-26T11:00:00.000Z", receivedAt: "2026-11-26T11:00:00.000Z", confirmedAt: null, memo: "원문", unparsed: true };
      expect(await store.insertDeposit(bad)).toBe(true);
      expect(await store.insertDeposit({ ...bad, id: "u2" })).toBe(true);

      const all = await store.listDeposits();
      expect(all.map((d) => d.id)).toEqual(["u2", "u1", "d2", "d1", "d3"]); // 입금 시각 내림차순, 같은 시각은 id 내림차순
      expect(all.find((d) => d.id === "u1")).toMatchObject({ unparsed: true, amount: 0, memo: "원문" });
      expect(all.find((d) => d.id === "d1")).not.toHaveProperty("unparsed");
      expect(typeof all[0].amount).toBe("number");
      expect((await store.listDeposits({ from: "2026-11-26T00:00:00.000Z" })).map((d) => d.id)).toEqual(["u2", "u1", "d2", "d1"]);
      expect((await store.listDeposits({ from: "2026-11-25T00:00:00.000Z", to: "2026-11-26T00:00:00.000Z" })).map((d) => d.id)).toEqual(["d3"]);

      expect(await store.updateDeposit("nope", { memo: "x" })).toBeNull();
      expect(await store.updateDeposit("d1", { confirmedAt: "2026-11-26T10:40:00.000Z", memo: "3번" })).toMatchObject({ id: "d1", confirmedAt: "2026-11-26T10:40:00.000Z", memo: "3번" });
      expect(await store.updateDeposit("d1", { confirmedAt: null })).toMatchObject({ confirmedAt: null, memo: "3번" }); // 보내지 않은 항목은 그대로
      expect(await store.updateDeposit("d1", {})).toMatchObject({ memo: "3번" });
      expect(await store.updateDeposit("d1", { receipt: "needed" })).toMatchObject({ receipt: "needed", memo: "3번" });
      expect(await store.updateDeposit("d1", { memo: "4번" })).toMatchObject({ receipt: "needed", memo: "4번" }); // 다른 항목만 바꿔도 현금영수증 표시는 그대로
      expect((await store.listDeposits()).find((d) => d.id === "d1")).toMatchObject({ receipt: "needed" });
      expect(await store.updateDeposit("d1", { receipt: "done" })).toMatchObject({ receipt: "done" });
      expect(await store.updateDeposit("d1", { receipt: null })).not.toHaveProperty("receipt");
      expect(await store.updateDeposit("d1", { memo: "3번" })).toMatchObject({ memo: "3번" });

      expect(await store.purgeDepositsBefore("2026-11-26T00:00:00.000Z")).toBe(1);
      expect((await store.listDeposits()).map((d) => d.id)).toEqual(["u2", "u1", "d2", "d1"]);
      expect(await store.purgeDepositsBefore("2026-11-26T00:00:00.000Z")).toBe(0);
    });

    it("입금 설정: 제외 이름과 마지막 수신 시각은 서로 덮어쓰지 않는다", async () => {
      expect(await store.getDepositSettings()).toEqual({ excludeNames: [], lastIngestAt: null });
      await store.touchDepositIngest("2026-11-26T10:00:00.000Z");
      await store.putDepositExcludes(["나이스", "KIS"]);
      expect(await store.getDepositSettings()).toEqual({ excludeNames: ["나이스", "KIS"], lastIngestAt: "2026-11-26T10:00:00.000Z" });
      await store.touchDepositIngest("2026-11-26T11:00:00.000Z");
      await store.putDepositExcludes([]);
      expect(await store.getDepositSettings()).toEqual({ excludeNames: [], lastIngestAt: "2026-11-26T11:00:00.000Z" });
    });

    it("출근 위치 확인 설정: 기본은 꺼짐이고 저장한 값이 그대로 돌아온다", async () => {
      expect(await store.getClockGeo()).toEqual({ enabled: false, lat: null, lng: null, radiusM: 200, updatedAt: "" });
      const on = { enabled: true, lat: 37.5, lng: 127.0, radiusM: 300, updatedAt: "2026-12-21T01:00:00.000Z" };
      await store.putClockGeo(on);
      expect(await store.getClockGeo()).toEqual(on);
      await store.putClockGeo({ ...on, enabled: false, updatedAt: "2026-12-21T02:00:00.000Z" });
      expect(await store.getClockGeo()).toEqual({ ...on, enabled: false, updatedAt: "2026-12-21T02:00:00.000Z" });
    });

    it("주간 근무표: 저장한 적 없는 주는 빈 기록이고, 저장한 값이 주별로 따로 돌아온다", async () => {
      expect(await store.getWeek("2026-12-21")).toEqual({ week: "2026-12-21", cells: {}, presets: [], updatedAt: "" });
      const rec = {
        week: "2026-12-21",
        cells: { a: { "2026-12-21": { t: "work" as const, s: "09:30", e: "18:00" }, "2026-12-22": { t: "off" as const } } },
        presets: [{ s: "12:00", e: "20:00" }],
        updatedAt: "2026-12-20T01:00:00.000Z",
      };
      await store.putWeek(rec);
      expect(await store.getWeek("2026-12-21")).toEqual(rec);
      expect((await store.getWeek("2026-12-28")).cells).toEqual({});
      await store.putWeek({ ...rec, cells: {}, updatedAt: "2026-12-20T02:00:00.000Z" }); // 덮어쓰기
      expect((await store.getWeek("2026-12-21")).cells).toEqual({});
    });

    it("월 마감: 다룬 적 없는 달은 잠기지 않은 빈 기록이고, 저장한 값이 달별로 따로 돌아오며 목록은 달 순서다", async () => {
      expect(await store.getMonthLock("2026-11")).toEqual({ month: "2026-11", locked: false, history: [], updatedAt: "" });
      expect(await store.listMonthLocks()).toEqual([]);
      const rec = { month: "2026-11", locked: true, history: [{ action: "lock" as const, at: "2026-12-02T01:00:00.000Z", reason: "급여 확정" }], updatedAt: "2026-12-02T01:00:00.000Z" };
      await store.putMonthLock({ month: "2026-10", locked: false, history: [], updatedAt: "2026-12-01T01:00:00.000Z" });
      await store.putMonthLock(rec);
      expect(await store.getMonthLock("2026-11")).toEqual(rec);
      expect((await store.getMonthLock("2026-12")).locked).toBe(false);
      expect((await store.listMonthLocks()).map((m) => m.month)).toEqual(["2026-10", "2026-11"]);
      await store.putMonthLock({ ...rec, locked: false, history: [...rec.history, { action: "unlock" as const, at: "2026-12-03T01:00:00.000Z", reason: "정정" }], updatedAt: "2026-12-03T01:00:00.000Z" }); // 덮어쓰기
      const after = await store.getMonthLock("2026-11");
      expect(after.locked).toBe(false);
      expect(after.history.map((h) => h.action)).toEqual(["lock", "unlock"]);
    });

    it("예약: 저장·조회·수정·삭제, 상태별 목록, 날짜·시간 순 정렬(날짜 없는 것은 뒤)", async () => {
      const mk = (id: string, date: string, time: string, status: "pending" | "confirmed" | "cancelled" = "confirmed") => ({
        id, status, source: "paste" as const, name: "김철수", phone: "010-1234-5678", date, time, people: 12, note: "송년회", raw: "원문", createdAt: "2026-12-20T01:00:00.000Z", updatedAt: "2026-12-20T01:00:00.000Z",
      });
      expect(await store.listReservations()).toEqual([]);
      expect(await store.getReservation("x")).toBeNull();
      expect(await store.deleteReservation("x")).toBe(false);
      await store.insertReservation(mk("b", "2026-12-28", "19:00"));
      await store.insertReservation(mk("none", "", "", "pending"));
      await store.insertReservation(mk("a", "2026-12-28", "18:00"));
      await store.insertReservation(mk("c", "2026-12-27", "12:00", "cancelled"));
      expect((await store.listReservations()).map((r) => r.id)).toEqual(["c", "a", "b", "none"]);
      expect((await store.listReservations({ status: "confirmed" })).map((r) => r.id)).toEqual(["a", "b"]);
      expect(await store.getReservation("a")).toEqual(mk("a", "2026-12-28", "18:00"));
      await store.updateReservation({ ...mk("a", "2026-12-29", "18:30"), people: 14 });
      expect(await store.getReservation("a")).toMatchObject({ date: "2026-12-29", time: "18:30", people: 14 });
      expect((await store.listReservations()).map((r) => r.id)).toEqual(["c", "b", "a", "none"]);
      expect(await store.deleteReservation("a")).toBe(true);
      expect(await store.getReservation("a")).toBeNull();
    });

    it("직원 신청: 저장·조회·상태 갱신, 직원·상태별 필터, 최근 신청이 먼저 온다", async () => {
      const mk = (id: string, submissionId: string, createdAt: string) => ({
        id, submissionId, kind: "leave" as const, date: "2026-12-28", s: "", e: "", note: "", status: "pending" as const, createdAt, decidedAt: null, decisionNote: "",
      });
      expect(await store.listRequests()).toEqual([]);
      expect(await store.getRequest("r1")).toBeNull();
      await store.insertRequest(mk("r1", "a", "2026-12-20T01:00:00.000Z"));
      await store.insertRequest(mk("r2", "b", "2026-12-21T01:00:00.000Z"));
      await store.insertRequest(mk("r3", "a", "2026-12-22T01:00:00.000Z"));
      expect((await store.listRequests()).map((r) => r.id)).toEqual(["r3", "r2", "r1"]);
      expect((await store.listRequests({ submissionId: "a" })).map((r) => r.id)).toEqual(["r3", "r1"]);
      await store.updateRequest({ ...mk("r1", "a", "2026-12-20T01:00:00.000Z"), status: "approved", decidedAt: "2026-12-22T02:00:00.000Z", decisionNote: "ok" });
      expect(await store.getRequest("r1")).toMatchObject({ status: "approved", decidedAt: "2026-12-22T02:00:00.000Z", decisionNote: "ok" });
      expect((await store.listRequests({ status: "pending" })).map((r) => r.id)).toEqual(["r3", "r2"]);
      expect((await store.listRequests({ submissionId: "a", status: "approved" })).map((r) => r.id)).toEqual(["r1"]);
    });

    it("로그인 시도 기록: 저장·덮어쓰기·삭제, 큰 숫자(밀리초 시각)도 숫자로 돌아온다", async () => {
      expect(await store.getAttempt("login:k")).toBeNull();
      const a = { key: "login:k", count: 3, firstAt: 1_763_100_000_000, lockedUntil: 0 };
      await store.putAttempt(a);
      expect(await store.getAttempt("login:k")).toEqual(a);
      await store.putAttempt({ ...a, count: 5, lockedUntil: 1_763_100_900_000 });
      expect(await store.getAttempt("login:k")).toEqual({ ...a, count: 5, lockedUntil: 1_763_100_900_000 });
      await store.clearAttempt("login:k");
      expect(await store.getAttempt("login:k")).toBeNull();
    });
  });
}
