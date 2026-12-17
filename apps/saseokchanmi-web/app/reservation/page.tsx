import type { Metadata } from "next";
import { Container } from "@cnbiz/layout-primitives";
import { PageHero } from "@/components/ui/PageHero";
import { CONTACT, OG_DEFAULTS, OG_IMAGE, PAGE_DESCRIPTIONS, seoKeywords } from "@/lib/site-config";
import { telUrl } from "@/lib/links";

const TITLE = "예약 안내";
const DESCRIPTION = PAGE_DESCRIPTIONS.reservation;

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  keywords: seoKeywords("core", "occasion"),
  alternates: { canonical: "/reservation" },
  openGraph: { ...OG_DEFAULTS, title: TITLE, description: DESCRIPTION, url: "/reservation", images: [OG_IMAGE] },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION, images: [OG_IMAGE.url] },
};

/**
 * 2026-09-21 — 자체 예약 문의 폼(입력→로컬 파일 저장)을 제거했다. 접수돼도 확인할 관리자
 * 화면이 없어 사장님이 놓칠 위험이 있었고, 실제 예약은 이미 네이버 예약(스마트플레이스
 * "식당형", 예약금·시간대 설정 지원)이 정식으로 처리하므로 별도 채널을 유지할 이유가
 * 없다고 판단(매장주 확인: 하루 방문자 최소 150명 이상으로 바빠서 별도 예약 관리를
 * 할 여력이 없음, 2026-09-22 수치 정정). 전화는 사장님이 이미 직접 받는 기존 채널이라
 * 그대로 안내만 한다.
 */
export default function ReservationPage() {
  const phoneHref = telUrl();

  return (
    <>
      <PageHero eyebrow="Reservation" title="예약 안내" description="네이버 예약 또는 전화로 예약해 주세요." />
      <section className="bg-background py-20">
        <Container className="max-w-xl space-y-6">
          {CONTACT.naverBookingUrl && (
            <div className="rounded-xl border border-primary/30 bg-secondary/30 p-6 text-center">
              <h2 className="font-semibold text-foreground">네이버 예약으로 바로 예약하기</h2>
              <p className="mt-2 text-sm leading-relaxed text-muted">
                원하시는 날짜와 시간을 바로 선택해 실시간으로 예약할 수 있습니다.
              </p>
              <a
                href={CONTACT.naverBookingUrl}
                target="_blank"
                rel="noreferrer"
                className="mt-4 inline-flex items-center justify-center rounded-lg bg-primary px-6 py-3 text-sm font-semibold text-white"
              >
                네이버 예약하기
              </a>
            </div>
          )}

          {phoneHref && (
            <div className="rounded-xl border border-secondary bg-secondary/10 p-6 text-center">
              <h2 className="font-semibold text-foreground">전화로 예약하기</h2>
              <p className="mt-2 text-sm leading-relaxed text-muted">
                단체·룸 예약 등 자세한 상담이 필요하시면 전화로 문의해 주세요.
              </p>
              <a
                href={phoneHref}
                className="mt-4 inline-flex items-center justify-center rounded-lg border border-primary px-6 py-3 text-sm font-semibold text-primary"
              >
                {CONTACT.phone}
              </a>
            </div>
          )}
        </Container>
      </section>
    </>
  );
}
