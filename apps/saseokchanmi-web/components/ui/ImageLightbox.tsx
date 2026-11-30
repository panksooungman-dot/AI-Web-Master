"use client";

import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import Image from "next/image";

/**
 * 사진을 화면 가득 크게 보여 주는 창. 사진·바깥 빈 곳을 누르거나, 닫기 버튼, Esc 키로 닫는다.
 * 열려 있는 동안 뒤 화면은 스크롤되지 않고, 키보드 포커스는 닫기 버튼에 머문다.
 * `onClose`는 바뀌지 않는 함수(useCallback)로 넘겨야 한다. 바뀌면 창이 다시 설정된다.
 */
export function ImageLightbox({ src, alt, onClose }: { src: string; alt: string; onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "Tab") {
        e.preventDefault(); // 창 뒤 화면으로 포커스가 빠져나가지 않게 한다
        closeRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={`${alt} 사진`} className="fixed inset-0 z-[100] flex cursor-zoom-out flex-col items-center justify-center gap-3 bg-black/92 p-4" onClick={onClose}>
      <button
        ref={closeRef}
        type="button"
        aria-label="사진 닫기"
        onClick={onClose}
        className="absolute right-4 top-4 flex h-12 w-12 items-center justify-center rounded-full bg-white/90 text-foreground shadow-lg transition-colors hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
      >
        <svg aria-hidden viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      </button>
      <div className="relative h-[72vh] w-full max-w-4xl">
        <Image src={src} alt={alt} fill sizes="(min-width: 1024px) 896px, 100vw" quality={90} className="object-contain" priority />
      </div>
      <p className="text-center text-base font-semibold text-white">{alt}</p>
    </div>,
    document.body,
  );
}
