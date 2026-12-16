import { ADDRESS, CONTACT, GEO, SITE_NAME } from "./site-config";

/**
 * 실제 네이버 플레이스 URL이 확정되기 전까지 사용할 주소 기반 지도 검색 링크.
 * 매장 확인 후 CONTACT.naverPlaceUrl이 채워지면 그 값을 우선 사용한다.
 */
export function naverMapUrl(): string {
  if (CONTACT.naverPlaceUrl) return CONTACT.naverPlaceUrl;
  return `https://map.naver.com/v5/search/${encodeURIComponent(ADDRESS.full)}`;
}

export function telUrl(): string | null {
  return CONTACT.phone ? `tel:${CONTACT.phone.replace(/[^0-9+]/g, "")}` : null;
}

/** 카카오맵: 도착지가 사색찬미한정식으로 입력된 채 열린다(PC는 웹, 휴대폰은 앱으로 이어진다). */
export function kakaoMapUrl(): string {
  return `https://map.kakao.com/link/to/${encodeURIComponent(SITE_NAME)},${GEO.latitude},${GEO.longitude}`;
}

/** 티맵: 휴대폰에서 티맵 앱이 설치돼 있을 때만 열린다(PC에서는 쓰지 않는다). */
export function tmapUrl(): string {
  const q = new URLSearchParams({ goalname: SITE_NAME, goalx: String(GEO.longitude), goaly: String(GEO.latitude) });
  return `tmap://route?${q.toString()}`;
}
