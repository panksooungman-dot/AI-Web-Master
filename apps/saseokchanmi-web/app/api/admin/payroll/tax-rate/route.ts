import { guarded, json, readJson, requireAdmin, requireSameOrigin } from "@/lib/contract/server/http";
import { updateIncomeTaxRate } from "@/lib/contract/server/payroll";
import { getStore } from "@/lib/contract/server/select";

export const dynamic = "force-dynamic";

/** 직원별 소득세율 지정. { id, rate }: rate(%)를 총지급액에 곱해 소득세를 자동 계산한다. 0이면 지정을 지운다. */
export async function PUT(request: Request) {
  return guarded(async () => {
    const denied = requireAdmin(request) ?? requireSameOrigin(request);
    if (denied) return denied;
    const body = await readJson(request);
    if (!body.ok) return body.response;
    const r = await updateIncomeTaxRate(getStore(), body.body);
    return json(r.body, r.status);
  });
}
