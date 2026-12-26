import { guarded, json, requireAdmin, requireSameOrigin } from "@/lib/contract/server/http";
import { getStore } from "@/lib/contract/server/select";
import { createVisitLink } from "@/lib/contract/server/visit";

export const dynamic = "force-dynamic";

/** 손님 방문 확인 링크를 만든다. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return guarded(async () => {
    const denied = requireAdmin(request) ?? requireSameOrigin(request);
    if (denied) return denied;
    const r = await createVisitLink(getStore(), (await params).id);
    return json(r.body, r.status);
  });
}
