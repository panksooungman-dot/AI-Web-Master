"use client";

import { useEffect, useRef, type ReactNode } from "react";

/**
 * 아래에서 올라오는 팝업(PC에서는 가운데). 닫기 버튼, 바깥 누르기, Esc, 휴대폰 뒤로 가기로 닫힌다.
 * 인쇄할 때는 body에 따로 붙는 인쇄물만 남아야 해서 팝업은 숨긴다.
 */
export default function DaySheet({ title, onClose, children }: { title: string; onClose: () => void; children: (close: () => void) => ReactNode }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  // 뒤로 가기가 페이지를 벗어나지 않고 팝업만 닫도록 방문 기록을 하나 쌓는다.
  const close = () => window.history.back();

  useEffect(() => {
    if (!window.history.state?.daySheet) window.history.pushState({ ...window.history.state, daySheet: true }, "");
    const onPop = () => onCloseRef.current();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") window.history.back();
    };
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("popstate", onPop);
    window.addEventListener("keydown", onKey);
    closeRef.current?.focus();
    return () => {
      document.body.style.overflow = overflow;
      window.removeEventListener("popstate", onPop);
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/50 sm:items-center sm:p-4 print:hidden" onClick={close}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[88dvh] w-full max-w-lg flex-col rounded-t-3xl border border-secondary bg-white shadow-2xl sm:rounded-3xl"
      >
        <div className="flex items-center justify-between gap-3 border-b border-secondary px-4 py-3">
          <h3 className="text-lg font-bold text-foreground">{title}</h3>
          <button ref={closeRef} type="button" onClick={close} className="min-h-11 shrink-0 rounded-xl border border-secondary px-4 text-sm font-semibold text-foreground">
            ✕ 닫기
          </button>
        </div>
        <div className="overflow-y-auto overscroll-contain px-3 py-4">{children(close)}</div>
      </div>
    </div>
  );
}
