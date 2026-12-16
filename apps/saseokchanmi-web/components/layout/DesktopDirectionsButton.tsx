import Link from "next/link";

/**
 * PC(md 이상) 화면 오른쪽 아래에 떠 있는 "길찾기" 버튼. 누르면 오시는 길 페이지의 길찾기 구역으로 이동해
 * 네이버·카카오 지도 앱을 고를 수 있다. 휴대폰은 MobileFloatingCTA의 길찾기 버튼이 따로 있어 여기서는 숨긴다.
 * 위쪽에 "맨 위로" 버튼(ScrollToTopButton)이 겹치지 않게 놓인다.
 */
export function DesktopDirectionsButton() {
  return (
    <Link
      href="/location#directions"
      aria-label="길찾기 · 오시는 길로 이동"
      className="fixed bottom-6 right-6 z-40 hidden h-12 items-center gap-2 rounded-full bg-primary px-5 text-sm font-semibold text-white shadow-lg transition-colors duration-200 hover:bg-primary-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary md:flex"
    >
      <svg className="h-4 w-4" aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21z" />
        <circle cx="12" cy="9.5" r="2.5" />
      </svg>
      길찾기
    </Link>
  );
}
