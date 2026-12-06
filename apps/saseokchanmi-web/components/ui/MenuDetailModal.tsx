"use client";

import { useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";
import Image from "next/image";
import { LinkButton } from "@cnbiz/ui";
import type { MenuItem } from "@/lib/content";
import { CONTACT, RESERVATION_HREF } from "@/lib/site-config";

/**
 * 메뉴 한 가지의 사진·이름·가격·전체 설명을 팝업으로 보여 준다. 목록에서는 설명이 잘려 보이는 모바일에서 쓴다.
 * 바깥 빈 곳, 닫기 버튼, Esc 키로 닫는다. 열려 있는 동안 뒤 화면은 스크롤되지 않고 키보드 포커스는 닫기 버튼에 머문다.
 * `onClose`는 바뀌지 않는 함수(useCallback)로 넘겨야 한다. 바뀌면 창이 다시 설정된다.
 */
export function MenuDetailModal({ item, onClose }: { item: MenuItem; onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();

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

  const name = item.name ?? "";
  const booking = CONTACT.naverBookingUrl;

  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl bg-background shadow-2xl md:flex md:max-w-4xl md:overflow-hidden lg:max-w-6xl"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          ref={closeRef}
          type="button"
          aria-label="메뉴 닫기"
          onClick={onClose}
          className="absolute right-3 top-3 z-10 flex h-11 w-11 items-center justify-center rounded-full bg-white/90 text-foreground shadow-md transition-colors hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          <svg aria-hidden viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>

        {item.image && (
          <div className="relative aspect-[3/2] w-full shrink-0 overflow-hidden rounded-t-2xl bg-secondary/40 md:w-[60%] md:rounded-l-2xl md:rounded-tr-none">
            <Image src={item.image} alt={name} fill sizes="(min-width: 1024px) 700px, (min-width: 768px) 55vw, (min-width: 640px) 448px, 100vw" quality={90} className="object-cover" priority />
          </div>
        )}

        <div className="space-y-3 p-6 md:flex md:flex-1 md:flex-col md:justify-center md:space-y-5 md:overflow-y-auto md:p-10">
          <h2 id={titleId} className="pr-10 text-xl font-bold text-foreground md:pr-0 md:text-3xl md:leading-snug">
            {name}
          </h2>
          {item.price && (
            <p className="text-base font-semibold text-primary md:text-2xl">
              {item.price}
              {item.minPeople && <span className="ml-2 text-sm font-medium text-muted md:text-base">{item.minPeople === 1 ? "1인 주문 가능" : "2인 이상"}</span>}
            </p>
          )}
          {item.description && <p className="text-base leading-relaxed text-foreground md:text-lg md:leading-8">{item.description}</p>}

          {/* 메뉴를 보다가 바로 예약할 수 있도록 네이버 예약(새 탭)으로 곧장 연결한다. 네이버 예약 주소가 없을 때만 예약 안내 페이지로 보낸다. */}
          <div className="border-t border-secondary pt-4 md:pt-6">
            {booking ? (
              <LinkButton href={booking} target="_blank" rel="noreferrer" className="w-full">
                네이버 예약하기
              </LinkButton>
            ) : (
              <LinkButton href={RESERVATION_HREF} className="w-full">
                예약하기
              </LinkButton>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
