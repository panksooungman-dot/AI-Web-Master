import { guarded, json, readJson, requireAdmin, requireSameOrigin } from "@/lib/contract/server/http";
import { confirmAllClean } from "@/lib/contract/server/payroll";
import { getStore } from "@/lib/contract/server/select";

export const dynamic = "force-dynamic";

/** 이 달 미확정 직원 중 확인할 문제가 없는 직원을 계약서의 급여일로 한꺼번에 확정한다. { month } */
export async function POST(request: Request) {
  return guarded(async () => {
    const denied = requireAdmin(request) ?? requireSameOrigin(request);
    if (denied) return denied;
    const body = await readJson(request);
    if (!body.ok) return body.response;
    const r = await confirmAllClean(getStore(), body.body);
    return json(r.body, r.status);
  });
}
