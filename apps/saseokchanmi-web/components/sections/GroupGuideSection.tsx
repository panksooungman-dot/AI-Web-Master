import { Container } from "@cnbiz/layout-primitives";
import { Card, LinkButton } from "@cnbiz/ui";
import { CONTACT, RESERVATION_HREF } from "@/lib/site-config";
import { SEATING_OPTIONS, TOUR_SPOTS } from "@/lib/content";

/**
 * 송년회·회사 모임·기도원·수련회 같은 단체 식사 안내.
 * 숫자·주차·영업시간은 SEATING_OPTIONS·CONTACT에서 그대로 가져와 다른 페이지와 같은 값을 쓴다.
 * 매장에서 확인되지 않은 약속(정해진 단체 코스, 사전 상 준비 등)은 적지 않는다.
 */
/**
 * 2026-12-18 매장주가 알려준 값: 마장호수 출렁다리 약 5.3km(차로 10~15분),
 * 오산리최자실기념금식기도원(파주시 조리읍) 약 8.3km(차로 15~20분). 시간은 TOUR_SPOTS와 같은 값을 쓰고 km만 여기에 둔다.
 */
const LAKE_DISTANCE = "약 5.3km";
const PRAYER_CENTER_DISTANCE = "약 8.3km(차로 15~20분)";

/** "차량 2분" → "차로 2분". 매장주가 확인한 값(TOUR_SPOTS)만 쓰고, 없거나 차량 기준이 아니면 null. */
function driveTime(name: string): string | null {
  const t = TOUR_SPOTS.find((s) => s.name === name)?.travelTime;
  return t?.startsWith("차량 ") ? `차로 ${t.slice(3)}` : null;
}

export function GroupGuideSection() {
  const arboretum = driveTime("벽초지수목원");
  const lake = driveTime("마장호수");
  const distance = [
    arboretum && `벽초지수목원은 ${arboretum}`,
    lake && `마장호수 출렁다리는 ${LAKE_DISTANCE}(${lake})`,
    `오산리기도원은 ${PRAYER_CENTER_DISTANCE}`,
  ]
    .filter(Boolean)
    .join(", ");
  const group = SEATING_OPTIONS.find((o) => o.label.includes("단체석"));
  const room = SEATING_OPTIONS.find((o) => o.label.includes("룸"));
  const items = [
    {
      q: "벽초지수목원·마장호수 나들이 길에 단체 점심으로 이용할 수 있나요?",
      a: `네. ${distance ? `${distance} 거리입니다. ` : ""}복지관·노인대학·동창회처럼 나들이 일정에 점심이 들어 있는 단체도 이용하실 수 있습니다. ${CONTACT.parkingInfo} 일정이 정해지면 미리 전화(${CONTACT.phone})로 문의해 주세요.`,
      wide: true,
    },
    {
      q: "몇 명까지 함께 식사할 수 있나요?",
      a: `${group ? `좌식 단체석은 ${group.capacity}` : "좌식 단체석"}, ${room ? `프라이빗 룸은 ${room.capacity}` : "프라이빗 룸"}까지 이용하실 수 있습니다. 인원과 일정에 맞는 상차림은 전화로 상담해 드립니다.`,
    },
    { q: "단체 차량은 주차할 수 있나요?", a: CONTACT.parkingInfo },
    {
      q: "아이와 함께 가도 되나요?",
      a: "네, 유아의자가 준비되어 있습니다.",
    },
    {
      q: "영업시간은 어떻게 되나요?",
      a: `${CONTACT.businessHours}이며 라스트오더는 ${CONTACT.lastOrder}입니다. 단체는 미리 전화(${CONTACT.phone})로 알려 주세요.`,
    },
  ];

  return (
    <section id="group-guide" className="scroll-mt-24 bg-secondary/40 py-20" aria-labelledby="group-guide-title">
      <Container>
        <div className="mx-auto max-w-3xl">
          <h2 id="group-guide-title" className="text-2xl font-bold text-foreground sm:text-3xl">
            송년회·단체·기도원 모임 식사 안내
          </h2>
          <p className="mt-4 text-base leading-relaxed text-muted">
            연말 송년회와 회사·교회 단체 모임, 그리고 오산리기도원·벽초지수목원·마장호수를 오가는 길의 단체 점심까지,
            파주 광탄면에서 넓은 자리와 주차가 편한 한정식집을 찾으신다면 사색찬미한정식을 이용해 보세요.
          </p>
          <div className="mt-8 grid gap-4 sm:grid-cols-2">
            {items.map((item) => (
              <Card key={item.q} className={item.wide ? "sm:col-span-2" : undefined}>
                <p className="text-base font-semibold text-foreground">{item.q}</p>
                <p className="mt-2 text-[15px] leading-relaxed text-muted">{item.a}</p>
              </Card>
            ))}
          </div>
          <LinkButton href={RESERVATION_HREF} className="mt-8">
            단체 예약 문의
          </LinkButton>
        </div>
      </Container>
    </section>
  );
}
