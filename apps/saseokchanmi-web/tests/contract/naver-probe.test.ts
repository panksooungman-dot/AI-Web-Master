import { describe, expect, it } from "vitest";
import { createMemoryStore } from "@/lib/contract/server/backends";
import { isNaverToken, maskText, naverToken, recordProbe, toProbe } from "@/lib/contract/server/naver-probe";

const env = { DEPOSIT_INGEST_SECRET: "test-secret-0123456789" };
const card = { event: "echo", echoedEvent: "send", user: "abcDEF123", textContent: { text: "예약이 확정되었습니다.\n예약번호 1234567890\n예약자명 김손님\n전화번호 010-1234-5678\n예약시간 2026.12.26.(토) 오후 12:00\n예약내용 6명" } };

describe("네이버 톡톡 연결 시험", () => {
  it("이름·번호·숫자는 가리고 항목 이름과 모양은 남긴다", () => {
    const p = toProbe(card, "2026-12-24T00:00:00Z");
    expect(p).toMatchObject({ event: "echo", echoed: "send", card: true });
    expect(p.shape).not.toMatch(/김손님|1234|5678|abcDEF/);
    expect(p.shape).toContain("예약자명 가가가");
    expect(p.shape).toContain("000-0000-0000");
    expect(p.shape).toContain("0000.00.00.(토) 오후 00:00");
    expect(p.shape).toContain("0명");
    expect(maskText("김명수")).toBe("가가가");
  });
  it("손님의 일반 대화는 모양도 남기지 않는다", () => {
    expect(toProbe({ event: "send", textContent: { text: "안녕하세요" } }, "").shape).toBe("");
  });
  it("주소 값은 키에서 만들고, 키가 없으면 받지 않는다", () => {
    const t = naverToken(env) as string;
    expect(t).toHaveLength(32);
    expect(t).not.toContain("secret");
    expect(isNaverToken(t, env)).toBe(true);
    expect(isNaverToken("0".repeat(32), env)).toBe(false);
    expect(naverToken({})).toBeNull();
    expect(isNaverToken("", {})).toBe(false);
  });
  it("최근 20건만 둔다", async () => {
    const store = createMemoryStore();
    for (let i = 0; i < 22; i++) await recordProbe(store, { event: "open" });
    expect(await store.getNaverProbes()).toHaveLength(20);
  });
});
