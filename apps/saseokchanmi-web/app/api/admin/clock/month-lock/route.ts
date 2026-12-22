import { guarded, json, readJson, requireAdmin, requireSameOrigin } from "@/lib/contract/server/http";
import { monthLockView, setMonthLock } from "@/lib/contract/server/month-lock";
import { getStore } from "@/lib/contract/server/select";

export const dynamic = "force-dynamic";

/** 월 마감 상태·이력 조회. `?month=YYYY-MM` */
export async function GET(request: Request) {
  return guarded(async () => {
    const denied = requireAdmin(request);
    if (denied) return denied;
    const r = await monthLockView(getStore(), new URL(request.url).searchParams.get("month"));
    return json(r.body, r.status);
  });
}

/** 월 마감 잠금·해제: { month, locked, reason }. 해제에는 사유가 필요하다. */
export async function PUT(request: Request) {
  return guarded(async () => {
    const denied = requireAdmin(request) ?? requireSameOrigin(request);
    if (denied) return denied;
    const body = await readJson(request, 2000);
    if (!body.ok) return body.response;
    const r = await setMonthLock(getStore(), body.body);
    return json(r.body, r.status);
  });
}
