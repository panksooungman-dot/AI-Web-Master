import { cn } from "@cnbiz/utils";

interface TodoBadgeProps {
  label: string;
  className?: string;
}

/**
 * 손님에게 "TODO"가 보이면 안 되므로, 배포된 사이트에서는 숨긴다.
 * 개발 중(next dev)이거나 NEXT_PUBLIC_SHOW_TODO_BADGE=1 이면 보인다(매장 확인이 필요한 곳을 점검할 때).
 */
export const showTodoBadge = (): boolean => process.env.NODE_ENV === "development" || process.env.NEXT_PUBLIC_SHOW_TODO_BADGE === "1";

/** 매장 확인이 필요한 정보 옆에 붙이는 안내 배지. 실제 값을 지어내는 대신 명시적으로 표시한다(확인 전용, 손님 화면에서는 숨김). */
export function TodoBadge({ label, className }: TodoBadgeProps) {
  if (!showTodoBadge()) return null;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border border-dashed border-amber-400 bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-700",
        className,
      )}
    >
      TODO · {label}
    </span>
  );
}
