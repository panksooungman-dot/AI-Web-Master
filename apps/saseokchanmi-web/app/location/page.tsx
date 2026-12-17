import type { Metadata } from "next";
import Link from "next/link";
import { Container } from "@cnbiz/layout-primitives";
import { PageHero } from "@/components/ui/PageHero";
import { LocationMap } from "@/components/ui/LocationMap";
import { TodoBadge } from "@/components/ui/TodoBadge";
import { ADDRESS, BLOG_URL, CONTACT, formatInfoDate, INFO_CHECKED_AT, OG_DEFAULTS, OG_IMAGE, PAGE_DESCRIPTIONS, PAYMENT_METHODS, RESERVATION_HREF, seoKeywords } from "@/lib/site-config";
import { CopyAddressButton } from "@/components/ui/CopyAddressButton";
import { kakaoMapUrl, naverMapUrl, telUrl, tmapUrl } from "@/lib/links";

const TITLE = "오시는 길";
const DESCRIPTION = PAGE_DESCRIPTIONS.location;

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  keywords: seoKeywords("core"),
  alternates: { canonical: "/location" },
  openGraph: { ...OG_DEFAULTS, title: TITLE, description: DESCRIPTION, url: "/location", images: [OG_IMAGE] },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION, images: [OG_IMAGE.url] },
};

function InfoRow({ label, value, todo }: { label: string; value: string | null; todo?: string }) {
  return (
    <div className="flex flex-col gap-1 border-b border-secondary py-4 sm:flex-row sm:items-center sm:justify-between">
      <span className="text-sm font-semibold text-foreground">{label}</span>
      {value ? <span className="text-sm text-muted">{value}</span> : <TodoBadge label={todo ?? "확인 필요"} />}
    </div>
  );
}

export default function LocationPage() {
  const phoneHref = telUrl();

  return (
    <>
      <PageHero eyebrow="Location" title="오시는 길" description={ADDRESS.full} />
      <section className="bg-background py-20">
        <Container className="grid gap-10 lg:grid-cols-2 lg:items-start">
          <LocationMap />

          <div>
            <InfoRow label="주소" value={ADDRESS.full} />
            <InfoRow label="전화" value={CONTACT.phone} todo="전화번호 확인 필요" />
            <InfoRow label="영업시간" value={CONTACT.businessHours} todo="영업시간 확인 필요" />
            <InfoRow label="라스트오더" value={CONTACT.lastOrder} todo="라스트오더 확인 필요" />
            <InfoRow label="휴무일" value={CONTACT.closedDays} todo="휴무일 확인 필요" />
            <InfoRow label="주차" value={CONTACT.parkingInfo} todo="주차 조건 확인 필요" />
            <InfoRow label="결제수단" value={PAYMENT_METHODS.join(", ")} />

            <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {phoneHref && (
                <a
                  href={phoneHref}
                  className="inline-flex items-center justify-center rounded-lg bg-primary px-4 py-3 text-center text-sm font-semibold text-white"
                >
                  전화 걸기
                </a>
              )}
              <a
                href={naverMapUrl()}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center justify-center rounded-lg border border-secondary px-4 py-3 text-center text-sm font-semibold text-primary"
              >
                {CONTACT.naverPlaceUrl ? "네이버플레이스" : "길찾기"}
              </a>
              <a
                href={BLOG_URL}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center justify-center rounded-lg border border-secondary px-4 py-3 text-center text-sm font-semibold text-primary"
              >
                네이버 블로그
              </a>
              <Link
                href={RESERVATION_HREF}
                className="inline-flex items-center justify-center rounded-lg border border-secondary px-4 py-3 text-center text-sm font-semibold text-primary"
              >
                예약 문의
              </Link>
            </div>
          </div>
        </Container>
      </section>

      <section id="directions" aria-labelledby="directions-title" className="bg-secondary/30 py-16">
        <Container>
          <h2 id="directions-title" className="text-2xl font-bold text-foreground sm:text-3xl">
            길찾기
          </h2>
          <p className="mt-3 text-muted">쓰시는 지도 앱을 골라 누르면 도착지가 사색찬미한정식으로 입력된 채 열립니다.</p>
          <p className="mt-1 text-sm font-semibold text-foreground">{ADDRESS.full}</p>

          <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <a
              href={naverMapUrl()}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center justify-center rounded-lg bg-primary px-4 py-3 text-center text-sm font-semibold text-white"
            >
              네이버 지도
            </a>
            <a
              href={kakaoMapUrl()}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center justify-center rounded-lg border border-primary bg-white px-4 py-3 text-center text-sm font-semibold text-primary"
            >
              카카오맵
            </a>
            <a
              href={tmapUrl()}
              className="inline-flex items-center justify-center rounded-lg border border-primary bg-white px-4 py-3 text-center text-sm font-semibold text-primary sm:hidden"
            >
              티맵(휴대폰)
            </a>
            <div className="flex flex-wrap items-center gap-2">
              <CopyAddressButton
                address={ADDRESS.full}
                className="inline-flex flex-1 items-center justify-center rounded-lg border border-secondary bg-white px-4 py-3 text-center text-sm font-semibold text-primary"
              />
            </div>
            {phoneHref && (
              <a
                href={phoneHref}
                className="inline-flex items-center justify-center rounded-lg border border-secondary bg-white px-4 py-3 text-center text-sm font-semibold text-primary"
              >
                도착했는데 못 찾겠어요 · 전화
              </a>
            )}
          </div>

          <p className="mt-5 text-sm text-muted">
            <span className="font-semibold text-foreground">차로 오시는 분께</span> · {CONTACT.parkingInfo}
          </p>
          <p className="mt-2 text-xs text-muted">
            영업시간과 주차 안내는 <time dateTime={INFO_CHECKED_AT}>{formatInfoDate(INFO_CHECKED_AT)}</time> 기준입니다.
          </p>
        </Container>
      </section>
    </>
  );
}
