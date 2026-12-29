"use client";

import { useCallback, useState } from "react";
import { adminApi } from "@/lib/contract/client/api";
import { naverMailScript } from "@/lib/contract/naver-mail-script";
import { SITE_URL } from "@/lib/site-config";
import { btnOutline } from "./ui";

/** 네이버 예약 알림 메일 자동 등록: Gmail에 붙여넣을 코드를 복사한다. */
export default function NaverMailPanel() {
  const [code, setCode] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    const r = await adminApi<{ key: string }>("/api/admin/reservations/naver-mail");
    if (!r.ok) return setMessage(r.error ?? "불러오지 못했습니다.");
    if (!r.key) return setMessage("서버에 비밀 키(DEPOSIT_INGEST_SECRET)가 없어 코드를 만들 수 없습니다.");
    const text = naverMailScript(`${SITE_URL}/api/naver/mail`, r.key);
    setCode(text);
    await navigator.clipboard.writeText(text).then(
      () => setMessage("복사했습니다. script.google.com 에 붙여넣으세요."),
      () => setMessage("복사하지 못했습니다. 아래 코드를 모두 선택해 복사하세요."),
    );
  }, []);

  return (
    <div className="space-y-3 text-sm leading-relaxed text-foreground">
      <p>네이버 예약·취소 메일이 Gmail로 오면 5분 안에 예약 목록에 자동으로 올라갑니다. PC에서 한 번만 설정합니다.</p>
      <ol className="list-decimal space-y-1 pl-5">
        <li>아래 버튼으로 코드를 복사합니다.</li>
        <li>예약 메일이 오는 Google 계정으로 script.google.com 에 들어가 &quot;새 프로젝트&quot;를 누릅니다.</li>
        <li>원래 있던 글을 모두 지우고 붙여넣은 뒤 저장합니다.</li>
        <li>위쪽에서 함수 &quot;setup&quot;을 고르고 &quot;실행&quot;을 누른 뒤 권한을 허용합니다.</li>
      </ol>
      <button type="button" className={btnOutline} onClick={() => void load()}>
        Gmail 코드 복사
      </button>
      {message ? <p className="font-semibold">{message}</p> : null}
      {code ? (
        <textarea readOnly value={code} rows={6} aria-label="Gmail 코드" onFocus={(e) => e.currentTarget.select()} className="w-full rounded-lg border border-secondary bg-white p-2 font-mono text-xs" />
      ) : null}
      <p className="text-xs text-muted">코드에는 비밀 키가 들어 있으니 다른 사람에게 보내거나 사진을 찍지 마세요. 메일에는 전화번호가 없고 이름이 가려져 옵니다. 손님 안내는 지금처럼 네이버가 합니다.</p>
    </div>
  );
}
