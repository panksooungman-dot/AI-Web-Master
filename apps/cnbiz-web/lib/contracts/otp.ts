/**
 * 전자서명 전 휴대폰 본인확인(OTP) — 서명자가 입력한 이름만으로 서명되던 것을, 실제로 그
 * 휴대폰 번호를 소유한 사람인지 한 단계 더 확인한다. 별도 영구 저장소를 두지 않고
 * lib/inquiries/spam.ts·lib/contracts/spam.ts와 동일한 프로세스 내 Map 기반 상태로 둔다 —
 * OTP 자체가 5분 안에 쓰고 버리는 휘발성 데이터라 영구 보관할 이유가 없다(서버리스 인스턴스가
 * 재시작되면 사라지는 것도 보안상 오히려 바람직하다).
 *
 * SOLAPI(SOLAPI_API_KEY/SECRET/FROM)가 설정되지 않은 환경에서는 애초에 문자를 보낼 수 없으므로,
 * 호출자(app/api/quote/public/[token]/contract-otp/send/route.ts)가 그 경우 이 모듈을 아예
 * 사용하지 않고 "본인확인 없이 진행" 경로로 안내한다 — 외부 서비스 설정 여부가 서명 자체를
 * 막아버리는 일(오늘 Supabase 일시정지로 실제 겪은 것과 같은 종류의 장애)을 피하기 위함.
 */

interface OtpEntry {
  code: string;
  phone: string;
  expiresAt: number;
  attempts: number;
  verifiedAt: number | null;
}

const OTP_TTL_MS = 5 * 60 * 1000;
const MAX_VERIFY_ATTEMPTS = 5;
/** 인증 성공 후 이 시간 안에 서명을 제출해야 한다 — 인증과 실제 제출 사이의 공백을 짧게 유지. */
const VERIFIED_WINDOW_MS = 10 * 60 * 1000;

const otpStore = new Map<string, OtpEntry>();

function generateCode(): string {
  return String(Math.floor(100000 + Math.random() * 900000));
}

/** contractId 1건당 OTP 1개만 유효하다 — 재발송하면 이전 코드는 즉시 무효화된다. */
export function issueOtp(contractId: string, phone: string): string {
  const code = generateCode();
  otpStore.set(contractId, { code, phone, expiresAt: Date.now() + OTP_TTL_MS, attempts: 0, verifiedAt: null });
  return code;
}

export interface OtpVerifyResult {
  success: boolean;
  error?: string;
}

export function verifyOtp(contractId: string, phone: string, code: string): OtpVerifyResult {
  const entry = otpStore.get(contractId);
  if (!entry) return { success: false, error: "인증번호를 먼저 요청해주세요." };
  if (entry.phone !== phone) return { success: false, error: "휴대폰 번호가 일치하지 않습니다." };
  if (Date.now() > entry.expiresAt) return { success: false, error: "인증번호가 만료되었습니다. 다시 요청해주세요." };
  if (entry.attempts >= MAX_VERIFY_ATTEMPTS) {
    return { success: false, error: "시도 횟수를 초과했습니다. 인증번호를 다시 요청해주세요." };
  }

  entry.attempts += 1;
  if (entry.code !== code) return { success: false, error: "인증번호가 일치하지 않습니다." };

  entry.verifiedAt = Date.now();
  return { success: true };
}

/** 서명 제출(contract-signature/route.ts)이 실제로 본인확인을 거쳤는지 확인할 때 쓴다. */
export function isPhoneVerified(contractId: string, phone: string): boolean {
  const entry = otpStore.get(contractId);
  if (!entry || entry.verifiedAt === null) return false;
  if (entry.phone !== phone) return false;
  return Date.now() - entry.verifiedAt <= VERIFIED_WINDOW_MS;
}

export function clearOtp(contractId: string): void {
  otpStore.delete(contractId);
}
