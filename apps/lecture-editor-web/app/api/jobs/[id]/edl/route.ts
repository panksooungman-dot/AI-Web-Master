import { NextResponse } from "next/server";

import { getJob } from "@/lib/jobs/registry";
import { readEdl } from "@/lib/jobs/edl";

export const runtime = "nodejs";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const job = await getJob(id);
  if (!job) {
    return NextResponse.json({ success: false, error: "작업을 찾을 수 없습니다." }, { status: 404 });
  }
  if (!job.edlPath) {
    return NextResponse.json({ success: false, error: "아직 분석이 끝나지 않았습니다." }, { status: 404 });
  }

  const edl = await readEdl(job.edlPath);
  if (!edl) {
    return NextResponse.json({ success: false, error: "편집 계획 파일을 읽을 수 없습니다." }, { status: 404 });
  }

  return NextResponse.json({ success: true, edl });
}
