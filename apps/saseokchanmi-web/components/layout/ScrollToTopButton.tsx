"use client";

import { useEffect, useState } from "react";
import { cn } from "@cnbiz/utils";

/** 이만큼 내려오면 "맨 위로" 버튼을 보여 준다(px). */
const SHOW_AFTER = 600;

/**
 * 화면 오른쪽 아래에 떠 있는 "맨 위로" 버튼. 조금 내려오면 나타나고, 누르면 맨 위로 올라간다.
 * 휴대폰에는 오른쪽 아래에 전화·길찾기·예약 버튼 3개가 세로로 쌓여 있어서(MobileFloatingCTA),
 * 그 바로 위에 붙이고, 데스크탑(md 이상)에서는 오른쪽 아래의 "길찾기" 버튼(DesktopDirectionsButton) 바로 위에 둔다.
 */
export function ScrollToTopButton() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const onScroll = () => setVisible(window.scrollY > SHOW_AFTER);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  function toTop() {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
  }

  return (
    <button
      type="button"
      onClick={toTop}
      aria-label="맨 위로"
      aria-hidden={!visible}
      tabIndex={visible ? 0 : -1}
      className={cn(
        "fixed right-3 z-40 flex h-12 w-12 items-center justify-center rounded-full border border-secondary bg-background text-primary shadow-lg transition-all duration-200 hover:bg-secondary/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/50",
        // 휴대폰: 아래 고정 버튼 3개(48px×3 + 간격 8px×2 + 아래 여백 20px = 180px) 위에 8px 띄워 붙인다.
        "bottom-[188px] md:bottom-[84px] md:right-6",
        visible ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-2 opacity-0",
      )}
    >
      <svg className="h-5 w-5" aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 19V5M5 12l7-7 7 7" />
      </svg>
    </button>
  );
}
