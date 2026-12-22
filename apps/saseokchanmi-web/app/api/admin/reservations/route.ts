import { guarded, json, readJson, requireAdmin, requireSameOrigin } from "@/lib/contract/server/http";
import { createReservation, reservationList } from "@/lib/contract/server/reservations";
import { getStore } from "@/lib/contract/server/select";

export const dynamic = "force-dynamic";

/** 예약 목록(확인 대기 전부 + 최근 예약)과 오늘·내일 건수. */
export async function GET(request: Request) {
  return guarded(async () => {
    const denied = requireAdmin(request);
    if (denied) return denied;
    const r = await reservationList(getStore());
    return json(r.body, r.status);
  });
}

/** 사장님이 확인한 예약 저장: { status: "pending" | "confirmed", name, phone, date, time, people, note, raw, source }. */
export async function POST(request: Request) {
  return guarded(async () => {
    const denied = requireAdmin(request) ?? requireSameOrigin(request);
    if (denied) return denied;
    const body = await readJson(request, 12_000);
    if (!body.ok) return body.response;
    const r = await createReservation(getStore(), body.body);
    return json(r.body, r.status);
  });
}
