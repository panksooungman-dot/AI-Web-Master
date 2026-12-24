import { describe, expect, it } from "vitest";
import type { Reservation } from "@/lib/contract/reservation";
import { buildReservationMonth, callGroup, channelOf, confirmedWithin, isOtherCall, matchesReservation, shiftMonth, sortPending } from "@/lib/contract/reservation-calendar";

const r = (over: Partial<Reservation>): Reservation => ({
  id: "id",
  status: "confirmed",
  source: "manual",
  name: "",
  phone: "",
  date: "2027-01-02",
  time: "12:00",
  people: 4,
  note: "",
  raw: "",
  createdAt: "2026-12-23T00:00:00.000Z",
  updatedAt: "2026-12-23T00:00:00.000Z",
  ...over,
});

describe("예약 달력", () => {
  it("월요일부터 시작하는 주 단위로 채운다", () => {
    // 2027-01-01은 금요일
    const { weeks } = buildReservationMonth("2027-01", []);
    expect(weeks[0].map((d) => d?.day ?? null)).toEqual([null, null, null, null, 1, 2, 3]);
    expect(weeks.every((w) => w.length === 7)).toBe(true);
    expect(weeks.flat().filter(Boolean)).toHaveLength(31);
  });

  it("날짜별로 시간 순서로 모으고, 인원은 확정 예약만 더한다", () => {
    const m = buildReservationMonth("2027-01", [
      r({ id: "b", time: "18:00", people: 10 }),
      r({ id: "a", time: "11:30", people: 4 }),
      r({ id: "p", status: "pending", time: "13:00", people: 30 }),
      r({ id: "c", status: "cancelled", people: 99 }),
      r({ id: "none", date: "" }),
      r({ id: "other", date: "2027-02-02" }),
    ]);
    const day = m.weeks.flat().find((d) => d?.date === "2027-01-02");
    expect(day?.items.map((x) => x.id)).toEqual(["a", "p", "b"]);
    expect(day).toMatchObject({ confirmed: 2, pending: 1, people: 14 });
    expect(m).toMatchObject({ confirmed: 2, pending: 1, people: 14 });
  });

  it("해를 넘겨 달을 옮긴다", () => {
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftMonth("2027-01", -1)).toBe("2026-12");
  });

  it("요약은 확정 예약만 기간 안에서 센다", () => {
    const items = [r({ date: "2026-12-31", people: 5 }), r({ date: "2027-01-06", people: 7 }), r({ date: "2027-01-07", people: 9 }), r({ date: "2026-12-31", status: "pending" })];
    expect(confirmedWithin(items, "2026-12-31", 0, 1)).toEqual({ count: 1, people: 5 });
    expect(confirmedWithin(items, "2026-12-31", 0, 7)).toEqual({ count: 2, people: 12 });
    expect(confirmedWithin(items, "2026-12-30", 1, 1)).toEqual({ count: 1, people: 5 });
  });

  it("이름·메모·전화번호로 찾는다", () => {
    const x = r({ name: "김철수", phone: "010-1234-5678", note: "송년회" });
    expect(["", "철수", "송년", "5678", "010-1234"].every((q) => matchesReservation(x, q))).toBe(true);
    expect(["영희", "9999", "김 5678"].some((q) => matchesReservation(x, q))).toBe(false);
  });

  it("앱·통화·직접 입력을 가른다", () => {
    expect((["app", "phone", "paste", "manual"] as const).map((source) => channelOf({ source }))).toEqual(["app", "call", "call", "direct"]);
  });

  it("예약이 아닌 통화와 저장된 연락처 통화만 기타로 접는다", () => {
    const call = (over: Partial<Reservation>) => r({ status: "pending", source: "phone", date: "", time: "", people: 0, ...over });
    expect(isOtherCall(call({ note: "12/24 12:12 통화 · [예약 아닌 듯]" }))).toBe(true);
    expect(isOtherCall(call({ note: "12/24 12:12 통화 · 저장된 연락처" }))).toBe(true);
    expect(isOtherCall(call({ note: "12/24 12:12 통화 · 녹음이 너무 길어 글로 바꾸지 못했습니다." }))).toBe(false);
    expect(isOtherCall(call({ note: "12/24 12:12 통화" }))).toBe(false);
    expect(callGroup(call({ note: "12/24 12:12 통화" }))).toBe("check");
    expect(callGroup(call({ callKind: "inquiry", raw: "몇 시까지 해요" }))).toBe("inquiry");
    expect(callGroup(call({ callKind: "etc", raw: "광고" }))).toBe("etc");
    expect(callGroup(call({ raw: "예약하려고요", people: 4 }))).toBe("booking");
    expect(isOtherCall(call({ note: "저장된 연락처", date: "2027-01-02", time: "12:00", people: 4 }))).toBe(false);
    expect(isOtherCall(r({ status: "confirmed", source: "phone", note: "[예약 아닌 듯]" }))).toBe(false);
  });

  it("확인 대기는 날짜 모르는 새 통화를 먼저, 그다음 가까운 날짜 순으로 놓는다", () => {
    const items = [
      r({ id: "later", date: "2027-01-09" }),
      r({ id: "old", date: "", createdAt: "2026-12-20T00:00:00.000Z" }),
      r({ id: "soon", date: "2027-01-03" }),
      r({ id: "new", date: "", createdAt: "2026-12-24T00:00:00.000Z" }),
    ];
    expect(sortPending(items).map((x) => x.id)).toEqual(["new", "old", "soon", "later"]);
  });
});
