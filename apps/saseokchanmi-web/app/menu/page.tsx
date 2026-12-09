import type { Metadata } from "next";
import { Container } from "@cnbiz/layout-primitives";
import { LinkButton } from "@cnbiz/ui";
import { MenuTabs } from "@/components/ui/MenuTabs";
import { JsonLd } from "@/components/seo/JsonLd";
import { PageHero } from "@/components/ui/PageHero";
import { menuJsonLd } from "@/lib/seo";
import { ADDITIONAL_MENU, MENU_ORDER_NOTE, SIGNATURE_MENU } from "@/lib/content";
import { OG_DEFAULTS, OG_IMAGE, PAGE_DESCRIPTIONS, RESERVATION_HREF, seoKeywords } from "@/lib/site-config";

const TITLE = "한정식 메뉴";
const DESCRIPTION = PAGE_DESCRIPTIONS.menu;

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  keywords: seoKeywords("core", "menu"),
  alternates: { canonical: "/menu" },
  openGraph: { ...OG_DEFAULTS, title: TITLE, description: DESCRIPTION, url: "/menu", images: [OG_IMAGE] },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION, images: [OG_IMAGE.url] },
};

export default function MenuPage() {
  return (
    <>
      <JsonLd data={menuJsonLd()} />
      <PageHero
        eyebrow="Menu"
        title="사색찬미의 대표 한정식"
        description={`정갈한 한상, 건강한 맛. ${MENU_ORDER_NOTE}`}
      />
      <section className="bg-background py-20">
        <Container>
          <div className="mx-auto max-w-3xl lg:max-w-5xl">
            <MenuTabs signatureMenu={SIGNATURE_MENU} additionalMenu={ADDITIONAL_MENU} />

          </div>

          <div className="mt-8 text-center">
            <LinkButton href={RESERVATION_HREF}>예약 문의하기</LinkButton>
          </div>
        </Container>
      </section>
    </>
  );
}
