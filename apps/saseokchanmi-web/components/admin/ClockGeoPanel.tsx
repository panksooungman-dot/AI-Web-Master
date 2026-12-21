"use client";

import { useCallback, useEffect, useState } from "react";
import { adminApi } from "@/lib/contract/client/api";
import { readPosition } from "@/lib/contract/client/geo";
import { CLOCK_GEO_RADIUS_CHOICES, checkClockGeo, distanceM, isGeoActive, type ClockGeoSettings } from "@/lib/contract/clock-geo";
import { Badge, btnOutline, btnPrimary, inputCls, Notice, Panel } from "./ui";

type Msg = { tone: "ok" | "error" | "info"; text: string };

/** 출근 위치 확인 설정: 매장 위치 저장, 허용 거리, 켜기·끄기, 지금 위치로 시험해 보기. */
export function ClockGeoPanel() {
  const [geo, setGeo] = useState<ClockGeoSettings | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Msg | null>(null);

  const load = useCallback(async () => {
    const r = await adminApi<{ geo: ClockGeoSettings }>("/api/admin/clock/geo");
    if (r.ok) setGeo(r.geo);
    else setMsg({ tone: "error", text: r.error });
  }, []);

  useEffect(() => {
    queueMicrotask(() => void load());
  }, [load]);

  async function save(patch: Record<string, unknown>, okText: string) {
    setBusy(true);
    const r = await adminApi<{ geo: ClockGeoSettings }>("/api/admin/clock/geo", { method: "PUT", body: patch });
    setBusy(false);
    if (!r.ok) return setMsg({ tone: "error", text: r.error });
    setGeo(r.geo);
    setMsg({ tone: "ok", text: okText });
  }

  async function savePlace() {
    setBusy(true);
    setMsg({ tone: "info", text: "이 기기의 위치를 확인하는 중입니다..." });
    const p = await readPosition(20_000);
    setBusy(false);
    if (!p.ok) return setMsg({ tone: "error", text: p.error });
    const weak = p.accuracy > 100;
    await save(
      { lat: p.lat, lng: p.lng },
      weak
        ? `매장 위치를 저장했습니다. 다만 이 기기의 위치 오차가 약 ${Math.round(p.accuracy)}m로 커서 정확하지 않을 수 있습니다. 매장 안에서 휴대폰으로 다시 저장해 보세요.`
        : `매장 위치를 저장했습니다(위치 오차 약 ${Math.round(p.accuracy)}m).`,
    );
  }

  async function test() {
    if (!geo || geo.lat === null || geo.lng === null) return;
    setMsg({ tone: "info", text: "이 기기의 위치를 확인하는 중입니다..." });
    const p = await readPosition(20_000);
    if (!p.ok) return setMsg({ tone: "error", text: p.error });
    const d = Math.round(distanceM({ lat: geo.lat, lng: geo.lng }, p) / 10) * 10;
    const c = checkClockGeo({ ...geo, enabled: true }, { lat: p.lat, lng: p.lng, accuracy: p.accuracy });
    setMsg({
      tone: c.ok ? "ok" : "error",
      text: `이 기기는 저장된 매장 위치에서 약 ${d.toLocaleString("ko-KR")}m 떨어져 있습니다(위치 오차 약 ${Math.round(p.accuracy)}m). 지금 출근을 누르면 ${c.ok ? "기록됩니다" : "막힙니다"}.`,
    });
  }

  const hasPlace = !!geo && geo.lat !== null && geo.lng !== null;
  const active = !!geo && isGeoActive(geo);

  return (
    <Panel title="출근 위치 확인" aside={geo ? <Badge tone={active ? "ok" : "neutral"}>{active ? "적용 중" : geo.enabled ? "매장 위치 필요" : "꺼짐"}</Badge> : null}>
      <div className="space-y-3 text-sm leading-relaxed text-foreground">
        <p>
          켜 두면 직원이 <b>출근</b>을 누를 때 기기 위치가 매장 근처인지 확인합니다. 퇴근은 어디서나 됩니다. 직원 위치는 확인에만 쓰고 <b>저장하지 않습니다.</b>
        </p>
        {msg ? <Notice tone={msg.tone}>{msg.text}</Notice> : null}

        <div className="space-y-2">
          <p className="font-semibold">1. 매장 위치 저장</p>
          <p className="text-muted">매장 안에서, 위치 기능이 있는 기기(휴대폰 권장)로 이 관리자 화면을 열고 아래 버튼을 누르세요. 브라우저가 위치 권한을 물으면 &lsquo;허용&rsquo;을 누르세요.</p>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className={btnPrimary} disabled={busy} onClick={savePlace}>
              이 기기의 현재 위치를 매장 위치로 저장
            </button>
            {hasPlace ? (
              <span className="text-xs text-muted tabular-nums">
                저장됨: 위도 {geo?.lat?.toFixed(4)} · 경도 {geo?.lng?.toFixed(4)}
              </span>
            ) : (
              <span className="text-xs text-muted">아직 저장된 매장 위치가 없습니다.</span>
            )}
          </div>
        </div>

        <div className="space-y-2">
          <p className="font-semibold">2. 허용 거리</p>
          <div className="flex flex-wrap items-center gap-2">
            <select
              id="clock-geo-radius"
              aria-label="허용 거리"
              className={`${inputCls} max-w-40`}
              value={geo?.radiusM ?? 200}
              disabled={busy || !geo}
              onChange={(e) => void save({ radiusM: Number(e.target.value) }, "허용 거리를 저장했습니다.")}
            >
              {CLOCK_GEO_RADIUS_CHOICES.map((m) => (
                <option key={m} value={m}>
                  {m}m 이내
                </option>
              ))}
            </select>
            <span className="text-xs text-muted">건물 안은 위치가 흔들릴 수 있어 200m를 기본으로 권합니다.</span>
          </div>
        </div>

        <div className="space-y-2">
          <p className="font-semibold">3. 켜기</p>
          <div className="flex flex-wrap gap-2">
            {geo?.enabled ? (
              <button type="button" className={btnOutline} disabled={busy} onClick={() => void save({ enabled: false }, "출근 위치 확인을 껐습니다. 이제 위치와 상관없이 출근할 수 있습니다.")}>
                출근 위치 확인 끄기
              </button>
            ) : (
              <button type="button" className={btnPrimary} disabled={busy || !hasPlace} onClick={() => void save({ enabled: true }, "출근 위치 확인을 켰습니다. 먼저 아래 시험으로 매장 안에서 통과되는지 꼭 확인해 주세요.")}>
                출근 위치 확인 켜기
              </button>
            )}
            <button type="button" className={btnOutline} disabled={busy || !hasPlace} onClick={test}>
              이 기기 위치로 시험해 보기
            </button>
          </div>
        </div>

        <ul className="list-disc space-y-1 pl-5 text-muted">
          <li>켠 뒤에는 직원이 출근을 누를 때 출퇴근 기기가 위치 권한을 물을 수 있습니다. 매장 기기에서 한 번 &lsquo;허용&rsquo;으로 해 두세요.</li>
          <li>PC는 GPS가 없어 위치가 부정확할 수 있습니다. 매장 기기가 PC라면 시험해 보기로 매장 안에서 통과되는지 먼저 확인하세요.</li>
          <li>출근이 막혀 직원이 곤란할 때는 월간 기록부에서 출근 시각을 직접 넣어 줄 수 있습니다.</li>
        </ul>
      </div>
    </Panel>
  );
}
