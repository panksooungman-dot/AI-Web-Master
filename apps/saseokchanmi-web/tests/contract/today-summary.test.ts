import { describe, expect, it, vi } from "vitest";
import { normalizeReservation, type Reservation } from "@/lib/contract/reservation";
import { createMemoryStore } from "@/lib/contract/server/backends";
import { runTodaySummary } from "@/lib/contract/server/today-summary";

const NOW = new Date("2027-01-10T00:00:00Z"); // 한국 시간 오전 9시
const SLACK = { SLACK_WEBHOOK_URL: "https://hooks.slack.com/services/test" };
const res = (id: string, o: Partial<Reservation>) => normalizeReservation({ id, status: "confirmed", name: "홍길동", phone: "010-1111-2222", date: "2027-01-10", time: "12:00", people: 4, ...o }) as Reservation;

describe("오늘 예약 요약", () => {
  it("시간별 팀·인원과 만석을 보내고 이름·번호는 넣지 않는다", async () => {
    const store = createMemoryStore();
    for (const r of [res("a", { people: 130, seats: ["R1"] }), res("b", { time: "18:00", status: "pending" }), res("c", { status: "cancelled" }), res("d", { date: "2027-01-11" })])
      await store.insertReservation(r);
    const f = vi.fn<typeof fetch>(async () => new Response("ok"));
    expect((await runTodaySummary(store, SLACK, f, NOW)).count).toBe(2);
    const body = String(f.mock.calls[0][1]?.body);
    for (const part of ["오늘 예약 2팀 134명", "12:00 1팀 130명", "18:00 1팀 4명 (자리 미정 1, 확정 전 1)", "만석: 12:00"]) expect(body).toContain(part);
    expect(body).not.toMatch(/홍길동|010-1111/);
  });

  it("오늘 예약이 없으면 보내지 않는다", async () => {
    const f = vi.fn<typeof fetch>();
    expect(await runTodaySummary(createMemoryStore(), SLACK, f, NOW)).toMatchObject({ count: 0 });
    expect(f).not.toHaveBeenCalled();
  });
});
