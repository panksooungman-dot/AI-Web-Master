"use client";

import { useCallback, useRef, useState } from "react";
import Image from "next/image";
import { cn } from "@cnbiz/utils";
import { ImageLightbox } from "@/components/ui/ImageLightbox";
import { TodoBadge } from "@/components/ui/TodoBadge";
import { MENU_ORDER_NOTE, type MenuItem } from "@/lib/content";

/**
 * 네이버플레이스 메뉴 탭(추천 메뉴/솥밥정식/추가메뉴)을 참고한 카테고리 필터.
 * 다만 "추천 메뉴"는 매장이 실제로 지정한 적이 없는 항목이라 지어내지 않고, 우리가 실제로
 * 가진 두 카테고리(솥밥정식·추가메뉴)에 "전체" 탭을 더한 3탭 구성으로 만든다.
 */
type TabKey = "all" | "signature" | "additional" | "drink";

const TABS: { key: TabKey; label: string }[] = [
  { key: "all", label: "전체" },
  { key: "signature", label: "솥밥정식" },
  { key: "additional", label: "추가메뉴" },
  { key: "drink", label: "주류·음료" },
];

type ZoomHandler = (src: string, label: string, trigger: HTMLElement) => void;

function MenuRow({ item, index, fallbackLabel, onZoom }: { item: MenuItem; index: number; fallbackLabel: string; onZoom: ZoomHandler }) {
  const label = item.name ?? `${fallbackLabel} ${index + 1}`;
  const image = item.image;
  return (
    <div className="flex items-center gap-4 px-5 py-4">
      {image && (
        <button
          type="button"
          onClick={(e) => onZoom(image, label, e.currentTarget)}
          aria-label={`${label} 사진 크게 보기`}
          className="group relative h-28 w-28 shrink-0 cursor-zoom-in overflow-hidden rounded-lg bg-secondary/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:h-36 sm:w-36"
        >
          {/* 원본(가로 800~1000px)을 화면 크기에 맞춰 선명하게 보여 준다. sizes는 위 칸 크기(112px, 640px 이상에서 144px)와 같아야 한다. */}
          <Image src={image} alt="" fill sizes="(min-width: 640px) 144px, 112px" quality={90} className="object-cover transition-transform duration-200 group-hover:scale-105 motion-reduce:transition-none" />
          {/* 눌러서 크게 볼 수 있다는 표시(돋보기) */}
          <span className="absolute bottom-1.5 right-1.5 flex h-7 w-7 items-center justify-center rounded-full bg-black/55 text-white" aria-hidden>
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
              <circle cx="11" cy="11" r="6" />
              <path d="M16 16l4 4M11 8.5v5M8.5 11h5" />
            </svg>
          </span>
        </button>
      )}
      <div className="min-w-0 flex-1">
        {item.name ? (
          <>
            <p className="font-semibold text-foreground">{item.name}</p>
            {item.price && (
              <p className="mt-0.5 text-sm font-semibold text-primary">
                {item.price}
                {item.minPeople && (
                  <span className="ml-2 text-xs font-medium text-muted">{item.minPeople === 1 ? "1인 주문 가능" : "2인 이상"}</span>
                )}
              </p>
            )}
          </>
        ) : (
          <TodoBadge label={item.todo ?? "확인 필요"} />
        )}
        {item.description && <p className="mt-1 line-clamp-1 text-sm text-muted">{item.description}</p>}
      </div>
    </div>
  );
}

function MenuGroup({ title, note, items, fallbackLabel, onZoom }: {
  title: string;
  note?: string;
  items: MenuItem[];
  fallbackLabel: string;
  onZoom: ZoomHandler;
}) {
  return (
    <div>
      <h2 className="text-2xl font-bold text-foreground">{title}</h2>
      {note && <p className="mt-2 text-sm leading-relaxed text-muted">{note}</p>}
      <div className="mt-6 divide-y divide-secondary overflow-hidden rounded-xl border border-secondary">
        {items.map((item, index) => (
          <MenuRow key={index} item={item} index={index} fallbackLabel={fallbackLabel} onZoom={onZoom} />
        ))}
      </div>
    </div>
  );
}

export function MenuTabs({
  signatureMenu,
  additionalMenu,
  drinkMenu,
}: {
  signatureMenu: MenuItem[];
  additionalMenu: MenuItem[];
  drinkMenu: MenuItem[];
}) {
  const [activeTab, setActiveTab] = useState<TabKey>("all");
  const [zoom, setZoom] = useState<{ src: string; label: string } | null>(null);
  const triggerRef = useRef<HTMLElement | null>(null); // 크게 보기를 닫으면 포커스를 눌렀던 사진으로 돌려 준다

  const openZoom = useCallback<ZoomHandler>((src, label, trigger) => {
    triggerRef.current = trigger;
    setZoom({ src, label });
  }, []);
  const closeZoom = useCallback(() => {
    setZoom(null);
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
          <MenuGroup title="솥밥정식" note={MENU_ORDER_NOTE} items={signatureMenu} fallbackLabel="대표 메뉴" onZoom={openZoom} />
        )}
        {(activeTab === "all" || activeTab === "additional") && (
          <MenuGroup
            title="추가메뉴"
            note="세 분 이상 오셨거나 더 푸짐하게 즐기고 싶다면 추가메뉴로 넉넉하게 채워 보세요."
            items={additionalMenu}
            fallbackLabel="메뉴"
            onZoom={openZoom}
          />
        )}
        {(activeTab === "all" || activeTab === "drink") && (
          <MenuGroup title="주류·음료" items={drinkMenu} fallbackLabel="주류·음료" onZoom={openZoom} />
        )}
      </div>

      {zoom && <ImageLightbox src={zoom.src} alt={zoom.label} onClose={closeZoom} />}
    </div>
  );
}
