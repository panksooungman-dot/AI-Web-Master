"use client";

import { useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { Card } from "@cnbiz/ui";
import { Container, Section } from "@cnbiz/layout-primitives";
import type { EstimateRecord } from "@/lib/estimates/types";
import type { SpecificationRecord } from "@/lib/specifications/types";
import type { TimelineRecord } from "@/lib/timeline/types";
import type { ContractRecord } from "@/lib/contracts/types";
import { buildDefaultContractDocument, type ContractClientDefaults } from "@/lib/contracts/document";
import type { ProposalRecord } from "@/lib/proposals/types";
import { componentMarker } from "@/lib/dev/component-marker";
import { DocumentWatermark } from "@/components/DocumentWatermark";
import { QuoteDocumentTabs } from "@/components/quote/QuoteDocumentTabs";
import { SignaturePad } from "@/components/quote/SignaturePad";
import { SignatureModal } from "@/components/quote/SignatureModal";

interface PublicQuoteResponse {
  companyName?: string;
  clientContact?: ContractClientDefaults | null;
  estimate?: EstimateRecord | null;
  specification?: SpecificationRecord | null;
  timeline?: TimelineRecord | null;
  contract?: ContractRecord | null;
  proposal?: ProposalRecord | null;
  error?: string;
}

/**
 * 계약서만 단독으로 출력하는 페이지 — `/quote/[token]`의 탭으로 진입한다.
 * 같은 공개 조회 API(`/api/quote/public/[token]`)를 그대로 재사용하고 contract 필드만
 * 렌더링한다. `/quote/` prefix라 SiteChrome이 이 페이지도 자동으로 헤더·푸터 없이 보여준다.
 */
export default function PublicContractPage() {
  const params = useParams<{ token: string }>();

  const [data, setData] = useState<PublicQuoteResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [signerName, setSignerName] = useState("");
  const [signatureDataUrl, setSignatureDataUrl] = useState<string | null>(null);
  const [isSubmittingSignature, setIsSubmittingSignature] = useState(false);
  const [signatureError, setSignatureError] = useState<string | null>(null);
  const [isSignatureModalOpen, setIsSignatureModalOpen] = useState(false);
  // 계약서 조항(개요~기타 특약)을 "계약 당사자" 섹션까지 실제로 스크롤해 지나쳤는지 추적한다 —
  // 서명 전에 전문을 끝까지 읽었다는 최소한의 증거 없이 이름만 입력하면 바로 서명되던 것을 보강.
  const [hasReadFullContract, setHasReadFullContract] = useState(false);
  const [agreeRead, setAgreeRead] = useState(false);
  const [agreeESign, setAgreeESign] = useState(false);
  const contractEndRef = useRef<HTMLDivElement>(null);
  // 휴대폰 본인확인(OTP) — SOLAPI가 설정된 환경에서만 서버가 실제로 요구한다("skipped"는
  // contract-otp/send가 설정 없음을 알려온 경우, 그때는 본인확인 없이 바로 서명 가능).
  const [signerPhone, setSignerPhone] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [otpPhase, setOtpPhase] = useState<"idle" | "sent" | "verified" | "skipped">("idle");
  const [otpError, setOtpError] = useState<string | null>(null);
  const [isSendingOtp, setIsSendingOtp] = useState(false);
  const [isVerifyingOtp, setIsVerifyingOtp] = useState(false);

  useEffect(() => {
    // data가 로드되기 전에는 아래 sentinel(contractEndRef)이 아직 DOM에 없으므로, data가
    // 채워진 뒤(계약서 본문이 실제로 렌더링된 뒤) 다시 시도한다.
    const el = contractEndRef.current;
    if (!el || hasReadFullContract) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setHasReadFullContract(true);
          observer.disconnect();
        }
      },
      { threshold: 0.1 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasReadFullContract, data]);

  useEffect(() => {
    fetch(`/api/quote/public/${params.token}`)
      .then((res) => res.json())
      .then((json: PublicQuoteResponse) => {
        if (json.error) {
          setLoadError(json.error);
          return;
        }
        setData(json);
      })
      .catch(() => setLoadError("문서를 불러오지 못했습니다."))
      .finally(() => setIsLoading(false));
  }, [params.token]);

  // 견적서의 accept/reject(POST /api/quote/public/[token]/decision)와 동일한 원칙 — 로그인 없이
  // 토큰만으로 최신 계약서 1건에 서명을 제출한다. 성공 시 data.contract를 새로 받은 값으로
  // 교체해 화면에 즉시 서명 완료 상태(재서명 폼 대신 제출된 서명 이미지)가 반영되게 한다.
  async function handleSendOtp() {
    if (!signerPhone.trim() || isSendingOtp) return;
    setIsSendingOtp(true);
    setOtpError(null);

    try {
      const res = await fetch(`/api/quote/public/${params.token}/contract-otp/send`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: signerPhone.trim() }),
      });
      const json: { success: boolean; configured?: boolean; error?: string } = await res.json();

      if (!json.success) {
        setOtpError(json.error ?? "인증번호 발송에 실패했습니다.");
        return;
      }
      // configured === false면 SOLAPI 미설정 환경 — 본인확인 없이 바로 서명으로 넘어간다.
      setOtpPhase(json.configured === false ? "skipped" : "sent");
    } catch {
      setOtpError("인증번호 발송 중 오류가 발생했습니다.");
    } finally {
      setIsSendingOtp(false);
    }
  }

  async function handleVerifyOtp() {
    if (!otpCode.trim() || isVerifyingOtp) return;
    setIsVerifyingOtp(true);
    setOtpError(null);

    try {
      const res = await fetch(`/api/quote/public/${params.token}/contract-otp/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: signerPhone.trim(), code: otpCode.trim() }),
      });
      const json: { success: boolean; error?: string } = await res.json();

      if (!json.success) {
        setOtpError(json.error ?? "인증번호가 일치하지 않습니다.");
        return;
      }
      setOtpPhase("verified");
    } catch {
      setOtpError("본인확인 중 오류가 발생했습니다.");
    } finally {
      setIsVerifyingOtp(false);
    }
  }

  async function handleSubmitSignature() {
    const otpSatisfied = otpPhase === "verified" || otpPhase === "skipped";
    if (!signatureDataUrl || !signerName.trim() || !agreeRead || !agreeESign || !otpSatisfied) return;
    setIsSubmittingSignature(true);
    setSignatureError(null);

    try {
      const res = await fetch(`/api/quote/public/${params.token}/contract-signature`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          imageDataUrl: signatureDataUrl,
          signerName: signerName.trim(),
          phone: signerPhone.trim(),
        }),
      });
      const json: { success: boolean; contract?: ContractRecord; error?: string } = await res.json();

      if (!json.success || !json.contract) {
        setSignatureError(json.error ?? "서명 제출에 실패했습니다.");
        return;
      }
      setData((prev) => (prev ? { ...prev, contract: json.contract } : prev));
      setIsSignatureModalOpen(false);
    } catch {
      setSignatureError("서명 제출 중 오류가 발생했습니다.");
    } finally {
      setIsSubmittingSignature(false);
    }
  }

  if (isLoading) {
    return (
      <Section background="white">
        <Container className="max-w-3xl py-12 text-center text-slate-500">불러오는 중입니다...</Container>
      </Section>
    );
  }

  if (loadError || !data || !data.contract) {
    return (
      <Section background="white">
        <Container className="max-w-3xl">
          <QuoteDocumentTabs
            token={params.token}
            hasEstimate={Boolean(data?.estimate)}
            hasSpecification={Boolean(data?.specification)}
            hasTimeline={Boolean(data?.timeline)}
            hasContract={Boolean(data?.contract)}
            hasProposal={Boolean(data?.proposal)}
          />
          <p className="py-12 text-center text-slate-500">{loadError ?? "계약서를 찾을 수 없습니다."}</p>
        </Container>
      </Section>
    );
  }

  const { companyName, contract } = data;
  const { result } = contract;
  const doc = buildDefaultContractDocument(contract, data.clientContact ?? undefined);

  function openSignatureModal() {
    setSignatureDataUrl(null);
    setSignatureError(null);
    setAgreeRead(false);
    setAgreeESign(false);
    setSignerPhone("");
    setOtpCode("");
    setOtpPhase("idle");
    setOtpError(null);
    if (contract.clientSignature) {
      setSignerName(contract.clientSignature.signerName);
    }
    setIsSignatureModalOpen(true);
  }

  return (
    <Section
      background="white"
      {...componentMarker("PublicContractPage", "app/quote/[token]/contract/page.tsx", "의뢰자 공개 계약서")}
    >
      <Container className="max-w-3xl">
        <div className="flex items-start justify-between gap-4 print:block">
          <div>
            <p className="text-sm font-semibold tracking-widest uppercase text-primary">PROJECT DOCUMENTS</p>
            <h1 className="mt-2 text-3xl font-bold text-slate-900 sm:text-4xl">{companyName} 프로젝트 문서</h1>
          </div>
          {/* 인쇄 시에는 버튼 자체가 숨겨지므로(print:hidden), 이 버튼을 다시 누를 필요 없이 바로
              브라우저의 저장(PDF)/인쇄로 이어진다. */}
          <button
            type="button"
            onClick={() => window.print()}
            className="print:hidden mt-1 shrink-0 rounded border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-600 transition-colors hover:border-slate-400 hover:text-slate-900"
          >
            인쇄 / PDF 저장
          </button>
        </div>

        <div className="print:hidden">
          <QuoteDocumentTabs
            token={params.token}
            hasEstimate={Boolean(data.estimate)}
            hasSpecification={Boolean(data.specification)}
            hasTimeline={Boolean(data.timeline)}
            hasContract={Boolean(data.contract)}
            hasProposal={Boolean(data.proposal)}
          />
        </div>

        <Card className="relative isolate mt-8 overflow-hidden">
          <DocumentWatermark />
          <h2 className="text-xl font-bold text-slate-900 text-center border-b border-slate-200 pb-4 mb-4">
            {result.title}
          </h2>

          <div className="rounded border-l-4 border-primary bg-blue-50 px-4 py-3 mb-6">
            <p className="text-xl font-bold text-slate-900">
              {result.contractAmount.amount.toLocaleString()} {result.contractAmount.currency}
              <span className="ml-2 text-sm font-normal text-slate-600">
                ({result.contractAmount.vatIncluded ? "VAT 포함" : "VAT 별도"})
              </span>
            </p>
          </div>

          <p className="text-sm font-semibold text-slate-700 mb-1">프로젝트 개요</p>
          <p className="text-sm text-slate-600 whitespace-pre-wrap mb-4">{result.overview}</p>

          <p className="text-sm font-semibold text-slate-700 mb-1">계약 목적</p>
          <p className="text-sm text-slate-600 whitespace-pre-wrap mb-4">{result.purpose}</p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
            <div>
              <p className="text-sm font-semibold text-slate-700 mb-1">개발 범위</p>
              <ul className="list-disc list-inside text-sm text-slate-600 flex flex-col gap-1">
                {result.developmentScope.map((item, i) => (
                  <li key={i}>{item}</li>
                ))}
              </ul>
            </div>
            <div>
              <p className="text-sm font-semibold text-slate-700 mb-1">제외 범위</p>
              {result.excludedScope.length === 0 ? (
                <p className="text-sm text-slate-400">없음</p>
              ) : (
                <ul className="list-disc list-inside text-sm text-slate-600 flex flex-col gap-1">
                  {result.excludedScope.map((item, i) => (
                    <li key={i}>{item}</li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <p className="text-sm font-semibold text-slate-700 mb-1">개발 일정</p>
          <p className="text-sm text-slate-600 whitespace-pre-wrap mb-4">{result.schedule}</p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
            <div>
              <p className="text-sm font-semibold text-slate-700 mb-1">결제 조건</p>
              <ul className="list-disc list-inside text-sm text-slate-600 flex flex-col gap-1">
                {result.paymentTerms.map((item, i) => (
                  <li key={i}>{item}</li>
                ))}
              </ul>
            </div>
            <div>
              <p className="text-sm font-semibold text-slate-700 mb-1">산출물</p>
              <ul className="list-disc list-inside text-sm text-slate-600 flex flex-col gap-1">
                {result.deliverables.map((item, i) => (
                  <li key={i}>{item}</li>
                ))}
              </ul>
            </div>
          </div>

          <p className="text-sm font-semibold text-slate-700 mb-1">검수 조건</p>
          <ul className="list-disc list-inside text-sm text-slate-600 flex flex-col gap-1 mb-4">
            {result.acceptanceCriteria.map((item, i) => (
              <li key={i}>{item}</li>
            ))}
          </ul>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
            <div>
              <p className="text-sm font-semibold text-slate-700 mb-1">유지보수</p>
              <p className="text-sm text-slate-600 whitespace-pre-wrap">{result.maintenance}</p>
            </div>
            <div>
              <p className="text-sm font-semibold text-slate-700 mb-1">변경 요청 규정</p>
              <p className="text-sm text-slate-600 whitespace-pre-wrap">{result.changeRequestPolicy}</p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
            <div>
              <p className="text-sm font-semibold text-slate-700 mb-1">계약 해지 조건</p>
              <p className="text-sm text-slate-600 whitespace-pre-wrap">{result.terminationClause}</p>
            </div>
            <div>
              <p className="text-sm font-semibold text-slate-700 mb-1">저작권</p>
              <p className="text-sm text-slate-600 whitespace-pre-wrap">{result.intellectualProperty}</p>
            </div>
          </div>

          <p className="text-sm font-semibold text-slate-700 mb-1">비밀유지</p>
          <p className="text-sm text-slate-600 whitespace-pre-wrap mb-4">{result.confidentiality}</p>

          <p className="text-sm font-semibold text-slate-700 mb-1">기타 특약</p>
          {result.specialTerms.length === 0 ? (
            <p className="text-sm text-slate-400">없음</p>
          ) : (
            <ul className="list-disc list-inside text-sm text-slate-600 flex flex-col gap-1">
              {result.specialTerms.map((item, i) => (
                <li key={i}>{item}</li>
              ))}
            </ul>
          )}

          {/* 계약서 전문(개요~기타 특약)을 실제로 스크롤해 지나쳐야 도달하는 지점 — 여기가 뷰포트에
              들어오면 hasReadFullContract를 true로 바꿔, 서명 모달의 "내용을 확인했다" 체크박스를
              푼다. 전문을 안 읽고 이름만 입력해 서명하는 것을 막기 위함. */}
          <div ref={contractEndRef} aria-hidden className="h-px" />

          <div className="mt-8 border-t border-slate-200 pt-6 grid grid-cols-1 sm:grid-cols-2 gap-6">
            <div>
              <p className="text-sm font-semibold text-slate-700 mb-2">공급자 (갑)</p>
              <p className="text-sm text-slate-600">{doc.supplier.companyName}</p>
              {(doc.supplier.ceoName || doc.supplier.sealImageUrl) && (
                <p className="text-sm text-slate-600 flex items-center">
                  {doc.supplier.ceoName && <span>대표 {doc.supplier.ceoName}</span>}
                  {doc.supplier.sealImageUrl && (
                    // eslint-disable-next-line @next/next/no-img-element -- 업로드된 임의 스토리지 URL이라 next/image 대상이 아님. 투명 배경 도장이라 이름 끝 글자에 살짝 겹치도록 배치(실제 종이 계약서의 날인 방식 재현).
                    <img
                      src={doc.supplier.sealImageUrl}
                      alt="공급자 도장/서명"
                      className="h-10 w-10 object-contain -ml-2"
                    />
                  )}
                </p>
              )}
              {doc.supplier.businessNumber && (
                <p className="text-sm text-slate-500">사업자번호 {doc.supplier.businessNumber}</p>
              )}
              {doc.supplier.address && <p className="text-sm text-slate-500">{doc.supplier.address}</p>}
            </div>

            <div>
              <p className="text-sm font-semibold text-slate-700 mb-2">의뢰자 (을)</p>
              <p className="text-sm text-slate-600">{doc.client.companyName || companyName}</p>
              {/* 공급자 쪽 "대표 {이름}" 줄에 도장이 나란히 붙는 것과 동일하게, 대표자명 옆에
                  서명 버튼(미서명) 또는 서명 이미지(서명 완료)를 같은 줄에 배치한다. */}
              <p className="text-sm text-slate-600 flex items-center gap-2">
                {doc.client.ceoName && <span>대표 {doc.client.ceoName}</span>}
                {contract.clientSignature ? (
                  // eslint-disable-next-line @next/next/no-img-element -- data URL(캔버스 서명)이라 next/image 대상이 아님
                  <img
                    src={contract.clientSignature.imageDataUrl}
                    alt={`${contract.clientSignature.signerName} 서명`}
                    className="h-8 w-16 object-contain"
                  />
                ) : (
                  <button
                    type="button"
                    onClick={openSignatureModal}
                    className="print:hidden rounded bg-primary px-2 py-1 text-xs font-semibold text-white transition-colors hover:bg-primary-dark"
                  >
                    서명하기
                  </button>
                )}
              </p>
              {doc.client.contactName && <p className="text-sm text-slate-600">담당 {doc.client.contactName}</p>}
              {doc.client.businessNumber && (
                <p className="text-sm text-slate-500">사업자번호 {doc.client.businessNumber}</p>
              )}
              {doc.client.phone && <p className="text-sm text-slate-500">{doc.client.phone}</p>}
              {doc.client.address && <p className="text-sm text-slate-500">{doc.client.address}</p>}

              {contract.clientSignature ? (
                <div className="mt-1 flex flex-col gap-1">
                  <p className="text-xs text-slate-500">
                    {contract.clientSignature.signerName} ·{" "}
                    {new Date(contract.clientSignature.signedAt).toLocaleString()} 서명 완료
                  </p>
                  <button
                    type="button"
                    onClick={openSignatureModal}
                    className="print:hidden self-start text-xs text-primary underline hover:text-primary-dark"
                  >
                    서명 다시 하기
                  </button>
                </div>
              ) : (
                <p className="print:hidden mt-2 rounded bg-amber-50 px-2 py-1.5 text-xs font-medium text-amber-700">
                  ⚠ 아직 서명이 완료되지 않았습니다. 계약을 확정하려면 서명해주세요.
                </p>
              )}
            </div>
          </div>
        </Card>

        {/* 이 이미지 기반 서명은 공인전자서명이 아닙니다 — 당사자 간 확인 용도로만 사용하세요. */}
        <SignatureModal
          open={isSignatureModalOpen}
          onClose={() => setIsSignatureModalOpen(false)}
          title={contract.clientSignature ? "서명 다시 하기" : "전자서명"}
        >
          <p className="text-xs text-slate-500 mb-4">
            아래에 서명을 그린 뒤 이름을 입력하고 제출해주세요. (공인전자서명이 아닌 서명 이미지 확인 방식입니다)
          </p>

          <label className="block text-xs text-slate-500 mb-1">서명자 이름</label>
          <input
            type="text"
            value={signerName}
            onChange={(e) => setSignerName(e.target.value)}
            placeholder="이름을 입력하세요"
            className="mb-4 w-full rounded border border-slate-300 px-3 py-2 text-sm outline-none focus:border-primary"
          />

          {otpPhase !== "skipped" && otpPhase !== "verified" && (
            <div className="mb-4 rounded border border-slate-200 p-3">
              <label className="block text-xs text-slate-500 mb-1">휴대폰 본인확인</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={signerPhone}
                  onChange={(e) => setSignerPhone(e.target.value)}
                  placeholder="010-1234-5678"
                  disabled={otpPhase === "sent"}
                  className="w-full rounded border border-slate-300 px-3 py-2 text-sm outline-none focus:border-primary disabled:bg-slate-50 disabled:text-slate-400"
                />
                <button
                  type="button"
                  onClick={handleSendOtp}
                  disabled={!signerPhone.trim() || isSendingOtp}
                  className="shrink-0 whitespace-nowrap rounded border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-600 transition-colors hover:border-slate-400 disabled:opacity-50"
                >
                  {isSendingOtp ? "발송 중..." : otpPhase === "sent" ? "재발송" : "인증번호 받기"}
                </button>
              </div>

              {otpPhase === "sent" && (
                <div className="mt-2 flex gap-2">
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                    placeholder="인증번호 6자리"
                    className="w-full rounded border border-slate-300 px-3 py-2 text-sm tracking-widest outline-none focus:border-primary"
                  />
                  <button
                    type="button"
                    onClick={handleVerifyOtp}
                    disabled={!otpCode.trim() || isVerifyingOtp}
                    className="shrink-0 rounded bg-primary px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-primary-dark disabled:opacity-50"
                  >
                    {isVerifyingOtp ? "확인 중..." : "인증하기"}
                  </button>
                </div>
              )}
              {otpError && <p className="mt-2 text-xs text-red-600">{otpError}</p>}
            </div>
          )}
          {otpPhase === "verified" && (
            <p className="mb-4 text-xs font-medium text-emerald-600">✓ 휴대폰 본인확인이 완료되었습니다.</p>
          )}

          <SignaturePad onChange={setSignatureDataUrl} width={440} />

          <label
            className={`mt-4 flex items-start gap-2 text-xs ${hasReadFullContract ? "text-slate-600" : "text-slate-400"}`}
          >
            <input
              type="checkbox"
              checked={agreeRead}
              disabled={!hasReadFullContract}
              onChange={(e) => setAgreeRead(e.target.checked)}
              className="mt-0.5"
            />
            계약서 전문을 확인하였으며, 기재된 정보가 정확함을 확인합니다.
          </label>
          {!hasReadFullContract && (
            <p className="mt-1 text-xs text-amber-600">↑ 계약서 내용을 끝까지 스크롤해주세요.</p>
          )}

          <label className="mt-2 flex items-start gap-2 text-xs text-slate-600">
            <input
              type="checkbox"
              checked={agreeESign}
              onChange={(e) => setAgreeESign(e.target.checked)}
              className="mt-0.5"
            />
            전자서명에 동의합니다. 본 전자서명은 자필 서명과 동일한 효력을 가집니다.
          </label>

          <button
            type="button"
            onClick={handleSubmitSignature}
            disabled={
              !signatureDataUrl ||
              !signerName.trim() ||
              !agreeRead ||
              !agreeESign ||
              !(otpPhase === "verified" || otpPhase === "skipped") ||
              isSubmittingSignature
            }
            className="mt-4 rounded bg-primary px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-primary-dark disabled:opacity-50"
          >
            {isSubmittingSignature ? "제출 중..." : "서명 제출"}
          </button>

          {signatureError && <p className="mt-3 text-sm text-red-600">{signatureError}</p>}
        </SignatureModal>
      </Container>
    </Section>
  );
}
