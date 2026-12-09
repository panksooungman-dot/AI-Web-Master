import { readFile } from "node:fs/promises";

/** apps/lecture-auto-editor의 lecture_editor/edl.py가 저장하는 EDL(Edit Decision List)
 * JSON 구조를 그대로 미러링한다 — 리뷰 화면이 이 타입으로 segments를 읽어 표시한다. */

export type EdlSegmentAction = "keep" | "cut";
export type EdlSegmentReason = "explain" | "retake" | "dead_air" | "filler_flag" | "manual" | "source";

export interface EdlZoomPlan {
  zoom_from: number;
  zoom_to: number;
  follow_face: boolean;
  center_x?: number | null;
  center_y?: number | null;
}

export interface EdlSegment {
  id: number;
  start: number;
  end: number;
  text: string;
  action: EdlSegmentAction;
  reason: EdlSegmentReason;
  zoom: EdlZoomPlan;
  note: string;
}

export interface EdlData {
  source: string;
  duration: number;
  fps: number;
  language: string;
  whisper_model: string;
  notes: string[];
  segments: EdlSegment[];
}

export async function readEdl(edlPath: string): Promise<EdlData | null> {
  try {
    const raw = await readFile(edlPath, "utf-8");
    return JSON.parse(raw) as EdlData;
  } catch {
    return null;
  }
}

export function findSegment(edl: EdlData, segmentId: number): EdlSegment | null {
  return edl.segments.find((s) => s.id === segmentId) ?? null;
}
