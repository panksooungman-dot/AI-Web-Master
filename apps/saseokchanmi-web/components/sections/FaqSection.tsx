import { Container } from "@cnbiz/layout-primitives";
import { JsonLd } from "@/components/seo/JsonLd";
import type { FaqItem } from "@/lib/content";
import { faqJsonLd } from "@/lib/seo";

/** 질문-답변 형태의 본문. 화면에 그대로 보이는 내용과 FAQPage 구조화 데이터가 같은 항목에서 만들어진다. */
export function FaqSection({ items }: { items: FaqItem[] }) {
  return (
    <section className="bg-secondary/40 py-20" aria-labelledby="faq-title">
      <Container>
        <div className="mx-auto max-w-3xl">
          <h2 id="faq-title" className="text-2xl font-bold text-foreground sm:text-3xl">
            자주 묻는 질문
          </h2>
          <dl className="mt-8 space-y-6">
            {items.map((item) => (
              <div key={item.question}>
                <dt className="text-lg font-semibold text-foreground">{item.question}</dt>
                <dd className="mt-2 text-base leading-relaxed text-muted">{item.answer}</dd>
              </div>
            ))}
          </dl>
        </div>
      </Container>
      <JsonLd data={faqJsonLd(items)} />
    </section>
  );
}
