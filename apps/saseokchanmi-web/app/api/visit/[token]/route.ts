import { guarded, json, readJson, requireSameOrigin } from "@/lib/contract/server/http";
import { getStore } from "@/lib/contract/server/select";
import { replyVisit } from "@/lib/contract/server/visit";

export const dynamic = "force-dynamic";

/** 손님이 방문 확인 화면에서 누른 답. 토큰을 아는 사람만 보낼 수 있다. */
export async function POST(request: Request, { params }: { params: Promise<{ token: string }> }) {
  return guarded(async () => {
    const denied = requireSameOrigin(request);
    if (denied) return denied;
    const body = await readJson(request, 1000);
    if (!body.ok) return body.response;
    const r = await replyVisit(getStore(), (await params).token, (body.body as { answer?: unknown } | null)?.answer);
    return json(r.body, r.status);
  });
}
