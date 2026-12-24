import { describe, expect, it, vi } from "vitest";
import type { Reservation } from "@/lib/contract/reservation";
import { appConfig, mirrorAppInquiries, syncAppReservations, toInquiry, type AppInquiry } from "@/lib/contract/server/app-reservations";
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

  it("앱 예약은 홈페이지에서 고치거나 지울 수 없다", async () => {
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
