import { NextResponse } from "next/server";
import { getWebsiteOrderByShareToken } from "@/lib/websiteOrders/registry";
import { listContractsByInquiry } from "@/lib/contracts/registry";
import { getClientIp, isOtpSendRateLimited } from "@/lib/contracts/spam";
import { issueOtp } from "@/lib/contracts/otp";
import { createSolapiNotifier } from "@/lib/inquiries/solapi";

interface RouteParams {
  params: Promise<{ token: string }>;
}

const PHONE_PATTERN = /^[0-9-+\s]{9,15}$/;

/**
 * 의뢰자가 전자서명 전 휴대폰 본인확인 인증번호를 요청할 때 호출한다. SOLAPI(이미 관리자 알림
 * 문자 발송에 쓰고 있는 것과 동일한 계정, lib/inquiries/solapi.ts 재사용)가 설정되지 않은
 * 환경에서는 문자를 보낼 방법이 없으므로, 에러로 처리하지 않고 `configured:false`로 응답해
 * 클라이언트(/quote/[token]/contract)가 본인확인 없이 서명을 진행하도록 안내한다 — 외부 서비스
 * 설정 여부가 서명 자체를 막는 일을 피하기 위함(오늘 Supabase 일시정지로 겪은 것과 같은 종류의
 * 장애를 새 기능에서 반복하지 않는다).
 */
export async function POST(request: Request, { params }: RouteParams) {
  if (isOtpSendRateLimited(getClientIp(request))) {
    return NextResponse.json(
      { success: false, error: "요청이 너무 많습니다. 잠시 후 다시 시도해주세요." },
      { status: 429 },
    );
  }

  const { token } = await params;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: "요청 형식이 올바르지 않습니다." }, { status: 400 });
  }

  const obj = typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};
  const phone = obj.phone;

  if (typeof phone !== "string" || !PHONE_PATTERN.test(phone.trim())) {
    return NextResponse.json({ success: false, error: "올바른 휴대폰 번호를 입력해주세요." }, { status: 400 });
  }

  const order = await getWebsiteOrderByShareToken(token);
  if (!order) {
    return NextResponse.json({ success: false, error: "문서를 찾을 수 없습니다." }, { status: 404 });
  }

  const contracts = await listContractsByInquiry(order.inquiryId);
  const contract = contracts[0];
  if (!contract) {
    return NextResponse.json({ success: false, error: "계약서를 찾을 수 없습니다." }, { status: 404 });
  }

  const apiKey = process.env.SOLAPI_API_KEY;
  const apiSecret = process.env.SOLAPI_API_SECRET;
  const from = process.env.SOLAPI_FROM;

  if (!apiKey || !apiSecret || !from) {
    return NextResponse.json({ success: true, configured: false });
  }

  const trimmedPhone = phone.trim();
  const code = issueOtp(contract.id, trimmedPhone);
  const notifier = createSolapiNotifier(apiKey, apiSecret, trimmedPhone, from);

  try {
    await notifier.send(`[CNBIZ] 전자서명 본인확인 인증번호는 ${code}입니다. (5분 이내 입력, 타인에게 공유하지 마세요)`);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[contract-otp] failed to send OTP for contract ${contract.id}`, message);
    return NextResponse.json({ success: false, error: "인증번호 발송에 실패했습니다. 잠시 후 다시 시도해주세요." }, { status: 502 });
  }

  return NextResponse.json({ success: true, configured: true });
}
