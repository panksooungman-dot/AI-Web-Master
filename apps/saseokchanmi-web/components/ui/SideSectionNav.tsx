"use client";

import { useEffect, useState } from "react";
import { cn } from "@cnbiz/utils";
import { itemOwnsSection, pickActiveIndex, type SectionNavItem } from "@/lib/section-nav";

/**
 * 화면 오른쪽에 세로로 붙는 구역 이동 점 메뉴. 지금 보고 있는 구역의 점이 커지고 이름이 보이며,
 * 점을 누르면 그 구역으로 부드럽게 이동한다. 휴대폰·태블릿에서는 하단 고정 버튼과 겹치지 않도록 숨긴다.
 */
export function SideSectionNav({ items }: { items: readonly SectionNavItem[] }) {
  // 모든 구역 id를 화면 위에서 아래 순서로 펼친다(점 하나가 구역 여러 개를 가리킬 수 있다).
  const sectionIds = items.flatMap((item) => item.ids);
  const [activeSection, setActiveSection] = useState(0);

  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      const line = window.innerHeight * 0.4;
      const tops = sectionIds.map((id) => document.getElementById(id)?.getBoundingClientRect().top ?? Number.POSITIVE_INFINITY);
      setActiveSection(pickActiveIndex(tops, line));
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
    // sectionIds는 items에서 만들어지며 items는 고정 목록이다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items]);

  function go(e: React.MouseEvent<HTMLAnchorElement>, id: string) {
    const el = document.getElementById(id);
    if (!el) return;
    e.preventDefault();
    el.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
  }

  return (
    <nav aria-label="페이지 구역 이동" className="pointer-events-none fixed right-4 top-1/2 z-30 hidden -translate-y-1/2 lg:block">
      <ul className="pointer-events-auto flex flex-col items-end gap-3">
        {items.map((item) => {
          const active = itemOwnsSection(item, sectionIds, activeSection);
          return (
            <li key={item.label}>
              <a
                href={`#${item.ids[0]}`}
                onClick={(e) => go(e, item.ids[0])}
                aria-label={`${item.label} 구역으로 이동`}
                aria-current={active ? "true" : undefined}
                className="group flex items-center gap-2 rounded-full py-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
              >
                <span
                  className={cn(
                    "whitespace-nowrap rounded-full border border-secondary bg-background/95 px-3 py-1 text-xs font-semibold text-foreground shadow-sm transition-opacity",
                    // 이름은 마우스를 올리거나 키보드로 선택할 때 보이고, 넓은 화면(xl 이상)에서는 현재 구역의 이름이 항상 보인다.
                    "opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100",
                    active && "xl:opacity-100",
                  )}
                >
                  {item.label}
                </span>
                <span
                  aria-hidden
                  className={cn(
                    "block rounded-full border transition-all duration-200",
                    active ? "h-3.5 w-3.5 border-primary bg-primary" : "h-2.5 w-2.5 border-muted/60 bg-background group-hover:border-primary",
                  )}
                />
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
