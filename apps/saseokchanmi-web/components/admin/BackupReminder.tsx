"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { buildBackupReminder, readLastBackup } from "@/lib/contract/backup-reminder";

/** 관리자 홈의 "마지막 백업" 카드. 오래됐거나 기록이 없으면 눈에 띄게 하고 백업 화면으로 안내한다. */
export function BackupReminder() {
  const [now, setNow] = useState<{ last: string | null; ms: number } | null>(null);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 브라우저 저장소는 화면이 뜬 뒤에만 읽을 수 있다
    setNow({ last: readLastBackup(), ms: Date.now() });
  }, []);

  if (!now) return null;
  const r = buildBackupReminder(now.last, now.ms);
  return (
    <section aria-labelledby="admin-backup-title" className="mb-8">
      <h2 id="admin-backup-title" className="mb-3 text-lg font-bold text-foreground">
        데이터 백업
      </h2>
      <Link
        href="/admin/settings"
        className={`flex flex-col gap-1 rounded-xl border p-4 transition hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:max-w-md ${r.tone === "warn" ? "border-amber-300 bg-amber-50" : "border-secondary bg-white"}`}
      >
        <span className="text-xs font-semibold text-muted">마지막 백업</span>
        <span className={`text-2xl font-bold tabular-nums ${r.tone === "warn" ? "text-amber-900" : "text-foreground"}`}>{r.value}</span>
        <span className="text-xs leading-relaxed text-muted">{r.detail}</span>
        <span className="text-xs font-semibold text-primary">백업 받으러 가기 →</span>
      </Link>
      <p className="mt-2 text-xs text-muted">이 브라우저에서 받은 백업만 기록됩니다. 다른 기기나 브라우저에서 받은 백업은 반영되지 않습니다.</p>
    </section>
  );
}
