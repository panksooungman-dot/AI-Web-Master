import { sendSmsNotice } from "@/lib/contract/server/reservation-notify";
import { createMemoryStore as smsStore } from "@/lib/contract/server/backends";
import { vi, describe, expect, it } from "vitest";
import type { Reservation } from "@/lib/contract/reservation";
import { runVisitReminders, sendConfirmNotice } from "@/lib/contract/server/reservation-notify";
import { updateReservation } from "@/lib/contract/server/reservations";
import type { ContractStore } from "@/lib/contract/server/store";

const NOW = new Date("2026-12-24T08:00:00Z");
const ENV = { SOLAPI_API_KEY: "k", SOLAPI_API_SECRET: "s", SOLAPI_FROM: "031-945-8004", SOLAPI_KAKAO_PFID: "pf", SOLAPI_TPL_RESERVATION_CONFIRM: "tc", SOLAPI_TPL_RESERVATION_REMIND: "tr" };

const rec = (over: Partial<Reservation>): Reservation => ({ id: "a", status: "pending", source: "phone", name: "홍길동", phone: "010-0000-0000", date: "2026-12-25", time: "12:00", people: 8, note: "", raw: "", createdAt: "x", updatedAt: "x", ...over });

function setup(rows: Reservation[], ok = true) {
  const db = new Map(rows.map((r) => [r.id, r]));
  const store = {
    listReservations: async (o: { status?: string } = {}) => [...db.values()].filter((r) => !o.status || r.status === o.status),
    getReservation: async (id: string) => db.get(id) ?? null,
    updateReservation: async (r: Reservation) => void db.set(r.id, r),
  } as unknown as ContractStore;
  const sent: { to: string; text: string; kakaoOptions: { templateId: string; variables: Record<string, string> } }[] = [];
  const fetchFn = (async (_u: string, init: RequestInit) => {
    sent.push(...JSON.parse(init.body as string).messages);
    return Response.json({}, { status: ok ? 200 : 500 });
  }) as unknown as typeof fetch;
  return { db, store, sent, fetchFn };
}

describe("통화 예약 손님 알림", () => {
  it("확정 안내는 승인 템플릿으로 한 번만 보내고 성공했을 때만 확정한다", async () => {
    const x = setup([rec({})]);
    expect((await sendConfirmNotice(x.store, "a", ENV, x.fetchFn, NOW)).status).toBe(200);
    expect(x.sent[0].kakaoOptions).toMatchObject({ templateId: "tc", variables: { "#{visitDate}": "2026년 12월 25일 (금)", "#{visitTime}": "12:00", "#{partySize}": "8" } });
    expect(x.sent[0].text).toContain("예약이 확정되었습니다.");
    expect(x.db.get("a")?.status).toBe("confirmed");
    expect((await sendConfirmNotice(x.store, "a", ENV, x.fetchFn, NOW)).status).toBe(409);
    expect(x.sent).toHaveLength(1);

    const bad = setup([rec({})], false);
    expect((await sendConfirmNotice(bad.store, "a", ENV, bad.fetchFn, NOW)).status).toBe(502);
    expect(bad.db.get("a")?.status).toBe("pending");
  });

  it("앱·취소·지난 날짜·일반전화·설정 누락에는 보내지 않는다", async () => {
    for (const over of [{ source: "app" as const }, { status: "cancelled" as const }, { date: "2026-12-23" }, { phone: "031-000-0000" }, { people: 0 }]) {
      const x = setup([rec(over)]);
      expect((await sendConfirmNotice(x.store, "a", ENV, x.fetchFn, NOW)).status).not.toBe(200);
      expect(x.sent).toEqual([]);
    }
    const x = setup([rec({})]);
    expect((await sendConfirmNotice(x.store, "a", {}, x.fetchFn, NOW)).status).toBe(503);
  });

  it("전날 안내는 내일 방문하는 확정 예약에 한 번만 보낸다", async () => {
    const x = setup([
      rec({ id: "ok", status: "confirmed" }),
      rec({ id: "manual", status: "confirmed", source: "manual" }),
      rec({ id: "app", status: "confirmed", source: "app" }),
      rec({ id: "later", status: "confirmed", date: "2026-12-26" }),
      rec({ id: "pending" }),
    ]);
    expect(await runVisitReminders(x.store, ENV, x.fetchFn, NOW)).toMatchObject({ date: "2026-12-25", sent: 2, failed: 0 });
    expect(x.sent.every((m) => m.kakaoOptions.templateId === "tr")).toBe(true);
    expect((await runVisitReminders(x.store, ENV, x.fetchFn, NOW)).sent).toBe(0);
  });

  it("취소하면 보낸 표시를 지워 다시 확정했을 때 보낼 수 있다", async () => {
    const x = setup([rec({ status: "confirmed", confirmSentKey: "2026-12-25 12:00 8", remindSentFor: "2026-12-25" })]);
    await updateReservation(x.store, "a", { status: "cancelled" }, NOW);
    expect(x.db.get("a")).not.toHaveProperty("confirmSentKey", "2026-12-25 12:00 8");
    expect(x.db.get("a")?.remindSentFor).toBeUndefined();
  });
});

describe("문자로 안내 보내기", () => {
  const env = { SOLAPI_API_KEY: "k", SOLAPI_API_SECRET: "s", SOLAPI_FROM: "031-000-0000" };
  const now = new Date("2026-12-24T03:00:00Z");
  const rec = { id: "v", status: "confirmed" as const, source: "phone" as const, name: "", phone: "010-1234-5678", date: "2026-12-25", time: "13:00", people: 4, note: "", raw: "x", createdAt: "x", updatedAt: "x" };
  const ok = () => vi.fn(async () => new Response(JSON.stringify({}))) as unknown as typeof fetch;

  it("알림톡 없이 문자로 보내고, 연달아 두 번은 보내지 않는다", async () => {
    const store = smsStore();
    await store.insertReservation(rec);
    const send = ok();
    expect((await sendSmsNotice(store, "v", env, send, now)).status).toBe(200);
    const body = String((vi.mocked(send).mock.calls[0][1] as RequestInit).body);
    expect(body).toContain("내일 예약이 있습니다");
    expect(body).not.toContain("kakaoOptions");
    expect((await store.getReservation("v"))?.remindSentFor).toBe("2026-12-25");
    expect((await sendSmsNotice(store, "v", env, send, now)).status).toBe(409);
    expect(send).toHaveBeenCalledTimes(1);
  });
  it("확정 전·지난 예약에는 보내지 않는다", async () => {
    const store = smsStore();
    await store.insertReservation({ ...rec, status: "pending" });
    await store.insertReservation({ ...rec, id: "old", date: "2026-12-23" });
    const send = ok();
    expect((await sendSmsNotice(store, "v", env, send, now)).status).toBe(409);
    expect((await sendSmsNotice(store, "old", env, send, now)).status).toBe(400);
    expect(send).not.toHaveBeenCalled();
  });
});
