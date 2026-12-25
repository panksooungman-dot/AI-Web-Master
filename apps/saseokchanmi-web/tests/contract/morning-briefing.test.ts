import { describe, expect, it, vi } from "vitest";
import { normalizeReservation, type Reservation } from "@/lib/contract/reservation";
import { createMemoryStore } from "@/lib/contract/server/backends";
import { runMorningBriefing } from "@/lib/contract/server/morning-briefing";

const NOW = new Date("2027-01-10T00:00:00Z"); // 한국 시간 오전 9시
const SLACK = { SLACK_WEBHOOK_URL: "https://hooks.slack.com/services/test" };
const res = (id: string, o: Partial<Reservation>) => normalizeReservation({ id, status: "confirmed", name: "홍길동", phone: "010-1111-2222", date: "2027-01-10", time: "12:00", people: 4, ...o }) as Reservation;

describe("아침 브리핑 슬랙 알림", () => {
  it("오늘·내일 방문과 할 일, 발송 예정을 보내고 이름은 가리며 번호는 넣지 않는다", async () => {
    const store = createMemoryStore();
    for (const r of [res("a", { people: 130 }), res("b", { date: "2027-01-11", name: "박성만", source: "phone" }), res("c", { time: "14:12", people: 0, status: "pending" }), res("d", { status: "cancelled", name: "취소자" })])
      await store.insertReservation(r);
    const f = vi.fn<typeof fetch>(async () => new Response("ok"));
    await runMorningBriefing(store, SLACK, f, NOW);
    expect(f).toHaveBeenCalledTimes(1);
    const body = String(f.mock.calls[0][1]?.body);
    for (const part of ["1월 10일 브리핑", "1팀 130명", "홍○동", "박○만", "만석", "인원 미확인 1건, 확인 필요: 14:12", "알림 발송", "전날 안내 예정 1건"]) expect(body).toContain(part);
    expect(body).not.toMatch(/홍길동|박성만|취소자|010-1111/);
  });

  it("알릴 것이 없으면 보내지 않는다", async () => {
    const f = vi.fn<typeof fetch>();
    expect(await runMorningBriefing(createMemoryStore(), SLACK, f, NOW)).toMatchObject({ count: 0 });
    expect(f).not.toHaveBeenCalled();
  });
});
