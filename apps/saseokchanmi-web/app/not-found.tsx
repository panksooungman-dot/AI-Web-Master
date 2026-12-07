import type { Metadata } from "next";
import { Container } from "@cnbiz/layout-primitives";
import { LinkButton } from "@cnbiz/ui";
import { PageHero } from "@/components/ui/PageHero";
import { CONTACT } from "@/lib/site-config";
import { telUrl } from "@/lib/links";

// 없는 주소로 들어왔을 때 보이는 화면. Next.js가 404 응답과 noindex를 자동으로 붙인다.
export const metadata: Metadata = { title: "페이지를 찾을 수 없습니다" };

export default function NotFound() {
  const phoneHref = telUrl();

  return (
    <>
      <PageHero
        eyebrow="404"
        title="찾으시는 페이지를 찾을 수 없어요"
        description="주소가 바뀌었거나 없어진 페이지일 수 있어요. 아래에서 원하시는 곳으로 이동해 주세요."
      />
      <section className="bg-background py-16 sm:py-20">
        <Container className="max-w-xl text-center">
          <div className="flex flex-col items-stretch gap-3 sm:flex-row sm:justify-center">
            <LinkButton href="/">홈으로 가기</LinkButton>
            <LinkButton href="/menu" variant="secondary">
              메뉴 보기
            </LinkButton>
            <LinkButton href="/location" variant="secondary">
              오시는 길
            </LinkButton>
          </div>
          {phoneHref ? (
            <p className="mt-8 text-sm leading-relaxed text-muted">
              궁금하신 점은 전화로 편하게 문의해 주세요.
              <br />
              <a href={phoneHref} className="mt-1 inline-block font-semibold text-primary">
                {CONTACT.phone}
              </a>
            </p>
          ) : null}
        </Container>
      </section>
    </>
  );
}
