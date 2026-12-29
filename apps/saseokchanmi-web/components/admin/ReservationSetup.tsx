"use client";

import { useState } from "react";
import { adminApi } from "@/lib/contract/client/api";
import { SITE_URL } from "@/lib/site-config";
import NaverMailPanel from "./NaverMailPanel";
import NaverProbePanel from "./NaverProbePanel";
import { btnOutline, btnPrimary, FoldPanel, Notice } from "./ui";

/** 예약 연동 설정과 시험 도구. 평소 예약을 볼 때는 필요 없어 설정 화면에 둔다. */
export function ReservationSetup() {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ tone: "ok" | "error"; text: string } | null>(null);

  async function run(job: () => ReturnType<typeof adminApi>, okText: string) {
    setBusy(true);
    setResult(null);
    const r = await job();
    setBusy(false);
    setResult(r.ok ? { tone: "ok", text: okText } : { tone: "error", text: r.error ?? "처리하지 못했습니다." });
  }

  return (
    <div className="space-y-3">
      <h2 className="text-lg font-bold text-foreground">예약 설정</h2>
      {result ? <Notice tone={result.tone}>{result.text}</Notice> : null}
      <FoldPanel title="시험 데이터" defaultOpen={false}>
        <div className="space-y-3 text-sm leading-relaxed text-foreground">
          <p>업데이트 표시와 예약금 화면을 보기 위한 가짜 예약 2건([시험])을 2주 뒤 날짜로 넣습니다. 번호가 가짜라 손님 알림은 나가지 않습니다. 확인한 뒤에는 지워 주세요.</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={btnPrimary} disabled={busy} onClick={() => void run(() => adminApi("/api/admin/reservations/test-data", { method: "POST" }), "시험 데이터를 넣었습니다.")}>
              시험 데이터 넣기
            </button>
            <button type="button" className={btnOutline} disabled={busy} onClick={() => void run(() => adminApi("/api/admin/reservations/test-data", { method: "DELETE" }), "시험 데이터를 지웠습니다.")}>
              시험 데이터 지우기
            </button>
          </div>
        </div>
      </FoldPanel>

      <FoldPanel title="폰 자동 연결 설정" defaultOpen={false}>
        <h3 className="mb-2 text-sm font-bold text-foreground">통화 녹음 자동 정리</h3>
        <div className="space-y-3 text-sm leading-relaxed text-foreground">
          <p>통화가 끝나면 폰의 자동화 앱이 녹음 파일을 보내고, 글로 바꿔 예약 항목으로 정리한 뒤 예약 화면의 &quot;확인할 것&quot;에 올립니다. 잘못 들을 수 있으니 확인한 뒤 확정해 주세요.</p>
          <dl className="space-y-1 rounded-lg bg-secondary/30 p-3 text-xs">
            <div>
              <dt className="inline font-semibold">주소(POST): </dt>
              <dd className="inline break-all">{SITE_URL}/api/reservations/call?name=녹음파일이름&amp;number=상대번호</dd>
            </div>
            <div>
              <dt className="inline font-semibold">헤더: </dt>
              <dd className="inline">Authorization: Bearer (입금 문자 받기에 쓰는 것과 같은 비밀 키)</dd>
            </div>
            <div>
              <dt className="inline font-semibold">본문: </dt>
              <dd className="inline">녹음 파일 그대로(m4a 등, 4MB 이하)</dd>
            </div>
          </dl>
          <p>긴 통화도 놓치지 않으려면, 녹음을 보내는 동작 <b>앞에</b> 본문 없이 같은 주소에 <span className="break-all">?log=1&amp;name=녹음파일이름</span> 을 보내는 동작을 하나 더 넣으세요. 통화 시각과 번호가 먼저 남습니다.</p>
          <p>저장 안 된 번호의 통화와, 연락처 이름에 &quot;단골&quot;이 들어 있는 사람(예: 단골 김사장)의 통화만 글로 바꿉니다. 그 밖의 저장된 사람은 이름과 시각만 남깁니다.</p>
          <p className="text-xs text-muted">서버 설정에 OPENAI_API_KEY를 넣어야 내용을 글로 바꿉니다(사용료가 듭니다). 넣기 전에는 통화 시각과 번호만 남습니다. 키를 넣으면 녹음이 OpenAI로 전송되므로 손님 안내가 필요합니다. 녹음 파일은 이 서버에 저장하지 않습니다.</p>
        </div>
        <h3 className="mb-2 mt-5 border-t border-secondary pt-4 text-sm font-bold text-foreground">통화 요약 글 자동으로 보내기</h3>
        <div className="space-y-3 text-sm leading-relaxed text-foreground">
          <p>통화가 끝난 뒤 폰의 자동화 앱(MacroDroid 등)이 통화 요약을 이 서버로 보내면, 자동으로 정리되어 예약 화면의 &quot;확인할 것&quot;에 쌓이고 알림이 옵니다. 입금 문자를 받을 때 쓰는 것과 같은 방식입니다.</p>
          <dl className="space-y-1 rounded-lg bg-secondary/30 p-3 text-xs">
            <div>
              <dt className="inline font-semibold">주소(POST): </dt>
              <dd className="inline break-all">{SITE_URL}/api/reservations/ingest</dd>
            </div>
            <div>
              <dt className="inline font-semibold">헤더: </dt>
              <dd className="inline">Authorization: Bearer (입금 문자 받기에 쓰는 것과 같은 비밀 키)</dd>
            </div>
            <div>
              <dt className="inline font-semibold">본문: </dt>
              <dd className="inline">통화 요약 글 그대로(text/plain)</dd>
            </div>
          </dl>
          <p className="text-xs text-muted">예약 전용 키를 따로 쓰려면 서버 설정에 RESERVATION_INGEST_SECRET(16자 이상)을 추가하세요. 갤럭시 통화 요약을 자동화 앱이 읽어 갈 수 있는지는 기종과 버전에 따라 달라서, 안 되면 요약을 복사해 보내는 방식으로 쓰세요.</p>
        </div>
        <h3 className="mb-2 mt-5 border-t border-secondary pt-4 text-sm font-bold text-foreground">네이버 예약 메일 자동 등록</h3>
        <NaverMailPanel />
        <h3 className="mb-2 mt-5 border-t border-secondary pt-4 text-sm font-bold text-foreground">네이버 톡톡 연결 시험</h3>
        <NaverProbePanel />
      </FoldPanel>
    </div>
  );
}
