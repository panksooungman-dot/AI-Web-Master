/** 관리자 상단 메뉴 구성과 "지금 어느 메뉴인가" 판단. 화면 그리는 코드와 분리해 두어 따로 검증한다. */

export interface AdminNavLink {
  href: string;
  label: string;
  /** 이 메뉴에 속한 주소들. "/admin" 하나는 정확히 같을 때만 홈으로 본다. */
  prefixes: string[];
}

export const ADMIN_NAV_LINKS: AdminNavLink[] = [
  { href: "/admin", label: "홈", prefixes: [] },
  { href: "/admin/contracts", label: "직원 계약", prefixes: ["/admin/contracts"] },
  { href: "/admin/submissions", label: "제출 현황", prefixes: ["/admin/submissions"] },
  { href: "/admin/clock", label: "출퇴근", prefixes: ["/admin/clock"] },
  { href: "/admin/deposits", label: "입금", prefixes: ["/admin/deposits"] },
  { href: "/admin/reservations", label: "예약", prefixes: ["/admin/reservations"] },
  { href: "/admin/payroll", label: "급여", prefixes: ["/admin/payroll"] },
  { href: "/admin/settings", label: "공통 설정", prefixes: ["/admin/settings"] },
];

const under = (path: string, prefix: string) => path === prefix || path.startsWith(`${prefix}/`);

/** 현재 주소에 해당하는 메뉴의 href. 없으면 null. */
export function activeAdminNav(pathname: string): string | null {
  if (pathname === "/admin") return "/admin";
  return ADMIN_NAV_LINKS.find((l) => l.prefixes.some((p) => under(pathname, p)))?.href ?? null;
}
