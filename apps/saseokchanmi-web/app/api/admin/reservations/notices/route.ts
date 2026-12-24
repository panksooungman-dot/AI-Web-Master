import { guarded, json, requireAdmin } from "@/lib/contract/server/http";
import { noticeLog } from "@/lib/contract/server/notice-log";
import { getStore } from "@/lib/contract/server/select";

export const dynamic = "force-dynamic";

/** 최근 7일의 예약 알림 발송 기록(솔라피에서 읽는다). */
export async function GET(request: Request) {
  return guarded(async () => {
    const denied = requireAdmin(request);
    if (denied) return denied;
    const r = await noticeLog(getStore());
    return json(r.body, r.status);
  });
}
