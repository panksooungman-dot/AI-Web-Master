import { guarded, json, readJson, requireAdmin, requireSameOrigin } from "@/lib/contract/server/http";
import { markSmsDone } from "@/lib/contract/server/reservations";
import { getStore } from "@/lib/contract/server/select";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** 알림이 실패해 문자를 직접 보낸 것을 표시한다. */
export async function POST(request: Request, { params }: Ctx) {
  return guarded(async () => {
    const denied = requireAdmin(request) ?? requireSameOrigin(request);
    if (denied) return denied;
    const body = await readJson(request, 1_000);
    if (!body.ok) return body.response;
    const { id } = await params;
    const r = await markSmsDone(getStore(), id, body.body);
    return json(r.body, r.status);
  });
}
