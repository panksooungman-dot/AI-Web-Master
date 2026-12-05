"use client";

import { useEffect, useState } from "react";

interface EdlZoomPlan {
  zoom_from: number;
  zoom_to: number;
  follow_face: boolean;
}

interface EdlSegment {
  id: number;
  start: number;
  end: number;
  text: string;
  action: "keep" | "cut";
  reason: "explain" | "retake" | "dead_air" | "filler_flag" | "manual" | "source";
  zoom: EdlZoomPlan;
  note: string;
}

interface EdlData {
  duration: number;
  segments: EdlSegment[];
}

const REASON_LABEL: Record<string, string> = {
  explain: "설명(유지)",
  retake: "재촬영 감지(제거)",
  dead_air: "무음/빈 구간(제거)",
  filler_flag: "군더더기 의심(검토 필요)",
  manual: "수동 지정",
  source: "원본 그대로",
};

function fmtTime(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = String(m).padStart(2, "0");
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

/** Vrew처럼 구간마다 썸네일+텍스트+타임스탬프를 나란히 보여줘, 렌더링 전에 자동 컷/줌
 * 결과를 빠르게 훑어보고 잘못된 곳만 수정 지시할 수 있게 하는 검토 화면. */
export default function SegmentReview({ jobId }: { jobId: string }) {
  const [edl, setEdl] = useState<EdlData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/jobs/${jobId}/edl`, { cache: "no-store" });
        const data = await res.json();
        if (cancelled) return;
        if (!data.success) {
          setError(data.error || "편집 계획을 불러오지 못했습니다.");
          return;
        }
        setEdl(data.edl);
      } catch {
        if (!cancelled) setError("서버에 연결할 수 없습니다.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [jobId]);

  if (error) {
    return <p style={{ color: "#dc2626", fontSize: 13 }}>{error}</p>;
  }
  if (!edl) {
    return <p style={{ fontSize: 13, color: "#64748b" }}>편집 계획을 불러오는 중...</p>;
  }

  const kept = edl.segments.filter((s) => s.action === "keep");
  const keptDuration = kept.reduce((sum, s) => sum + Math.max(0, s.end - s.start), 0);

  return (
    <div>
      <p style={{ fontSize: 13, color: "#475569", marginBottom: 12 }}>
        원본 {fmtTime(edl.duration)} → 편집 후 예상 {fmtTime(keptDuration)} ({kept.length}/{edl.segments.length}개 구간 유지)
      </p>
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {edl.segments.map((seg) => {
          const isCut = seg.action === "cut";
          return (
            <div
              key={seg.id}
              style={{
                display: "flex",
                gap: 12,
                alignItems: "flex-start",
                padding: 10,
                borderRadius: 8,
                border: "1px solid #e2e8f0",
                background: isCut ? "#f8fafc" : "white",
                opacity: isCut ? 0.6 : 1,
              }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={`/api/jobs/${jobId}/thumbnail/${seg.id}`}
                alt=""
                width={96}
                height={54}
                style={{ borderRadius: 4, objectFit: "cover", flexShrink: 0, background: "#1e293b" }}
              />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 4, flexWrap: "wrap" }}>
                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: 700,
                      padding: "2px 6px",
                      borderRadius: 4,
                      color: "white",
                      background: isCut ? "#94a3b8" : "#16a34a",
                    }}
                  >
                    {isCut ? "CUT" : "KEEP"}
                  </span>
                  <span style={{ fontSize: 12, color: "#64748b" }}>
                    {fmtTime(seg.start)} ~ {fmtTime(seg.end)}
                  </span>
                  <span style={{ fontSize: 12, color: "#94a3b8" }}>{REASON_LABEL[seg.reason] ?? seg.reason}</span>
                  {!isCut && seg.zoom.zoom_from !== seg.zoom.zoom_to && (
                    <span style={{ fontSize: 12, color: "#2563eb" }}>
                      줌 {seg.zoom.zoom_from.toFixed(2)}x → {seg.zoom.zoom_to.toFixed(2)}x
                      {seg.zoom.follow_face ? " · 얼굴 추적" : ""}
                    </span>
                  )}
                </div>
                <p style={{ fontSize: 13, color: "#334155", margin: 0, wordBreak: "break-word" }}>{seg.text.trim()}</p>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
