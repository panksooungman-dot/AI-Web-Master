import { guarded, json, readJson, requireAdmin, requireSameOrigin } from "@/lib/contract/server/http";
import { decideRequest } from "@/lib/contract/server/requests";
import { getStore } from "@/lib/contract/server/select";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ rid: string }> };

/** 직원 신청 승인·반려: { decision: "approve" | "reject", note? }. 승인하면 그날의 주간 근무표에 반영된다. */
export async function PATCH(request: Request, { params }: Ctx) {
  return guarded(async () => {
    const denied = requireAdmin(request) ?? requireSameOrigin(request);
    if (denied) return denied;
    const body = await readJson(request, 2000);
    if (!body.ok) return body.response;
    const { rid } = await params;
    const r = await decideRequest(getStore(), rid, body.body);
    return json(r.body, r.status);
  });
}
