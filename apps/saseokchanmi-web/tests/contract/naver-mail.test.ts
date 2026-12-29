import { describe, expect, it } from "vitest";
import { parseNaverMail } from "@/lib/contract/naver-mail";
import { remindInfo, remindMissed } from "@/lib/contract/reservation-calendar";
import { applyNaverMail, isNaverMailKey, naverMailKey } from "@/lib/contract/server/naver-mail";
import { createMemoryStore } from "@/lib/contract/server/backends";

const subject = (tail: string) => `[네이버 예약] 사색찬미한정식 ${tail}`;
const body = (people: number) =>
  `사색찬미한정식\n예약자명 황*림님\n예약신청 일시 2026.12.29. 21:58:27\n예약내역\n예약번호\t1453325136\n예약상품 사색찬미한정식\n이용일시 2026.12.30.(수) 오후 1:00, ${people}명\n결제금액 0원\n요청사항 -\n자세히 보기`;

describe("네이버 예약 메일", () => {
  it("확정 메일을 읽는다", () => {
    expect(parseNaverMail(subject("새로운 예약이 확정 되었습니다."), body(2))).toEqual({
      kind: "confirmed", bookingNo: "1453325136", name: "황*림", date: "2026-12-30", time: "13:00", people: 2, request: "",
    });
  });

  it("항목과 값이 줄바꿈·별표로 나뉘어도 읽고, 다른 메일은 버린다", () => {
    const m = parseNaverMail(subject("고객님이 예약을 취소하셨습니다."), "예약번호\n*1453325136*\n이용일시\n2027.1.2.(토) 오전 12:30, 12명");
    expect(m).toMatchObject({ kind: "cancelled", date: "2027-01-02", time: "00:30", people: 12 });
    expect(parseNaverMail("광고 메일", body(2))).toBeNull();
    expect(parseNaverMail(subject("새로운 예약이 확정 되었습니다."), "내용 없음")).toBeNull();
  });

  it("한 번만 등록하고, 취소하면 취소로 바꾸며, 늦게 온 확정 메일로 되살아나지 않는다", async () => {
    const store = createMemoryStore();
    const ok = parseNaverMail(subject("새로운 예약이 확정 되었습니다."), body(2))!;
    expect(await applyNaverMail(store, ok)).toBe("created");
    expect(await applyNaverMail(store, ok)).toBe("unchanged");
    expect(await applyNaverMail(store, { ...ok, kind: "cancelled" })).toBe("cancelled");
    expect(await applyNaverMail(store, ok)).toBe("unchanged");
    const [r] = await store.listReservations();
    expect(r).toMatchObject({ id: "naver-1453325136", source: "naver", status: "cancelled", phone: "" });
  });

  it("번호 없는 네이버 예약에는 전날 안내 경고를 띄우지 않는다", async () => {
    const store = createMemoryStore();
    await applyNaverMail(store, parseNaverMail(subject("새로운 예약이 확정 되었습니다."), body(2))!);
    const [r] = await store.listReservations();
    expect(remindMissed(r!, "2026-12-29T19:00")).toBe(false);
    expect(remindInfo(r!, "2026-12-29T19:00")).toBeNull();
  });

  it("키는 비밀 키에서 만들고 다른 값은 거절한다", () => {
    const env = { DEPOSIT_INGEST_SECRET: "test-secret-1234567890" };
    expect(isNaverMailKey(naverMailKey(env)!, env)).toBe(true);
    expect(isNaverMailKey(env.DEPOSIT_INGEST_SECRET, env)).toBe(false);
    expect(isNaverMailKey("", {})).toBe(false);
  });
});
