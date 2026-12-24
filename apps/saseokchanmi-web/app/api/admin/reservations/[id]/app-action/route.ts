import { actOnAppReservation } from "@/lib/contract/server/app-reservations";
import { guarded, json, readJson, requireAdmin, requireSameOrigin } from "@/lib/contract/server/http";
import { getStore } from "@/lib/contract/server/select";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

type Ctx = { params: Promise<{ id: string }> };

/** 앱 예약 확정(손님께 안내 발송)·취소·예약금 확인 안내를 앱에 반영한다: { action: "confirm" | "cancel" | "deposit" }. */
export async function POST(request: Request, { params }: Ctx) {
  return guarded(async () => {
    const denied = requireAdmin(request) ?? requireSameOrigin(request);
    if (denied) return denied;
    const body = await readJson(request, 1_000);
    if (!body.ok) return body.response;
    const action = (body.body as { action?: unknown } | null)?.action;
    if (action !== "confirm" && action !== "cancel" && action !== "deposit") return json({ ok: false, error: "요청이 올바르지 않습니다." }, 400);
    const { id } = await params;
    const r = await actOnAppReservation(getStore(), id, action);
    return json(r.body, r.status);
  });
}
