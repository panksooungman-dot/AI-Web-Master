import { todayLate } from "@/lib/contract/server/clock";
import { guarded, json, requireAdmin } from "@/lib/contract/server/http";
import { getStore } from "@/lib/contract/server/select";

export const dynamic = "force-dynamic";

/** 오늘 지각한 직원(관리자 출퇴근 화면의 카드용). */
export async function GET(request: Request) {
  return guarded(async () => {
    const denied = requireAdmin(request);
    if (denied) return denied;
    const r = await todayLate(getStore());
    return json(r.body, r.status);
  });
}
