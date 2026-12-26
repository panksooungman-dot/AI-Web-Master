"use client";

import { usePathname } from "next/navigation";

/**
 * 근로계약서 관리자(/admin)·근로자(/contract)·출퇴근(/clock)·급여명세서 확인(/payslip)·포스기 입금 확인(/deposits) 화면에서는 사이트 머리글·바닥글·떠 있는 버튼·방문 통계 스크립트를 쓰지 않는다.
 * 계약 링크의 주소에는 접근 토큰이 들어 있고 화면에는 개인정보가 나오므로, 방문 통계 서비스로 새어 나가면 안 된다.
 */
const PLAIN_PREFIXES = ["/admin", "/contract", "/clock", "/payslip", "/deposits", "/visit"];

export const isPlainPath = (pathname: string | null): boolean => !!pathname && PLAIN_PREFIXES.some((p) => pathname === p || pathname.startsWith(p + "/"));

/** 일반 사이트 화면에서만 children을 보여 준다. */
export function SiteChrome({ children }: { children: React.ReactNode }) {
  return isPlainPath(usePathname()) ? null : <>{children}</>;
}

/**
 * 본문 영역. 휴대폰에서 떠 있는 버튼이 글을 가리지 않도록 확보하는 오른쪽 여백은
 * main이 아니라 안쪽 콘텐츠 틀(Container)에 둔다(app/globals.css의 "main .max-w-7xl").
 * main에 여백을 두면 섹션 배경 띠가 화면 끝까지 이어지지 않고 끊겨 보인다.
 */
export function SiteMain({ children }: { children: React.ReactNode }) {
  return <main className="flex-1">{children}</main>;
}
