/**
 * `/api/quote/public/[token]/contract-signature`는 로그인 없이 토큰만으로 누구나 호출 가능한
 * 공개 엔드포인트인데도(app/api/quote/public/[token]/contract-signature/route.ts) rate
 * limit이 전혀 없었다 — 토큰만 알면 같은 계약서에 서명을 무한히 덮어쓸 수 있는 상태였다.
 * lib/inquiries/spam.ts와 동일한 2함수 패턴을 그대로 재사용하되, 그쪽은 "API 키로 인증된
 * 챗봇 백엔드 1곳"이 호출자라 한도를 넉넉히 뒀던 것과 달리, 여기는 실제 익명 인터넷 방문자가
 * 직접 호출하는 경로라 더 엄격한 한도를 둔다. 정상 사용자는 서명을 다시 그리거나 재서명하는
 * 정도만 반복하므로, 10분에 몇 건이면 충분하다.
 */
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
const RATE_LIMIT_MAX_REQUESTS = 5;

const requestTimestamps = new Map<string, number[]>();

export function isRateLimited(key: string): boolean {
  const now = Date.now();
  const recent = (requestTimestamps.get(key) ?? []).filter(
    (timestamp) => now - timestamp < RATE_LIMIT_WINDOW_MS,
  );
  recent.push(now);
  requestTimestamps.set(key, recent);
  return recent.length > RATE_LIMIT_MAX_REQUESTS;
}

export function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return "unknown";
}

/**
 * OTP 발송(app/api/quote/public/[token]/contract-otp/send/route.ts)은 실제 SOLAPI 문자
 * 발송 비용이 매번 드는 호출이라, 서명 제출보다도 더 엄격하게 제한한다 — 정상적인 사용자는
 * 재발송을 포함해도 10분에 몇 건이면 충분하다.
 */
const OTP_SEND_WINDOW_MS = 10 * 60 * 1000;
const OTP_SEND_MAX_REQUESTS = 3;

const otpSendTimestamps = new Map<string, number[]>();

export function isOtpSendRateLimited(key: string): boolean {
  const now = Date.now();
  const recent = (otpSendTimestamps.get(key) ?? []).filter(
    (timestamp) => now - timestamp < OTP_SEND_WINDOW_MS,
  );
  recent.push(now);
  otpSendTimestamps.set(key, recent);
  return recent.length > OTP_SEND_MAX_REQUESTS;
}
