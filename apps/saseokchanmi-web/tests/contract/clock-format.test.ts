import { describe, expect, it } from "vitest";
import { fmtClockDate, fmtClockTime } from "@/lib/contract/client/clock-format";

describe("출퇴근 시각·날짜 표시(한국 시간)", () => {
  it("팝업용 날짜를 연·월·일·요일로 보여 준다", () => {
    expect(fmtClockDate("2026-12-12T06:29:00.000Z")).toBe("2026년 12월 12일 토요일");
  });

  it("UTC 날짜가 달라도 한국 날짜로 바꿔 보여 준다(밤 11시 이후는 다음 날)", () => {
    expect(fmtClockDate("2026-12-12T16:00:00.000Z")).toBe("2026년 12월 13일 일요일");
    // 오전·오후 글자는 실행 환경의 로케일 데이터에 따라 달라질 수 있어(PM/오후), 한국 시각 3:29(15:29)인지만 본다.
    expect(fmtClockTime("2026-12-12T06:29:00.000Z")).toMatch(/3:29/);
  });
});
