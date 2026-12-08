import { fail, guarded, json, requireAdmin, requireSameOrigin } from "@/lib/contract/server/http";
import { alimtalkMissing, maskPhone, mobileOf, ownerKakaoNumbers, sendAlimtalk } from "@/lib/contract/server/alimtalk";
import { absenceDateVar } from "@/lib/contract/leave-overview";
import { toKstLocal } from "@/lib/contract/clock-sheet";
import { SITE_URL } from "@/lib/site-config";

export const dynamic = "force-dynamic";

/**
 * 결근(출근 기록 확인) 알림톡 시험 발송. 직원이 아니라 사장님 번호(SOLAPI_KAKAO_TO, 없으면 SOLAPI_TO)로만 보낸다.
 * 환경변수·템플릿 승인·발신 프로필이 맞는지 직원에게 보내기 전에 확인하는 용도다. 직원 기록은 건드리지 않는다.
 */
export async function POST(request: Request) {
  return guarded(async () => {
    const denied = requireAdmin(request) ?? requireSameOrigin(request);
    if (denied) return denied;
    const missing = alimtalkMissing("absence");
    if (missing.length) return fail(503, `알림톡이 아직 설정되지 않았습니다. (${missing.join(", ")})`);
    const numbers = ownerKakaoNumbers().filter((n) => mobileOf(n));
    if (numbers.length === 0) return fail(503, "사장님이 받을 휴대전화 번호가 없습니다. 환경변수 SOLAPI_KAKAO_TO(또는 SOLAPI_TO)에 번호를 넣어 주세요.");
    // 실제 알림처럼 읽히도록 날짜 칸에는 오늘(한국 날짜)을 넣는다. 예: 12/08
    const today = absenceDateVar([toKstLocal(new Date().toISOString()).slice(0, 10)]);
    const results = await Promise.all(numbers.map(async (to) => ({ to, r: await sendAlimtalk("absence", { to, vars: { 이름: "사장님(시험)", 날짜: today }, link: SITE_URL }) })));
    const sent = results.filter((x) => x.r.ok).map((x) => maskPhone(x.to));
    const failed = results.filter((x) => !x.r.ok).map((x) => `${maskPhone(x.to)}: ${x.r.error ?? "보내지 못했습니다."}`);
    if (sent.length === 0) return fail(502, failed.join(" / "));
    return json({ ok: true, sent, failed });
  });
}
