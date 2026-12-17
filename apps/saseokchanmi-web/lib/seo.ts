import { ADDITIONAL_MENU, SEATING_OPTIONS, SIGNATURE_MENU, type FaqItem, type MenuItem } from "./content";
import { ADDRESS, BLOG_URL, CONTACT, GEO, OPENING, SITE_NAME, SITE_URL } from "./site-config";
import { naverMapUrl } from "./links";

/**
 * 검색엔진·AI 검색이 읽는 구조화 데이터(JSON-LD). 화면에 보이는 값과 같은 원천(site-config·content)에서 만든다.
 * 네이버 플레이스의 평점·리뷰 수는 이 사이트에서 모은 값이 아니라서 구조화 데이터(aggregateRating)에 넣지 않는다.
 * /review 페이지 화면에는 출처(네이버 플레이스)를 밝혀 그대로 보여 준다.
 */

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

/** "1인 20,000원" · "20,000원" → 20000. 숫자를 못 읽으면 null. */
export function priceNumber(price: string | null): number | null {
  const m = price?.match(/(\d{1,3}(?:,\d{3})+|\d+)\s*원/);
  return m ? Number(m[1].replace(/,/g, "")) : null;
}

const won = (n: number) => `₩${n.toLocaleString("en-US")}`;

function priceRange(): string {
  const all = [...SIGNATURE_MENU, ...ADDITIONAL_MENU].map((m) => priceNumber(m.price)).filter((n): n is number => n !== null && n >= 10000);
  return `${won(Math.min(...all))} - ${won(Math.max(...all))}`;
}

/** AI 검색이 바로 집어 갈 수 있게 주차·좌석·유아의자를 편의시설로 구조화한다. 값은 화면과 같은 원천에서 가져온다. */
function amenityFeatures() {
  const feature = (name: string, value: string | boolean) => ({ "@type": "LocationFeatureSpecification", name, value });
  return [
    ...(CONTACT.parkingInfo ? [feature("주차", CONTACT.parkingInfo)] : []),
    ...SEATING_OPTIONS.map((o) => feature(o.label, o.capacity)),
    feature("유아의자", true),
  ];
}

export function restaurantJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "Restaurant",
    "@id": `${SITE_URL}/#restaurant`,
    name: SITE_NAME,
    url: SITE_URL,
    image: [`${SITE_URL}/images/food/table-spread.jpg`, `${SITE_URL}/images/food/sotbap-open.jpg`, `${SITE_URL}/images/space/exterior.jpg`, `${SITE_URL}/opengraph-image`],
    servesCuisine: "한정식",
    telephone: CONTACT.phone,
    priceRange: priceRange(),
    address: { "@type": "PostalAddress", streetAddress: ADDRESS.full, addressRegion: "경기도", addressCountry: "KR" },
    geo: { "@type": "GeoCoordinates", latitude: GEO.latitude, longitude: GEO.longitude },
    // 지도에서 이 가게를 볼 수 있는 주소(네이버 플레이스 지도). 홈페이지와 지도를 같은 가게로 이어 준다.
    hasMap: naverMapUrl(),
    openingHoursSpecification: { "@type": "OpeningHoursSpecification", dayOfWeek: DAYS, opens: OPENING.opens, closes: OPENING.closes },
    acceptsReservations: `${SITE_URL}/reservation`,
    hasMenu: `${SITE_URL}/menu`,
    amenityFeature: amenityFeatures(),
    sameAs: [CONTACT.naverPlaceUrl, BLOG_URL].filter((u): u is string => Boolean(u)),
  };
}

function menuItem(m: MenuItem) {
  const price = priceNumber(m.price);
  return {
    "@type": "MenuItem",
    name: m.name,
    ...(m.description ? { description: m.description } : {}),
    ...(m.image ? { image: m.image.startsWith("http") ? m.image : `${SITE_URL}${m.image}` } : {}),
    ...(price !== null ? { offers: { "@type": "Offer", price: String(price), priceCurrency: "KRW", ...(m.minPeople === 2 ? { description: "2인 이상 주문, 가격은 1인 기준" } : m.minPeople === 1 ? { description: "1인 주문 가능" } : {}) } } : {}),
  };
}

/** /menu 페이지의 메뉴·가격을 AI가 그대로 인용할 수 있게 구조화한다. 이름이 없는 항목은 뺀다. */
export function menuJsonLd() {
  const named = (list: MenuItem[]) => list.filter((m) => m.name);
  return {
    "@context": "https://schema.org",
    "@type": "Menu",
    name: `${SITE_NAME} 메뉴`,
    url: `${SITE_URL}/menu`,
    inLanguage: "ko",
    hasMenuSection: [
      { "@type": "MenuSection", name: "대표 정식 (솥밥 포함, 가격은 1인 기준)", hasMenuItem: named(SIGNATURE_MENU).map(menuItem) },
      { "@type": "MenuSection", name: "추가메뉴", hasMenuItem: named(ADDITIONAL_MENU).map(menuItem) },
    ],
  };
}

export function faqJsonLd(items: FaqItem[]) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map((i) => ({ "@type": "Question", name: i.question, acceptedAnswer: { "@type": "Answer", text: i.answer } })),
  };
}

export function breadcrumbJsonLd(trail: { name: string; path: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: trail.map((t, i) => ({ "@type": "ListItem", position: i + 1, name: t.name, item: `${SITE_URL}${t.path}` })),
  };
}
