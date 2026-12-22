import { guarded, json, requireAdmin } from "@/lib/contract/server/http";
import { adminRequests } from "@/lib/contract/server/requests";
import { getStore } from "@/lib/contract/server/select";

export const dynamic = "force-dynamic";

/** 대기 중인 직원 신청과 최근 처리 내역. */
export async function GET(request: Request) {
  return guarded(async () => {
    const denied = requireAdmin(request);
    if (denied) return denied;
    const r = await adminRequests(getStore());
    return json(r.body, r.status);
  });
}
