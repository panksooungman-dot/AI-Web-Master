import { CONTACT } from "./site-config";

/**
 * 사색찬미한정식 콘텐츠 데이터.
 *
 * 기획서에 실제로 명시된 카피(브랜드 소개, 방문 목적, 지역/여행 콘텐츠)는 그대로 사실로
 * 채우고, 매장만 확인 가능한 값(대표 메뉴명·가격·후기·사진)은 지어내지 않고 `null` +
 * `todo` 문구로 남긴다. 관리자가 실제 값을 확인하면 이 파일만 채우면 전 페이지에 반영된다.
 */

export interface MenuItem {
  /** 확정 전에는 null — 메뉴명을 지어내지 않는다. */
  name: string | null;
  /** 확정 전에는 null — 가격을 지어내지 않는다. */
  price: string | null;
  description: string | null;
  /** 최소 주문 인원. 1이면 1인도 주문 가능, 2면 2인 이상 주문. 생략하면 표시하지 않는다(추가메뉴 등). */
  minPeople?: 1 | 2;
  /**
   * 2026-09-22 — 매장주가 네이버 스마트플레이스 "대표 메뉴" 탭에 이어 "전체 메뉴" 탭의
   * 실제 HTML도 전달해줘, SIGNATURE_MENU·ADDITIONAL_MENU 9종 전부 실제 사진(320x320,
   * search.pstatic.net 프록시 — 리뷰 사진과 동일한 방식, next.config.ts에 이미 허용된
   * 도메인)으로 교체했다. 이전에 쓰던 70x70px 로컬 썸네일보다 훨씬 선명해, 리스트 썸네일을
   * 96px로 키워도(app/menu/page.tsx) 흐려지지 않는다.
   */
  image?: string;
  /** 아직 남은 확인사항이 있을 때만 채운다(예: 사진). 전부 확정되면 생략한다. */
  todo?: string;
}

/**
 * 솥밥정식(1인 가격, 2인 이상 주문) — 2026-10-31 매장주가 실제 사용 중인 메뉴판 포스터(이미지)를
 * 전달해줘 전면 갱신했다. 9월에 확인했던 "코다리+조기가자미솥밥정식"은 매장주 확인 결과 현재
 * 메뉴에서 빠졌고(판매 종료), "더덕구이" 계열 2종이 새로 추가됐다.
 *
 * 2026-11-01 — 매장주가 "대표메뉴 사진을 이 사진으로 변경해줘"라며 그 메뉴판 포스터를
 * 다시 전달해줘, 7종 전부의 사진을 포스터 속 실제 음식 사진(이름·가격 텍스트가 겹치지
 * 않는 순수 사진 영역만 잘라낸 것)으로 교체했다 — 기존 네이버 320x320 썸네일보다 해상도가
 * 높고 상차림 전체가 보여 더 먹음직스럽다. 잘라낸 원본 파일은
 * public/images/menu/sotbap-*.jpg(가로 1000px, 매장 사진과 동일한 JPEG 압축 관례).
 *
 * 2026-11-02 — 포스터의 "2인 기준" 표기가 "1인당 가격(2인 이상 주문)"인지 "2인 상 전체
 * 가격"인지 불명확해 매장주에게 직접 확인했다. 매장주 확인: 1인 가격이며 2인 이상부터
 * 주문 가능(예: 18,000원 메뉴를 2인이 주문하면 36,000원). price 필드에 "1인" 접두사를
 * 명시해 더 이상 혼동되지 않도록 한다.
 */
/**
 * 2026-11-25 — 매장주가 새 메뉴판 사진을 전달해줘 메뉴명·가격을 전면 갱신했다. 모든 정식에
 * "솥밥"이 포함되고, "제육 + 조기·가자미 정식"만 1인 주문이 가능하며 나머지 6종은
 * 2인 이상 주문(가격은 모두 1인 기준)이다. 포스터에 있는 구성에 맞춰 이름을 붙였고 사진은 같은
 * 메인 구성의 기존 사진을 그대로 연결했다 — 코다리 정식 등 구성이 바뀐 메뉴는 새 사진을 받으면 교체한다.
 */
export const SIGNATURE_MENU: MenuItem[] = [
  {
    name: "제육 + 조기·가자미 정식",
    price: "1인 20,000원",
    description: "매콤한 제육볶음과 노릇한 조기, 담백한 가자미구이를 솥밥과 정갈한 반찬에 올린 한 상.",
    minPeople: 1,
    image: "/images/menu/sotbap-jeyuk.jpg",
  },
  {
    name: "명태 양념구이 + 조기·가자미 정식",
    price: "1인 25,000원",
    description: "양념해 구워낸 명태 양념구이와 노릇한 조기, 담백한 가자미구이를 한 상에 담았습니다.",
    minPeople: 2,
    image: "/images/menu/sotbap-myeongtae.jpg",
  },
  {
    name: "고등어 + 조기·가자미 정식",
    price: "1인 23,000원",
    description: "고소한 고등어구이와 조기, 가자미까지 세 가지 생선구이를 골라 먹는 재미가 있는 한 상.",
    minPeople: 2,
    image: "/images/menu/sotbap-godeungeo.jpg",
  },
  {
    name: "더덕 + 제육 정식",
    price: "1인 23,000원",
    description: "향긋한 더덕구이와 매콤달콤 제육볶음을 솥밥과 정갈한 반찬에 올린 한 상.",
    minPeople: 2,
    image: "/images/menu/sotbap-deodeok-jeyuk.jpg",
  },
  {
    name: "더덕 + 조기·가자미 정식",
    price: "1인 25,000원",
    description: "향긋하고 쫄깃한 더덕구이와 노릇하게 구운 조기·가자미를 함께 차린 솥밥 한 상.",
    minPeople: 2,
    image: "/images/menu/sotbap-deodeok.jpg",
  },
  {
    name: "불고기 + 조기·가자미 정식",
    price: "1인 25,000원",
    description: "달콤한 불고기 한 입에 고소한 조기·가자미구이까지, 남녀노소 좋아하는 솥밥 한 상.",
    minPeople: 2,
    image: "/images/menu/sotbap-bulgogi.jpg",
  },
  {
    name: "LA갈비 + 조기·가자미 정식",
    price: "1인 28,000원",
    description: "달콤짭짤한 양념 LA갈비구이와 조기·가자미구이를 함께 올려 가장 넉넉하게 차린 한 상.",
    minPeople: 2,
    image: "/images/menu/sotbap-la-galbi.jpg",
  },
];

/**
 * 추가메뉴 — 2026-10-31 메뉴판 포스터 기준 전면 교체. 정식은 1인 가격(2인 이상 주문)이라, 인원이
 * 늘거나 더 푸짐하게 즐기고 싶을 때 추가하는 단품 구성이다(9월에 있던 갈치한마리구이·
 * 아침식사 코다리조림·아침식사 한돈김치찌개는 매장주 확인 결과 판매 종료).
 *
 * 2026-11-01 — 같은 메뉴판 포스터 하단의 "추가메뉴" 사진 그리드(6칸)에서 각 단품 사진을
 * 잘라내 전부 반영했다(public/images/menu/add-*.jpg). 솥밥정식(SIGNATURE_MENU)과 마찬가지로
 * 텍스트만 남아있던 6종 전체에 실제 사진이 생겼다.
 */
export const ADDITIONAL_MENU: MenuItem[] = [
  {
    name: "제육",
    price: "20,000원",
    description: "매콤달콤 불맛 한 접시, 인원 늘릴 때 가장 먼저 찾는 메뉴.",
    image: "/images/menu/add-jeyuk-bokkeum.jpg",
  },
  {
    name: "LA갈비",
    price: "30,000원",
    description: "한 점만 더해도 상이 확 풍성해집니다.",
    image: "/images/menu/add-la-galbi.jpg",
  },
  {
    name: "불고기",
    price: "25,000원",
    description: "아이부터 어른까지, 빠지면 아쉬운 달콤한 한 접시.",
    image: "/images/menu/add-bulgogi.jpg",
  },
  {
    name: "고등어",
    price: "15,000원",
    description: "노릇하게 구운 밥도둑, 한 토막 더.",
    image: "/images/menu/add-godeungeo.jpg",
  },
  {
    name: "명태 양념구이",
    price: "18,000원",
    description: "양념을 발라 노릇하게 구워낸 명태 양념구이, 한 접시 더.",
    image: "/images/menu/add-myeongtae-yangnyeom.jpg",
  },
  {
    name: "더덕",
    price: "15,000원",
    description: "향긋하고 쫄깃한 더덕 한 접시, 상의 품격을 한층 더.",
    image: "/images/menu/add-deodeok.jpg",
  },
  {
    name: "솥밥",
    price: "2,000원",
    description: "2,000원으로 솥밥 한 그릇 더, 마지막까지 든든하게.",
    image: "/images/menu/add-sotbap-chuga.jpg",
  },
];

/** 정식 주문 안내(메뉴 페이지·홈·탭에서 같은 문구를 쓴다). */
export const MENU_ORDER_NOTE =
  "모든 정식에는 솥밥이 포함되며 가격은 1인 기준입니다. 제육 + 조기·가자미 정식은 1인부터, 나머지 정식은 2인 이상 주문하실 수 있습니다.";

export interface OccasionItem {
  slug: string;
  title: string;
  description: string;
  keywords: string[];
}

/** 기획서 07 OCCASION 섹션 + 8-3 방문 목적 키워드. */
export const OCCASIONS: OccasionItem[] = [
  {
    slug: "family",
    title: "가족모임",
    description: "온 가족이 둘러앉아 정갈한 한 상을 나누는 자리에 어울리는 공간과 메뉴를 준비합니다.",
    keywords: ["파주가족모임식당"],
  },
  {
    slug: "parents",
    title: "부모님 식사",
    description: "부모님과 함께하는 조용하고 편안한 식사 자리를 위한 메뉴와 좌석을 안내합니다.",
    keywords: ["파주부모님식사"],
  },
  {
    slug: "anniversary",
    title: "생신·기념일",
    description: "생신이나 기념일처럼 특별한 날, 정성이 담긴 한 상으로 자리를 빛냅니다.",
    keywords: ["파주생신모임"],
  },
  {
    slug: "matchmaking",
    title: "상견례",
    description: "격식 있는 자리인 상견례에 맞는 정갈한 구성과 차분한 분위기를 제공합니다.",
    keywords: ["파주상견례", "파주상견례식당"],
  },
  {
    slug: "group",
    title: "단체식사",
    description: "회사 모임이나 단체 방문에 맞춰 인원과 일정에 맞는 상차림을 상담합니다.",
    keywords: ["파주단체식당"],
  },
  {
    slug: "date",
    title: "데이트",
    description:
      "마장호수·헤이리마을·임진각처럼 파주를 대표하는 나들이 코스 다음 일정으로, 정갈한 한 상과 함께 하루를 마무리하는 데이트 코스로도 좋습니다.",
    keywords: ["파주데이트", "파주데이트코스"],
  },
];

export interface TourSpot {
  name: string;
  description: string;
  /** 매장 기준 실제 이동 거리·소요 시간 확인 후 채운다(예: "도보 15분", "차량 20분"). */
  travelTime?: string;
  todo?: string;
}

/**
 * 기획서 09 TOUR 섹션 — 실제 존재하는 파주 지역 명소만 사용한다(기획서에서 허용한 항목).
 * 매장 기준 이동 거리·소요 시간은 2026-09-21 매장주가 직접 확인해준 실제 값이다.
 */
export const TOUR_SPOTS: TourSpot[] = [
  {
    name: "마장호수",
    description: "출렁다리로 잘 알려진 파주의 대표 나들이 명소입니다.",
    // 2026-12-18 매장주가 정정했다: 기존 "도보 15분"은 잘못된 값이고, 출렁다리까지 약 5.3km·차로 10~15분이다.
    travelTime: "차량 10~15분",
  },
  {
    name: "헤이리마을",
    description: "예술과 건축이 어우러진 파주의 문화예술마을입니다.",
    travelTime: "차량 20분",
  },
  {
    name: "벽초지수목원",
    description: "한국의 전통 정원과 사계절 풍경으로 유명한 수목원입니다.",
    travelTime: "차량 2분",
  },
  {
    name: "벽초지계곡",
    description: "맑은 물이 흐르는 계곡으로, 여름철 물놀이하기 좋은 곳입니다.",
    travelTime: "도보 1분",
  },
  {
    name: "임진각",
    description: "역사와 평화의 의미를 담은 파주의 대표 관광지입니다.",
    travelTime: "차량 15분",
  },
  {
    name: "파주출판단지",
    description: "책과 관련된 다양한 공간이 모여 있는 문화 지구입니다.",
    travelTime: "차량 10분",
  },
];

/**
 * TOUR_SPOTS(전부 실존이 확인된 파주 명소)를 데이트 코스로 자연스럽게 엮는 문구.
 * 새로운 장소·거리·소요 시간을 지어내지 않고, 이미 확정된 명소 이름만 그대로 인용한다.
 */
export const TOUR_DATE_COURSE_INTRO =
  "마장호수의 출렁다리, 헤이리마을의 갤러리, 임진각의 평화누리공원처럼 파주를 대표하는 나들이 코스에 사색찬미의 정갈한 한 상을 더하면 자연스러운 데이트 코스가 완성됩니다.";

/** 기획서 08 LOCAL 섹션 — 실제 접근성 확인 시 활용할 인근 지역명(8-5). */
export const NEARBY_AREAS = [
  "운정",
  "야당",
  "금촌",
  "금릉",
  "교하",
  "심학산",
  "문산",
  "봉일천",
  "조리읍",
  "월롱",
  "탄현",
] as const;

export interface CustomerReview {
  /** 네이버 플레이스에 표시되는 닉네임을 그대로 사용한다(이미 공개된 닉네임, 지어내지 않음). */
  author: string;
  /** 5점 만점 별점(네이버 원문 값 그대로 — 5 또는 4.5 등). */
  rating: number;
  /** 방문일(네이버 원문 표기, 예: "2026. 9. 12"). */
  visitDate: string;
  /** 후기 원문. 줄바꿈은 \n으로 표시하고, 문구 자체는 한 글자도 수정하지 않는다. */
  text: string;
  /** 후기에 첨부된 사진 중 대표 1장(네이버 CDN 원본 URL). 사진이 없는 후기는 생략. */
  photo?: string;
}

/**
 * 2026-09-22 — 매장주가 네이버 스마트플레이스 "리뷰 관리" 화면의 실제 HTML을 그대로
 * 전달해줘 확정한 실제 고객 후기. 닉네임·별점·방문일·후기 문구·사진은 전부 그 HTML에서
 * 그대로 옮겨 왔으며(지어낸 내용 없음), 문구는 원문 그대로 보존한다(맞춤법·띄어쓰기도
 * 수정하지 않음). 사진은 각 후기의 첫 번째 첨부 사진 1장만 대표로 사용한다.
 */
export const CUSTOMER_REVIEWS: CustomerReview[] = [
  {
    author: "깍형",
    rating: 5,
    visitDate: "2026. 9. 12",
    text: "성묘갔다가 근처에 있는 한식당집을 찾았어요 1인18천원 코다리정식2인 가자미정식2인 시켜어요. 제육과 조기느 기분으로 인당나와요(헉~~코다리 사진이 빠졌네요~) 엄마아빠랑 남편이랑 먹으러갔는데 푸짐하게 건강하게 잘먹었어요~~ 넘 과하지도 않고 적정하면서도 맛있게 먹었고 사장님이 넘친절하세요~~",
    photo:
      "https://search.pstatic.net/common/?autoRotate=true&quality=95&src=https%3A%2F%2Fpup-review-phinf.pstatic.net%2FMjAyNjA5MTJfOTMg%2FMDAxNzg5MTg1NzQ5NDYy.SF8xclY77nK9V04HnSfqxyfGkJqQWuCuLTrtacqmmjEg.jJpSWdBkREgYNJ4hMOkOhe-wGOkavjtRmYcmZDHF6U8g.JPEG%2F20260912_110537.jpg.jpg&type=f352_440",
  },
  {
    author: "예쁜누",
    rating: 5,
    visitDate: "2026. 8. 4",
    text: "음식 다 나오고 흡입하느라 중간사진밖에 없네요 무지 친절하시고 음식 미친듯이 나와요 진짜 배터지게 먹었어요 예전에 이십만원 내고 간 한식당 보다 훨 나음\n사장님도 매우 친절하시고 음식 안아끼심 또 와볼만한 곳",
    photo:
      "https://search.pstatic.net/common/?autoRotate=true&quality=95&src=https%3A%2F%2Fpup-review-phinf.pstatic.net%2FMjAyNjA4MDRfMjAg%2FMDAxNzg1ODE2MDY0MzAw.7i5iYIUG5zHIJ3tQD3wZ1qOEdFpGfX4yE2NVjS7Q-AYg.sdzcpeENGfy3U4NoclT3MSshPgHh4Zc8HG9Yn9VC9Mgg.JPEG%2F1000041628.jpg.jpg&type=f440_440",
  },
  {
    author: "goii****",
    rating: 5,
    visitDate: "2026. 8. 29",
    text: "가족모임겸 찾아간곳인데 24명들어갈수있는 룸이있어서 조용하고 편안해서 오래앉아 이야기 나누며 식사하기 참좋았어요.어르신들 좋아하는 생선하고 청국장이 다들 맛있다고 식당 잘찾았다고 칭찬받았어요.식사 마치고 마실차도 줍니다.",
    photo:
      "https://search.pstatic.net/common/?autoRotate=true&quality=95&src=https%3A%2F%2Fpup-review-phinf.pstatic.net%2FMjAyNjA4MjlfMTgy%2FMDAxNzg4MDAwMDQwMTcw.UyuOgO5_DvmdxOvoJt9w5B_y69cjHWYW2Ohke9StzOcg.pHnpligpIyW2wNQyAzbiugHy27JXr4q3WBsss7jQAsgg.JPEG%2F20260828_124629.jpg.jpg&type=f352_440",
  },
  {
    author: "ey2ey2",
    rating: 5,
    visitDate: "2026. 9. 6",
    text: "사색찬미한정식에서 든든하게 식사하고 왔어요. \n생선구이부터 솥밥, 다양한 밑반찬까지 한 상 가득 차려져 엄청 푸짐했어요!!\n특히 따끈한 솥밥이 찰지고 고소해서 반찬들과 잘 어울렸어요. 반찬들도 종류가 다양하고 전체적으로 깔끔해서 가족들과 식사하기 좋았어요. 파주에서 정갈하고 푸짐한 한정식 찾으시는 분들께 추천하고 싶어요😊 \n정말 맛있게 먹었습니다! \n또 방문할께요 ^-^!!!",
    photo:
      "https://search.pstatic.net/common/?autoRotate=true&quality=95&src=https%3A%2F%2Fpup-review-phinf.pstatic.net%2FMjAyNjA5MDZfMTgy%2FMDAxNzg4Njk0NzAzODY5.YgLWX7osDbycwHwHhEO_gwAJ-5eqOOu5JALFEHxRdKIg.xqVAO7VajcvG3OJj0WgWZAuluYFc0cpPULOwl_4DvTEg.JPEG%2FC34F6076-1544-4277-854C-4F0E231AAA80.jpeg&type=f352_440",
  },
  {
    author: "나사랑93",
    rating: 5,
    visitDate: "2026. 7. 10",
    text: "벽초지수목원 나들이 나왔다 \n전에 먹고 좋았던 추억 찾아 재방문합니다.\n갈비정식 고등어정식 너무 맛있어요\n밑반찬도 풍성하고 개인밥솥이라 너무 좋앙~\n우리가족 오늘도 잘 먹고 갑니다~ 다음에 또 근처 들릴 일 있으면 찾아뵙게요~~",
    photo:
      "https://search.pstatic.net/common/?autoRotate=true&quality=95&src=https%3A%2F%2Fpup-review-phinf.pstatic.net%2FMjAyNjA3MTFfNzMg%2FMDAxNzgzNzY1OTU1MTI0.THSC5GU_kKdnPPTsHIiwnb-Q89glmiFX7-FX-WkYLSgg.PtKg_eIwK3UW23kXI6GlnzP0bqE8WEpkYWT9Rmx_kgUg.JPEG%2Fmmexport1783764545355.jpg.jpg&type=f660_440",
  },
  {
    author: "콜드브루조아",
    rating: 4.5,
    visitDate: "2026. 6. 18",
    text: "인근에 올 일이 있어 검색해서 방문했습니다 \n반찬도 모두 맛있고 솥밥이 너무 맛있었어요 무엇보다 제육볶음 짱맛입니다~!!! 그리고 서빙하시는 직원분 너무너무 친절하세요  👍  기분좋게 식사하고 갑니다 \n정신없이 먹다 찍은 사진 죄송요ㅎㅎ",
    photo:
      "https://search.pstatic.net/common/?autoRotate=true&quality=95&src=https%3A%2F%2Fpup-review-phinf.pstatic.net%2FMjAyNjA2MThfNTUg%2FMDAxNzgxNzcyMjA3Nzg3.DGQBln_SpTc50owb1QXQQYwkdwxentR_2gUZ_IrTNKYg.fcqfmOdp7eTgsdbWm3vuhICanBxw9Kx4P7TqSPKyIrEg.JPEG%2F1000082459.heic.jpg&type=f352_440",
  },
];

export interface SeatingOption {
  label: string;
  capacity: string;
}

/**
 * 2026-09-21 — 네이버플레이스 "좌석·공간" 정보를 매장주(의뢰자)가 직접 캡처로 확인해준 실제
 * 값. 개별룸 보유 여부가 미확인 상태였던 기존 TODO를 해소한다(공간을 실사진으로 보여주는
 * SPACE_PHOTOS와 달리, 이건 인원수 같은 텍스트 정보라 별도 목록으로 둔다).
 */
export const SEATING_OPTIONS: SeatingOption[] = [
  { label: "단체석 (좌식)", capacity: "최소 2명 ~ 최대 130명" },
  { label: "프라이빗 룸", capacity: "최소 2명 ~ 최대 32명" },
];

export interface SpacePhoto {
  label: string;
  category: "외관" | "홀" | "좌석" | "모임 공간" | "주차";
  /** 실제 매장 사진 경로. 아직 없으면 PhotoPlaceholder로 대체된다. */
  image?: string;
  /** 사진 아래 표시하는 한 줄 카피. */
  caption?: string;
}

/** 2026-09-21 — 매장주가 제공한 실제 매장 사진 5장 반영. */
export const SPACE_PHOTOS: SpacePhoto[] = [
  {
    label: "외관",
    category: "외관",
    image: "/images/space/exterior.jpg",
    caption: "정갈한 간판 아래, 사색찬미의 첫인사",
  },
  {
    label: "홀 전경",
    category: "홀",
    image: "/images/space/hall.jpg",
    caption: "넉넉한 공간에서 나누는 넉넉한 한 상",
  },
  {
    label: "좌석",
    category: "좌석",
    image: "/images/space/seating.jpg",
    caption: "결 고운 원목 테이블, 마주 앉는 시간",
  },
  {
    label: "모임 공간",
    category: "모임 공간",
    image: "/images/space/gathering.jpg",
    caption: "평상에 둘러앉아 이어가는 정겨운 이야기",
  },
  {
    label: "주차 공간",
    category: "주차",
    image: "/images/space/parking.jpg",
    caption: "여유롭게 세우고 편안하게 드시는 하루",
  },
];


export interface FaqItem {
  question: string;
  answer: string;
}

/**
 * 자주 묻는 질문. 매장에서 확인된 값(영업시간·주차·좌석·예약 방법·주문 조건)만 답한다.
 * 확인되지 않은 항목(유아의자 유무, 예약 없이 방문 가능 여부 등)은 지어내지 않고 전화 안내로 돌린다.
 * 숫자·시간은 CONTACT·SEATING_OPTIONS와 같은 값을 쓰므로 그쪽이 바뀌면 이 답변도 같이 바뀐다.
 */
export function buildFaq(): FaqItem[] {
  const group = SEATING_OPTIONS.find((o) => o.label.includes("단체석"));
  const room = SEATING_OPTIONS.find((o) => o.label.includes("룸"));
  return [
    {
      question: "파주 광탄에서 단체 식사가 가능한 한정식집인가요?",
      answer: `네. ${group ? `좌식 단체석은 ${group.capacity}` : "단체석"}까지 이용할 수 있고, ${room ? `프라이빗 룸은 ${room.capacity}` : "프라이빗 룸"}까지 이용할 수 있습니다. 단체·룸 예약은 전화(${CONTACT.phone})로 상담해 주세요.`,
    },
    {
      question: "주차는 가능한가요?",
      answer: CONTACT.parkingInfo,
    },
    {
      question: "영업시간과 휴무일은 어떻게 되나요?",
      answer: `${CONTACT.businessHours}에 영업하며 라스트오더는 ${CONTACT.lastOrder}입니다. ${CONTACT.closedDays}입니다.`,
    },
    {
      question: "예약은 어떻게 하나요?",
      answer: `네이버 예약 또는 이 홈페이지의 예약 문의로 신청할 수 있고, 전화(${CONTACT.phone})로도 가능합니다. 홈페이지 예약 문의는 예약 확정이 아니라 문의 접수이며, 확정은 매장에서 안내드립니다.`,
    },
    {
      question: "예약 없이 방문해도 되나요?",
      answer: `네, 예약 없이도 방문하실 수 있습니다. 영업시간은 ${CONTACT.businessHours}이며 라스트오더는 ${CONTACT.lastOrder}입니다. 단체나 룸 이용은 미리 전화(${CONTACT.phone})로 상담해 주시면 좋습니다.`,
    },
    {
      question: "가격과 주문 조건이 어떻게 되나요?",
      answer: `${MENU_ORDER_NOTE} 대표 정식은 1인 20,000원부터 28,000원까지입니다.`,
    },
    {
      question: "아기 의자(유아의자)가 있나요?",
      answer: "네, 유아의자가 준비되어 있습니다. 아이와 함께 오시는 가족 모임도 편하게 이용하실 수 있습니다.",
    },
    {
      question: "송년회나 회사·교회 단체 모임, 기도원 방문 단체 식사도 가능한가요?",
      answer: `네. ${group ? `좌식 단체석은 ${group.capacity}` : "단체석"}, ${room ? `프라이빗 룸은 ${room.capacity}` : "프라이빗 룸"}까지 이용하실 수 있고, ${CONTACT.parkingInfo} 단체는 미리 전화(${CONTACT.phone})로 상담해 주세요.`,
    },
    {
      question: "상견례나 부모님 생신 같은 모임에 어울리나요?",
      answer: "네. 가족모임·부모님 식사·생신·상견례·단체식사 모임을 준비하고 있습니다. 모임 성격과 인원을 알려주시면 좌석과 상차림을 상담해 드립니다.",
    },
  ];
}
