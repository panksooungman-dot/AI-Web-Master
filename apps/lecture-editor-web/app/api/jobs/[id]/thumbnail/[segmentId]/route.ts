import { NextResponse } from "next/server";

import { getJob } from "@/lib/jobs/registry";
import { readEdl, findSegment } from "@/lib/jobs/edl";
import { ensureSegmentThumbnail } from "@/lib/jobs/thumbnail";

export const runtime = "nodejs";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string; segmentId: string }> },
) {
  const { id, segmentId } = await params;
  const job = await getJob(id);
  if (!job || !job.edlPath) {
    return NextResponse.json({ success: false, error: "작업을 찾을 수 없습니다." }, { status: 404 });
  }

  const edl = await readEdl(job.edlPath);
  const segment = edl ? findSegment(edl, Number(segmentId)) : null;
  if (!edl || !segment) {
    return NextResponse.json({ success: false, error: "구간을 찾을 수 없습니다." }, { status: 404 });
  }

  const thumbnail = await ensureSegmentThumbnail(id, segment.id, job.sourcePath, segment.start);
  if (!thumbnail) {
    return NextResponse.json({ success: false, error: "썸네일을 생성하지 못했습니다." }, { status: 500 });
  }

  return new NextResponse(new Uint8Array(thumbnail), {
    headers: {
      "content-type": "image/jpeg",
      "cache-control": "private, max-age=3600",
    },
  });
}
