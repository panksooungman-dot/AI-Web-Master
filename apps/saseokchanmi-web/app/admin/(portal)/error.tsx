"use client";

import { useEffect } from "react";

/**
 * 관리자 화면 어디서든 예기치 않은 오류가 나면 빈 오류 화면 대신 원인을 보여 준다.
 * 사장님이 이 화면을 그대로 찍어 보내면 개발자가 원인을 바로 찾을 수 있다. 오류 내용에는 개인 정보가 들어가지 않는다.
 */
export default function AdminError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <div className="mx-auto max-w-xl space-y-4 py-10">
      <h1 className="text-xl font-bold text-foreground">화면을 불러오지 못했습니다</h1>
      <p className="text-sm text-muted">잠시 뒤 다시 시도해 주세요. 계속 같은 화면이 나오면 아래 내용을 캡처해서 보내 주세요.</p>
      <pre className="overflow-x-auto whitespace-pre-wrap break-words rounded-lg border border-secondary bg-white p-3 text-xs text-foreground">
        {`${error.name}: ${error.message}${error.digest ? `\n(digest: ${error.digest})` : ""}\n브라우저: ${typeof navigator === "undefined" ? "" : navigator.userAgent}`}
      </pre>
      <button type="button" className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white" onClick={reset}>
        다시 시도
      </button>
    </div>
  );
}
