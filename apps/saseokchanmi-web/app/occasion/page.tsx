import type { Metadata } from "next";
import { Container } from "@cnbiz/layout-primitives";
import { Card, LinkButton } from "@cnbiz/ui";
import { PageHero } from "@/components/ui/PageHero";
import { FaqSection } from "@/components/sections/FaqSection";
import { GroupGuideSection } from "@/components/sections/GroupGuideSection";
import { buildFaq, OCCASIONS } from "@/lib/content";
import { OG_DEFAULTS, OG_IMAGE, PAGE_DESCRIPTIONS, RESERVATION_HREF, seoKeywords } from "@/lib/site-config";

const TITLE = "모임 안내";
const DESCRIPTION = PAGE_DESCRIPTIONS.occasion;

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  keywords: seoKeywords("occasion"),
  alternates: { canonical: "/occasion" },
  openGraph: { ...OG_DEFAULTS, title: TITLE, description: DESCRIPTION, url: "/occasion", images: [OG_IMAGE] },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION, images: [OG_IMAGE.url] },
};

export default function OccasionPage() {
  return (
    <>
      <PageHero eyebrow="Occasion" title="이런 자리에 사색찬미를 추천합니다" />
      <section className="bg-background py-20">
        <Container className="space-y-6">
          {OCCASIONS.map((occasion) => (
            <Card key={occasion.slug} id={occasion.slug} className="scroll-mt-24">
              <p className="text-xl font-bold text-foreground">{occasion.title}</p>
              <p className="mt-2 text-base leading-relaxed text-muted">{occasion.description}</p>
              <LinkButton href={RESERVATION_HREF} variant="secondary" className="mt-4">
                이 모임으로 예약 문의
              </LinkButton>
            </Card>
          ))}
        </Container>
      </section>
      <GroupGuideSection />
      <FaqSection items={buildFaq()} />
    </>
  );
}
