"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import { cn } from "@cnbiz/utils";
import { slideIndexFromScroll, wrapSlideIndex } from "@/lib/hero-slides";

export interface HeroSlide {
  src: string;
  alt: string;
  /** 지금 보이는 슬라이드 아래에 작게 표시하는 한 줄 설명 */
  caption: string;
  /** 휴대폰에서 사진이 잘릴 때 보여 줄 위치(CSS object-position) */
  position?: string;
}

const CONTROL =
  "flex items-center justify-center rounded-full border border-background/50 bg-foreground/30 text-background transition-colors duration-200 hover:bg-foreground/55 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-background";

/**
 * 메인 배너의 사진 슬라이드. 사진만 좌우로 넘어가고, 제목·버튼 글씨는 HeroSection에 고정돼 있다.
 * 손가락·마우스로 밀어 넘기거나, 아래쪽의 화살표·점·일시정지 버튼과 자동 넘김(5.5초)을 쓴다. 조작 버튼은 제목 글씨나 오른쪽 점 메뉴·길찾기 버튼과 겹치지 않게 왼쪽 아래에 모았다.
 * 첫 사진은 천천히 커졌다 작아진다(일시정지를 누르거나 "동작 줄이기"를 켜면 멈춘다).
 * 자동 넘김은 마우스를 올리거나 키보드로 조작하는 동안, 일시정지를 눌렀을 때, 그리고
 * 기기에서 "동작 줄이기"를 켠 손님에게는 멈춘다.
 */
export function HeroSlides({ slides, intervalMs = 5500 }: { slides: readonly HeroSlide[]; intervalMs?: number }) {
  const scroller = useRef<HTMLDivElement>(null);
  const reduceMotion = useRef(false);
  const [active, setActive] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [hold, setHold] = useState(false);
  const count = slides.length;

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    reduceMotion.current = mq.matches;
    if (mq.matches) queueMicrotask(() => setPlaying(false));
  }, []);

  const goTo = useCallback(
    (index: number) => {
      const el = scroller.current;
      if (!el) return;
      el.scrollTo({ left: wrapSlideIndex(index, count) * el.clientWidth, behavior: reduceMotion.current ? "auto" : "smooth" });
    },
    [count],
  );

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    let frame = 0;
    const onScroll = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        setActive(slideIndexFromScroll(el.scrollLeft, el.clientWidth, count));
      });
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      el.removeEventListener("scroll", onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [count]);

  useEffect(() => {
    if (!playing || hold || count < 2) return;
    const id = window.setInterval(() => goTo(active + 1), intervalMs);
    return () => window.clearInterval(id);
  }, [playing, hold, active, count, intervalMs, goTo]);

  return (
    <div
      role="region"
      aria-roledescription="carousel"
      aria-label="사색찬미한정식 사진"
      className="absolute inset-0"
      onMouseEnter={() => setHold(true)}
      onMouseLeave={() => setHold(false)}
      onFocusCapture={() => setHold(true)}
      onBlurCapture={() => setHold(false)}
    >
      <div
        ref={scroller}
        className="flex h-full snap-x snap-mandatory overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {slides.map((s, i) => (
          <div key={s.src} role="group" aria-roledescription="slide" aria-label={`${i + 1} / ${count}`} className="relative h-full w-full shrink-0 snap-center overflow-hidden">
            <Image
              src={s.src}
              alt={s.alt}
              fill
              priority={i === 0}
              sizes="100vw"
              className={cn("object-cover sm:object-center!", i === 0 && "hero-zoom")}
              style={{ objectPosition: s.position, animationPlayState: playing ? "running" : "paused" }}
            />
          </div>
        ))}
      </div>

      {count > 1 ? (
        <div className="absolute inset-x-0 bottom-4 z-30 mx-auto flex w-full max-w-7xl items-center gap-3 px-4 sm:px-6 lg:px-8">
          <button type="button" aria-label="이전 사진" onClick={() => goTo(active - 1)} className={cn(CONTROL, "hidden h-9 w-9 sm:flex")}>
            <svg className="h-4 w-4" aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round">
              <path d="M15 5l-7 7 7 7" />
            </svg>
          </button>
          <button type="button" aria-label="다음 사진" onClick={() => goTo(active + 1)} className={cn(CONTROL, "hidden h-9 w-9 sm:flex")}>
            <svg className="h-4 w-4" aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round">
              <path d="M9 5l7 7-7 7" />
            </svg>
          </button>
          <div className="flex items-center">
            {slides.map((s, i) => (
              <button key={s.src} type="button" aria-label={`${i + 1}번째 사진 보기`} aria-current={i === active} onClick={() => goTo(i)} className="flex h-6 w-6 items-center justify-center">
                <span className={cn("block h-2 rounded-full bg-background transition-all duration-200", i === active ? "w-6" : "w-2 opacity-50")} />
              </button>
            ))}
          </div>
          <button
            type="button"
            aria-label={playing ? "자동 넘김 일시정지" : "자동 넘김 재생"}
            aria-pressed={!playing}
            onClick={() => setPlaying((p) => !p)}
            className={cn(CONTROL, "h-9 w-9")}
          >
            {playing ? (
              <svg className="h-3.5 w-3.5" aria-hidden viewBox="0 0 24 24" fill="currentColor">
                <rect x="6" y="5" width="4" height="14" rx="1" />
                <rect x="14" y="5" width="4" height="14" rx="1" />
              </svg>
            ) : (
              <svg className="h-3.5 w-3.5" aria-hidden viewBox="0 0 24 24" fill="currentColor">
                <path d="M8 5l11 7-11 7z" />
              </svg>
            )}
          </button>
          <p aria-live="off" className="ml-1 hidden min-w-0 truncate text-sm text-secondary sm:block">
            {slides[active]?.caption}
          </p>
        </div>
      ) : null}
    </div>
  );
}
