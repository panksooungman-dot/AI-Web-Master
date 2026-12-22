import { guarded, json, readJson, requireAdmin, requireSameOrigin } from "@/lib/contract/server/http";
import { removeReservation, updateReservation } from "@/lib/contract/server/reservations";
import { getStore } from "@/lib/contract/server/select";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** 예약 수정·상태 변경(확정·확인 대기·취소). */
export async function PATCH(request: Request, { params }: Ctx) {
  return guarded(async () => {
    const denied = requireAdmin(request) ?? requireSameOrigin(request);
    if (denied) return denied;
    const body = await readJson(request, 12_000);
    if (!body.ok) return body.response;
    const { id } = await params;
    const r = await updateReservation(getStore(), id, body.body);
    return json(r.body, r.status);
  });
}

/** 예약 삭제(되돌릴 수 없다). */
export async function DELETE(request: Request, { params }: Ctx) {
  return guarded(async () => {
    const denied = requireAdmin(request) ?? requireSameOrigin(request);
    if (denied) return denied;
    const { id } = await params;
    const r = await removeReservation(getStore(), id);
    return json(r.body, r.status);
  });
}
