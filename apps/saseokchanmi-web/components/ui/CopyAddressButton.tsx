"use client";

import { useState } from "react";

/** 내비게이션에 주소를 직접 입력하는 손님을 위해 주소를 한 번에 복사한다. */
export function CopyAddressButton({ address, className }: { address: string; className?: string }) {
  const [state, setState] = useState<"idle" | "done" | "fail">("idle");

  async function copy() {
    try {
      await navigator.clipboard.writeText(address);
      setState("done");
    } catch {
      setState("fail");
    }
    setTimeout(() => setState("idle"), 2500);
  }

  return (
    <>
      <button type="button" onClick={() => void copy()} className={className}>
        주소 복사
      </button>
      <span role="status" aria-live="polite" className="sr-only">
        {state === "done" ? "주소를 복사했습니다" : state === "fail" ? "복사하지 못했습니다. 주소를 직접 선택해 주세요" : ""}
      </span>
      {state !== "idle" ? (
        <span aria-hidden className="basis-full text-center text-xs text-muted sm:text-left">
          {state === "done" ? "주소를 복사했습니다." : "복사하지 못했습니다. 위 주소를 직접 선택해 주세요."}
        </span>
      ) : null}
    </>
  );
}
