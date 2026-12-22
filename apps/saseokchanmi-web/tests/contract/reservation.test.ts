import { describe, expect, it } from "vitest";
import { compareReservations, formatPhone, isRealDate, koreanCount, normalizeReservation, parseReservationText, validateReservationFields } from "@/lib/contract/reservation";

// 2026-12-22(화)
const TODAY = "2026-12-22";
const P = (t: string, ignorePhones: string[] = ["031-945-8004"]) => parseReservationText(t, TODAY, { ignorePhones });

describe("한글 수·연락처·날짜 도우미", () => {
  it("고유어 수를 숫자로 읽는다", () => {
    expect(koreanCount("열두")).toBe(12);
    expect(koreanCount("스물다섯")).toBe(25);
    expect(koreanCount("다섯")).toBe(5);
    expect(koreanCount("열")).toBe(10);
    expect(koreanCount("스무")).toBe(20);
    expect(koreanCount("글쎄")).toBe(0);
  });
  it("연락처를 하이픈 형식으로 정리하고 자릿수가 안 맞으면 비운다", () => {
    expect(formatPhone("01012345678")).toBe("010-1234-5678");
    expect(formatPhone("010 1234 5678")).toBe("010-1234-5678");
    expect(formatPhone("031-945-8004")).toBe("031-945-8004");
    expect(formatPhone("0212345678")).toBe("02-1234-5678");
    expect(formatPhone("123")).toBe("");
  });
  it("없는 날짜는 걸러낸다", () => {
    expect(isRealDate("2026-12-31")).toBe(true);
    expect(isRealDate("2026-02-30")).toBe(false);
    expect(isRealDate("2026-2-3")).toBe(false);
  });
});

describe("통화 요약 읽기", () => {
  it("한 문장으로 쓴 요약: 날짜·시간·인원·이름·연락처를 모두 읽는다", () => {
    const r = P("김철수님이 12월 28일 저녁 6시에 12명 송년회 예약을 문의했습니다. 연락처는 010-1234-5678입니다.");
    expect(r).toMatchObject({ name: "김철수", phone: "010-1234-5678", date: "2026-12-28", time: "18:00", people: 12 });
    expect(r.missing).toEqual([]);
    expect(r.note).toContain("송년회");
  });

  it("목록으로 쓴 요약", () => {
    const r = P("- 예약자: 박영희\n- 일시: 12/30 오후 12시 30분\n- 인원: 8명\n- 연락처: 01098765432\n- 요청: 유아의자 1개 필요");
    expect(r).toMatchObject({ name: "박영희", phone: "010-9876-5432", date: "2026-12-30", time: "12:30", people: 8 });
    expect(r.note).toContain("유아의자");
  });

  it("시간 표현: 오전·오후·저녁·점심·반·24시간·콜론", () => {
    expect(P("12월 28일 오전 11시 반 예약").time).toBe("11:30");
    expect(P("12월 28일 점심 1시").time).toBe("13:00");
    expect(P("12월 28일 저녁 7시 30분").time).toBe("19:30");
    expect(P("12월 28일 18시").time).toBe("18:00");
    expect(P("12월 28일 17:30에 도착").time).toBe("17:30");
    expect(P("12월 28일 6시").time).toBe("18:00"); // 식당에서 6시는 저녁
    expect(P("12월 28일 11시").time).toBe("11:00");
    expect(P("12월 28일 저녁에 방문").time).toBe(""); // 시각이 없으면 비운다
  });

  it("상대 날짜: 오늘·내일·모레·요일·다음 주", () => {
    expect(P("오늘 저녁 6시 4명").date).toBe("2026-12-22");
    expect(P("내일 점심 12시").date).toBe("2026-12-23");
    expect(P("모레 저녁 6시").date).toBe("2026-12-24");
    expect(P("토요일 저녁 6시 10명").date).toBe("2026-12-26"); // 다가오는 토요일
    expect(P("이번 주 금요일 6시").date).toBe("2026-12-25");
    expect(P("다음 주 토요일 6시").date).toBe("2027-01-02"); // 오늘(화) 기준 다음 주의 토요일
    expect(P("다음 주 월요일 6시").date).toBe("2026-12-28");
  });

  it("날짜가 지난 달·일이면 다음 해로, 연도가 있으면 그대로", () => {
    expect(P("1월 5일 저녁 6시").date).toBe("2027-01-05");
    expect(P("2027년 2월 3일 점심 1시").date).toBe("2027-02-03");
    expect(P("28일 저녁 6시").date).toBe("2026-12-28");
    expect(P("5일 저녁 6시").date).toBe("2027-01-05"); // 이번 달 5일은 지났으니 다음 달
    expect(P("2월 30일 저녁 6시").date).toBe(""); // 없는 날짜
  });

  it("인원: 숫자·한글 수·총 인원·성인+아이", () => {
    expect(P("12월 28일 저녁 6시 열두 명").people).toBe(12);
    expect(P("12월 28일 저녁 6시 20분이서 방문").people).toBe(20);
    expect(P("12월 28일 저녁 6시 성인 10명, 아이 2명").people).toBe(12);
    expect(P("12월 28일 저녁 6시 총 12명 (성인 10명 아이 2명)").people).toBe(12);
    expect(P("12월 28일 저녁 6시 12명으로 예약, 확인 차 12명 맞는지 재확인").people).toBe(12);
    expect(P("12월 28일 저녁 6시").people).toBe(0);
  });

  it("시간의 '30분'이나 연락처 숫자를 인원·날짜로 잘못 읽지 않는다", () => {
    const r = P("12월 28일 저녁 6시 30분에 도착합니다. 010-2222-3333");
    expect(r).toMatchObject({ date: "2026-12-28", time: "18:30", people: 0, phone: "010-2222-3333" });
  });

  it("가게 번호는 고객 연락처로 읽지 않고, 휴대폰이 있으면 먼저 고른다", () => {
    expect(P("문의는 031-945-8004로 하셨습니다. 고객 번호 010-5555-6666").phone).toBe("010-5555-6666");
    expect(P("031-945-8004로 전화").phone).toBe("");
    expect(P("연락처 02-123-4567, 휴대폰 010-1111-2222").phone).toBe("010-1111-2222");
  });

  it("이름: '사장님'·'고객님' 같은 호칭은 이름으로 읽지 않는다", () => {
    expect(P("고객님이 사장님께 예약을 문의했습니다").name).toBe("");
    expect(P("안녕하세요 이영호님이 예약했습니다").name).toBe("이영호");
    expect(P("예약자는 최민수님").name).toBe("최민수");
    expect(P("정수민 집사님 일행 예약").name).toBe("정수민");
    // 이름을 모른다는 말을 이름으로 읽지 않는다.
    for (const t of ["이름은 모르겠음", "예약자 미정", "성함은 확인되지 않음", "예약자는 없음"]) expect(P(t).name).toBe("");
  });

  it("읽지 못한 항목은 missing에 담는다", () => {
    const r = P("단체 예약을 문의했습니다.");
    expect(r.missing).toEqual(["date", "time", "people", "name", "phone"]);
    expect(P("12월 28일 저녁 6시 12명").missing).toEqual(["name", "phone"]);
  });

  it("이미 읽어 낸 날짜·인원이 든 문장은 요청 키워드만 남겨 메모가 중복되지 않는다", () => {
    const r = P("김철수님이 12월 28일 저녁 6시에 12명 송년회 예약을 문의했습니다. 연락처는 010-1234-5678입니다. 대형버스 2대 주차가 필요합니다.");
    expect(r.note).toBe("송년회 / 대형버스 2대 주차가 필요합니다.");
    // 한 문장 안에서 쉼표로 이어진 요청은 날짜 정보가 없는 조각만 그대로 남긴다.
    expect(P("12월 28일 저녁 6시 12명, 유아의자 1개 필요합니다").note).toBe("유아의자 1개 필요합니다");
  });

  it("요청사항은 관련 문장만 모으고 같은 문장은 한 번만 쓴다", () => {
    const r = P("12월 28일 저녁 6시 12명.\n대형버스 2대 주차 필요합니다.\n대형버스 2대 주차 필요합니다.\n날씨 이야기를 했습니다.");
    expect(r.note).toBe("대형버스 2대 주차 필요합니다.");
  });
});

describe("저장 전 검사", () => {
  it("올바른 값은 정리해서 통과시킨다(연락처 하이픈, 공백 제거)", () => {
    const r = validateReservationFields({ name: " 김철수 ", phone: "01012345678", date: "2026-12-28", time: "18:00", people: "12", note: "송년회" }, "confirmed");
    expect(r).toEqual({ ok: true, value: { name: "김철수", phone: "010-1234-5678", date: "2026-12-28", time: "18:00", people: 12, note: "송년회" } });
  });
  it("확정하려면 날짜·시간·인원이 있어야 하고, 확인 대기는 비어 있어도 된다", () => {
    expect(validateReservationFields({ date: "2026-12-28", time: "18:00" }, "confirmed").ok).toBe(false);
    expect(validateReservationFields({ date: "2026-12-28", time: "", people: 0 }, "pending").ok).toBe(true);
  });
  it("잘못된 날짜·시간·인원·연락처를 거부한다", () => {
    expect(validateReservationFields({ date: "2026-02-30" }, "pending").ok).toBe(false);
    expect(validateReservationFields({ time: "25:00" }, "pending").ok).toBe(false);
    expect(validateReservationFields({ people: -1 }, "pending").ok).toBe(false);
    expect(validateReservationFields({ people: 301 }, "pending").ok).toBe(false);
    expect(validateReservationFields({ people: 1.5 }, "pending").ok).toBe(false);
    expect(validateReservationFields({ phone: "12" }, "pending").ok).toBe(false);
  });
  it("저장된 값이 깨져 있어도 안전한 모양으로 읽고, id가 없으면 버린다", () => {
    expect(normalizeReservation(null)).toBeNull();
    expect(normalizeReservation({ status: "confirmed" })).toBeNull();
    expect(normalizeReservation({ id: "r1", status: "???", date: "bad", time: "99:99", people: "x", phone: "1" })).toMatchObject({ id: "r1", status: "pending", date: "", time: "", people: 0, phone: "", source: "paste" });
  });
  it("정렬: 날짜·시간 순, 날짜 없는 것은 뒤", () => {
    const mk = (id: string, date: string, time: string, createdAt = "a") => ({ id, date, time, createdAt }) as never;
    const sorted = [mk("none", "", ""), mk("b", "2026-12-28", "19:00"), mk("a", "2026-12-28", "18:00"), mk("c", "2026-12-27", "")].sort(compareReservations).map((r: { id: string }) => r.id);
    expect(sorted).toEqual(["c", "a", "b", "none"]);
  });
});
