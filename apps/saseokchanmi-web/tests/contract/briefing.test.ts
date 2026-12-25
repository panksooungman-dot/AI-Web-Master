import { describe, expect, it } from "vitest";
import { briefingSpeech, buildBriefing, noticeBrief } from "@/lib/contract/briefing";
import { normalizeReservation, type Reservation } from "@/lib/contract/reservation";

const res = (id: string, o: Partial<Reservation>) =>
  normalizeReservation({ id, status: "confirmed", source: "phone", name: id, date: "2027-01-10", time: "11:30", people: 10, createdAt: "2027-01-01T00:00:00Z", ...o }) as Reservation;

describe("브리핑", () => {
  const items = [
    res("확정전", { status: "pending", source: "app", createdAt: "2027-01-09T01:00:00Z" }),
    res("자리됨", { time: "12:30", people: 20, seats: ["R1"] }),
    res("새문의", { status: "pending", date: "2027-01-20", time: "13:00", people: 2, createdAt: "2027-01-09T02:00:00Z" }),
    res("취소", { status: "cancelled" }),
  ];
  const sections = buildBriefing(items, "2027-01-09");
  const text = sections.flatMap((s) => [s.title, ...s.lines.map((l) => l.text)]).join("\n");

  it("새 문의, 내일 방문, 할 일을 센다", () => {
    expect(sections[0].title).toBe("새로 들어온 예약 문의 2건");
    expect(sections[0].lines[0].text).toContain("13:00 새문의 2명 · 통화");
    expect(text).toContain("오늘 예약 없음");
    expect(text).toContain("내일 1월 10일(일) 2팀 30명");
    for (const t of ["내일 11:30 확정전 확정하기", "내일 11:30 확정전 자리·메뉴 정하기", "내일 12:30 자리됨 메뉴 정하기", "확인 안 한 예약 문의 2건"]) expect(text).toContain(t);
    expect(text).not.toContain("취소");
  });

  it("읽는 글은 시각을 말로 바꾼다", () => {
    const speech = briefingSpeech(sections);
    expect(speech).toContain("11시 30분");
    expect(speech).toContain("13시 새문의");
    expect(speech).toContain("일요일");
    expect(speech).not.toMatch(/\d:\d/);
  });

  it("발송: 다시 닿은 실패와 문자 보낸 것은 빼고, 오늘 5시 예정을 센다", () => {
    const n = (id: string, state: "ok" | "fail", at: string, o = {}) => ({ id, state, at, kind: "confirm" as const, phone: "01011112222", name: "", visitDate: "2027-01-10", channel: "알림톡" as const, reason: "", ...o });
    const list = [res("a", { phone: "010-1111-2222" }), res("b", { phone: "010-3333-4444", time: "12:30", smsDone: ["f3"] })];
    const entries = [
      n("f1", "fail", "2027-01-09T01:00:00Z"),
      n("f2", "fail", "2027-01-09T01:00:00Z", { kind: "deposit" }),
      n("ok2", "ok", "2027-01-09T02:00:00Z", { kind: "deposit" }),
      n("f3", "fail", "2027-01-09T01:00:00Z", { phone: "01033334444" }),
      n("owner", "fail", "2027-01-09T01:00:00Z", { kind: "owner" }),
    ];
    const brief = noticeBrief(entries, list, "2027-01-09", "2027-01-09T12:00");
    expect(brief.failed.map((f) => [f.entry.id, f.retry?.reservation.id])).toEqual([["f1", "a"]]);
    expect(brief.sent.map((e) => e.id)).toEqual(["ok2"]);
    expect(brief.planned.map((r) => r.id)).toEqual(["a", "b"]);
  });

  it("예약이 없으면 할 일이 없다", () => {
    expect(buildBriefing([], "2027-01-09").map((s) => s.title)).toEqual(["오늘 예약 없음", "내일 예약 없음", "지금 할 일이 없습니다"]);
  });
});
