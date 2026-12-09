"use client";

import { useCallback, useRef, useState } from "react";
import Image from "next/image";
import { cn } from "@cnbiz/utils";
import { MenuDetailModal } from "@/components/ui/MenuDetailModal";
import { TodoBadge } from "@/components/ui/TodoBadge";
import { MENU_ORDER_NOTE, type MenuItem } from "@/lib/content";

/**
 * 네이버플레이스 메뉴 탭(추천 메뉴/솥밥정식/추가메뉴)을 참고한 카테고리 필터.
 * 다만 "추천 메뉴"는 매장이 실제로 지정한 적이 없는 항목이라 지어내지 않고, 우리가 실제로
 * 가진 두 카테고리(솥밥정식·추가메뉴)에 "전체" 탭을 더한 3탭 구성으로 만든다.
 */
type TabKey = "all" | "signature" | "additional";

const TABS: { key: TabKey; label: string }[] = [
  { key: "all", label: "전체" },
  { key: "signature", label: "솥밥정식" },
  { key: "additional", label: "추가메뉴" },
];

type OpenHandler = (item: MenuItem, trigger: HTMLElement) => void;

function MenuRow({ item, index, fallbackLabel, onOpen }: { item: MenuItem; index: number; fallbackLabel: string; onOpen: OpenHandler }) {
  const label = item.name ?? `${fallbackLabel} ${index + 1}`;
  const image = item.image;
  const content = (
    <>
      {image && (
        <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-lg bg-secondary/40 sm:h-44 sm:w-44">
          {/* 원본(가로 800~1000px)을 화면 크기에 맞춰 선명하게 보여 준다. sizes는 위 칸 크기(80px, 640px 이상에서 176px)와 같아야 한다. */}
          <Image src={image} alt={`${label} 사진`} fill sizes="(min-width: 640px) 176px, 80px" quality={90} className="object-cover" />
        </div>
      )}
      <div className="min-w-0 flex-1">
        {item.name ? (
          <>
            <p className="break-keep text-[15px] font-semibold leading-snug text-foreground sm:text-xl">{item.name}</p>
            {item.price && (
              <p className="mt-1 flex flex-wrap items-baseline gap-x-2 text-sm font-semibold text-primary sm:mt-1.5 sm:text-base">
                <span className="whitespace-nowrap">{item.price}</span>
                {item.minPeople && (
                  <span className="whitespace-nowrap text-xs font-medium text-muted sm:text-sm">{item.minPeople === 1 ? "1인 주문 가능" : "2인 이상"}</span>
                )}
              </p>
            )}
          </>
        ) : (
          <TodoBadge label={item.todo ?? "확인 필요"} />
        )}
        {item.description && <p className="mt-1 line-clamp-2 break-keep text-[13px] leading-snug text-muted sm:mt-1.5 sm:line-clamp-none sm:truncate sm:text-[15px]">{item.description}</p>}
      </div>
    </>
  );

  // 이름이 아직 정해지지 않은 항목은 눌러서 볼 내용이 없으므로 그냥 보여 준다.
  if (!item.name) return <div className="flex items-center gap-3 px-3 py-3 sm:gap-6 sm:px-6 sm:py-5">{content}</div>;

  return (
    <button
      type="button"
      onClick={(e) => onOpen(item, e.currentTarget)}
      aria-label={`${label} 자세히 보기`}
      aria-haspopup="dialog"
      className="group flex w-full items-center gap-3 px-3 py-3 text-left sm:gap-6 sm:px-6 sm:py-5 transition-colors hover:bg-secondary/30 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
    >
      {content}
      <svg aria-hidden viewBox="0 0 24 24" className="h-4 w-4 shrink-0 text-muted sm:h-5 sm:w-5 transition-transform group-hover:translate-x-0.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M9 6l6 6-6 6" />
      </svg>
    </button>
  );
}

function MenuGroup({ title, note, items, fallbackLabel, onOpen }: {
  title: string;
  note?: string;
  items: MenuItem[];
  fallbackLabel: string;
  onOpen: OpenHandler;
}) {
  return (
    <div>
      <h2 className="text-2xl font-bold text-foreground">{title}</h2>
      {note && <p className="mt-2 text-sm leading-relaxed text-muted">{note}</p>}
      <div className="mt-6 divide-y divide-secondary overflow-hidden rounded-xl border border-secondary">
        {items.map((item, index) => (
          <MenuRow key={index} item={item} index={index} fallbackLabel={fallbackLabel} onOpen={onOpen} />
        ))}
      </div>
    </div>
  );
}

export function MenuTabs({
  signatureMenu,
  additionalMenu,
}: {
  signatureMenu: MenuItem[];
  additionalMenu: MenuItem[];
}) {
  const [activeTab, setActiveTab] = useState<TabKey>("all");
  const [selected, setSelected] = useState<MenuItem | null>(null);
  const triggerRef = useRef<HTMLElement | null>(null); // 팝업을 닫으면 포커스를 눌렀던 메뉴로 돌려 준다

  const openDetail = useCallback<OpenHandler>((item, trigger) => {
    triggerRef.current = trigger;
    setSelected(item);
  }, []);
  const closeDetail = useCallback(() => {
    setSelected(null);
    triggerRef.current?.focus();
  }, []);

  return (
    <div>
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="메뉴 카테고리">
        {TABS.map((tab) => {
          const isActive = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveTab(tab.key)}
              className={cn(
                "rounded-full border px-5 py-2 text-sm font-semibold transition-colors",
                isActive
                  ? "border-foreground bg-foreground text-white"
                  : "border-secondary bg-white text-muted hover:border-primary/40 hover:text-foreground",
              )}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      <div className="mt-8 space-y-16">
        {(activeTab === "all" || activeTab === "signature") && (
          <MenuGroup title="솥밥정식" note={MENU_ORDER_NOTE} items={signatureMenu} fallbackLabel="대표 메뉴" onOpen={openDetail} />
        )}
        {(activeTab === "all" || activeTab === "additional") && (
          <MenuGroup
            title="추가메뉴"
            note="세 분 이상 오셨거나 더 푸짐하게 즐기고 싶다면 추가메뉴로 넉넉하게 채워 보세요."
            items={additionalMenu}
            fallbackLabel="메뉴"
            onOpen={openDetail}
          />
        )}
      </div>

      {selected && <MenuDetailModal item={selected} onClose={closeDetail} />}
    </div>
  );
}
