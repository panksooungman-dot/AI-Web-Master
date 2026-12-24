import { describe, expect, it, vi } from "vitest";
import type { Reservation } from "@/lib/contract/reservation";
import { createMemoryStore } from "@/lib/contract/server/backends";
import { runUnconfirmedAlert } from "@/lib/contract/server/unconfirmed-alert";

const now = new Date("2026-12-24T00:00:00Z"); // 한국 12/24 오전 9시
const env = { SLACK_WEBHOOK_URL: "https://hooks.slack.com/services/test" };
const rec = (over: Partial<Reservation>): Reservation => ({
  id: "x", status: "pending", source: "phone", name: "홍길동", phone: "01012345678", date: "2026-12-25", time: "13:00", people: 20, note: "", raw: "r", createdAt: "x", updatedAt: "x", ...over,
});

describe("내일 예약 확정 전 알림", () => {
  it("내일의 확인 대기만 시간·인원으로 알리고, 이름과 번호는 넣지 않는다", async () => {
    const store = createMemoryStore();
    for (const r of [rec({ id: "a" }), rec({ id: "b", status: "confirmed" }), rec({ id: "c", date: "2026-12-26" }), rec({ id: "d", callKind: "etc", time: "", people: 0 })])
      await store.insertReservation(r);
    const send = vi.fn(async () => new Response("ok"));
    const r = await runUnconfirmedAlert(store, env, send as unknown as typeof fetch, now);
    expect(r.count).toBe(1);
    const body = JSON.stringify(send.mock.calls[0]);
    expect(body).toContain("13:00 20명");
    expect(body).not.toContain("홍길동");
    expect(body).not.toContain("01012345678");
  });

  it("없으면 보내지 않는다", async () => {
    const send = vi.fn();
    expect((await runUnconfirmedAlert(createMemoryStore(), env, send as unknown as typeof fetch, now)).count).toBe(0);
    expect(send).not.toHaveBeenCalled();
  });
});
