import { describe, expect, it } from "vitest";
import { buildFaq } from "@/lib/content";
import { faqJsonLd, menuJsonLd, priceNumber, restaurantJsonLd } from "@/lib/seo";
import { CONTACT, OPENING, PAGE_DESCRIPTIONS } from "@/lib/site-config";

describe("검색·AI용 구조화 데이터", () => {
  it("가격 문자열을 숫자로 읽는다", () => {
    expect(priceNumber("1인 20,000원")).toBe(20000);
    expect(priceNumber("3,000원")).toBe(3000);
    expect(priceNumber(null)).toBeNull();
    expect(priceNumber("가격 문의")).toBeNull();
  });

  it("식당 정보에 가격대·좌표·예약·메뉴·편의시설이 들어 있고, 외부 평점은 넣지 않으며, 영업시간은 화면 표기와 같다", () => {
    const r = restaurantJsonLd() as Record<string, unknown>;
    for (const k of ["priceRange", "geo", "hasMap", "acceptsReservations", "hasMenu", "amenityFeature"]) expect(r).toHaveProperty(k);
    expect(r).not.toHaveProperty("aggregateRating"); // 네이버 플레이스 평점은 이 사이트에서 모은 값이 아니다
    expect(String(r.hasMap)).toMatch(/^https:\/\//);
    expect(r.priceRange).toBe("₩15,000 - ₩30,000");
    expect(CONTACT.businessHours).toContain(OPENING.opens);
    expect(CONTACT.businessHours).toContain(OPENING.closes);
    expect(CONTACT.lastOrder).toBe("18:30"); // 2026-12-08 매장주 확인: 마감 20:00, 마지막 주문 18:30
  });

  it("메뉴 구조화 데이터는 가격이 있는 항목마다 Offer를 가진다", () => {
    const m = menuJsonLd();
    const items = m.hasMenuSection.flatMap((s) => s.hasMenuItem) as { name: string; offers?: { price: string; priceCurrency: string } }[];
    expect(items.length).toBeGreaterThan(5);
    for (const i of items) expect(i.offers?.priceCurrency).toBe("KRW");
  });

  it("자주 묻는 질문은 확인된 값만 쓰고 FAQPage로 같은 항목을 내보낸다", () => {
    const faq = buildFaq();
    expect(faq.length).toBeGreaterThanOrEqual(5);
    expect(faq.find((f) => f.question.includes("주차"))?.answer).toBe(CONTACT.parkingInfo);
    expect(faq.map((f) => f.answer).join(" ")).not.toMatch(/웨이팅 없/); // 확인되지 않은 항목은 쓰지 않는다
    expect(faq.some((f) => f.question.includes("예약 없이"))).toBe(true); // 2026-12-08 매장주 확인
    expect(faq.some((f) => f.question.includes("유아의자"))).toBe(true);
    expect(faqJsonLd(faq).mainEntity).toHaveLength(faq.length);
  });
});

describe("페이지별 메타 설명", () => {
  it("검색 결과에 잘리지 않을 길이(40~120자)이고 지역·상호가 들어 있다", () => {
    for (const [page, d] of Object.entries(PAGE_DESCRIPTIONS)) {
      expect(d.length, page).toBeGreaterThanOrEqual(40);
      expect(d.length, page).toBeLessThanOrEqual(120);
      expect(d, page).toContain("사색찬미한정식");
    }
  });

  it("영업시간·전화는 설정값과 같다(오시는 길)", () => {
    expect(PAGE_DESCRIPTIONS.location).toContain(CONTACT.phone);
    expect(PAGE_DESCRIPTIONS.location).toContain(CONTACT.lastOrder);
  });
});
