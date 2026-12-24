import { describe, expect, it } from "vitest";
import type { NoticeEntry } from "@/lib/contract/notice-log";
import { smsRetry } from "@/lib/contract/notice-retry";
import { normalizeReservation, type Reservation } from "@/lib/contract/reservation";
import { createMemoryStore } from "@/lib/contract/server/backends";
import { markSmsDone } from "@/lib/contract/server/reservations";

const res = (o: Partial<Reservation> = {}) =>
  normalizeReservation({ id: "r1", status: "pending", source: "app", name: "손님", phone: "010-1234-5678", date: "2026-12-30", time: "11:30", people: 4, ...o }) as Reservation;
const fail = (kind: NoticeEntry["kind"], o: Partial<NoticeEntry> = {}): NoticeEntry => ({ id: "n1", at: "", kind, phone: "01012345678", name: "", visitDate: "", state: "fail", channel: "알림톡", reason: "", ...o });
const today = "2026-12-24";

describe("실패한 알림 문자로 보내기", () => {
  it("확정 전 접수 안내는 확정이 아니라고 적는다", () => {
    const x = smsRetry(fail("receipt"), [res()], today);
    expect(x?.label).toBe("접수 안내");
    expect(x?.body).toContain("확정되지는 않습니다");
    expect(x?.body).not.toContain("예약이 확정되었습니다");
  });
  it("확정한 예약은 확정 글, 내일 방문이면 전날 글", () => {
    expect(smsRetry(fail("receipt"), [res({ status: "confirmed" })], today)?.label).toBe("확정 안내");
    expect(smsRetry(fail("confirm"), [res({ status: "confirmed", date: "2026-12-25" })], today)?.label).toBe("전날 안내");
  });
  it("보낼 수 없는 경우에는 버튼이 없다", () => {
    expect(smsRetry(fail("confirm"), [res()], today)).toBeNull();
    expect(smsRetry(fail("owner"), [res()], today)).toBeNull();
    expect(smsRetry(fail("receipt", { state: "ok" }), [res()], today)).toBeNull();
    expect(smsRetry(fail("receipt"), [res({ status: "cancelled" })], today)).toBeNull();
    expect(smsRetry(fail("receipt"), [res({ date: "2026-12-23" })], today)).toBeNull();
    expect(smsRetry(fail("receipt", { visitDate: "2026-12-31" }), [res()], today)).toBeNull();
    expect(smsRetry(fail("receipt"), [], today)).toBeNull();
  });
  it("문자 보냄 표시는 앱 예약에도 남고 지울 수 있다", async () => {
    const store = createMemoryStore();
    await store.insertReservation(res());
    expect((await markSmsDone(store, "r1", { noticeId: "n1" })).status).toBe(200);
    expect((await store.getReservation("r1"))?.smsDone).toEqual(["n1"]);
    await markSmsDone(store, "r1", { noticeId: "n1", done: false });
    expect((await store.getReservation("r1"))?.smsDone).toBeUndefined();
    expect((await markSmsDone(store, "r1", {})).status).toBe(400);
    expect((await markSmsDone(store, "none", { noticeId: "n1" })).status).toBe(404);
  });
});
