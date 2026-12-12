import Image from "next/image";
import { SITE_NAME } from "@/lib/site-config";

/** 출퇴근 관리 화면(관리 · 월간 기록부 · 월간 요약) 제목 왼쪽에 붙는 매장 로고. */
export function ClockLogo() {
  return <Image src="/images/logo-brush.png" alt={SITE_NAME} width={1024} height={375} priority className="h-9 w-auto shrink-0 sm:h-12" />;
}
