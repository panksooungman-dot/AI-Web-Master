import { NextResponse } from "next/server";
import {
  clearContractClientSignature,
  deleteContract,
  getContract,
  updateContractDocument,
  updateContractResult,
} from "@/lib/contracts/registry";
import type { ContractDocumentDetails, ContractResult } from "@/lib/contracts/types";
import { recordAuditEvent } from "@/lib/audit/log";
import { getCurrentActorEmail } from "@/lib/audit/actor";
import { getWebsiteOrder } from "@/lib/websiteOrders/registry";
import { getClient } from "@/lib/clients/registry";
import { getEstimate } from "@/lib/estimates/registry";
import { getSpecification } from "@/lib/specifications/registry";

interface RouteParams {
  params: Promise<{ id: string }>;
}

/**
 * 계약서 조회 시 연결된 Client(문의 접수 시 이미 실제로 입력된 담당자명·연락처)도 함께
 * 내려준다 — `/developer/contracts/[id]`가 "계약 당사자" 편집 폼의 의뢰자 기본값을 매번
 * 수동으로 다시 입력하지 않고 자동으로 채우기 위함(`buildDefaultContractDocument()`의
 * clientDefaults 인자로 전달됨). 사업자번호·대표자명·주소는 Client 레코드에 아예 없어(문의
 * 흐름에서 수집한 적이 없음) 여기서도 내려줄 수 없다 — 계속 관리자가 직접 입력해야 한다.
 */
export async function GET(request: Request, { params }: RouteParams) {
  const { id } = await params;
  const contract = await getContract(id);

  if (!contract) {
    return NextResponse.json({ error: "계약서를 찾을 수 없습니다." }, { status: 404 });
  }

  const order = await getWebsiteOrder(contract.websiteOrderId);
  const client = order ? await getClient(order.clientId) : undefined;
  const clientContact = client ? { contactName: client.contactName, phone: client.phone } : null;

  // 정합성 점검 패널(app/developer/contracts/[id]/page.tsx)용 — 견적서 가격 범위·기능명세서
  // 기능 개수만 필요하므로 전체 레코드 대신 최소 요약만 내려준다.
  const estimate = await getEstimate(contract.estimateId);
  const specification = await getSpecification(contract.specificationId);
  const consistency = {
    estimate: estimate ? { priceRangeMin: estimate.result.priceRangeMin, priceRangeMax: estimate.result.priceRangeMax } : null,
    specification: specification ? { featureCount: specification.result.features.length } : null,
  };

  return NextResponse.json({ contract, clientContact, consistency });
}

/**
 * 계약서를 부분 수정한다. `result`(계약 조항 전체)와 `document`(계약 당사자 정보 — 공급자·
 * 의뢰자 표시 필드)는 서로 독립적인 필드라 하나만 보내도, 둘 다 보내도 된다. 순서대로 처리해
 * 마지막에 반영된 레코드를 반환한다(같은 요청 안에서 순차 처리라 두 registry 함수가 서로의
 * 쓰기를 덮어쓰지 않음).
 *
 * `result`를 수정할 때 이미 의뢰자 서명이 있으면 그 서명을 무효화한다 — 서명된 조항과 다른
 * 내용이 화면에만 조용히 반영되고 의뢰자는 그 사실을 모르는 상태를 막기 위함. `document`만
 * 바뀐 경우(주소·연락처 등 정형 정보)는 조항 자체가 바뀐 게 아니므로 서명을 건드리지 않는다.
 */
export async function PATCH(request: Request, { params }: RouteParams) {
  const { id } = await params;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: "요청 형식이 올바르지 않습니다." }, { status: 400 });
  }

  const obj = typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};
  const result = obj.result as ContractResult | undefined;
  const document = obj.document as ContractDocumentDetails | undefined;

  if ((!result || typeof result !== "object") && (!document || typeof document !== "object")) {
    return NextResponse.json({ success: false, error: "result 또는 document 필드가 필요합니다." }, { status: 400 });
  }

  let record;
  let signatureInvalidated = false;

  if (result && typeof result === "object") {
    const before = await getContract(id);
    record = await updateContractResult(id, result);
    if (!record) {
      return NextResponse.json({ success: false, error: "계약서를 찾을 수 없습니다." }, { status: 404 });
    }

    if (before?.clientSignature) {
      record = (await clearContractClientSignature(id)) ?? record;
      signatureInvalidated = true;

      const actor = await getCurrentActorEmail();
      await recordAuditEvent({
        action: "contract.signature_invalidated",
        actor,
        success: true,
        detail: `"${record.input.companyName}" 계약 조항 수정으로 기존 서명(${before.clientSignature.signerName}) 무효화 — 재서명 필요`,
        metadata: { contractId: id },
      });
    }
  }

  if (document && typeof document === "object") {
    record = await updateContractDocument(id, document);
    if (!record) {
      return NextResponse.json({ success: false, error: "계약서를 찾을 수 없습니다." }, { status: 404 });
    }
  }

  return NextResponse.json({ success: true, contract: record, signatureInvalidated });
}

export async function DELETE(request: Request, { params }: RouteParams) {
  const { id } = await params;
  const record = await getContract(id);

  if (!record) {
    return NextResponse.json({ success: false, error: "계약서를 찾을 수 없습니다." }, { status: 404 });
  }

  await deleteContract(id);

  const actor = await getCurrentActorEmail();
  await recordAuditEvent({
    action: "contract.delete",
    actor,
    success: true,
    detail: `"${record.input.companyName}" 계약서 삭제`,
    metadata: { contractId: id },
  });

  return NextResponse.json({ success: true });
}
