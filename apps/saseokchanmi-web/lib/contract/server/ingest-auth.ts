import { createHash, timingSafeEqual } from "node:crypto";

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
