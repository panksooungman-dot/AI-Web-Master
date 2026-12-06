import { guarded, json, readJson, requireAdmin, requireSameOrigin } from "@/lib/contract/server/http";
import { updateLeaveDays } from "@/lib/contract/server/payroll";
import { getStore } from "@/lib/contract/server/select";

export const dynamic = "force-dynamic";

/** 직원 휴무일 지정·해제. { id, from, to?, on }: from~to(없으면 하루)를 휴무일로 지정(on=true)하거나 지운다(on=false). */
export async function PUT(request: Request) {
  return guarded(async () => {
    const denied = requireAdmin(request) ?? requireSameOrigin(request);
    if (denied) return denied;
    const body = await readJson(request);
    if (!body.ok) return body.response;
    const r = await updateLeaveDays(getStore(), body.body);
    return json(r.body, r.status);
  });
}
