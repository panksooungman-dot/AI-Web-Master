import { guarded, json, readJson, requireAdmin, requireSameOrigin } from "@/lib/contract/server/http";
import { markPayslipPaid } from "@/lib/contract/server/payroll";
import { getStore } from "@/lib/contract/server/select";

export const dynamic = "force-dynamic";

/** 확정된 급여의 지급(이체) 완료 표시. { id, month, paid, date? }: paid=true면 지급일(없으면 오늘)을 적고, false면 지운다. */
export async function PUT(request: Request) {
  return guarded(async () => {
    const denied = requireAdmin(request) ?? requireSameOrigin(request);
    if (denied) return denied;
    const body = await readJson(request);
    if (!body.ok) return body.response;
    const r = await markPayslipPaid(getStore(), body.body);
    return json(r.body, r.status);
  });
}
