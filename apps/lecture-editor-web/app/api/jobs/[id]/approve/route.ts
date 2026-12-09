import { NextResponse } from "next/server";

import { getJob } from "@/lib/jobs/registry";
import { approveAndRender } from "@/lib/jobs/runner";

export const runtime = "nodejs";

export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const job = await getJob(id);
  if (!job) {
    return NextResponse.json({ success: false, error: "작업을 찾을 수 없습니다." }, { status: 404 });
  }
  if (job.status !== "review") {
    return NextResponse.json(
      { success: false, error: "검토 단계가 아닙니다. 분석이 끝난 뒤에만 승인할 수 있습니다." },
      { status: 409 },
    );
  }

  void approveAndRender(id);

  return NextResponse.json({ success: true });
}
