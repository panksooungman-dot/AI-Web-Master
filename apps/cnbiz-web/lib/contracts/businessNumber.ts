/**
 * 한국 사업자등록번호 체크섬 검증 — 국세청이 공개한 표준 검증 알고리즘(10자리, 가중치
 * [1,3,7,1,3,7,1,3,5] + 9번째 자리 보정). 서버 저장을 막는 하드 검증이 아니라, 관리자 입력
 * 화면(app/developer/contracts/[id]/page.tsx)에서 오타를 즉시 알려주는 용도의 순수 함수다 —
 * 형식이 특이한 실제 값(해외 사업자 등)까지 막지 않기 위해 저장 자체는 항상 허용한다.
 */
export function isValidBusinessNumber(value: string): boolean {
  const digits = (value || "").replace(/\D/g, "");
  if (digits.length !== 10) return false;

  const weights = [1, 3, 7, 1, 3, 7, 1, 3, 5];
  let sum = 0;
  for (let i = 0; i < 9; i += 1) {
    sum += Number(digits[i]) * weights[i];
  }
  sum += Math.floor((Number(digits[8]) * 5) / 10);

  return (10 - (sum % 10)) % 10 === Number(digits[9]);
}

/** 입력 중 보기 좋게 `000-00-00000` 형식으로 자동 포맷한다(값 자체는 바꾸지 않고 표시만). */
export function formatBusinessNumber(value: string): string {
  const digits = (value || "").replace(/\D/g, "").slice(0, 10);
  if (digits.length < 4) return digits;
  if (digits.length < 6) return `${digits.slice(0, 3)}-${digits.slice(3)}`;
  return `${digits.slice(0, 3)}-${digits.slice(3, 5)}-${digits.slice(5)}`;
}
