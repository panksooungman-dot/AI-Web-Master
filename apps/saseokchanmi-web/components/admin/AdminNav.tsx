"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ADMIN_NAV_LINKS, activeAdminNav } from "@/lib/contract/admin-nav";
import { adminApi } from "@/lib/contract/client/api";
import { LogoutButton } from "./LogoutButton";

/** 사업주 서명이 필요한 제출 건수. 화면을 옮길 때마다 새로 확인해 "제출 현황" 메뉴 옆에 붙인다. */
function useWaitingCount(pathname: string): number {
  const [count, setCount] = useState(0);
  useEffect(() => {
    let alive = true;
    void adminApi<{ items: { ownerSigned: boolean }[] }>("/api/admin/submissions").then((r) => {
      if (alive && r.ok) setCount(r.items.filter((i) => !i.ownerSigned).length);
    });
    return () => {
      alive = false;
    };
  }, [pathname]);
  return count;
}

/** 사장님이 확인해야 하는 예약 문의(확인 대기) 건수. 화면을 옮길 때마다 새로 확인해 "예약" 메뉴 옆에 붙인다. */
function usePendingReservations(pathname: string): number {
  const [count, setCount] = useState(0);
  useEffect(() => {
    let alive = true;
    void adminApi<{ counts: { pending: number } }>("/api/admin/reservations").then((r) => {
      if (alive && r.ok) setCount(r.counts.pending);
    });
    return () => {
      alive = false;
    };
  }, [pathname]);
  return count;
}

export function AdminNav() {
  const pathname = usePathname() ?? "";
  const active = activeAdminNav(pathname);
  const waiting = useWaitingCount(pathname);
  const pendingReservations = usePendingReservations(pathname);
  const activeRef = useRef<HTMLAnchorElement>(null);
  const navRef = useRef<HTMLElement>(null);
  // 좁은 화면에서 오른쪽에 더 있는 메뉴가 있으면 끝을 흐리게 해 옆으로 밀 수 있다는 걸 보여 준다.
  const [more, setMore] = useState(true);
  const updateMore = () => {
    const el = navRef.current;
    if (el) setMore(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  };
  // 좁은 화면에서 메뉴가 옆으로 밀려 있으면 지금 보는 메뉴가 잘려 보이지 않도록 가운데로 가져온다.
  useEffect(() => {
    activeRef.current?.scrollIntoView({ inline: "center", block: "nearest" });
    queueMicrotask(updateMore);
  }, [active]);
  return (
    <header className="border-b border-secondary bg-white print:hidden">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-1 px-4 py-3 sm:px-6">
        <p className="text-sm font-bold text-foreground">사색찬미 관리</p>
        <div className="ml-auto md:order-3">
          <LogoutButton />
        </div>
        {/* 좁은 화면에서는 메뉴가 줄바꿈되지 않고 한 줄로 옆으로 밀어 넘긴다. */}
        <nav ref={navRef} onScroll={updateMore} aria-label="관리자 메뉴" className={`${more ? "max-md:[mask-image:linear-gradient(to_right,#000_calc(100%_-_2.5rem),transparent)] max-md:[-webkit-mask-image:linear-gradient(to_right,#000_calc(100%_-_2.5rem),transparent)]" : ""} -mx-4 order-last flex w-[calc(100%+2rem)] gap-1 overflow-x-auto px-4 pb-1 sm:-mx-6 sm:w-[calc(100%+3rem)] sm:px-6 md:order-2 md:mx-0 md:w-auto md:flex-1 md:px-0 md:pb-0`}>
          {ADMIN_NAV_LINKS.map((l) => {
            const on = active === l.href;
            const badge = l.href === "/admin/submissions" ? waiting : l.href === "/admin/reservations" ? pendingReservations : 0;
            const badgeLabel = l.href === "/admin/reservations" ? `확인할 예약 문의 ${badge}건` : `사업주 서명 대기 ${badge}건`;
            return (
              <Link
                key={l.href}
                ref={on ? activeRef : undefined}
                href={l.href}
                aria-current={on ? "page" : undefined}
                className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-3 py-1.5 text-sm font-semibold transition ${on ? "bg-primary text-white" : "text-primary hover:bg-secondary/50"}`}
              >
                {l.label}
                {badge > 0 ? (
                  <span
                    aria-label={badgeLabel}
                    className={`inline-flex min-w-5 items-center justify-center rounded-full px-1.5 text-xs font-bold tabular-nums ${on ? "bg-white text-primary" : "bg-amber-500 text-white"}`}
                  >
                    {badge}
                  </span>
                ) : null}
              </Link>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
