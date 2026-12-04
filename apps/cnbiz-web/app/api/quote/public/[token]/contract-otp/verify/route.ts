import { NextResponse } from "next/server";
import { getWebsiteOrderByShareToken } from "@/lib/websiteOrders/registry";
import { listContractsByInquiry } from "@/lib/contracts/registry";
import { getClientIp, isRateLimited } from "@/lib/contracts/spam";
import { verifyOtp } from "@/lib/contracts/otp";

interface RouteParams {
  params: Promise<{ token: string }>;
}

/**
 * 의뢰자가 입력한 인증번호를 검증한다. 틀린 코드를 반복 시도하는 것 자체도 남용(전화번호
 * 추측·brute force)일 수 있어, 서명 제출과 동일한 기존 rate limit(lib/contracts/spam.ts)을
 * 재사용한다 — verifyOtp() 자체의 시도 횟수 제한(5회, lib/contracts/otp.ts)과는 별개의
 * IP 단위 제한이다.
 */
export async function POST(request: Request, { params }: RouteParams) {
  if (isRateLimited(getClientIp(request))) {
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
  const code = obj.code;

  if (typeof phone !== "string" || typeof code !== "string" || code.trim().length === 0) {
    return NextResponse.json({ success: false, error: "휴대폰 번호와 인증번호를 입력해주세요." }, { status: 400 });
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

  const result = verifyOtp(contract.id, phone.trim(), code.trim());
  return NextResponse.json(result);
}
