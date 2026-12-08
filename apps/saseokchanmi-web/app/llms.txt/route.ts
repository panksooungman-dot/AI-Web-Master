import { SEATING_OPTIONS, SIGNATURE_MENU } from "@/lib/content";
import { priceNumber } from "@/lib/seo";
import { ADDRESS, BLOG_URL, CONTACT, SITE_DESCRIPTION, SITE_NAME, SITE_TAGLINE, SITE_URL } from "@/lib/site-config";

export const dynamic = "force-static";

/** AI 검색·답변 서비스가 사이트를 요약할 때 참고하는 안내 파일. 사이트 설정(site-config·content)과 같은 값에서 만든다. */
export function GET() {
  const prices = SIGNATURE_MENU.map((m) => priceNumber(m.price)).filter((n): n is number => n !== null);
  const lines = [
    `# ${SITE_NAME} — ${SITE_TAGLINE}`,
    "",
    `> ${SITE_DESCRIPTION}`,
    "",
    "## 기본 정보",
    `- 주소: ${ADDRESS.full}`,
    `- 전화: ${CONTACT.phone}`,
    `- 영업시간: ${CONTACT.businessHours} (라스트오더 ${CONTACT.lastOrder}), ${CONTACT.closedDays}`,
    `- 대표 정식 가격: 1인 ${Math.min(...prices).toLocaleString("ko-KR")}원 ~ ${Math.max(...prices).toLocaleString("ko-KR")}원 (모든 정식에 솥밥 포함, 1인 기준 가격)`,
    ...SEATING_OPTIONS.map((o) => `- ${o.label}: ${o.capacity}`),
    `- 주차: ${CONTACT.parkingInfo}`,
    `- 예약: ${SITE_URL}/reservation 또는 전화`,
    "",
    "## 페이지",
    `- [메뉴·가격](${SITE_URL}/menu)`,
    `- [모임 안내와 자주 묻는 질문](${SITE_URL}/occasion)`,
    `- [공간·좌석](${SITE_URL}/space)`,
    `- [오시는 길](${SITE_URL}/location)`,
    `- [후기](${SITE_URL}/review)`,
    `- [예약 문의](${SITE_URL}/reservation)`,
    "",
    "## 외부 채널",
    ...(CONTACT.naverPlaceUrl ? [`- 네이버 플레이스: ${CONTACT.naverPlaceUrl}`] : []),
    `- 공식 블로그: ${BLOG_URL}`,
    "",
  ];
  return new Response(lines.join("\n"), { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=3600" } });
}
