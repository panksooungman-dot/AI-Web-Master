import { guarded, json, readJson, requireAdmin, requireSameOrigin } from "@/lib/contract/server/http";
import { removeEtcCalls } from "@/lib/contract/server/reservations";
import { getStore } from "@/lib/contract/server/select";

export const dynamic = "force-dynamic";

/** 기타 통화 일괄 삭제: { ids: string[] }. 되돌릴 수 없다. */
export async function POST(request: Request) {
  return guarded(async () => {
    const denied = requireAdmin(request) ?? requireSameOrigin(request);
    if (denied) return denied;
    const body = await readJson(request, 40_000);
    if (!body.ok) return body.response;
    const r = await removeEtcCalls(getStore(), body.body);
    return json(r.body, r.status);
  });
}
