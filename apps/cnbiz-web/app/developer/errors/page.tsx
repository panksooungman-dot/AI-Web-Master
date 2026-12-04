"use client";

import { useEffect, useState } from "react";
import { Badge } from "@/components/developer/Badge";
import { Card } from "@/components/developer/Card";
import { PageHeader } from "@/components/developer/PageHeader";
import { LoadingText, StatusMessage } from "@/components/developer/StatusMessage";
import type { AuditAction, AuditEntry } from "@/lib/audit/log";

interface ErrorsResponse {
  entries: AuditEntry[];
}

const ACTION_LABELS: Record<AuditAction, string> = {
  "auth.login": "로그인",
  "auth.logout": "로그아웃",
  "marketplace.publish": "Marketplace Publish",
  "marketplace.install": "Marketplace Install",
  "marketplace.remove": "Marketplace Remove",
  "website.generate": "Website Generation",
  "ai.task": "AI Task",
  "build.run": "Build",
  "design.generate": "Design Plan",
  "design.storyboard.generate": "Storyboard",
  "design.storyboard.share.create": "Storyboard 공유 링크 생성",
  "design.storyboard.share.respond": "Storyboard 공유 응답(의뢰자)",
  "website.preview.share.create": "실제 화면 공유 링크 생성",
  "website.preview.share.respond": "실제 화면 공유 응답(의뢰자)",
  "design.wireframe.generate": "Wireframe",
  "design.wireframe.edit": "Wireframe 편집",
  "design.prototype.generate": "Prototype",
  "design.claude.generate": "Claude Design",
  "design.review.create": "Review 생성",
  "design.review.comment": "Review 댓글",
  "design.review.approve": "Review 승인",
  "design.review.reject": "Review 반려",
  "design.review.revision": "Review 수정요청",
  "design.figma.import": "Figma Import",
  "design.figma.export": "Figma Export",
  "design.sync.start": "Sync 시작",
  "design.sync.complete": "Sync 완료",
  "design.sync.rollback": "Sync 롤백",
  "design.sync.conflict": "Sync 충돌",
  "design.website.build": "Website Builder 연동",
  "deployment.github.create_repo": "GitHub 저장소 생성",
  "deployment.git.commit_push": "Git Commit/Push",
  "deployment.vercel.create_project": "Vercel Project 생성",
  "deployment.vercel.disable_protection": "Vercel Deployment Protection 해제",
  "deployment.vercel.link_repo": "Vercel-GitHub 연결",
  "deployment.vercel.deploy": "Vercel 배포",
  "deployment.vercel.promote": "운영 배포 확정",
  "deployment.pipeline.success": "배포 파이프라인 성공",
  "deployment.pipeline.failed": "배포 파이프라인 실패",
  "deployment.pipeline.rollback": "배포 파이프라인 롤백",
  "deployment.cleanup.github_repo": "이전 버전 저장소 정리",
  "deployment.cleanup.vercel_project": "이전 버전 Vercel 프로젝트 정리",
  "workspace.autoprovision": "Project Workspace 자동 생성",
  "deployment.notify_customer": "고객 URL 전달",
  "estimate.generate": "기술 견적서 생성",
  "specification.generate": "기능 명세서 생성",
  "timeline.generate": "프로젝트 일정 생성",
  "contract.generate": "계약서 생성",
  "proposal.generate": "제안서 생성",
  "launchRequest.generate": "정보 요청서 생성",
  "inquiry.notify_admin": "의뢰 접수 알림 이메일",
  "inquiry.notify_admin_slack": "의뢰 접수 알림 Slack",
  "inquiry.notify_admin_solapi": "의뢰 접수 알림 SOLAPI",
  "inquiry.upload_failed": "첨부파일 업로드 실패",
  "document.share_customer": "의뢰자 문서 공유 SMS",
  "customer.login": "고객 포털 로그인",
  "customer.view_document": "고객 포털 문서 조회",
  "inquiry.update": "의뢰 정보 수정",
  "inquiry.split_client": "고객사 연결 재설정",
  "inquiry.delete": "의뢰 삭제",
  "inquiry.analyze": "AI 재분석",
  "estimate.client_decision": "견적서 수락/거절",
  "estimate.client_message": "견적서 메시지",
  "contract.client_signature": "계약서 서명",
  "contract.signature_invalidated": "계약서 서명 무효화",
  "client.update": "고객사 정보 수정",
  "client.delete": "고객사 삭제",
  "estimate.delete": "견적서 삭제",
  "specification.delete": "기능 명세서 삭제",
  "timeline.delete": "프로젝트 일정 삭제",
  "contract.delete": "계약서 삭제",
  "proposal.delete": "제안서 삭제",
  "launchRequest.delete": "정보 요청서 삭제",
  "design.plan.delete": "Design Plan 삭제",
  "design.storyboard.delete": "Storyboard 삭제",
  "design.wireframe.delete": "Wireframe 삭제",
  "design.prototype.delete": "Prototype 삭제",
  "design.claude.delete": "Claude Design 삭제",
  "design.review.delete": "Review 삭제",
  "design.sync.delete": "Sync 삭제",
  "design.website.delete": "Website Build 삭제",
};

/**
 * 요구사항 — 중앙 Error Report 페이지. Audit Log(lib/audit/log.ts)에서 success:false인 항목만
 * 모아 보여준다 — 새 저장소를 추가하지 않고 기존 Audit Log를 그대로 재사용한다.
 */
export default function ErrorsPage() {
  const [entries, setEntries] = useState<AuditEntry[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = () => {
    setIsLoading(true);
    setLoadError(null);

    fetch("/api/errors")
      .then((res) => res.json())
      .then((json: ErrorsResponse) => setEntries(json.entries ?? []))
      .catch(() => setLoadError("Error Report를 불러오지 못했습니다."))
      .finally(() => setIsLoading(false));
  };

  useEffect(() => {
    queueMicrotask(load);
  }, []);

  return (
    <div>
      <PageHeader
        icon="🚨"
        title="Error Report"
        description="로그인·Marketplace·Website 생성·AI Task·Build 중 실패한 이력만 모아 보여줍니다(Audit Log 기반)."
        help={[
          "별도 저장소 없이 Audit Log에서 실패(success:false) 항목만 걸러서 보여주는 화면입니다.",
        ]}
        actions={
          <button
            onClick={load}
            className="rounded bg-gray-700 hover:bg-gray-600 px-4 py-2 text-sm transition-colors"
          >
            Refresh
          </button>
        }
      />

      {isLoading ? (
        <LoadingText />
      ) : loadError ? (
        <StatusMessage tone="error">{loadError}</StatusMessage>
      ) : entries.length === 0 ? (
        <p className="text-gray-500">기록된 오류가 없습니다.</p>
      ) : (
        <div className="flex flex-col gap-3">
          {entries.map((entry) => (
            <Card key={entry.id} className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center gap-3">
                <span className="font-mono text-xs text-gray-500">
                  {new Date(entry.timestamp).toLocaleString()}
                </span>

                <Badge tone="danger">{ACTION_LABELS[entry.action]}</Badge>

                <span className="text-xs text-gray-400 truncate max-w-[12rem]">{entry.actor ?? "-"}</span>
              </div>

              <p className="text-sm text-red-300 break-words">{entry.detail}</p>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
