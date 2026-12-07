import { guarded, json, requireAdmin } from "@/lib/contract/server/http";
import { severanceEstimate } from "@/lib/contract/server/payroll";
import { getStore } from "@/lib/contract/server/select";

export const dynamic = "force-dynamic";

/** 퇴직금 예상 계산(?id=직원&date=마지막 근로일, date가 없으면 계약 종료일). 읽기만 한다. */
export async function GET(request: Request) {
  return guarded(async () => {
    const denied = requireAdmin(request);
    if (denied) return denied;
    const q = new URL(request.url).searchParams;
    const r = await severanceEstimate(getStore(), q.get("id") ?? "", q.get("date") || null);
    return json(r.body, r.status);
  });
}
