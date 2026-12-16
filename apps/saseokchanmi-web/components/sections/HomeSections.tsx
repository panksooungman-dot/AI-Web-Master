import { Fragment } from "react";
import Link from "next/link";
import Image from "next/image";
import { Container } from "@cnbiz/layout-primitives";
import { Card, LinkButton } from "@cnbiz/ui";
import {
  CUSTOMER_REVIEWS,
  NEARBY_AREAS,
  OCCASIONS,
  MENU_ORDER_NOTE,
  SEATING_OPTIONS,
  SIGNATURE_MENU,
  TOUR_DATE_COURSE_INTRO,
  TOUR_SPOTS,
  type MenuItem,
} from "@/lib/content";
import { ADDRESS, CONTACT, RESERVATION_HREF, SITE_TAGLINE } from "@/lib/site-config";
import { naverMapUrl } from "@/lib/links";
import { HeroSlides, type HeroSlide } from "@/components/sections/HeroSlides";
import { LocationMap } from "@/components/ui/LocationMap";
import { PhotoPlaceholder } from "@/components/ui/PhotoPlaceholder";
import { ReviewCard } from "@/components/ui/ReviewCard";
import { ScrollRow } from "@/components/ui/ScrollRow";
import { StarRating } from "@/components/ui/StarRating";
import { TodoBadge } from "@/components/ui/TodoBadge";

const LABEL = "text-sm font-semibold tracking-widest uppercase text-primary";
const H2 = "text-3xl font-bold leading-tight text-foreground sm:text-4xl";
const BODY = "text-base leading-relaxed text-muted";

/** 최대 인원 숫자만 뽑는다("최소 2명 ~ 최대 130명" → "130"). SEATING_OPTIONS가 바뀌면 배너 문구도 함께 바뀐다. */
function maxPeople(labelStartsWith: string): string | null {
  const opt = SEATING_OPTIONS.find((o) => o.label.startsWith(labelStartsWith));
  return opt?.capacity.match(/최대\s*(\d+)\s*명/)?.[1] ?? null;
}

/** 배너 사진 슬라이드(좌우로 넘어간다). 첫 장이 가장 먼저 보이고 나머지는 필요할 때 불러온다. */
const HERO_SLIDES: readonly HeroSlide[] = [
  { src: "/images/food/table-spread.jpg", alt: "솥밥과 제육볶음, 생선구이, 정갈한 반찬이 한 상 가득 차려진 사색찬미한정식 상차림", caption: "정갈하게 차려낸 한 상", position: "28% center" },
  { src: "/images/food/topping.jpg", alt: "갓 지은 솥밥 위에 나물을 올리는 모습", caption: "갓 지은 솥밥 위에 나물을 올리는 순간", position: "55% center" },
  { src: "/images/food/plating.jpg", alt: "구운 생선을 접시에 정성껏 올려 내는 손길", caption: "정성을 다해 한 상을 완성하는 손길", position: "35% center" },
  { src: "/images/space/hall.jpg", alt: "단체 손님이 앉을 수 있는 사색찬미한정식 홀", caption: "상견례·가족 모임을 위한 넓은 홀", position: "40% center" },
];

/**
 * 01 HERO — 한 상 차림 사진을 배너 전체에 깔고 어두운 막을 덮어 글씨가 잘 읽히게 한다.
 * 제목(h1)은 그림이 아니라 글자로 둔다(검색·AI가 읽는 부분). 사진 아래 한 줄로 모임 강점(좌석·주차)을 알린다.
 * 주차 문구는 CONTACT.parkingInfo와 같은 내용(무료, 대형버스 4대)을 짧게 줄인 것이다.
 */
export function HeroSection() {
  const group = maxPeople("단체석");
  const room = maxPeople("프라이빗 룸");
  const facts = [group ? `단체석 최대 ${group}명` : null, room ? `프라이빗 룸 최대 ${room}명` : null, "주차 무료, 대형버스 4대"].filter(Boolean);

  return (
    <section id="home-top" className="relative isolate overflow-hidden bg-foreground">
      <HeroSlides slides={HERO_SLIDES} />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 z-10 bg-gradient-to-t from-foreground/90 via-foreground/65 to-foreground/35 sm:bg-gradient-to-r sm:from-foreground/85 sm:via-foreground/60 sm:to-foreground/15"
      />
      <Container className="pointer-events-none relative z-20 flex min-h-[560px] flex-col justify-end gap-5 pb-20 pt-16 text-left sm:min-h-[600px] sm:justify-center sm:py-24">
        <span className="text-sm font-semibold uppercase tracking-widest text-secondary">파주 광탄 · 한정식</span>
        <h1 className="max-w-2xl text-4xl font-bold leading-tight tracking-tight text-background sm:text-5xl lg:text-6xl">
          {SITE_TAGLINE}
        </h1>
        <p className="max-w-xl text-lg leading-relaxed text-secondary">
          갓 지은 솥밥과 정갈한 한 상, 좋은 사람과 함께하는 따뜻한 식사
        </p>
        <div className="pointer-events-auto flex flex-wrap items-center gap-3">
          <LinkButton href="/menu">메뉴 보기</LinkButton>
          <Link
            href={RESERVATION_HREF}
            className="inline-flex items-center justify-center rounded-lg border border-background px-6 py-3 text-sm font-semibold text-background transition-colors duration-200 hover:bg-background/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-background"
          >
            예약 문의
          </Link>
        </div>
        <p className="text-sm text-secondary">
          {facts.map((f, i) => (
            <Fragment key={f}>
              <span className="whitespace-nowrap">
                {f}
                {i < facts.length - 1 ? " ·" : ""}
              </span>{" "}
            </Fragment>
          ))}
        </p>
      </Container>
    </section>
  );
}

/** 02~05 통합 — 브랜드 소개부터 대표 메뉴 사진 스토리, 실제 메뉴 목록까지 하나의 흐름으로 구성.
 * 사진 5장(plating/stirfry/sotbap-open/table-spread/topping)은 이 섹션에서만 쓰고
 * 아래 다른 섹션에서는 재사용하지 않아 한 페이지 안에서 같은 사진이 중복되지 않는다. */
function StoryBlock({
  src,
  alt,
  eyebrow,
  title,
  body,
  reverse = false,
  badge,
  linkHref,
  linkLabel,
}: {
  src: string;
  alt: string;
  eyebrow: string;
  title: string;
  body: string;
  reverse?: boolean;
  badge?: string;
  linkHref?: string;
  linkLabel?: string;
}) {
  return (
    <div className="grid gap-8 lg:grid-cols-2 lg:items-center">
      <div
        className={`relative aspect-[16/10] overflow-hidden rounded-xl bg-secondary/40 ${
          reverse ? "order-1 lg:order-2" : ""
        }`}
      >
        <Image src={src} alt={alt} fill sizes="(min-width: 1024px) 50vw, 100vw" className="object-cover" />
      </div>
      <div className={reverse ? "order-2 lg:order-1" : undefined}>
        <span className={LABEL}>{eyebrow}</span>
        <h3 className="mt-3 text-2xl font-bold leading-tight text-foreground sm:text-3xl">{title}</h3>
        <p className={`${BODY} mt-3`}>{body}</p>
        {badge && <TodoBadge label={badge} className="mt-3" />}
        {linkHref && linkLabel && (
          <LinkButton href={linkHref} variant="secondary" className="mt-4">
            {linkLabel}
          </LinkButton>
        )}
      </div>
    </div>
  );
}

/**
 * 대표 메뉴 카드 — 매장주가 전달해준 메뉴판 포스터(사진 + 상호 + 가격 배지) 구성을 참고해
 * 텍스트 목록 대신 사진 카드로 보여준다. 2026-11-01 기준 SIGNATURE_MENU 7종 전부 그 포스터
 * 사진을 잘라낸 실제 이미지를 갖고 있다(lib/content.ts 참고). item.image가 비어있는 경우의
 * PhotoPlaceholder 대체 톤은 안전장치로 남겨둔다(사진 추가/교체가 늦어지는 항목 대비).
 */
function SignatureMenuCard({ item, index }: { item: MenuItem; index: number }) {
  const label = item.name ?? `대표 메뉴 ${index + 1}`;
  return (
    <div className="flex flex-col overflow-hidden rounded-2xl border border-secondary bg-white shadow-sm shadow-primary/5 transition-shadow hover:shadow-md">
      {/* 포스터에서 잘라낸 메뉴 사진은 가로형(실측 1.3~1.6:1)이라 정사각형 박스에 넣으면
          양옆이 많이 잘렸다. 실제 사진 비율에 가까운 4:3으로 맞춰 크롭을 줄임. */}
      <div className="relative aspect-[4/3] bg-secondary/40">
        {item.image ? (
          <Image
            src={item.image}
            alt={label}
            fill
            sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"
            className="object-cover"
          />
        ) : (
          <div className="flex h-full items-center justify-center text-center">
            <span className="px-4 text-sm font-medium text-muted">
              {label}
              <br />
              사진 준비중
            </span>
          </div>
        )}
        <span className="absolute left-3 top-3 rounded-full bg-foreground/80 px-3 py-1 text-xs font-semibold text-white">
          {item.minPeople === 1 ? "1인 주문 가능" : "2인 이상"}
        </span>
      </div>
      <div className="flex flex-1 flex-col gap-2 p-5">
        <p className="font-bold leading-snug text-foreground">{label}</p>
        {item.description && (
          <p className="line-clamp-2 flex-1 text-sm leading-relaxed text-muted">{item.description}</p>
        )}
        <div>
          {item.price ? (
            <span className="inline-flex rounded-full bg-primary px-4 py-1.5 text-sm font-bold text-white">
              {item.price}
            </span>
          ) : (
            <TodoBadge label={item.todo ?? "확인 필요"} />
          )}
        </div>
      </div>
    </div>
  );
}

export function SignatureStorySection() {
  return (
    <section id="home-menu" className="bg-background py-20 sm:py-24">
      <Container className="flex flex-col gap-16">
        <div className="text-center">
          <span className={LABEL}>Signature</span>
          <h2 className={`${H2} mt-3`}>사색찬미의 대표 한정식</h2>
          <p className={`${BODY} mx-auto mt-4 max-w-2xl`}>
            사색찬미한정식은 정갈함과 정성을 우선으로 한 상을 준비합니다. 좋은 사람과 나누는
            따뜻한 한 끼가 되도록, 재료를 매만지는 손끝부터 갓 지은 솥밥까지 정성껏 차립니다.
          </p>
        </div>

        <StoryBlock
          src="/images/food/plating.jpg"
          alt="정성을 다해 한 상을 완성하는 손길"
          eyebrow="Care"
          title="손끝으로 완성하는 정성"
          body="생선 한 마리, 반찬 하나까지 마지막 순간까지 정갈하게 매만져 상에 올립니다."
        />
        <StoryBlock
          reverse
          src="/images/food/stirfry.jpg"
          alt="철판에 매콤하게 볶아낸 제육볶음"
          eyebrow="Taste"
          title="깊은 손맛이 밴 구이·볶음"
          body="LA갈비, 제육, 명태 양념구이처럼 매콤달콤한 양념으로 구워내고 볶아낸 요리가 대표 메뉴의 중심입니다."
        />
        <StoryBlock
          src="/images/food/sotbap-open.jpg"
          alt="갓 지은 솥밥의 뚜껑을 여는 순간"
          eyebrow="Soul · 솥밥"
          title="갓 지은 솥밥, 사색찬미의 자부심"
          body="따뜻하게 지어낸 솥밥 한 그릇이 상의 중심에서 완성도를 더합니다. 밥을 드신 뒤에는 뜨거운 둥굴레차를 솥에 부어 보세요. 달궈진 솥에서 누룽지가 되고, 둥굴레차의 향이 더해져 한층 구수합니다."
        />
        <StoryBlock
          reverse
          src="/images/food/table-spread.jpg"
          alt="사색찬미의 한 상 전체"
          eyebrow="Food"
          title="이것이 사색찬미의 한 상입니다"
          body="솥밥, 생선, 고기, 정갈한 반찬까지 — 한 상 위에 담긴 구성 하나하나가 정성을 보여줍니다."
          linkHref="/food"
          linkLabel="음식 이야기 자세히 보기"
        />
        <StoryBlock
          src="/images/food/topping.jpg"
          alt="정성으로 마무리하는 밥 한 그릇"
          eyebrow="Finish"
          title="마지막까지 놓치지 않는 정갈함"
          body="정갈한 밑반찬 하나를 올리는 작은 손길까지, 사색찬미의 한 상은 그렇게 완성됩니다."
        />

        <div>
          <div className="text-center">
            <h3 className="text-xl font-bold text-foreground">대표 메뉴</h3>
            <p className="mx-auto mt-2 max-w-2xl text-sm text-muted">{MENU_ORDER_NOTE}</p>
          </div>
          <div className="mx-auto mt-8 grid max-w-5xl gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {SIGNATURE_MENU.map((item, index) => (
              <SignatureMenuCard key={index} item={item} index={index} />
            ))}
          </div>
          <div className="mt-8 text-center">
            <LinkButton href="/menu" variant="secondary">
              메뉴 상세 보기
            </LinkButton>
          </div>
        </div>
      </Container>
    </section>
  );
}

/** 홈 SPACE 요약 타일. 실제 사진이 있으면 표시하고, 없으면 자리표시자로 대체. */
function SpaceTile({ src, alt, caption, label }: { src?: string; alt: string; caption?: string; label: string }) {
  if (!src) return <PhotoPlaceholder label={label} aspect="square" />;
  return (
    <figure>
      <div className="relative aspect-square overflow-hidden rounded-xl">
        <Image src={src} alt={alt} fill sizes="(min-width: 640px) 33vw, 100vw" className="object-cover" />
      </div>
      {caption && <figcaption className="mt-3 text-sm font-medium text-foreground">{caption}</figcaption>}
    </figure>
  );
}

/** 06 SPACE — 매장·주차 (요약) */
export function SpaceTeaserSection() {
  return (
    <section id="home-space" className="bg-secondary/30 py-20 sm:py-24">
      <Container>
        <div className="text-center">
          <span className={LABEL}>Space</span>
          <h2 className={`${H2} mt-3`}>편안하게 머무를 수 있는 공간</h2>
        </div>
        <div className="mt-10 grid gap-4 sm:grid-cols-3">
          <SpaceTile
            label="외관"
            src="/images/space/exterior.jpg"
            alt="정갈한 간판 아래, 사색찬미의 첫인사"
            caption="정갈한 간판 아래, 사색찬미의 첫인사"
          />
          <SpaceTile
            label="홀·좌석"
            src="/images/space/hall.jpg"
            alt="넉넉한 공간에서 나누는 넉넉한 한 상"
            caption="넉넉한 공간에서 나누는 넉넉한 한 상"
          />
          <SpaceTile
            label="주차 공간"
            src="/images/space/parking.jpg"
            alt="여유롭게 세우고 편안하게 드시는 하루"
            caption="여유롭게 세우고 편안하게 드시는 하루"
          />
        </div>
        <div className="mt-8 text-center">
          <LinkButton href="/space" variant="secondary">
            매장·주차 자세히 보기
          </LinkButton>
        </div>
      </Container>
    </section>
  );
}

/** 07 OCCASION — 목적별 방문 */
export function OccasionTeaserSection() {
  return (
    <section id="home-occasion" className="bg-background py-20 sm:py-24">
      <Container>
        <div className="text-center">
          <span className={LABEL}>Occasion</span>
          <h2 className={`${H2} mt-3`}>이런 자리에 사색찬미를 추천합니다</h2>
        </div>
        <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {OCCASIONS.map((occasion) => (
            <Link key={occasion.slug} href={`/occasion#${occasion.slug}`}>
              <Card className="h-full transition-shadow hover:shadow-md">
                <p className="text-base font-bold text-foreground">{occasion.title}</p>
                <p className="mt-2 text-sm leading-relaxed text-muted">{occasion.description}</p>
              </Card>
            </Link>
          ))}
        </div>
      </Container>
    </section>
  );
}

/** 08 LOCAL — 광탄·파주 (요약) */
export function LocalSection() {
  return (
    <section id="home-local" className="bg-secondary/30 py-20 sm:py-24">
      <Container>
        <span className={LABEL}>Local</span>
        <h2 className={`${H2} mt-3`}>광탄, 사색찬미가 자리한 곳</h2>
        <p className={`${BODY} mt-4 max-w-2xl`}>
          사색찬미한정식은 파주 광탄에 자리하고 있습니다. {ADDRESS.full}, 인근 파주 생활권에서도
          편안하게 찾아오실 수 있습니다.
        </p>
        <div className="mt-6 flex flex-wrap gap-2">
          {NEARBY_AREAS.map((area) => (
            <span key={area} className="rounded-full bg-secondary/50 px-3 py-1 text-xs font-medium text-muted">
              {area}
            </span>
          ))}
        </div>
        <LinkButton href="/paju" variant="secondary" className="mt-6">
          광탄·파주 이야기 보기
        </LinkButton>
      </Container>
    </section>
  );
}

/** 09 TOUR — 파주 여행 */
export function TourSection() {
  return (
    <section id="home-tour" className="bg-background py-20 sm:py-24">
      <Container>
        <span className={LABEL}>Tour</span>
        <h2 className={`${H2} mt-3`}>파주 여행 중 만나는 맛있는 한 끼</h2>
        <p className={`${BODY} mt-4 max-w-2xl`}>{TOUR_DATE_COURSE_INTRO}</p>
        <ScrollRow wrapperClassName="mt-8" className="-mx-4 px-4 sm:mx-0 sm:px-0">
          {TOUR_SPOTS.map((spot) => (
            <Card key={spot.name} className="w-72 shrink-0 snap-start sm:w-80">
              <div className="flex items-baseline justify-between gap-2">
                <p className="text-lg font-bold text-foreground">{spot.name}</p>
                {spot.travelTime && (
                  <span className="whitespace-nowrap rounded-full bg-primary/10 px-3 py-1 text-sm font-semibold text-primary">
                    {spot.travelTime}
                  </span>
                )}
              </div>
              <p className="mt-3 text-base leading-relaxed text-muted">{spot.description}</p>
            </Card>
          ))}
        </ScrollRow>
      </Container>
    </section>
  );
}

/**
 * 10 REVIEW — 고객 후기 (요약)
 *
 * 2026-09-22 — 매장주가 네이버 스마트플레이스 "리뷰 관리" 화면의 실제 HTML을 전달해줘
 * CUSTOMER_REVIEWS(lib/content.ts)에 실제 후기 원문·닉네임·별점·사진을 반영했다(지어낸
 * 내용 없음). 전체 후기를 가로 스크롤로 보여주고, 상세 페이지는 /review로 안내.
 */
export function ReviewTeaserSection() {
  return (
    <section id="home-review" className="bg-secondary/30 py-20 sm:py-24">
      <Container className="text-center">
        <span className={LABEL}>Review</span>
        <h2 className={`${H2} mt-3`}>고객의 이야기</h2>
        <p className={`${BODY} mx-auto mt-4 max-w-xl`}>
          실제 방문객의 후기는 네이버 플레이스에서 확인하실 수 있습니다.
        </p>

        <div className="mx-auto mt-10 grid max-w-3xl gap-5 sm:grid-cols-3">
          {CONTACT.naverAverageRating != null && (
            <Card className="flex flex-col items-center justify-center gap-2 py-8">
              <p className="text-4xl font-bold text-foreground">
                {CONTACT.naverAverageRating.toFixed(1)}
              </p>
              <StarRating rating={CONTACT.naverAverageRating} className="flex gap-0.5" />
              <p className="text-xs text-muted">네이버 플레이스 평균 평점</p>
            </Card>
          )}

          <Card className="flex flex-col items-center justify-center gap-2 py-8">
            <span aria-hidden className="text-2xl">
              🧾
            </span>
            <p className="text-sm font-semibold text-foreground">영수증 인증 후기</p>
            <p className="text-xs leading-relaxed text-muted">
              실제 방문·결제가 확인된 손님만 남길 수 있는 후기입니다.
            </p>
          </Card>

          <a
            href={naverMapUrl()}
            target="_blank"
            rel="noreferrer"
            className="flex flex-col items-center justify-center gap-2 rounded-xl bg-primary py-8 text-white shadow-sm transition-shadow hover:shadow-md"
          >
            <span aria-hidden className="text-2xl">
              →
            </span>
            <p className="text-sm font-semibold">네이버에서 후기 전체보기</p>
          </a>
        </div>

        {CUSTOMER_REVIEWS.length > 0 && (
          <ScrollRow
            wrapperClassName="mt-10 text-left"
            className="-mx-4 px-4 sm:mx-0 sm:px-0"
            fadeFromClassName="from-secondary/30"
          >
            {CUSTOMER_REVIEWS.map((review) => (
              <ReviewCard key={review.author} review={review} className="w-72 shrink-0 snap-start sm:w-80" />
            ))}
          </ScrollRow>
        )}

        <div className="mt-8">
          <LinkButton href="/review" variant="secondary">
            후기 페이지 보기
          </LinkButton>
        </div>
      </Container>
    </section>
  );
}

/** 11 LOCATION — 오시는 길 (요약) */
export function LocationTeaserSection() {
  return (
    <section id="home-location" className="bg-background py-20 sm:py-24">
      <Container>
        <LocationMap className="aspect-[16/9] sm:aspect-[21/9]" />
        <div className="mt-8">
          <span className={LABEL}>Location</span>
          <h2 className={`${H2} mt-3`}>오시는 길</h2>
          <p className={`${BODY} mt-4`}>{ADDRESS.full}</p>
          <LinkButton href="/location" variant="secondary" className="mt-6">
            길찾기·주차 정보 보기
          </LinkButton>
        </div>
      </Container>
    </section>
  );
}

/** 12 FINAL CTA */
export function FinalCTASection() {
  return (
    <section id="home-reserve" className="bg-primary py-20 text-white sm:py-24">
      <Container className="flex flex-col items-center gap-6 text-center">
        <h2 className="text-3xl font-bold sm:text-4xl">
          오늘, 좋은 사람과 함께 따뜻한 한 끼 어떠세요?
        </h2>
        <div className="flex flex-wrap items-center justify-center gap-3">
          {CONTACT.naverBookingUrl && (
            <a
              href={CONTACT.naverBookingUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center justify-center rounded-lg bg-white px-6 py-3 text-sm font-semibold text-primary"
            >
              네이버 예약하기
            </a>
          )}
          <LinkButton href={RESERVATION_HREF} variant="secondary">
            예약 문의
          </LinkButton>
          <a
            href={naverMapUrl()}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center justify-center rounded-lg border border-white/60 px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-white/10"
          >
            길찾기
          </a>
        </div>
      </Container>
    </section>
  );
}
