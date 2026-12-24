import { describe, expect, it, vi } from "vitest";
import type { Reservation } from "@/lib/contract/reservation";
import { actOnAppReservation, appConfig, mirrorAppInquiries, syncAppReservations, toInquiry, type AppInquiry } from "@/lib/contract/server/app-reservations";
import { removeReservation, updateReservation } from "@/lib/contract/server/reservations";
import type { ContractStore } from "@/lib/contract/server/store";

const NOW = new Date("2026-12-24T03:00:00Z");
const ENV = { APP_FIREBASE_API_KEY: "k", APP_ADMIN_EMAIL: "a@example.com", APP_ADMIN_PASSWORD: "p" };

function memory() {
  const db = new Map<string, Reservation>();
  const store = {
    listReservations: async () => [...db.values()],
    getReservation: async (id: string) => db.get(id) ?? null,
    insertReservation: async (r: Reservation) => void db.set(r.id, r),
    updateReservation: async (r: Reservation) => void db.set(r.id, r),
    deleteReservation: async (id: string) => db.delete(id),
  } as unknown as ContractStore;
  return { db, store };
}

const q = (over: Partial<AppInquiry>): AppInquiry => ({ key: "a1", name: "홍길동", phone: "010-0000-0000", date: "2027-01-05", time: "12:00", people: 8, note: "", status: "pending", submittedAt: "2026-12-24T00:00:00Z", ...over });

describe("앱 예약 가져오기", () => {
  it("Firestore 문서를 예약 문의로 바꾼다", () => {
    const x = toInquiry({
      name: "projects/p/databases/(default)/documents/reservation_inquiries/AbC123",
      fields: { name: { stringValue: "홍길동" }, phone: { stringValue: "01000000000" }, visitDate: { stringValue: "2027-01-05" }, visitTime: { stringValue: "12:00" }, partySize: { integerValue: "8" }, occasion: { stringValue: "가족 모임" }, message: { stringValue: "조용한 방" }, status: { stringValue: "visited" } },
    });
    expect(x).toMatchObject({ key: "AbC123", phone: "010-0000-0000", people: 8, status: "confirmed", note: "목적: 가족 모임 / 조용한 방" });
  });

  it("앱에서 예약금 안내를 보낸 예약만 입금 확인으로 읽는다", () => {
    const of = (status: string) => toInquiry({ name: "x/abc", fields: { deposit: { mapValue: { fields: { status: { stringValue: status } } } } } });
    expect(of("sent")?.deposit).toBe(true);
    expect(of("failed")?.deposit).toBeUndefined();
  });

  it("지난 문의와 취소 문의는 새로 가져오지 않고, 가져온 것은 앱을 따라간다", async () => {
    const { db, store } = memory();
    const first = await mirrorAppInquiries(store, [q({}), q({ key: "old", date: "2026-12-01" }), q({ key: "x", status: "cancelled" })], NOW);
    expect(first).toEqual({ added: 1, updated: 0, removed: 0 });
    expect(db.get("app-a1")).toMatchObject({ source: "app", status: "pending" });

    expect(await mirrorAppInquiries(store, [q({ status: "confirmed" })], NOW)).toEqual({ added: 0, updated: 1, removed: 0 });
    expect(await mirrorAppInquiries(store, [q({ status: "confirmed" })], NOW)).toEqual({ added: 0, updated: 0, removed: 0 });

    // 앱에서 지우면 없앤다. 단, 하나도 못 읽었으면 그대로 둔다.
    await mirrorAppInquiries(store, [], NOW);
    expect(db.size).toBe(1);
    expect(await mirrorAppInquiries(store, [q({ key: "b2" })], NOW)).toEqual({ added: 1, updated: 0, removed: 1 });
    expect([...db.keys()]).toEqual(["app-b2"]);
  });

  it("앱 예약은 홈페이지에서 수정·삭제 요청으로는 바꿀 수 없다", async () => {
    const { db, store } = memory();
    await mirrorAppInquiries(store, [q({})], NOW);
    expect((await updateReservation(store, "app-a1", { status: "confirmed" })).status).toBe(409);
    expect((await removeReservation(store, "app-a1")).status).toBe(409);
    expect(db.get("app-a1")?.status).toBe("pending");
  });

  it("연결 값이 없으면 아무것도 하지 않는다", async () => {
    const fetchFn = vi.fn();
    expect(appConfig({})).toBeNull();
    expect((await syncAppReservations(memory().store, {}, fetchFn as unknown as typeof fetch)).body).toEqual({ ok: true, configured: false });
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("로그인해서 읽기만 하고, 로그인 실패는 이유를 알려 준다", async () => {
    const calls: string[] = [];
    const ok = (async (url: string, init?: RequestInit) => {
      calls.push(`${init?.method ?? "GET"} ${new URL(url).host}`);
      if (url.includes("signInWithPassword")) return Response.json({ idToken: "t" });
      return Response.json({ documents: [{ name: "x/reservation_inquiries/z9", fields: { visitDate: { stringValue: "2027-01-05" }, status: { stringValue: "received" } } }] });
    }) as unknown as typeof fetch;
    expect((await syncAppReservations(memory().store, ENV, ok, NOW)).body).toMatchObject({ ok: true, added: 1 });
    expect(calls).toEqual(["POST identitytoolkit.googleapis.com", "GET firestore.googleapis.com"]);

    const bad = (async () => Response.json({ error: { message: "INVALID_LOGIN_CREDENTIALS" } }, { status: 400 })) as unknown as typeof fetch;
    const r = await syncAppReservations(memory().store, ENV, bad, NOW);
    expect(r.status).toBe(502);
    expect(String(r.body.error)).toContain("비밀번호");
  });
});

describe("앱 예약 확정·취소", () => {
  const doc = (status = "received", over: Record<string, { stringValue?: string; integerValue?: string }> = {}) => ({
    name: "projects/p/databases/(default)/documents/reservation_inquiries/a1",
    fields: { name: { stringValue: "홍길동" }, phone: { stringValue: "010-0000-0000" }, visitDate: { stringValue: "2027-01-05" }, visitTime: { stringValue: "12:00" }, partySize: { integerValue: "8" }, status: { stringValue: status }, ...over },
  });
  async function setup(appDoc: object, confirm = { status: 200, body: { ok: true, channel: "alimtalk" } as object }) {
    const { db, store } = memory();
    await mirrorAppInquiries(store, [q({})], NOW);
    const calls: { url: string; method: string; body?: string }[] = [];
    const fetchFn = (async (url: string, init: RequestInit = {}) => {
      calls.push({ url, method: init.method ?? "GET", body: init.body as string | undefined });
      if (url.includes("identitytoolkit")) return Response.json({ idToken: "t" });
      if (url.endsWith("/api/deposit")) return Response.json(confirm.body, { status: confirm.status });
      if (url.endsWith("/api/confirm")) return Response.json(confirm.body, { status: confirm.status });
      return Response.json(appDoc);
    }) as unknown as typeof fetch;
    const act = (action: "confirm" | "cancel" | "deposit") => actOnAppReservation(store, "app-a1", action, ENV, fetchFn, NOW);
    const sends = () => calls.filter((c) => c.url.endsWith("/api/confirm") || c.url.endsWith("/api/deposit"));
    return { db, calls, act, sends };
  }

  it("확정하면 앱의 안내 서버를 부르고 성공했을 때만 확정으로 바꾼다", async () => {
    const ok = await setup(doc());
    expect((await ok.act("confirm")).body).toEqual({ ok: true, channel: "alimtalk" });
    expect(ok.sends().map((c) => JSON.parse(c.body!))).toEqual([{ id: "a1", markConfirmed: true, force: false }]);
    expect(ok.db.get("app-a1")?.status).toBe("confirmed");

    const bad = await setup(doc(), { status: 500, body: { ok: false, error: "잔액 부족" } });
    expect(await bad.act("confirm")).toEqual({ status: 502, body: { ok: false, error: "잔액 부족" } });
    expect(bad.db.get("app-a1")?.status).toBe("pending");
  });

  it("앱에서 바뀐 예약에는 안내를 보내지 않고 화면을 앱에 맞춘다", async () => {
    const x = await setup(doc("canceled"));
    expect((await x.act("confirm")).status).toBe(409);
    expect(x.sends()).toEqual([]);
    expect(x.db.get("app-a1")?.status).toBe("cancelled");

    const y = await setup(doc("received", { partySize: { integerValue: "20" } }));
    expect((await y.act("confirm")).status).toBe(409);
    expect(y.sends()).toEqual([]);
    expect(y.db.get("app-a1")?.people).toBe(20);
  });

  it("예약금 확인 안내는 앱의 예약금 서버로 보내고, 앱에서 이미 보냈으면 다시 보내지 않는다", async () => {
    const x = await setup(doc());
    expect((await x.act("deposit")).status).toBe(200);
    expect(x.sends().map((c) => [c.url.endsWith("/api/deposit"), JSON.parse(c.body!)])).toEqual([[true, { id: "a1", markConfirmed: true, force: false }]]);
    expect(x.db.get("app-a1")).toMatchObject({ status: "confirmed", appDeposit: true });

    const y = await setup(doc("confirmed", { deposit: { mapValue: { fields: { status: { stringValue: "sent" } } } } as never }));
    expect((await y.act("deposit")).status).toBe(409);
    expect(y.sends()).toEqual([]);
  });

  it("취소는 앱의 상태만 바꾼다", async () => {
    const x = await setup(doc());
    expect((await x.act("cancel")).status).toBe(200);
    const patch = x.calls.find((c) => c.method === "PATCH")!;
    expect(patch.url).toContain("/reservation_inquiries/a1?updateMask.fieldPaths=status");
    expect(JSON.parse(patch.body!)).toEqual({ fields: { status: { stringValue: "canceled" } } });
    expect(x.sends()).toEqual([]);
    expect(x.db.get("app-a1")?.status).toBe("cancelled");
  });

  it("앱에서 취소된 예약은 다시 확정해 안내를 보내지 않는다", async () => {
    const x = await setup(doc("canceled"));
    await x.act("confirm"); // 첫 요청은 화면을 앱에 맞춘다
    expect(x.db.get("app-a1")?.status).toBe("cancelled");
    expect((await x.act("confirm")).status).toBe(409);
    expect(x.sends()).toEqual([]);
  });
});
