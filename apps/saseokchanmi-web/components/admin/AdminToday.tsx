"use client";

import { isOpenHours } from "@/lib/contract/open-hours";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { adminApi } from "@/lib/contract/client/api";
import { buildTodaySummary, type TodayInput, type TodayItem } from "@/lib/contract/admin-today";
import type { PresenceInput } from "@/lib/contract/clock-presence";
import type { Reservation } from "@/lib/contract/reservation";
import { Notice } from "./ui";

const REFRESH_MS = 120_000;

type Raw = Omit<TodayInput, "nowMs">;

const TONE_CLS: Record<TodayItem["tone"], string> = {
  warn: "border-amber-300 bg-amber-50",
  ok: "border-secondary bg-white",
  neutral: "border-secondary bg-white",
};
const VALUE_CLS: Record<TodayItem["tone"], string> = {
  warn: "text-amber-900",
  ok: "text-foreground",
  neutral: "text-foreground",
};

/** 관리자 첫 화면 맨 위의 "오늘 할 일" 요약. 예약·입금·출퇴근·계약 데이터를 한 번에 불러와 영업시간에 화면이 보이는 동안 2분마다 새로 고친다. */
export function AdminToday() {
  const [raw, setRaw] = useState<Raw | null>(null);
  const [now, setNow] = useState<number | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const [res, dep, emp, cfg] = await Promise.all([
      adminApi<{ items: Reservation[]; today: string }>("/api/admin/reservations"),
      adminApi<{ deposits: Raw["deposits"]; lastIngestAt: string | null }>("/api/deposits?days=1"),
      adminApi<{ employees: PresenceInput[] }>("/api/admin/clock/employees"),
      adminApi<{ items: { status: string }[] }>("/api/admin/configs"),
    ]);
    if (!res.ok || !dep.ok || !emp.ok || !cfg.ok) {
      setError("요약을 불러오지 못했습니다. 잠시 후 다시 시도됩니다.");
      return;
    }
    setError("");
    setRaw({ reservations: res.items, today: res.today, deposits: dep.deposits, lastIngestAt: dep.lastIngestAt, employees: emp.employees, contractStatuses: cfg.items.map((i) => i.status) });
    setNow(Date.now());
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 화면을 열 때와 주기적으로 요약을 불러온다
    void load();
    const visible = () => document.visibilityState === "visible";
    const onShow = () => {
      if (visible()) void load();
    };
    const t = window.setInterval(() => {
      if (visible() && isOpenHours(Date.now())) void load();
    }, REFRESH_MS);
    document.addEventListener("visibilitychange", onShow);
    return () => {
      window.clearInterval(t);
      document.removeEventListener("visibilitychange", onShow);
    };
  }, [load]);

  const items = useMemo(() => (raw && now !== null ? buildTodaySummary({ ...raw, nowMs: now }) : null), [raw, now]);
  const todo = items?.filter((i) => i.tone === "warn").length ?? 0;

  return (
    <section aria-labelledby="admin-today-title" className="mb-8">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h1 id="admin-today-title" className="text-2xl font-bold text-foreground">
          오늘 할 일
        </h1>
        {items ? <p className="text-sm text-muted">{todo === 0 ? "지금 확인할 일이 없습니다." : `확인할 일 ${todo}가지`}</p> : null}
      </div>
      {error ? <Notice tone="error">{error}</Notice> : null}
      {!items && !error ? <p className="text-sm text-muted">불러오는 중...</p> : null}
      {items ? (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {items.map((it) => (
            <li key={it.key}>
              <Link
                href={it.href}
                className={`flex h-full flex-col gap-1 rounded-xl border p-4 transition hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${TONE_CLS[it.tone]}`}
              >
                <span className="text-xs font-semibold text-muted">{it.label}</span>
                <span className={`text-2xl font-bold tabular-nums ${VALUE_CLS[it.tone]}`}>{it.value}</span>
                <span className="text-xs leading-relaxed text-muted">{it.detail}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
