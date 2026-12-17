import type { Metadata } from "next";
import Image from "next/image";
import { Container } from "@cnbiz/layout-primitives";
import { PageHero } from "@/components/ui/PageHero";
import { OG_DEFAULTS, OG_IMAGE, PAGE_DESCRIPTIONS, seoKeywords } from "@/lib/site-config";

const TITLE = "사색찬미 이야기";
const DESCRIPTION = PAGE_DESCRIPTIONS.about;

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  keywords: seoKeywords("brand", "core"),
  alternates: { canonical: "/about" },
  openGraph: { ...OG_DEFAULTS, title: TITLE, description: DESCRIPTION, url: "/about", images: [OG_IMAGE] },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION, images: [OG_IMAGE.url] },
};

export default function AboutPage() {
  return (
    <>
      <PageHero
        eyebrow="About"
        title="사색찬미 이야기"
        description="한 상을 차리는 마음까지 담았습니다."
      />
      <section className="bg-background py-20">
        <Container className="grid gap-10 lg:grid-cols-2 lg:items-center">
          {/* exterior.jpg는 세로 사진(966x1288)이라 가로형 비율 박스에 넣으면 간판·출입구가
              잘려 보였다. 실제 사진 비율에 맞춰 세로형(3:4)으로 교체 — 모바일에서 특히 비중이
              컸던 크롭 문제. */}
          <div className="relative aspect-[3/4] overflow-hidden rounded-xl bg-secondary/40">
            <Image
              src="/images/space/exterior.jpg"
              alt="정갈한 간판 아래, 사색찬미의 첫인사"
              fill
              sizes="(min-width: 1024px) 50vw, 100vw"
              className="object-cover"
            />
          </div>
          <div className="space-y-4 text-base leading-relaxed text-muted">
            <div className="flex items-center gap-4">
              <Image
                src="/images/brand-emblem.png"
                alt="사색찬미 四色讚美 엠블럼"
                width={64}
                height={64}
                className="shrink-0"
              />
              <p className="text-sm font-medium text-foreground">
                四色讚美 <span className="text-muted">— 네 가지 빛깔로 정성을 찬미하다</span>
              </p>
            </div>
            <h2 className="text-2xl font-bold text-foreground">여섯 가지 가치로 차리는 한 상</h2>
            <p>
              사색찬미한정식은 정갈함, 따뜻함, 정성, 전통, 자연, 가족이라는 여섯 가지 가치를
              바탕으로 한 상을 준비합니다.
            </p>
            <p>
              과도한 장식보다 좋은 재료와 정직한 조리로 만든 음식 자체가 브랜드의 중심이라고
              믿습니다. 갓 지은 솥밥과 정갈한 반찬으로 채운 한 상이 좋은 사람과 나누는 따뜻한
              시간이 되기를 바랍니다.
            </p>
            <p>
              가족모임, 상견례, 생신, 단체모임 등 다양한 자리에서 편안하게 찾아주실 수 있는
              공간이 되고자 합니다.
            </p>
          </div>
        </Container>
      </section>
    </>
  );
}
