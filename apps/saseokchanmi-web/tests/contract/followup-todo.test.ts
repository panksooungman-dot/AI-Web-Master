import { describe, expect, it } from "vitest";
import { buildBriefing } from "@/lib/contract/briefing";
import { normalizeReservation, type Reservation } from "@/lib/contract/reservation";
import { remindInfo, remindMissed } from "@/lib/contract/reservation-calendar";

const res = (o: Partial<Reservation>) =>
  normalizeReservation({ id: "a", status: "confirmed", source: "phone", name: "손님", phone: "010-1111-2222", date: "2027-01-10", time: "11:30", people: 10, createdAt: "2027-01-01T00:00:00Z", ...o }) as Reservation;
const todo = (r: Reservation, now?: string) => buildBriefing([r], "2027-01-09", now).at(-1)!.lines.map((l) => l.text).join("\n");

describe("답 없는 단체", () => {
  it("확인 링크를 만든 10명 이상만 올린다", () => {
    expect(todo(res({ visitToken: "t" }))).toContain("10명 방문 확인 답 없음, 전화하기");
    expect(todo(res({ visitToken: "t", people: 9 }))).not.toContain("답 없음");
    expect(todo(res({}))).not.toContain("답 없음");
    expect(todo(res({ visitToken: "t", status: "pending" }))).not.toContain("답 없음");
  });
});

describe("놓친 전날 안내", () => {
  it("내일 확정 예약인데 오늘 6시가 지나도록 안 갔으면 알린다", () => {
    expect(remindMissed(res({}), "2027-01-09T18:00")).toBe(true);
    expect(remindInfo(res({}), "2027-01-09T18:00")).toMatchObject({ tone: "warn" });
    expect(todo(res({}), "2027-01-09T20:00")).toContain("전날 안내 안 감, 전화하기");
  });
  it("발송 전이거나, 보냈거나, 앱·확정 전 예약이거나, 내일이 아니면 알리지 않는다", () => {
    expect(remindMissed(res({}), "2027-01-09T17:59")).toBe(false);
    expect(remindMissed(res({ remindSentFor: "2027-01-10" }), "2027-01-09T20:00")).toBe(false);
    expect(remindMissed(res({ source: "app" }), "2027-01-09T20:00")).toBe(false);
    expect(remindMissed(res({ status: "pending" }), "2027-01-09T20:00")).toBe(false);
    expect(remindMissed(res({}), "2027-01-10T20:00")).toBe(false);
    expect(todo(res({}))).not.toContain("전날 안내");
  });
});
