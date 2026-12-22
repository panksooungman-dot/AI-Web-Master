import { createHash, timingSafeEqual } from "node:crypto";
import { readSmsText } from "@/lib/contract/server/deposits";
import { clientKey, fail, guarded, json, loginLockSeconds, recordLoginFailure } from "@/lib/contract/server/http";
import { notifyReservation } from "@/lib/contract/server/notify";
import { ingestReservation } from "@/lib/contract/server/reservations";
import { getStore } from "@/lib/contract/server/select";

export const dynamic = "force-dynamic";

/**
 * 폰과 서버가 나눠 가진 비밀 키가 맞는지. 예약 전용 키(RESERVATION_INGEST_SECRET)가 있으면 그것을, 없으면 입금 문자 받기에 쓰는 키(DEPOSIT_INGEST_SECRET)를 쓴다.
 * 키가 설정되지 않았거나 16자 미만이면 null(접수 불가).
 */
export function reservationIngestAuth(request: Request, env: Record<string, string | undefined> = process.env): boolean | null {
  const secret = (env.RESERVATION_INGEST_SECRET || env.DEPOSIT_INGEST_SECRET)?.trim();
  if (!secret || secret.length < 16) return null;
  const header = request.headers.get("authorization") ?? "";
  const given = header.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : (request.headers.get("x-reservation-secret") ?? request.headers.get("x-deposit-secret") ?? "").trim();
  const a = createHash("sha256").update(given).digest();
  const b = createHash("sha256").update(secret).digest();
  return timingSafeEqual(a, b);
}

/**
 * 사장님 폰의 통화 요약을 받아 예약 문의로 정리하는 곳. 폰의 자동화 앱이 호출한다(브라우저가 아니므로 같은 출처 검사를 하지 않는다).
 * 본문은 요약 글 그대로(text/plain) 또는 {"text": "..."} JSON. 비밀 키는 Authorization: Bearer <키> 또는 x-reservation-secret 헤더.
 * 키를 5번 틀리면 15분간 잠근다. 받은 예약은 "확인 대기"가 되고 사장님이 확인해야 확정된다.
 */
export async function POST(request: Request) {
  return guarded(async () => {
    const ok = reservationIngestAuth(request);
    if (ok === null) return fail(503, "예약 받기가 아직 설정되지 않았습니다. (RESERVATION_INGEST_SECRET)");
    const store = getStore();
    const key = "reservation-" + clientKey(request);
    const locked = await loginLockSeconds(store, key);
    if (locked > 0) return fail(429, `잠시 후 다시 시도해 주세요. (${Math.ceil(locked / 60)}분)`);
    if (!ok) {
      await recordLoginFailure(store, key);
      return fail(401, "허용되지 않은 요청입니다.");
    }
    const body = await readSmsText(request);
    if (!body.ok) return body.response;
    const r = await ingestReservation(store, body.text, new Date(), (rec) => notifyReservation({ date: rec.date, time: rec.time, people: rec.people }));
    return json(r.body, r.status);
  });
}
