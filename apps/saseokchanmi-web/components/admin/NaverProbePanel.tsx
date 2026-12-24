"use client";

import { useCallback, useState } from "react";
import { adminApi } from "@/lib/contract/client/api";
import { toKstLocal } from "@/lib/contract/clock-sheet";
import type { NaverProbe } from "@/lib/contract/naver-probe";
import { SITE_URL } from "@/lib/site-config";
import { btnOutline } from "./ui";

/** 네이버 톡톡 연결 시험: 톡톡에 넣을 주소와, 톡톡이 보낸 것의 가린 모양. */
export default function NaverProbePanel() {
  const [data, setData] = useState<{ path: string; items: NaverProbe[] } | null>(null);
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    const r = await adminApi<{ path: string; items: NaverProbe[] }>("/api/admin/reservations/naver-probe");
    if (r.ok) {
      setData({ path: r.path, items: r.items ?? [] });
      setMessage("");
    } else setMessage(r.error ?? "불러오지 못했습니다.");
  }, []);

  const url = data?.path ? `${SITE_URL}${data.path}` : "";
  return (
    <div className="space-y-3 text-sm leading-relaxed text-foreground">
      <p>네이버 톡톡이 예약 확정 카드를 홈페이지로 보내 주는지 확인합니다. 아직 예약 목록에는 올라가지 않고, 손님에게 답장도 하지 않습니다.</p>
      <button type="button" className={btnOutline} onClick={() => void load()}>
        주소·받은 기록 보기
      </button>
      {message ? <p className="font-semibold text-red-700">{message}</p> : null}
      {data && !url ? <p className="text-muted">서버에 비밀 키(DEPOSIT_INGEST_SECRET)가 없어 주소를 만들 수 없습니다.</p> : null}
      {url ? (
        <div className="space-y-2 rounded-lg bg-secondary/30 p-3 text-xs">
          <p className="font-semibold">톡톡 &quot;이벤트 받을 URL&quot; (남에게 보여 주지 마세요)</p>
          <p className="select-all break-all">{url}</p>
          <button
            type="button"
            className={`${btnOutline} !py-2`}
            onClick={() => void navigator.clipboard.writeText(url).then(() => setMessage(""), () => setMessage("복사하지 못했습니다. 주소를 길게 눌러 복사하세요."))}
          >
            주소 복사
          </button>
        </div>
      ) : null}
      {url && !data?.items.length ? <p className="text-muted">아직 받은 것이 없습니다.</p> : null}
      {data?.items.length ? (
        <ul className="divide-y divide-secondary text-xs">
          {data.items.map((x, i) => (
            <li key={`${x.at}-${i}`} className="py-2">
              <p className="font-semibold">
                {toKstLocal(x.at).slice(5).replace("T", " ")} · {x.event}
                {x.echoed ? ` (${x.echoed})` : ""}
                {x.card ? " · 예약 카드 있음" : ""}
              </p>
              {x.shape ? <p className="mt-1 break-all text-muted">{x.shape}</p> : null}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
